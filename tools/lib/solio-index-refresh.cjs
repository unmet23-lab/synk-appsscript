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
// The digest in the executable covers the reference table. Its first line
// separately identifies the extraction inputs compiled by index.rs. Updating
// a shared lockfile can invalidate those inputs even if every doc still matches.
function extractionFingerprint(root, operationsLF) {
  const inputs = ['refs.rs', 'policy.rs', 'source.rs', 'archive/content.rs']
    .map(name => 'tools/cortex-native/crates/cortex-scan/src/' + name)
    .concat('tools/cortex-native/solio-policy.json', 'tools/cortex-native/crates/cortex-scan/Cargo.toml');
  const hash = require('node:crypto').createHash('sha256');
  for (const file of inputs) {
    const text = read(root, file);
    if (text.includes('\r')) throw Error('SOLIO_BUILD_INPUT_MISMATCH: expected LF in ' + file);
    hash.update(text);
  }
  const lock = read(root, 'tools/Cargo.lock');
  // Only the lockfile has no eol=lf attribute. The Windows builder uses CRLF.
  const lf = lock.replaceAll('\r\n', '\n');
  const canonical = lf.replaceAll('\n', '\r\n');
  if (lf.includes('\r') || (lock !== canonical && !(operationsLF && lock === lf))) {
    throw Error('SOLIO_BUILD_INPUT_MISMATCH: tools/Cargo.lock requires CRLF in the Windows build checkout; mixed line endings are invalid');
  }
  hash.update(canonical);
  return hash.digest('hex');
}

function verifyInputs(root, installed, rows, operationsLF = false) {
  const fingerprint = extractionFingerprint(root, operationsLF);
  const prefix = Buffer.from('{"fingerprint":"' + fingerprint + '","docs":{\n');
  const refs = fs.readFileSync(installed.refs);
  assert.equal(sha256Hex(refs), installed.digest, 'SOLIO_REFS_CHANGED');
  const binary = fs.readFileSync(installed.bin);
  assert.equal(sha256Hex(binary), installed.hash, 'SOLIO_BINARY_CHANGED');
  // A useful early mismatch check only. A full locked rebuild remains mandatory
  // before updating the pair, regardless of the presence of these bytes.
  assert.ok(binary.includes(installed.digest), 'SOLIO_EMBEDDED_INDEX_MISMATCH');
  if (![rows, refs].every(data => data.subarray(0, prefix.length).equals(prefix))) {
    throw Error('SOLIO_BUILD_INPUT_MISMATCH: check tools/Cargo.lock and cortex-scan inputs, rebuild Windows binary and index together');
  }
  return fingerprint;
}

// A fresh, dedicated Node process starts two separate one-shot Rust children.
// The same bounded path already checks staged candidates. Recheck both live
// pins in the parent so an installation change during the scans is visible.
function compareScans(root, operating, expected, node, getPair = pair) {
  assert.deepEqual(getPair(operating), expected);
  const reports = JSON.parse(node(['tools/lib/solio-index-refresh.cjs', '--verify-staged',
    operating, expected.hash, expected.digest]));
  assert.equal(reports.length, 2);
  for (const [i, repo] of [root, operating].entries()) {
    const report = reports[i];
    assert.equal(report.repoRoot, repo);
    assert.ok(report.ok === true && report.code === 0 && report.exitCode === 0 &&
      Number.isSafeInteger(report.scannedSourceFiles) && report.scannedSourceFiles > 0);
    assert.deepEqual(report.violations, []);
    assert.deepEqual(getPair(repo), expected);
  }
  return reports;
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
  return requirePass(value);
}

function requirePass(value) {
  assert.ok(value.ok && value.meta.engine === 'rust' && value.scannedSourceFiles > 0 &&
    value.violations.length === 0 && value.code === 0 && value.exitCode === 0);
  delete value.meta;
  return value;
}

// The staged CLI checks two roots with separate one-shot processes. Keep the
// synchronous bridge's stdout bound on the asynchronous exchange as well.
function boundedSpawn(closed, ...args) {
  const child = require('node:child_process').spawn(...args);
  const done = new Promise(resolve => child.once('close', resolve));
  closed.push({ child, done });
  let size = 0;
  child.stdout?.on('data', chunk => {
    size += chunk.length;
    if (size > limit) child.stdout.destroy(new Error('CORTEX_NATIVE_RESPONSE_TOO_LARGE'));
  });
  return child;
}

// Only the two simultaneous Windows scans share a CPU budget. Explicit
// Rayon settings take precedence, including case variants on Windows.
function stagedEnv(env, platform, cpus) {
  const child = { ...env, SYNK_CORTEX_NATIVE: 'require' };
  const custom = Object.keys(env).some(k => /^(RAYON_NUM_THREADS|RAYON_RS_NUM_CPUS)$/i.test(k));
  if (platform === 'win32' && cpus >= 24 && !custom) {
    child.RAYON_NUM_THREADS = String(Math.floor(cpus / 2));
  }
  return child;
}

// A timeout can mask a real failure in the other checkout. Only report
// a retryable pair once both pipes closed, both pins still match and the
// other check either succeeded or timed out as well.
const pairTimeout = 'SOLIO_COMPARE_NATIVE_TIMEOUT';
function pairResults(results, verify) {
  const errors = results.filter(r => r.status === 'rejected').map(r => r.reason);
  for (const error of errors) {
    if (error?.constructor !== Error || error.message !== 'CORTEX_NATIVE_TIMEOUT') throw error;
  }
  verify();
  if (errors.length) throw Object.assign(new Error(pairTimeout), { code: pairTimeout });
  return results.map(result => result.value);
}

function parallelComparison(record, base, readHead = () => git(ops, 'rev-parse', 'HEAD')) {
  return !record.serialRetry && readHead() === base;
}

function initialScans(root, operating, old, node, record, scanOne = scan, compare = compareScans) {
  if (!record.parallel) return [scanOne(root), scanOne(operating)];
  try {
    return compare(root, operating, old, node);
  } catch (error) {
    if (error.status === 75 && error.signal === null && error.code == null &&
        error.stdout === '' && error.stderr?.trim() === pairTimeout) record.compareTimeout = true;
    throw error;
  }
}

async function stagedChecks(other, expected, digest) {
  const { runNativeCommand } = require('./cortex-native-bridge.cjs');
  const { checkedReport } = require('./solio-check.cjs');
  function verify() {
    const current = pair(ops);
    assert.equal(current.hash, expected);
    assert.equal(current.digest, digest);
  }
  const closed = [];
  const env = stagedEnv(process.env, process.platform, require('node:os').availableParallelism());
  const pending = [ops, path.resolve(other)].map(async repoRoot => {
    verify();
    const reply = await runNativeCommand({
      cmd: 'solio-isolation', workspaceRoot: repoRoot,
      payload: { repoRoot, bundlePaths: [], skipSource: false },
      env,
      spawnImpl: boundedSpawn.bind(null, closed), timeoutMs: 60000,
    });
    return requirePass(checkedReport(reply));
  });
  // No early rejection while a second checkout is still being read.
  const results = await Promise.allSettled(pending);
  // exchange kills an oversized or timed-out child before rejecting. Wait for exit too.
  // A descendant may retain an inherited pipe even after the child exits.
  let timer;
  try {
    await Promise.race([Promise.all(closed.map(c => c.done)), new Promise((_, reject) => {
      timer = setTimeout(() => {
        for (const { child } of closed) {
          if (child.exitCode == null && child.signalCode == null) {
            try { child.kill('SIGKILL'); } catch { /* report the timeout */ }
          }
          child.stdin?.destroy();
          child.stdout?.destroy();
          child.unref();
        }
        reject(new Error('CORTEX_NATIVE_CLOSE_TIMEOUT'));
      }, 5000);
    })]);
  } finally { clearTimeout(timer); }
  return pairResults(results, verify);
}

if (require.main === module) {
  const [mode, other, expected, digest] = process.argv.slice(2);
  assert.equal(mode, '--verify-staged');
  assert.ok(path.isAbsolute(other) && process.argv.length === 6);
  stagedChecks(other, expected, digest).then(reports => {
    process.stdout.write(JSON.stringify(reports));
  }).catch(error => {
    console.error(error.message);
    process.exitCode = error.code === pairTimeout ? 75 : 1;
  });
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

// The remote push can finish while a different updater still owns the
// operating checkout. Read its existing lock only, never acquire or clear it.
function updatingOps() {
  const state = process.env.SYNK_운영사본_상태 || path.join(process.env.LOCALAPPDATA, 'synk', 'ops');
  return !!fs.lstatSync(path.join(state, '갱신.lock'), { throwIfNoEntry: false });
}

function confirmInstallation(log, before, after, readPair = () => snapshot(ops),
    pause = () => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 500),
    updating = updatingOps) {
  let result;
  try { result = JSON.parse(String(log)); } catch { /* strict check below */ }
  const busy = result?.결과 === '올림' && result.운영따라가기?.결과 === '바쁨';
  for (let waits = 0; ; waits++) {
    if (waits) pause();
    let current;
    try {
      if (busy && updating()) {
        if (waits >= 120) throw Error('SOLIO_OPERATIONS_STILL_BUSY');
        continue;
      }
      current = readPair();
    } catch (error) {
      if (busy && waits < 120 && ['ENOENT', 'EBUSY', 'EPERM', 'EACCES'].includes(error.code)) continue;
      throw error;
    }
    if (busy && waits < 120 && [pins, seal].every(file =>
        current[file] === before[file] || current[file] === after[file]) &&
        (current[pins] !== after[pins] || current[seal] !== after[seal])) continue;
    assert.deepEqual(current, after);
    return waits;
  }
}

// Do not report a checkout whose files changed before its Git ref.
function confirmApplied(root, after) {
  const applied = git(root, 'rev-parse', 'HEAD');
  for (const file of [pins, seal]) {
    assert.equal(git(root, 'show', applied + ':' + file), after[file].trimEnd());
  }
  assert.deepEqual(snapshot(root), after);
  return applied;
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

// Keep the decision and counts even when a long list of completed files
// pushes them out of the bounded raw log.
function publishSummary(stdout) {
  let report;
  try { report = JSON.parse(String(stdout)); } catch { return null; }
  const tests = report?.관련시험?.결과;
  return { outcome: String(report?.결과 || '').slice(0, 50),
    reason: String(report?.이유 || '').slice(0, 1000),
    total: tests?.시험, passed: tests?.통과, failed: tests?.실패수,
    cancelled: tests?.취소, skipped: tests?.건너뜀, seconds: tests?.초 };
}

function refusal(error) {
  if (error.status !== 1 || error.signal || error.code) return {};
  let report;
  try { report = JSON.parse(String(error.stdout)); } catch { return {}; }
  if (report?.결과 !== '멈춤' || typeof report.이유 !== 'string') return {};
  if (queueTimeout({ status: 1, stdout: '[멈춤] ' + report.이유 })) return { queueTimeout: true };
  const minutes = report.이유.match(/ · (\d{1,3})분 안에 끝나지 않았다/)?.[1];
  if (!minutes) return {};
  const result = report.관련시험?.결과;
  const files = result?.미완료PC;
  const count = result?.못봄;
  if (!Array.isArray(files) || !files.length || files.length > 100 ||
      !files.every(f => typeof f === 'string' && f.length && f.length <= 240) ||
      new Set(files).size !== files.length ||
      !Number.isSafeInteger(count?.돌던중) || count.돌던중 <= 0 ||
      !Number.isSafeInteger(count.안돌림) || count.안돌림 < 0 ||
      count.돌던중 + count.안돌림 < files.length || result.통과함 !== false || result.시간넘김 !== true ||
      result.면제없음 !== true || result.한도종료 !== true || result.TAP오류 || result.실패수 !== 0 || result.취소 !== 0 ||
      !Array.isArray(result.실패) || result.실패.length || result.일꾼?.결과 !== '통과' ||
      result.일꾼?.이PC?.결과 !== '시간 넘김' ||
      !report.이유.startsWith('관련 시험이 깨졌다(0개 깨짐 · 끝까지 못 봄 · 이 PC에서만 볼 수 있는 파일 ' + files.length +
        '개를 끝까지 못 봤다(서버도 CI도 못 보는 파일이다 — PC가 덜 바쁠 때 다시 올린다) · ' + minutes + '분 안에 끝나지 않았다 · 끝까지 못 본 파일 ' +
        (count.돌던중 + count.안돌림) + '개(돌던 중 ' + count.돌던중 + ' · 안 돌림 ' + count.안돌림 + ')) — 아무것도 올리지 않았다.')) return {};
  return { incompletePC: files };
}

// 올리기는 시험 자리를 60분까지 기다리고 30분까지 돈다(12-19). Windows 예약 두 시간에서 복구할 5분을 남기고 남은 시간을 모두 준다.
function publishTimeout(seconds = process.uptime()) {
  return Math.max(60000, Math.floor((115 * 60 - seconds) * 1000));
}

function refresh(workspace, record, save, pending = []) {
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
  const node = (args, vars = process.env, timeout = 3600000) => execFileSync(process.execPath, args,
    { ...options, cwd: root, env: vars, timeout });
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
  record.parallel = parallelComparison(record, base);
  const [report, operatingReport] = initialScans(root, ops, old, node, record);
  step('preflight');
  const rows = exportRows(root, old.bin);
  record.fingerprint = verifyInputs(root, old, rows);
  const digest = sha256Hex(rows);
  record.files = report.scannedSourceFiles;
  record.index = digest;
  const operating = exportRows(ops, old.bin);
  verifyInputs(ops, pair(ops), operating, true);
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
    const candidateRows = exportRows(root, staged.bin);
    verifyInputs(root, staged, candidateRows);
    assert.equal(sha256Hex(candidateRows), digest);
    const reports = JSON.parse(node(['tools/lib/solio-index-refresh.cjs', '--verify-staged',
      ops, staged.hash, digest], env));
    assert.deepEqual(reports, [report, operatingReport]);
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
    const log = node(['tools/바로올리기.js', pins, seal, '-m',
      'Windows 솔리오 격리 검사 참조표와 실행 파일 지문 갱신', '--실행', '--json'],
      { ...process.env, SYNK_SOLIO_PC_ORDER: JSON.stringify(pending) }, publishTimeout());
    record.publishSummary = publishSummary(log);
    record.publishLog = log.slice(-1200);
    step('confirm');
    for (const file of [pins, seal]) {
      assert.equal(git(root, 'show', 'origin/master:' + file), after[file].trimEnd());
    }
    record.confirmWaits = confirmInstallation(log, before, after);
    assert.equal(pair(ops).hash, staged.hash);
    assert.equal(sha256Hex(exportRows(ops, staged.bin)), sha256Hex(operating));
    assert.deepEqual(scan(ops), operatingReport);
    return { state: 'updated', binary: staged.hash, applied: confirmApplied(ops, after) };
  } catch (error) {
    if (record.step === 'publish') {
      record.publishSummary = publishSummary(error.stdout);
      Object.assign(record, refusal(error));
    }
    record.failure = { step: record.step, message: error.message.slice(-1800),
      stderr: error.stderr?.toString().slice(-1200), stdout: error.stdout?.toString().slice(-1200) };
    throw error;
  } finally {
    try { recover(root, journal); }
    catch (error) { record.recoveryError = error.message.slice(-1800); throw error; }
  }
}

module.exports = { parallelComparison, pairResults, initialScans, confirmApplied, confirmInstallation, compareScans, extractionFingerprint, verifyInputs, stagedEnv, publishSummary, publishTimeout, stagedChecks, refusal, queueTimeout, refresh, coverage, readyToPublish, guard, pair, exportRows, scan, validateChange, installExclusive, recover };
