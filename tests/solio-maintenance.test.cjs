'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { sha256Hex } = require('../tools/lib/cortex-common.cjs');
const { assess, watch, storage, acquire, run } = require('../tools/solio-maintenance.cjs');
const { coverage, readyToPublish, validateChange, installExclusive, recover, pair, guard } = require('../tools/lib/solio-index-refresh.cjs');

function temp(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'solio-maint-test-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 4 }));
  return root;
}
function samples(n = 30, scanMs = 200, singleMs = 4) {
  return { node: 'test', inputs: 'a', startedAt: 'date',
    rows: Array.from({ length: 30 }, (_, i) => ({ cpuPercent: i < n ? 90 : 89.9, files: 20,
      scanMs, singleMs, scanPid: i + 1, writePid: i + 2, priority: 0 })) };
}
test('one miss fails, equal limits fail, and small high load groups never earn a pass', () => {
  assert.equal(assess(samples(9), {}).state, 'insufficient');
  assert.equal(assess(samples(10), {}).state, 'pass');
  const s = samples(1);
  s.rows[0].scanMs = 300;
  s.rows[0].singleMs = 5;
  const a = assess(s, {});
  assert.equal(a.groups.busy.state, 'insufficient');
  assert.equal(a.totals.scan.under, 29);
  assert.equal(a.totals.single.under, 29);
  assert.equal(a.state, 'miss');
  assert.throws(() => assess({ ...s, failed: {} }, {}));
  s.rows.pop();
  assert.throws(() => assess(s, {}));
});

test('compare load groups separately, including changed sources and mismatched priority', () => {
  const prev = assess(samples(15), {}).groups;
  const data = samples(15);
  data.rows[1].scanMs = 240;
  assert.equal(assess(data, prev).state, 'regression');
  assert.equal(assess(data, prev).regressions[0].metric, 'p95');
  data.inputs = 'b';
  assert.equal(assess(data, prev).state, 'changed-inputs');
  data.rows.forEach(row => { row.priority = 10; });
  assert.equal(assess(data, prev).state, 'pass');
  data.rows[0].priority = 0;
  assert.throws(() => assess(data, prev));
});

test('incomplete series and checkout drift retain observations without replacing the baseline', t => {
  const io = storage(temp(t));
  const ok = samples();
  const take = (count, checkpoint) => { ok.rows.forEach(checkpoint); return ok; };
  const stable = () => 'a';
  watch({}, () => {}, io, take, stable, stable);
  const before = io.read('baseline');
  const partial = {};
  const broken = (_, checkpoint) => {
    checkpoint(ok.rows[0]);
    return { rows: [ok.rows[0]], failed: { message: 'interrupt' }, notStarted: 28 };
  };
  assert.throws(() => watch(partial, () => io.save('raw', partial), io, broken, stable, stable), /interrupt/);
  assert.equal(io.read('raw').rows.length, 1);
  assert.equal(partial.notStarted, 28);
  let seq = 0;
  const changes = () => ++seq;
  const changed = {};
  ok.ok = true;
  assert.throws(() => watch(changed, () => {}, io, take, changes, stable), /checkout/);
  assert.equal(Object.hasOwn(changed, 'ok'), false);
  assert.throws(() => watch({}, () => {}, io, take, stable, changes), /checkout/);
  assert.deepEqual(io.read('baseline'), before);
  watch({}, () => {}, io, () => samples(0), stable, stable);
  assert.deepEqual(io.read('baseline').busy, before.busy);
});

test('only sealed CRLF and LF variants match, ignored generated copies are counted separately', () => {
  const rows = docs => JSON.stringify({ fingerprint: 'sealed', docs });
  const input = rows({ a: { digest: 'a', lf_digest: 'b' }, b: { digest: 'c', lf_variant: { digest: 'd' } } });
  const target = { a: { digest: 'b' }, b: { digest: 'd' } };
  assert.equal(coverage(input, rows(target)), 0);
  target['experiences/study-cost-check/generated/study-data.mjs'] = { digest: 'stale' };
  assert.equal(coverage(input, rows(target)), 1);
  assert.throws(() => coverage(input, rows({ ...target, extra: { digest: 'extra' } })));
  target.a.digest = 'different';
  assert.throws(() => coverage(input, rows(target)));
});

const pins = 'tools/cortex-native/pins.json', seal = 'tools/cortex-native/solio-index.sha256';
const json = v => JSON.stringify(v, null, 2) + '\n';
test('only the exact pair is eligible, foreign pin, stale digest and extra bytes block it', () => {
  const old = '0'.repeat(64), digest = '1'.repeat(64), next = { sha256: '2'.repeat(64), size: 11 };
  const config = { binaries: { 'win32-x64': { sha256: old, size: 5 }, 'linux-x64': null } };
  const before = { [seal]: old + '\n', [pins]: json(config) };
  config.binaries['win32-x64'] = next;
  const after = { [seal]: digest + '\n', [pins]: json(config) };
  validateChange(before, after, digest, next);
  assert.throws(() => validateChange(before, after, old, next));
  assert.throws(() => validateChange(before, { ...after, [seal]: digest + '\n\n' }, digest, next));
  config.binaries['linux-x64'] = next;
  assert.throws(() => validateChange(before, { ...after, [pins]: json(config) }, digest, next));
});

test('a new name can be installed twice but an existing different file is preserved', t => {
  const d = temp(t), src = path.join(d, 'src');
  fs.writeFileSync(src, 'new');
  const hash = sha256Hex(Buffer.from('new'));
  installExclusive(d, 'dest', src, hash);
  installExclusive(d, 'dest', src, hash);
  fs.writeFileSync(path.join(d, 'dest'), 'old');
  assert.throws(() => installExclusive(d, 'dest', src, hash));
  assert.equal(fs.readFileSync(path.join(d, 'dest'), 'utf8'), 'old');
  assert.throws(() => installExclusive(d, '../other', src, hash));
  assert.throws(() => pair(d, d));
});

test('recovery restores only the exact journaled output on the same base', t => {
  const d = temp(t);
  const git = (...args) => execFileSync('git', args, { cwd: d, windowsHide: true, encoding: 'utf8' }).trim();
  git('init', '-q', '-b', 'test');
  fs.mkdirSync(path.dirname(path.join(d, pins)), { recursive: true });
  for (const file of [pins, seal]) fs.writeFileSync(path.join(d, file), 'base');
  git('add', '--', pins, seal);
  git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgsign=false',
    'commit', '-q', '-m', 'fixture');
  assert.throws(() => guard(d), /codex\/solio-index-1219/);
  git('branch', '-m', 'codex/solio-index-1219');
  assert.throws(() => guard(d), { code: 'ERR_ASSERTION' });
  const journal = path.join(d, 'pending.json');
  const mark = { base: git('rev-parse', 'HEAD'), output: { [seal]: sha256Hex(Buffer.from('ours')) } };
  fs.writeFileSync(journal, json(mark));
  fs.writeFileSync(path.join(d, seal), 'ours');
  fs.writeFileSync(path.join(d, pins), 'someone else');
  assert.throws(() => recover(d, journal));
  assert.equal(fs.readFileSync(path.join(d, pins), 'utf8'), 'someone else');
  fs.writeFileSync(path.join(d, pins), 'base');
  recover(d, journal);
  assert.equal(fs.readFileSync(path.join(d, seal), 'utf8'), 'base');
  assert.ok(!fs.existsSync(journal));
});

test('a failed checkpoint preserves the last completed observation', () => {
  const { collect } = require('../tools/cortex-cold-times.cjs');
  const rows = samples().rows;
  let i = 0;
  const result = collect(30, () => rows[i++], () => {}, {}, () => {
    if (i === 3) throw Error('disk full');
  });
  assert.equal(result.completed, 3);
  assert.equal(result.rows[2], rows[2]);
  assert.equal(result.notStarted, 27);
  assert.equal(result.failed.step, 'checkpoint');
});

test('reject wrong sidecar and executable digests even with the right sizes', t => {
  const root = temp(t);
  fs.mkdirSync(path.join(root, 'tools', 'cortex-native'), { recursive: true });
  const hash = sha256Hex(Buffer.from('bytes'));
  const bin = path.join(root, require('../tools/lib/cortex-native-bridge.cjs').hashedBinaryName(hash, 'win32'));
  const refs = bin.replace(/\.exe$/, '.refs');
  fs.writeFileSync(bin, 'bytes');
  fs.writeFileSync(refs, 'bytes');
  fs.writeFileSync(path.join(root, seal), hash + '\n');
  fs.writeFileSync(path.join(root, pins), json({ schema: 'synk-cortex-native-pins/v1', protocolVersion: 1,
    binaries: { 'win32-x64': { sha256: hash, size: 5 } } }));
  assert.equal(pair(root, root, 'win32').hash, hash);
  fs.writeFileSync(refs, 'other');
  assert.throws(() => pair(root, root, 'win32'), { code: 'ERR_ASSERTION' });
  fs.writeFileSync(refs, 'bytes');
  fs.writeFileSync(bin, 'other');
  assert.throws(() => pair(root, root, 'win32'), /BINARY_HASH_MISMATCH/);
});

test('Linux binaries have no extension, but their sidecars must still be separate files', t => {
  const root = temp(t);
  fs.mkdirSync(path.join(root, 'tools', 'cortex-native'), { recursive: true });
  const hash = sha256Hex(Buffer.from('bytes'));
  const bin = path.join(root, require('../tools/lib/cortex-native-bridge.cjs').hashedBinaryName(hash, 'linux'));
  fs.writeFileSync(bin, 'bytes');
  fs.writeFileSync(path.join(root, seal), sha256Hex(Buffer.from('index')) + '\n');
  fs.writeFileSync(path.join(root, pins), json({ schema: 'synk-cortex-native-pins/v1', protocolVersion: 1,
    binaries: { 'linux-x64': { sha256: hash, size: 5 } } }));
  assert.throws(() => pair(root, root, 'linux'));
  fs.writeFileSync(bin + '.refs', 'index');
  assert.equal(pair(root, root, 'linux').refs, bin + '.refs');
  fs.writeFileSync(bin + '.refs', 'other');
  assert.throws(() => pair(root, root, 'linux'));
});

test('a moved base, changed remote sources, third path or substituted pin blocks publication', () => {
  const status = ' M ' + pins + '\n M ' + seal;
  const after = { [pins]: 'pin', [seal]: 'seal' };
  const check = (head, remote, files = status, actual = after) =>
    readyToPublish('base', head, remote, files, actual, after);
  check('base', '');
  assert.throws(() => check('new', ''));
  assert.throws(() => check('base', 'tools/a.js'), /master sources/);
  assert.throws(() => check('base', '', status + '\n?? extra'));
  assert.throws(() => check('base', '', status, { ...after, [pins]: 'other' }));
});

test('overlap times out visibly and the lock is reusable after exit', async t => {
  const root = temp(t);
  const name = process.platform === 'win32' ? '\\\\.\\pipe\\solio-test-' + process.pid : path.join(root, 's');
  const first = await acquire(name, 0);
  try {
    await assert.rejects(acquire(name, 0), { code: 'EADDRINUSE' });
    const failed = Object.assign(Error('busy'), { stdout: Buffer.from('diagnostic') });
    assert.equal(run('watch', null, root, failed, 10), 2);
    const status = storage(root).read('watch-status');
    assert.equal(status.step, 'lock');
    assert.equal(status.ok, false);
    assert.equal(status.stdout, 'diagnostic');
  } finally { await new Promise(resolve => first.close(resolve)); }
  const next = await acquire(name, 0);
  await new Promise(resolve => next.close(resolve));
});


const { scheduled, retryDelays } = require('../tools/solio-maintenance.cjs');
const { queueTimeout } = require('../tools/lib/solio-index-refresh.cjs');
const { checkedReport } = require('../tools/lib/solio-check.cjs');

test('only the operating checkout can directly scan, with both pins and a mandatory native engine', t => {
  const d = temp(t);
  fs.mkdirSync(path.join(d, 'tools/lib'), { recursive: true });
  fs.mkdirSync(path.join(d, 'tools/cortex-native'));
  for (const name of ['solio-check', 'cortex-common', 'cortex-native-bridge', 'solio-index-refresh']) {
    const file = 'tools/lib/' + name + '.cjs';
    fs.copyFileSync(path.resolve(__dirname, '..', file), path.join(d, file));
  }
  const bridge = require(path.join(d, 'tools/lib/cortex-native-bridge.cjs'));
  const { scan } = require(path.join(d, 'tools/lib/solio-index-refresh.cjs'));
  const binEnv = process.platform === 'win32' ? 'LOCALAPPDATA' : 'SYNK_CORTEX_BIN_DIR';
  const prior = process.env[binEnv];
  t.after(() => { if (prior === undefined) delete process.env[binEnv]; else process.env[binEnv] = prior; });
  process.env[binEnv] = d;
  const binDir = bridge.defaultNativeBinDir();
  fs.mkdirSync(binDir, { recursive: true });
  const hash = sha256Hex(Buffer.from('bytes'));
  const bin = path.join(binDir, bridge.hashedBinaryName(hash));
  const refs = bin.replace(/\.exe$/, '') + '.refs';
  fs.writeFileSync(bin, 'bytes');
  fs.writeFileSync(refs, 'bytes');
  fs.writeFileSync(path.join(d, seal), hash + '\n');
  fs.writeFileSync(path.join(d, pins), json({ schema: 'synk-cortex-native-pins/v1', protocolVersion: 1,
    binaries: { [process.platform + '-x64']: { sha256: hash, size: 5 } } }));
  const calls = [];
  t.mock.method(bridge, 'runNativeCommandSync', options => {
    calls.push(options);
    return { ok: true, exitCode: 0, meta: { engine: 'rust' }, result: {
      ok: true, code: 0, scannedSourceFiles: 7, violations: [] } };
  });
  assert.equal(scan(d).scannedSourceFiles, 7);
  assert.equal(scan(d).scannedSourceFiles, 7);
  for (const opts of calls) {
    assert.equal(opts.env.SYNK_CORTEX_NATIVE, 'require');
    assert.equal(opts.jsFallback, undefined);
    assert.deepEqual(opts.payload, { repoRoot: d, bundlePaths: [], skipSource: false });
    assert.equal(opts.cmd, 'solio-isolation');
  }
  // The test checkout deliberately has no CLI. These paths must require one.
  assert.throws(() => scan(d, { ...process.env }));
  assert.throws(() => scan(d, process.env, path.join(d, 'tools')));
  fs.writeFileSync(refs, 'other');
  assert.throws(() => scan(d));
  assert.equal(calls.length, 2);
});

test('the common scanner rejects malformed frames, empty scans and inconsistent violations', () => {
  const valid = { ok: true, exitCode: 0, result: { ok: true, code: 0, scannedSourceFiles: 1, violations: [] } };
  assert.equal(checkedReport(valid).ok, true);
  for (const change of [{ ok: false }, { code: 2 }, { scannedSourceFiles: 0 },
      { scannedSourceFiles: 1.1 }, { violations: [{}] }, { violations: null }]) {
    assert.throws(() => checkedReport({ ...valid, result: { ...valid.result, ...change } }));
  }
  assert.throws(() => checkedReport({ ...valid, exitCode: 2 }));
  assert.equal(checkedReport({ ...valid, result: { ...valid.result, scannedSourceFiles: 0 } }, true).ok, true);
});

const refusal = '[멈춤] 관련 시험이 깨졌다(?/2122 · 관련 시험 준비 실패 (관련 시험 자리 대기 한도 초과. 시험을 시작하지 않았다.)) — 아무것도 올리지 않았다.';
test('only the explicit test-slot refusal may restart publication', () => {
  assert.equal(queueTimeout({ status: 1, stdout: Buffer.from(refusal + '\r\nlogs') }), true);
  for (const err of [{ status: null }, { status: 2 }, { signal: 'SIGTERM' }, { code: 'ETIMEDOUT' },
      { stdout: 'published\n' + refusal }, { stdout: refusal.replace('?/2122', '1/2122') },
      { stdout: refusal.replace('아무것도 올리지 않았다.', '') }, { stdout: 'tests failed' }]) {
    assert.equal(queueTimeout({ status: 1, stdout: refusal, ...err }), false);
  }
  const output = { job: 'refresh', state: 'error', step: 'publish', queueTimeout: true };
  assert.deepEqual(retryDelays(output), [5]);
  for (const change of [{ recoveryError: 'edited' }, { retryOf: 'older' }, { step: 'confirm' },
      { step: 'lock' }, { queueTimeout: false }, { state: 'updated' }]) {
    assert.deepEqual(retryDelays({ ...output, ...change }), []);
  }
});

const blocked = { id: 'first', job: 'watch', state: 'error', revision: 'old', inputs: 'old',
  ...require('../tools/cortex-cold-times.cjs').collect(30, progress => {
    progress.step = 'solio-isolation';
    progress[progress.step] = { status: 2 };
    throw Error('transitive_hard_forbidden');
  }, () => {}) };
async function replay(t, initial, changes = {}) {
  const io = storage(temp(t)), waits = [], runs = [];
  let held = false, seconds = 0, probes = 0, decisions = 0;
  const save = io.save;
  io.save = (id, value) => {
    if (id.endsWith('-recheck') && value.checks.at(-1)?.state === 'retry') {
      assert.equal(++decisions, 1, 'must not overwrite the retry result');
    }
    save(id, value);
  };
  const lock = async ms => {
    assert.equal(held, false);
    if (!ms && changes.busy) throw Error('busy');
    held = true;
    return { close() { held = false; } };
  };
  function attempt(err, elapsed, retryOf, completed) {
    assert.equal(err, null);
    assert.ok(held);
    runs.push(retryOf || 'first');
    const row = retryOf ? { id: 'second', retryOf, state: 'miss' } : initial;
    io.save(row.id, row);
    io.save(initial.job, { id: row.id });
    completed?.(row);
    return retryOf ? 1 : 2;
  }
  const probe = { head: () => 'new', hash: () => 'new',
    scan() { probes++; assert.ok(held); }, ...changes.probe };
  const code = await scheduled(initial.job, io, lock, attempt, probe, {
    clock: () => seconds * 1000,
    async sleep(ms) {
      assert.equal(held, false);
      waits.push(ms / 60000);
      seconds += changes.slow ? 3600 : ms / 1000;
      if (changes.newer) io.save(initial.job, { id: 'manual' });
    },
  });
  assert.equal(held, false);
  assert.deepEqual(io.read(initial.id), JSON.parse(JSON.stringify(initial)));
  return { code, waits, runs, probes, checks: io.read(initial.id + '-recheck')?.checks };
}
test('recheck waits outside the lock, starts over after recovery, and keeps the new exit status', async t => {
  let head = 0;
  const result = await replay(t, blocked, { probe: {
    head: () => ++head === 1 ? 'old' : 'new', hash: () => 'old' } });
  assert.deepEqual(result.waits, [2, 5]);
  assert.deepEqual(result.checks.map(r => r.state), ['not-ready', 'retry']);
  assert.equal(result.probes, 1);
  assert.equal(result.code, 1);
  assert.equal(result.runs.length, 2);
  const pub = await replay(t, { id: 'pub', job: 'refresh', state: 'error', step: 'publish', queueTimeout: true });
  assert.deepEqual(pub.waits, [5]);
  assert.deepEqual(pub.runs, ['first', 'pub']);
  assert.equal(pub.probes, 0);
});
test('unchanged, still failing, moving, overlapping, superseded and expired checks stop safely', async t => {
  let i = 0;
  for (const scenario of [{ probe: { head: () => 'old', hash: () => 'old' } },
      { probe: { scan() { throw Error('still forbidden'); } } }, { probe: { hash: () => ++i } },
      { newer: true }, { busy: true }, { slow: true }]) {
    const r = await replay(t, blocked, scenario);
    assert.equal(r.code, 2);
    assert.equal(r.runs.length, 1);
    assert.ok(r.checks.length >= 1 && r.checks.length <= 2);
  }
});
test('no retry on WAL, timeout, lock error, checkpoint error, a later failure, or a performance miss', () => {
  for (const change of [{ failed: { step: 'wal-commit' } }, { failed: { step: 'checkpoint' } },
      { failed: { step: 'solio-isolation', 'solio-isolation': { status: null } } },
      { failed: null }, { state: 'miss' }, { retryOf: 'previous' }]) {
    assert.deepEqual(retryDelays({ ...blocked, ...change }), []);
  }
});
