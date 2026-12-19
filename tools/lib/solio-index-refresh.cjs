'use strict';

// Refresh only the Windows pair. All builds and smoke tests run in a dedicated
// linked checkout. Never run the installer's pruning step in the live bin dir.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { assertNoSymlinkChain, sha256Hex, sha256FileSync, writeFileAtomicSync,
  writeJsonAtomicSync } = require('./cortex-common.cjs');
const { verifyPinnedBinary, defaultNativeBinDir, hashedBinaryName } = require('./cortex-native-bridge.cjs');

const ops = path.resolve(__dirname, '../..');
const pins = 'tools/cortex-native/pins.json';
const seal = 'tools/cortex-native/solio-index.sha256';
const key = 'win32-x64';
const branch = 'codex/solio-index-1219';
const limit = 64 * 1024 * 1024;
const options = { windowsHide: true, encoding: 'utf8', maxBuffer: limit, timeout: 120000 };
function git(cwd, ...args) {
  return execFileSync('git', args, { ...options, cwd }).trimEnd();
}
function read(root, file) {
  const p = path.join(root, file);
  assertNoSymlinkChain(root, p);
  return fs.readFileSync(p, 'utf8');
}
function pair(root, binDir = defaultNativeBinDir(), platform = process.platform) {
  const pinsPath = path.join(root, pins);
  assertNoSymlinkChain(root, pinsPath);
  const pin = verifyPinnedBinary({ pinsPath, binDir, platform, arch: 'x64' });
  assert.ok(pin.available, pin.reason);
  const refs = pin.binPath.replace(/\.exe$/, '') + '.refs';
  assertNoSymlinkChain(binDir, refs);
  const stat = fs.lstatSync(refs);
  assert.ok(stat.isFile() && stat.size > 0 && stat.size <= limit);
  const digest = read(root, seal).trim();
  assert.equal(sha256FileSync(refs), digest);
  assert.equal(sha256FileSync(pin.binPath), pin.sha256, 'BINARY_HASH_MISMATCH');
  return { bin: pin.binPath, hash: pin.sha256, refs, digest };
}
function exportRows(cwd, binary) {
  const request = { requestId: randomUUID(), workspaceRoot: cwd, cmd: 'solio-index',
    timeoutMs: 60000, payload: {} };
  const reply = JSON.parse(execFileSync(binary, ['solio-index', '--stdio-json'], {
    ...options, cwd, input: JSON.stringify(request) + '\n', timeout: request.timeoutMs,
  }));
  assert.ok(reply.requestId === request.requestId && reply.ok && reply.exitCode === 0 &&
    reply.meta?.engine === 'rust' && typeof reply.result?.rows === 'string' && reply.result.rows.length);
  return Buffer.from(reply.result.rows);
}
function scan(cwd, env = process.env, target = cwd) {
  // Only the operating checkout can share its local bridge. Staged and
  // cross-checkout tests must execute the CLI from their own checkout.
  let value;
  if (cwd === ops && target === ops && env === process.env) {
    pair(ops); // Re-read both full digests, even on a repeat invocation.
    value = require('./solio-check.cjs').check(
      { repoRoot: ops, bundlePaths: [], skipSource: false },
      { ...env, SYNK_CORTEX_NATIVE: 'require' });
  } else {
    value = JSON.parse(execFileSync(process.execPath,
      ['tools/check-solio-isolation.mjs', '--저장소', target, '--json'], {
        ...options, cwd, env: { ...env, SYNK_CORTEX_NATIVE: 'require' },
      }));
  }
  assert.ok(value.ok && value.meta.engine === 'rust' && value.scannedSourceFiles > 0 &&
    value.violations.length === 0 && value.code === 0 && value.exitCode === 0);
  delete value.meta;
  return value;
}

// Match the exact variants Rust can use for the LF operations checkout.
// The ignored study copies are generated independently and can be stale.
// Always scan them; the engine parses them from scratch on a digest miss.
function coverage(rows, operating) {
  const source = JSON.parse(rows), target = JSON.parse(operating);
  assert.equal(source.fingerprint, target.fingerprint);
  let misses = 0;
  const names = new Set([...Object.keys(source.docs), ...Object.keys(target.docs)]);
  for (const name of names) {
    const a = source.docs[name], b = target.docs[name];
    if (a && b && b.digest && [a.digest, a.lf_digest, a.lf_variant?.digest].includes(b.digest)) continue;
    if (!/^experiences\/study-cost-check\/generated\/study-(data|shape)\.mjs$/.test(name)) {
      throw Error('operating source differs: ' + name);
    }
    misses++;
  }
  return misses;
}

function validateChange(before, after, digest, artifact) {
  const expected = JSON.parse(before[pins]);
  assert.notEqual(before[seal].trim(), digest);
  assert.notEqual(expected.binaries[key].sha256, artifact.sha256);
  assert.match(digest, /^[a-f0-9]{64}$/);
  assert.match(artifact.sha256, /^[a-f0-9]{64}$/);
  assert.ok(Number.isSafeInteger(artifact.size) && artifact.size > 0);
  expected.binaries[key] = { sha256: artifact.sha256, size: artifact.size };
  assert.equal(after[pins], JSON.stringify(expected, null, 2) + '\n');
  assert.equal(after[seal], digest + '\n');
}

function installExclusive(dir, name, from, hash) {
  const dest = path.join(dir, name);
  assertNoSymlinkChain(dir, dest);
  assert.equal(sha256FileSync(from), hash);
  if (!fs.existsSync(dest)) {
    // Complete and verify on the destination volume before linking the final name.
    const tmp = path.join(dir, '.' + randomUUID() + '.part');
    fs.copyFileSync(from, tmp, fs.constants.COPYFILE_EXCL);
    try {
      assert.equal(sha256FileSync(tmp), hash);
      fs.linkSync(tmp, dest);
    } finally { fs.unlinkSync(tmp); }
  }
  assert.equal(sha256FileSync(dest), hash);
}

function snapshot(root) {
  return { [pins]: read(root, pins), [seal]: read(root, seal) };
}

// The journal contains hashes, not replacement bytes. Recovery accepts only our
// exact output (or the unchanged original) on the same clean base. Recover the
// prior bytes from Git, never from operator input or the journal.
function recover(root, journal) {
  assertNoSymlinkChain(root, journal);
  if (!fs.existsSync(journal)) return;
  const mark = JSON.parse(fs.readFileSync(journal, 'utf8'));
  const current = snapshot(root);
  const head = git(root, 'rev-parse', 'HEAD');
  const restore = {};
  for (const file of [pins, seal]) {
    const original = execFileSync('git', ['show', 'HEAD:' + file], { cwd: root, ...options });
    if (current[file] === original) continue;
    assert.equal(mark.base, head);
    assert.equal(mark.output[file], sha256Hex(Buffer.from(current[file])));
    assert.equal(git(root, 'diff', '--cached', '--name-only', '--', file), '');
    restore[file] = original;
  }
  for (const [file, bytes] of Object.entries(restore)) {
    assert.equal(read(root, file), current[file]);
    writeFileAtomicSync(path.join(root, file), bytes, { rootDir: root, mode: 0o644 });
  }
  fs.unlinkSync(journal);
}

function readyToPublish(base, head, advanced, status, current, after) {
  assert.equal(head, base);
  assert.equal(advanced, '', 'master sources advanced during build');
  assert.deepEqual(status.split(/\r?\n/).sort(), [' M ' + pins, ' M ' + seal].sort());
  assert.deepEqual(current, after);
}

function guard(root) {
  assert.equal(git(root, 'branch', '--show-current'), branch);
  assert.equal(path.relative(root, git(root, 'rev-parse', '--show-toplevel')), '');
  const common = dir => git(dir, 'rev-parse', '--path-format=absolute', '--git-common-dir');
  assert.equal(path.relative(common(root), common(ops)), '');
  assert.notEqual(path.relative(root, ops), '');
}

function queueTimeout(error) {
  if (error.status !== 1 || error.signal || error.code) return false;
  const line = String(error.stdout || '').split(/\r?\n/, 1)[0];
  return /^\[멈춤\] 관련 시험이 깨졌다\(\?\/\d+ · 관련 시험 준비 실패 \(관련 시험 자리 대기 한도 초과\. 시험을 시작하지 않았다\.\)\) — 아무것도 올리지 않았다\./.test(line);
}

function refresh(workspace, record, save) {
  const root = fs.realpathSync.native(workspace);
  guard(root);
  const stage = path.join(root, '.tmp', 'solio-stage');
  const journal = path.join(stage, 'pending.json');
  const env = { ...process.env, LOCALAPPDATA: stage, CARGO_BUILD_JOBS: '2',
    CARGO_TARGET_DIR: path.join(root, '.tmp', 'cortex-cargo-target'), CARGO_NET_OFFLINE: 'true' };
  const binDir = defaultNativeBinDir({ env });
  assertNoSymlinkChain(root, binDir);
  assertNoSymlinkChain(root, env.CARGO_TARGET_DIR);
  fs.mkdirSync(binDir, { recursive: true });
  const status = () => git(root, 'status', '--porcelain', '--untracked-files=normal');
  const step = label => { record.step = label; save(); };
  const node = (args, vars = process.env) => execFileSync(process.execPath, args,
    { ...options, cwd: root, env: vars, timeout: 3600000 });
  const publish = (...args) => node(['tools/바로올리기.js', ...args, '--실행']);
  step('follow');
  recover(root, journal);
  assert.equal(status(), '');
  publish('따라가기');
  guard(root);
  assert.equal(status(), '');
  const base = git(root, 'rev-parse', 'HEAD');
  assert.equal(base, git(root, 'rev-parse', 'origin/master'));
  record.revision = base;
  const before = snapshot(root);
  assert.deepEqual(snapshot(ops), before);
  const old = pair(root);
  record.previous = old.hash;
  step('compare');
  assertNoSymlinkChain(root, path.join(root, 'experiences/study-cost-check/generated'));
  node(['experiences/study-cost-check/sync-data.mjs']);
  const report = scan(root);
  const operatingReport = scan(ops);
  const rows = exportRows(root, old.bin);
  const digest = sha256Hex(rows);
  record.files = report.scannedSourceFiles;
  record.index = digest;
  const operating = exportRows(ops, old.bin);
  record.uncachedGenerated = coverage(rows, operating);
  if (digest === old.digest) return { state: 'current', binary: old.hash };

  step('reproduce');
  const build = () => node(['-e', "process.stdout.write(require('./tools/cortex-native/install.cjs').build())"], env);
  assert.equal(sha256FileSync(build()), old.hash, 'cannot reproduce current pinned executable');
  const mark = { base, output: {} };
  const after = { ...before };
  function write(file, bytes) {
    assert.equal(read(root, file), before[file]);
    mark.output[file] = sha256Hex(Buffer.from(bytes));
    writeJsonAtomicSync(journal, mark, { rootDir: root });
    writeFileAtomicSync(path.join(root, file), bytes, { rootDir: root, mode: 0o644 });
    after[file] = bytes;
  }
  try {
    step('build');
    write(seal, digest + '\n');
    const candidate = build();
    const artifact = { sha256: sha256FileSync(candidate), size: fs.statSync(candidate).size };
    const next = JSON.parse(before[pins]);
    next.binaries[key] = artifact;
    const json = JSON.stringify(next, null, 2) + '\n';
    validateChange(before, { ...after, [pins]: json }, digest, artifact);
    const name = hashedBinaryName(artifact.sha256);
    installExclusive(binDir, name, candidate, artifact.sha256);
    const sidecar = name.replace(/\.exe$/, '') + '.refs';
    writeFileAtomicSync(path.join(binDir, sidecar), rows, { rootDir: root });
    write(pins, json);
    step('verify');
    const staged = pair(root, binDir);
    node(['tools/cortex-native/install.cjs'], env);
    assert.equal(sha256Hex(exportRows(root, staged.bin)), digest);
    assert.deepEqual(scan(root, env), report);
    assert.deepEqual(scan(root, env, ops), operatingReport);
    assert.equal(sha256Hex(exportRows(ops, staged.bin)), sha256Hex(operating));
    const live = defaultNativeBinDir();
    installExclusive(live, sidecar, staged.refs, digest);
    installExclusive(live, name, staged.bin, staged.hash);
    const installed = pair(root);
    assert.equal(installed.hash, staged.hash);
    assert.deepEqual(scan(root), report);

    step('publish');
    git(root, 'fetch', 'origin', 'master');
    guard(root);
    const advanced = git(root, 'diff', '--name-only', base, 'origin/master', '--', '.', ':(exclude)docs/**');
    assert.equal(sha256Hex(exportRows(root, old.bin)), digest);
    readyToPublish(base, git(root, 'rev-parse', 'HEAD'), advanced, status(), snapshot(root), after);
    validateChange(before, after, digest, artifact);
    const log = publish(pins, seal, '-m', 'Windows 솔리오 격리 검사 참조표와 실행 파일 지문 갱신');
    record.publishLog = log.slice(-1200);
    step('confirm');
    for (const file of [pins, seal]) {
      assert.equal(git(root, 'show', 'origin/master:' + file), after[file].trimEnd());
    }
    assert.deepEqual(snapshot(ops), after);
    assert.equal(pair(ops).hash, staged.hash);
    assert.equal(sha256Hex(exportRows(ops, staged.bin)), sha256Hex(operating));
    assert.deepEqual(scan(ops), operatingReport);
    return { state: 'updated', binary: staged.hash, applied: git(ops, 'rev-parse', 'HEAD') };
  } catch (error) {
    if (record.step === 'publish' && queueTimeout(error)) record.queueTimeout = true;
    record.failure = { step: record.step, message: error.message.slice(-1800),
      stderr: error.stderr?.toString().slice(-1200), stdout: error.stdout?.toString().slice(-1200) };
    throw error;
  } finally {
    try { recover(root, journal); }
    catch (error) { record.recoveryError = error.message.slice(-1800); throw error; }
  }
}

module.exports = { queueTimeout, refresh, coverage, readyToPublish, guard, pair, exportRows, scan, validateChange, installExclusive, recover };

