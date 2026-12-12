import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import loop from '../tools/워커검수루프.js';
import runner from '../tools/worker-loop/runner.cjs';
import { parseArgs } from '../tools/worker-loop/cli.cjs';
import { commitWithWal, recoverOrRollbackWal } from '../tools/worker-loop/win32-wal-legacy.mjs';

const tool = fileURLToPath(new URL('../tools/워커검수루프.js', import.meta.url));
const hash = (s) => createHash('sha256').update(s).digest('hex');
function tmp(t) {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'w2a-loop-')));
  t.after(() => fs.rmSync(root, { force: true, recursive: true, maxRetries: 5 }));
  return root;
}
function write(root, rel, data) {
  const file = path.join(root, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, data);
  return file;
}
const read = (dir, rel) => fs.readFileSync(path.join(dir, rel), 'utf8');
const pass = async () => ({ findings: [] });
const run = (repoRoot, runWorker, extra) => loop.runWorkerReviewLoop({
  repoRoot, allowedPaths: ['lib'], runWorker, runReview: pass, ...extra,
});
function walFixture(t) {
  const repoRoot = tmp(t);
  const runId = 'repeat';
  const target = write(repoRoot, 'lib/a', 'base');
  const sourcePath = write(tmp(t), 'a', 'next');
  const walDir = path.join(repoRoot, '.tmp/워커검수루프/wal-' + runId);
  const entry = { op: 'MODIFY', rel: 'lib/a', sourcePath, sourceHash: hash('next'), baseStartHash: hash('base') };
  const args = { repoRoot, runId, entries: [entry] };
  const crash = (at) => assert.throws(() => commitWithWal({ ...args, __testCrashAfter: at }), { code: 'SIMULATED_CRASH' });
  return { args, target, sourcePath, walDir, crash, recover: () => recoverOrRollbackWal({ repoRoot, runId }) };
}

test('진입점과 ESM의 WAL 구현이 같고 분해한 모든 코드 경로를 보호한다', () => {
  assert.equal(loop.commitWithWal, commitWithWal);
  assert.equal(loop.recoverOrRollbackWal, recoverOrRollbackWal);
  const dir = path.join(path.dirname(tool), 'worker-loop');
  const lines = (p) => fs.readFileSync(p, 'utf8').trimEnd().split('\n').length;
  assert.ok(lines(tool) <= 250);
  for (const file of fs.readdirSync(dir)) {
    if (!/\.[cm]?js$/.test(file)) continue;
    assert.ok(lines(path.join(dir, file)) < 1000, file);
    assert.ok(loop.isSanctuaryPath('tools/worker-loop/' + file));
  }
  for (const name of ['worker-loop', 'purge-gate', 'assimilation-gate', 'cortex-native']) {
    assert.ok(loop.isSanctuaryPath('tools/' + name));
    assert.ok(loop.isSanctuaryPath('TOOLS\\' + name + '\\src\\lib.rs'));
  }
  for (const name of ['common', 'native-bridge']) for (const ext of ['cjs', 'mjs']) {
    assert.ok(loop.isSanctuaryPath('tools/lib/cortex-' + name + '.' + ext));
  }
  assert.equal(loop.isSanctuaryPath('tools/worker-loop-backup/x.cjs'), false);
});

test('B5, GB21 정상 단언의 제목과 기댓값, 진단에 로드 오류 문구가 있어도 실제 Red로 인정한다', t => {
  const pre = tmp(t); const post = tmp(t);
  const file = 'tests/load.test.cjs';
  const title = '[F1] SyntaxError Cannot find module';
  for (const dir of [pre, post]) {
    write(dir, 'value.cjs', 'module.exports = ' + JSON.stringify(dir === pre ? 'old' : 'SyntaxError') + ';');
    write(dir, file, [
      "const test = require('node:test'); const assert = require('node:assert/strict');",
      "test('" + title + "', t => {",
      "  t.diagnostic('Cannot find module');",
      "  assert.equal(require('../value.cjs'), 'SyntaxError', '[REPRO:F1:k] Cannot find module');",
      "  t.diagnostic('[REPRO_PASS:F1:k]');",
      "});",
    ].join('\n'));
  }
  const verify = () => loop.verifyRedToGreenForFindings({ preFixDir: pre, postFixDir: post, testFiles: [file],
    findings: [{ id: 'F1', caseKeys: ['k'], severity: 'P1' }] });
  const r = verify();
  assert.equal(r.ok, true, JSON.stringify(r));
  // 다른 파일의 최상위 로드 실패는 Node가 파일 이름으로 not ok를 남겨도 실제 오류다.
  const sibling = 'tests/sibling.test.cjs';
  write(pre, sibling, "require('./missing.cjs');");
  write(post, sibling, 'module.exports = {};');
  const mixed = loop.verifyRedToGreenForFindings({ preFixDir: pre, postFixDir: post, testFiles: [file, sibling],
    findings: [{ id: 'F1', caseKeys: ['k'], severity: 'P1' }] });
  assert.deepEqual([mixed.results[0].why, mixed.results[0].file], ['red_load_error', sibling]);
  write(pre, file, "require('./missing.cjs');");
  assert.equal(verify().results[0].why, 'red_load_error');
});

test('B6, B10, GB19, GB22 읽기 전용 open과 NFD 경로를 보존하고 .tmp 참조 시험 및 루프 폴더는 실행하지 않는다', async t => {
  const repo = tmp(t);
  const name = 'lib/' + '가을.txt'.normalize('NFD');
  const original = write(repo, name, 'before');
  write(repo, '.tmp/ref.test.cjs', "throw Error('context only');");
  const r = await run(repo, async ({ workDir }) => {
    assert.equal(read(workDir, '.tmp/ref.test.cjs'), "throw Error('context only');");
    assert.equal(fs.existsSync(path.join(workDir, '.tmp/워커검수루프')), false);
    assert.ok(loop.listFiles(workDir).includes(name));
    await new Promise((resolve, reject) => fs.open(original, function readCallback(error, fd) {
      if (error) reject(error);
      else { fs.closeSync(fd); resolve(); }
    }));
    write(workDir, name, 'after');
    return { ok: true };
  }, { contextPaths: ['.tmp'] });
  assert.equal(r.code, 0, JSON.stringify(r));
  assert.equal(r.log.some(x => x.step === 'full_suite'), false);
  assert.equal(read(repo, name), 'after');
});

test('B7, B8 격리 직후 바뀐 유일한 백업은 원위치로 돌려놓고 편집 후에도 독립 보존한다', t => {
  const { crash, walDir, target, recover } = walFixture(t);
  crash('STEP1_ISOLATING:0');
  const old = path.join(walDir, 'old-0');
  fs.renameSync(target, old);
  fs.appendFileSync(old, '-user');
  const r = recover();
  assert.equal(r.code, 5, JSON.stringify(r));
  assert.equal(fs.readFileSync(target, 'utf8'), 'base-user');
  assert.notEqual(fs.statSync(target, { bigint: true }).ino, fs.statSync(old, { bigint: true }).ino);
  fs.appendFileSync(target, '-later');
  assert.equal(fs.readFileSync(old, 'utf8'), 'base-user');
  assert.equal(recover().code, 5);
  assert.equal(fs.readFileSync(target, 'utf8'), 'base-user-later');
});

test('B8, GB18 부분 복원 뒤 원본 편집은 WAL에 새지 않고 완전 롤백이면 같은 실행 ID로 재시도한다', t => {
  const partial = walFixture(t);
  const source = write(tmp(t), 'b', 'new');
  partial.args.entries.push({ op: 'CREATE', rel: 'b', baseStartHash: null, sourcePath: source, sourceHash: hash('new') });
  partial.crash('NEW_LINKED:1');
  fs.unlinkSync(path.join(partial.args.repoRoot, 'b'));
  assert.equal(partial.recover().code, 5);
  fs.appendFileSync(partial.target, '-local');
  assert.equal(read(partial.walDir, 'old-0'), 'base');
  assert.equal(partial.recover().code, 5);
  assert.equal(fs.readFileSync(partial.target, 'utf8'), 'base-local');

  const clean = walFixture(t);
  clean.crash('STEP3_LINKED:0');
  const result = clean.recover();
  assert.equal(result.code, 0);
  assert.equal(fs.existsSync(clean.walDir), false);
  assert.equal(clean.recover().note, 'no_wal');
  assert.equal(fs.readFileSync(clean.target, 'utf8'), 'base');
  assert.equal(commitWithWal(clean.args).code, 0);
  assert.equal(fs.readFileSync(clean.target, 'utf8'), 'next');
});

test('B9 읽기 전용 원본과 확정본도 동기화한 뒤 원래 읽기 전용 속성으로 반입한다', t => {
  const { args, sourcePath, target, crash, recover } = walFixture(t);
  fs.chmodSync(sourcePath, 0o444);
  fs.chmodSync(target, 0o444);
  crash('STEP3_LINKED:0');
  const restored = recover();
  assert.equal(restored.code, 0, JSON.stringify(restored));
  assert.equal(fs.readFileSync(target, 'utf8'), 'base');
  assert.equal(fs.statSync(target).mode & 0o222, 0);
  assert.notEqual(fs.statSync(target, { bigint: true }).ino, fs.statSync(path.join(restored.archiveDir, 'old-0'), { bigint: true }).ino);
  const r = commitWithWal(args);
  assert.equal(r.code, 0, JSON.stringify(r));
  assert.equal(fs.readFileSync(target, 'utf8'), 'next');
  assert.equal(fs.statSync(target).mode & 0o222, 0);
  assert.equal(fs.statSync(sourcePath).mode & 0o222, 0);
});

test('GB23 POSIX 실행 비트만 바뀌어도 경계 검사와 동결 및 반입에 반영한다', { skip: process.platform === 'win32' && 'POSIX 실행 비트 전용' }, async t => {
  const repo = tmp(t);
  const file = write(repo, 'lib/script', '#!/bin/sh\n');
  fs.chmodSync(file, 0o644);
  const base = tmp(t);
  fs.copyFileSync(file, path.join(base, 'script'));
  const r = await run(repo, async ({ workDir }) => {
    fs.chmodSync(path.join(workDir, 'lib/script'), 0o755);
    assert.deepEqual(loop.diffTrees(base, path.join(workDir, 'lib')),
      [{ rel: 'script', op: 'MODIFY', lines: 0, modeChanged: true }]);
    return { ok: true };
  });
  assert.equal(r.code, 0, JSON.stringify(r));
  assert.equal(fs.statSync(file).mode & 0o777, 0o755);
});

test('WAL은 구판과 v1 전용 레코드를 복구하고 중복된 순번은 보존 후 거부한다', t => {
  for (const kind of ['legacy', 'v1', 'bad-seq']) {
    const { crash, walDir, target, recover } = walFixture(t);
    crash('STEP2_ISOLATED:0');
    const records = read(walDir, 'wal.jsonl').trim().split('\n').map((line) => JSON.parse(line));
    if (kind === 'bad-seq') records[1].seq = records[0].seq;
    if (kind === 'legacy') for (const r of records) { delete r.schema; delete r.seq; delete r.step; }
    if (kind === 'v1') for (const r of records) { delete r.idx; delete r.state; delete r.oldFileId; delete r.oldHash; }
    write(walDir, 'wal.jsonl', records.map(r => JSON.stringify(r)).join('\n') + '\n');
    const r = recover();
    if (kind === 'bad-seq') {
      assert.deepEqual([r.code, r.note, read(walDir, 'old-0')], [5, 'corrupt_wal_entry', 'base']);
    } else {
      assert.equal(r.code, 0, JSON.stringify(r));
      assert.equal(fs.readFileSync(target, 'utf8'), 'base');
    }
  }
});

test('B12, GB20 상위 suite가 다른 동명 시험과 업무용 skip은 기존 단언을 밀어내지 않는다', t => {
  const a = tmp(t); const b = tmp(t); const rel = 'spec.test.cjs';
  const old = "describe('old', () => suite('inner', () => it('같음', () => { assert.ok(a); assert.ok(b); })));";
  const extra = "describe('new', () => suite('inner', () => it('같음', () => { query({ skip: 10 }); assert.ok(c); })));";
  const check = (text) => { write(b, rel, text); return loop.analyzeTestWeakening(a, b, [rel]).map(x => x.why); };
  write(a, rel, old);
  assert.deepEqual(check(extra + old), []);
  assert.ok(check(extra + old.replace('assert.ok(b);', '')).includes('fewer_assertions'));
  assert.ok(check(old.replace("'같음',", "'같음', { skip: true },")).includes('skip_or_todo_added'));
  assert.ok(check(old.replace('assert.ok(a);', 't.skip(); assert.ok(a);')).includes('skip_or_todo_added'));
  write(a, rel, old + 'const = ;');
  assert.deepEqual(check(old + 'fetchPage({skip: 10}); const = ;'), []);
  assert.ok(check(old.replace("'같음',", "'같음', { only: true },") + 'const = ;').includes('skip_or_todo_added'));
});

test('GB24 큰 전체 교체는 편집 거리를 제한하고 루프가 종료 15를 반환한다', async t => {
  const a = 'before\n'.repeat(60000);
  const b = 'after\n'.repeat(60000);
  const start = performance.now();
  assert.ok(loop.lineDelta(a, b) > 600);
  assert.ok(performance.now() - start < 1000);
  assert.equal(loop.lineDelta(a, a + 'extra\n'), 1);
  const repo = tmp(t);
  write(repo, 'lib/x', a);
  const r = await run(repo, async ({ workDir }) => {
    write(workDir, 'lib/x', b);
    return { ok: true };
  });
  assert.equal(r.code, 15, JSON.stringify(r));
  assert.equal(read(repo, 'lib/x'), a);
});

test('GB27 워커는 명시적 ok true만 허용한다', async t => {
  const repo = tmp(t);
  write(repo, 'lib/x', 'base');
  for (const answer of [{}, { ok: 0 }, { ok: 'true' }]) {
    const r = await run(repo, async () => answer, { runReview: assert.fail });
    assert.deepEqual([r.code, r.reason], [18, 'worker_failed']);
  }
});

test('B11, GB25, GB26 조기 종료 및 분할 UTF-8, 무응답 타임아웃과 STOP을 처리한다', async t => {
  const cwd = tmp(t);
  const exec = (file, opts) => runner.runShell('node ' + file, { cwd, timeoutMs: 5000, ...opts });
  write(cwd, 'quit.cjs', 'process.exit(0)');
  const quit = await exec('quit.cjs', { input: Buffer.alloc(8 << 20) });
  assert.equal(quit.status, 0);
  write(cwd, 'print.cjs', [
    "const b = Buffer.from('검수 완료');",
    'for (const channel of [process.stdout, process.stderr]) {',
    '  channel.write(b.subarray(0, 2));',
    '  setTimeout(() => channel.write(b.subarray(2)), 50);',
    '}',
  ].join('\n'));
  const out = await exec('print.cjs');
  assert.deepEqual([out.stdout, out.stderr], ['검수 완료', '검수 완료']);
  write(cwd, 'hang.cjs', "setTimeout(() => require('fs').writeFileSync('escaped', 'x'), 2200); setTimeout(() => {}, 6000);");
  const timeout = await exec('hang.cjs', { timeoutMs: 250 });
  assert.deepEqual([timeout.timedOut, timeout.stopped], [true, false]);
  const stopFilePath = path.join(cwd, 'STOP');
  const timer = setTimeout(() => fs.writeFileSync(stopFilePath, ''), 200);
  const stop = await exec('hang.cjs', { stopFilePath });
  clearTimeout(timer);
  assert.deepEqual([stop.stopped, stop.timedOut], [true, false]);
  await new Promise(resolve => setTimeout(resolve, 2300));
  assert.equal(fs.existsSync(path.join(cwd, 'escaped')), false);
});

function cli(repo, args, env = {}) {
  const child = spawnSync(process.execPath, [tool, '--저장소', repo, ...args, '--json'], {
    encoding: 'utf8', windowsHide: true, env: { ...process.env, ...env }, timeout: 60000,
  });
  assert.ifError(child.error);
  assert.ok(child.stdout.trim(), child.stderr);
  const output = JSON.parse(child.stdout);
  assert.equal(child.status, output.code, child.stderr);
  return output;
}

test('C2, GC3, GB17 복구 인자와 잠금 진단을 보존하고 잠긴 미완성 JSON은 열지 않는다', t => {
  const repo = tmp(t);
  assert.deepEqual(parseArgs(['--워커', '--json']), { o: { workerCommand: '', json: true }, errors: ['--워커 값 없음'] });
  assert.equal(cli(repo, ['--대상']).reason, '--대상 값 없음');
  assert.deepEqual(cli(repo, ['--복구', '']), { code: 2, reason: 'bad_run_id' });
  const wal = path.join(repo, '.tmp/워커검수루프/wal-lock');
  write(wal, 'manifest.json', '{');
  const lock = loop.acquireWalLock(wal);
  try {
    const r = cli(repo, ['--복구', 'lock']);
    assert.deepEqual([r.code, r.reason], [5, 'wal_locked']);
  } finally { loop.releaseWalLock(lock); }
  const bad = cli(repo, ['--복구', 'lock']);
  assert.deepEqual([bad.code, bad.reason], [5, 'corrupt_manifest']);
  assert.equal(fs.existsSync(path.join(wal, 'wal.lock')), false);
  assert.equal(cli(repo, ['--복구', 'absent']).reason, 'recovered');
});

test('C3, GC4 CLI 임시 파일을 예외 시에도 지우고 검수 시간 초과와 비정상 종료 진단을 전달한다', t => {
  const repo = tmp(t); const io = tmp(t);
  const env = { TEMP: io, TMP: io, TMPDIR: io };
  write(repo, 'lib/a', 'before');
  const args = ['--대상', 'lib', '--지시', 'hello', '--워커',
    "node -e \"const fs=require('fs'); if(!fs.readFileSync(process.env.SYNK_LOOP_PROMPT_FILE,'utf8').includes('hello'))process.exit(1)\""];
  const r = cli(repo, [...args, '--검수', 'node -e "setTimeout(()=>{},6000)"', '--명령제한ms', '1500'], env);
  assert.deepEqual([r.code, r.reason, r.detail?.timedOut], [18, 'review_timeout', true], JSON.stringify(r));
  const fail = cli(repo, [...args, '--검수', 'node -e "console.error(42);process.exit(4)"'], env);
  assert.deepEqual([fail.code, fail.reason, fail.detail.status], [18, 'review_failed', 4]);
  assert.match(fail.detail.stderr, /42/);
  write(io, 'fault.cjs', [
    "const fs = require('fs'); const write = fs.writeFileSync;",
    "fs.writeFileSync = function(p, ...a) { if(String(p).includes('prompt-1.txt')) throw new Error('fault'); return write.call(this, p, ...a); };",
  ].join('\n'));
  const fault = cli(repo, [...args, '--검수', 'node -e "process.exit(0)"'],
    { ...env, NODE_OPTIONS: '--require "' + path.join(io, 'fault.cjs').replace(/\\/g, '/') + '"' });
  assert.deepEqual([fault.code, fault.reason, fault.detail?.error], [18, 'worker_threw', 'fault']);
  assert.deepEqual(fs.readdirSync(io).filter(x => x.startsWith('synk-loop-io-')), []);
});

test('GC2 반입을 끝낸 뒤 정리 지연이 있어도 성공 결과를 유지한다', async t => {
  const repo = tmp(t);
  write(repo, 'lib/x', 'before');
  const r = await run(repo, async ({ workDir }) => {
    write(workDir, 'lib/x', 'after');
    return { ok: true };
  }, { onCheckpoint(stage) {
    if (stage !== 'before_wal') return;
    const stat = fs.lstatSync;
    t.mock.method(fs, 'lstatSync', (p, ...args) => {
      if (/[/\\]exec-[^/\\]+$/.test(String(p))) throw Object.assign(new Error('busy'), { code: 'EBUSY' });
      return stat(p, ...args);
    });
  } });
  assert.deepEqual([r.code, r.reason, read(repo, 'lib/x')], [0, 'imported', 'after']);
  if (process.platform === 'win32') assert.ok(r.log.some(x => x.step === 'cleanup_warn'));
});
