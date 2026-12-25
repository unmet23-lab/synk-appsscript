import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import cjs from '../tools/worker-loop/win32-wal-legacy.cjs';
import { isSanctuaryPath } from '../tools/worker-loop/sanctuary.cjs';
import { acquireWalLock, commitWithWal, recoverOrRollbackWal, releaseWalLock } from '../tools/worker-loop/win32-wal-legacy.mjs';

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

test('CJS와 ESM의 WAL 구현이 같고 쓰기 기록 조각의 모든 코드 경로를 보호한다', () => {
  assert.equal(cjs.commitWithWal, commitWithWal);
  assert.equal(cjs.recoverOrRollbackWal, recoverOrRollbackWal);
  for (const file of fs.readdirSync(fileURLToPath(new URL('../tools/worker-loop', import.meta.url)))) {
    assert.ok(isSanctuaryPath('tools/worker-loop/' + file));
  }
  for (const name of ['worker-loop', 'purge-gate', 'assimilation-gate', 'cortex-native']) {
    assert.ok(isSanctuaryPath('tools/' + name));
    assert.ok(isSanctuaryPath('TOOLS\\' + name + '\\src\\lib.rs'));
  }
  for (const name of ['common', 'native-bridge']) for (const ext of ['cjs', 'mjs']) {
    assert.ok(isSanctuaryPath('tools/lib/cortex-' + name + '.' + ext));
  }
  assert.equal(isSanctuaryPath('tools/worker-loop-backup/x.cjs'), false);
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

test('GB17 남이 잡은 기록은 열지 않고, 잠금이 풀린 미완성 manifest는 손상으로 남겨 둔다', t => {
  const repoRoot = tmp(t);
  const wal = path.join(repoRoot, '.tmp/워커검수루프/wal-lock');
  write(wal, 'manifest.json', '{');
  const recover = () => recoverOrRollbackWal({ repoRoot, runId: 'lock' });
  const lock = acquireWalLock(wal);
  try { assert.deepEqual([recover().code, recover().note], [5, 'wal_locked']); } finally { releaseWalLock(lock); }
  assert.deepEqual([recover().code, recover().note], [5, 'corrupt_manifest']);
  assert.equal(fs.existsSync(path.join(wal, 'wal.lock')), false);
  assert.equal(recoverOrRollbackWal({ repoRoot, runId: 'absent' }).note, 'no_wal');
});