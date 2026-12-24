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

test('Windows 두 사본 검사만 가용 CPU를 나누고 기존 Rayon 설정은 유지한다', () => {
  const { stagedEnv } = require('../tools/lib/solio-index-refresh.cjs');
  const env = Object.freeze({ SYNK_CORTEX_NATIVE: 'off', EXAMPLE: 'retained' });
  const required = { ...env, SYNK_CORTEX_NATIVE: 'require' };
  assert.deepEqual(stagedEnv(env, 'win32', 24), { ...required, RAYON_NUM_THREADS: '12' });
  assert.equal(stagedEnv(env, 'win32', 25).RAYON_NUM_THREADS, '12');
  assert.deepEqual(stagedEnv(env, 'linux', 24), required);
  assert.deepEqual(stagedEnv(env, 'win32', 16), required);
  for (const key of ['RAYON_NUM_THREADS', 'rayon_num_threads', 'RAYON_RS_NUM_CPUS']) {
    assert.deepEqual(stagedEnv({ ...env, [key]: '4' }, 'win32', 24), { ...required, [key]: '4' });
  }
});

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
const { queueTimeout, publishTimeout } = require('../tools/lib/solio-index-refresh.cjs');
const { checkedReport } = require('../tools/lib/solio-check.cjs');

test('only the operating checkout can directly scan, with both pins and a mandatory native engine', async t => {
  const d = temp(t);
  fs.mkdirSync(path.join(d, 'tools/lib'), { recursive: true });
  fs.mkdirSync(path.join(d, 'tools/cortex-native'));
  for (const name of ['solio-check', 'cortex-common', 'cortex-native-bridge', 'solio-index-refresh']) {
    const file = 'tools/lib/' + name + '.cjs';
    fs.copyFileSync(path.resolve(__dirname, '..', file), path.join(d, file));
  }
  const bridge = require(path.join(d, 'tools/lib/cortex-native-bridge.cjs'));
  const { scan, stagedChecks } = require(path.join(d, 'tools/lib/solio-index-refresh.cjs'));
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

  fs.writeFileSync(refs, 'bytes');
  const target = path.join(d, 'tools');
  let settle, late = false, tamper = false, fail = false, drained = false;
  t.mock.method(bridge, 'runNativeCommand', async options => {
    calls.push(options);
    const first = options.workspaceRoot === d;
    if (tamper && first) fs.writeFileSync(refs, 'other');
    if (fail && first) throw Error('first failed');
    if (!tamper && !fail && first) await new Promise(resolve => { settle = resolve; });
    if (!first) {
      settle?.();
      await new Promise(resolve => setImmediate(resolve));
      if (late) fs.writeFileSync(refs, 'other');
      drained = true;
    }
    return { ok: true, exitCode: 0, meta: { engine: 'rust' }, result: {
      ok: true, code: 0, scannedSourceFiles: 7, violations: [], repoRoot: options.workspaceRoot } };
  });
  await assert.rejects(stagedChecks(target, 'wrong', hash));
  await assert.rejects(stagedChecks(target, hash, 'wrong'));
  const pair = await stagedChecks(target, hash, hash);
  assert.deepEqual(pair.map(x => x.repoRoot), [d, target]);
  assert.deepEqual(calls.slice(2).map(x => x.payload.repoRoot), [d, target]);
  assert.ok(calls.every(x => !x.jsFallback && x.env.SYNK_CORTEX_NATIVE === 'require'));
  tamper = true;
  await assert.rejects(stagedChecks(target, hash, hash));
  assert.equal(calls.length, 5);
  tamper = false;
  fs.writeFileSync(refs, 'bytes');
  late = true;
  await assert.rejects(stagedChecks(target, hash, hash));
  assert.equal(calls.length, 7);
  late = false;
  fs.writeFileSync(refs, 'bytes');
  fail = true;
  drained = false;
  await assert.rejects(stagedChecks(target, hash, hash), /first failed/);
  assert.ok(drained);

  // Use the on-disk test pin and real synchronous frame checks. The bridge's
  // own default spawnSync was captured earlier, so this also checks the hook.
  bridge.runNativeCommandSync.mock.restore();
  const cp = require('node:child_process');
  const invoke = t.mock.method(cp, 'spawnSync', (file, args, opts) => {
    assert.equal(file, bin);
    assert.equal(args[0], 'solio-isolation');
    const request = JSON.parse(opts.input);
    return { status: 0, stdout: Buffer.from(JSON.stringify({
      requestId: request.requestId, ok: true, exitCode: 0, error: null,
      meta: { engine: 'rust', protocolVersion: 1, elapsedMs: 1 },
      result: { ok: true, code: 0, scannedSourceFiles: 1, violations: [] },
    })) };
  });
  const timed = require(path.join(d, 'tools/lib/solio-check.cjs')).check(
    { repoRoot: d, bundlePaths: [], skipSource: false },
    { ...process.env, SYNK_CORTEX_NATIVE: 'require', SYNK_SOLIO_COLD_TIMES: '1' });
  assert.equal(invoke.mock.callCount(), 1);
  assert.ok(timed.meta.timing.childMs >= 0 && timed.meta.timing.setupMs >= 0);
  invoke.mock.restore();


  // Test the actual bridge, including both process streams. Only the executable
  // used for the dummy bytes in this isolated checkout is substituted.
  const refresh = path.join(d, 'tools/lib/solio-index-refresh.cjs');
  const body = fs.readFileSync(refresh, 'utf8');
  assert.match(body, /const limit = 64 \* 1024 \* 1024;/);
  fs.writeFileSync(refresh, body.replace('const limit = 64 * 1024 * 1024;', 'const limit = 1024;'));
  const echo = `
    const frame = JSON.parse(require('node:fs').readFileSync(0, 'utf8'));
    const p = frame.payload;
    if (process.env.SYNK_CORTEX_NATIVE !== 'require' || p.skipSource || p.bundlePaths.length) process.exit(8);
    if (process.env.SOLIO_TEST_LONG !== '0') {
      process.stdout.write(' '.repeat(2048));
      setTimeout(() => process.exit(9), 120000);
    } else {
      process.stdout.write(JSON.stringify({ requestId: frame.requestId, ok: true, exitCode: 0, error: null,
        meta: { engine: 'rust', elapsedMs: 1, protocolVersion: 1 }, result: {
          ok: true, code: 0, violations: [], scannedSourceFiles: 7, repoRoot: p.repoRoot } }));
    }`;
  fs.appendFileSync(path.join(d, 'tools/lib/cortex-native-bridge.cjs'), `
    const testCp = require('node:child_process');
    testCp.spawn = (file, args, opts) => {
      if (file !== ${JSON.stringify(bin)} || args[0] !== 'solio-isolation') throw Error('bad spawn');
      const child = spawn(process.execPath, ['-e', ${JSON.stringify(echo)}], opts);
      if (process.env.SOLIO_TEST_LONG === 'hold-close') {
        const once = child.once;
        child.once = function(event, listener) {
          if (event !== 'close') return once.call(this, event, listener);
          this.once = once;
          return this; // withhold only the staged CLI's close notification
        };
      }
      return child;
    };`);
  const verify = (pin, long = '0') => execFileSync(process.execPath, ['tools/lib/solio-index-refresh.cjs',
    '--verify-staged', target, pin, hash], { cwd: d, windowsHide: true, stdio: 'pipe', encoding: 'utf8',
      timeout: 30000, env: { ...process.env, SOLIO_TEST_LONG: long } });
  const reports = JSON.parse(verify(hash));
  assert.deepEqual(reports.map(x => x.repoRoot), [d, target]);
  assert.ok(reports.every(x => x.ok && !x.meta));
  assert.throws(() => verify('wrong'));
  assert.throws(() => verify(hash, '1'), /CORTEX_NATIVE_RESPONSE_TOO_LARGE/);
  assert.throws(() => verify(hash, 'hold-close'), /CORTEX_NATIVE_CLOSE_TIMEOUT/);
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
test('test-slot refusal is distinct from an interrupted test', () => {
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
test('publish timeout reserves five minutes for recovery and allows at least one minute', () => {
  for (const [elapsed, remaining] of [[0, 115], [11, 104], [65, 50], [121, 1]]) {
    assert.equal(publishTimeout(elapsed * 60), remaining * 60000);
  }
});
test('the publish command is the one call that receives the remaining schedule time', () => {
  const source = fs.readFileSync(require.resolve('../tools/lib/solio-index-refresh.cjs'), 'utf8').replace(/\r\n/g, '\n');
  const helper = source.slice(source.indexOf('const node = ('), source.indexOf('const publish = ('));
  assert.match(helper, /^const node = \(args, vars = process\.env, timeout = \d+\) => execFileSync\([^;]*\btimeout \}\);\s*$/);
  const calls = source.split("node(['tools/바로올리기.js', pins, seal,");
  assert.equal(calls.length, 2);
  assert.match(calls[1].slice(0, calls[1].indexOf(';') + 1),
    /SYNK_SOLIO_PC_ORDER: JSON\.stringify\(pending\) \}, publishTimeout\(\)\);$/);
});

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
    if (!retryOf) seconds += (changes.firstMinutes ?? 0) * 60;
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

test('commits that land while the follow command runs are followed again before anything is read', t => {
  const { followMaster } = require('../tools/lib/solio-index-refresh.cjs');
  const root = temp(t), marks = path.join(root, 'marks');
  const commit = (file, i, branch = 'master', from = '') => `commit refs/heads/${branch}\nmark :${i}\n` +
    `committer Fixture <fixture@example.invalid> ${1700000000 + i} +0000\ndata 7\nfixture\n${from}M 100644 inline ${file}\ndata 1\n${i}\n`;
  const files = ['tools/a.js', 'docs/note.md', 'tools/a.js', 'tools/b.js', 'tools/a.js'];
  execFileSync('git', ['init', '-q', '-b', 'master', root], { windowsHide: true });
  execFileSync('git', ['fast-import', '--quiet', '--export-marks=' + marks], { cwd: root, windowsHide: true,
    input: files.map((file, i) => commit(file, i + 1)).join('') + commit('docs/local.md', 6, 'local', 'from :1\n') });
  const id = Object.fromEntries(fs.readFileSync(marks, 'utf8').trim().split('\n').map(line => line.slice(1).split(' ')));
  const point = (ref, i) => {
    const file = path.join(root, '.git/refs', ref);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, id[i] + '\n');
  };
  // Every follow reaches the master of its start. The next commit has landed by the time it ends.
  const run = (...masters) => {
    const record = {};
    let follows = 0;
    const follow = () => { point('heads/master', masters[follows]); point('remotes/origin/master', masters[++follows] ?? masters.at(-1)); };
    try { return [followMaster(root, record, follow), follows, record.revision]; }
    catch (error) { return [error.message, follows, record.revision]; }
  };
  assert.deepEqual(run(1, 2), [id[1], 1, id[1]], 'documents do not need another follow');
  assert.deepEqual(run(2, 3, 4), [id[4], 3, id[4]]);
  assert.deepEqual(run(2, 3, 4, 5), ['master sources advanced during follow', 3, id[4]], 'the run may still begin again from this base');
  assert.match(run(6, 5)[0], /merge-base/, 'a commit that is not on master is a real failure');
});

test('code that lands on master before the publish command allows one fresh run, and nothing else does', async t => {
  const lib = require('../tools/lib/solio-index-refresh.cjs');
  const remote = temp(t), work = path.join(temp(t), 'work'), health = temp(t);
  const git = (cwd, ...args) => execFileSync('git', args, { cwd, windowsHide: true, encoding: 'utf8' }).trim();
  const commit = (file, text) => {
    fs.mkdirSync(path.dirname(path.join(remote, file)), { recursive: true });
    fs.writeFileSync(path.join(remote, file), text);
    git(remote, 'add', '--', file);
    git(remote, '-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgsign=false',
      'commit', '-q', '-m', 'fixture');
    return git(remote, 'rev-parse', 'HEAD');
  };
  git(remote, 'init', '-q', '-b', 'master');
  const revision = commit('tools/a.js', 'one');
  git(remote, 'clone', '-q', remote, work);
  assert.equal(lib.sourceMoved(work, { revision }), false);
  commit('docs/note.md', 'documents are not in the checked tables');
  assert.equal(lib.sourceMoved(work, { revision }), false);

  const io = storage(health);
  let base = revision;
  t.mock.method(lib, 'refresh', (workspace, record) => {
    record.step = 'verify';
    record.revision = base;
    throw Error('operating rows differ');
  });
  const failed = () => {
    assert.equal(run('refresh', work, health, null, 0), 2);
    const record = io.read(io.read('refresh').id);
    assert.equal(record.error, 'operating rows differ');
    return record;
  };
  assert.deepEqual(retryDelays(failed()), [], 'a mismatch on an unchanged master is a real failure');
  commit('tools/a.js', 'two');
  const moved = failed();
  assert.deepEqual(retryDelays(moved), [1]);
  for (const change of [{ publishStarted: true }, { recoveryError: 'conflict' }, { retryOf: 'past' }, { job: 'watch' }]) {
    assert.deepEqual(retryDelays({ ...moved, ...change }), []);
  }
  assert.equal(lib.sourceMoved(work, { revision, publishStarted: true }), false);
  const result = await replay(t, moved);
  assert.deepEqual(result.waits, [1]);
  assert.deepEqual(result.runs, ['first', moved.id]);
  for (base of [undefined, '0'.repeat(40)]) {
    assert.deepEqual(retryDelays(failed()), [], 'an unknown base leaves only the original failure');
  }
  const source = fs.readFileSync(require.resolve('../tools/lib/solio-index-refresh.cjs'), 'utf8').replace(/\r\n/g, '\n');
  assert.match(source.split("node(['tools/바로올리기.js', pins, seal,")[0], /\n    record\.publishStarted = true;\n    const log = $/);
});

test('automatic refresh changes only the order of selected PC files', () => {
  const { order } = require('../tools/lib/solio-pc-order.cjs');
  const plan = { 차례: ['a', 'b', 'c', 'd'], 꼭: new Set(['a', 'b', 'c']) };
  const times = { a: 5, b: 30, c: 7, d: 90 };
  assert.deepEqual(order(plan, times, '[]'), ['b', 'c', 'a', 'd']);
  assert.deepEqual(order(plan, times, '["a","a","unknown","d"]'), ['a', 'b', 'c', 'd']);
  assert.deepEqual(order(plan, times, 'bad'), ['a', 'b', 'c', 'd']);
  assert.deepEqual(plan.차례, ['a', 'b', 'c', 'd']);
});

test('only a clean deadline with explicit refusal and complete rollback allows a fresh run', async t => {
  const { refusal: classify } = require('../tools/lib/solio-index-refresh.cjs');
  const files = ['tests/a.mjs', 'tests/b.mjs'];
  const reason = '관련 시험이 깨졌다(0개 깨짐 · 끝까지 못 봄 · 이 PC에서만 볼 수 있는 파일 2개를 끝까지 못 봤다(서버도 CI도 못 보는 파일이다 — PC가 덜 바쁠 때 다시 올린다) · 15분 안에 끝나지 않았다 · 끝까지 못 본 파일 2개(돌던 중 2 · 안 돌림 0)) — 아무것도 올리지 않았다.';
  const classifyRun = (changes, outer, err) => classify({ status: 1, stdout: JSON.stringify({
    결과: '멈춤', 이유: reason, 관련시험: { 결과: { 통과함: false, 시간넘김: true, 면제없음: true, 한도종료: true,
      실패수: 0, 취소: 0, 실패: [], 못봄: { 돌던중: 2, 안돌림: 0 }, 미완료PC: files,
      일꾼: { 결과: '통과', 이PC: { 결과: '시간 넘김' } }, ...changes } }, ...outer }), ...err });
  assert.deepEqual(classifyRun(), { incompletePC: files });
  for (const minutes of ['5', '30', '120']) {
    assert.deepEqual(classifyRun({}, { 이유: reason.replace('15분', minutes + '분') }), { incompletePC: files });
  }
  for (const text of ['분', '1234분', '30초', '30분쯤']) {
    assert.deepEqual(classifyRun({}, { 이유: reason.replace('15분', text) }), {});
  }
  assert.deepEqual(classifyRun({}, { 이유: reason.replace('끝나지 않았다', '끝나지 못했다') }), {});
  // The list contains only mandatory files. The runner counts all files,
  // including optional checks that had no slot at the deadline.
  const mixed = reason.replace('못 본 파일 2개(돌던 중 2 · 안 돌림 0)', '못 본 파일 4개(돌던 중 3 · 안 돌림 1)');
  assert.deepEqual(classifyRun({ 못봄: { 돌던중: 3, 안돌림: 1 } }, { 이유: mixed }), { incompletePC: files });
  const { publishSummary } = require('../tools/lib/solio-index-refresh.cjs');
  const log = JSON.stringify({ 결과: '멈춤', 이유: mixed, 관련시험: { 결과: {
    시험: 200, 실패수: 0, 끝난시험: Array(200).fill('tests/long-item.js') } } });
  assert.ok(!log.slice(-2400).includes(mixed));
  assert.equal(publishSummary(log).reason, mixed);
  assert.equal(publishSummary(log).total, 200);
  assert.equal(publishSummary('invalid'), null);
  assert.deepEqual(classifyRun({}, { 이유: refusal.slice(5) }), { queueTimeout: true });
  for (const c of [{ 실패수: 1 }, { 취소: 1 }, { 실패: [{}] }, { TAP오류: 'tail' }, { 한도종료: false },
      { 못봄: { 돌던중: 1, 안돌림: 1 } }, { 미완료PC: [] }, { 미완료PC: ['a','a'] },
      { 면제없음: false }, { 일꾼: { 결과: '깨짐' } }, { 시간넘김: false }]) assert.deepEqual(classifyRun(c), {});
  for (const c of [{ status: 0 }, { code: 'ETIMEDOUT' }, { stdout: '{' }, { signal: 'SIGTERM' }])
    assert.deepEqual(classifyRun({}, {}, c), {});
  assert.deepEqual(classifyRun({}, { 결과: '올림' }), {});
  assert.deepEqual(classifyRun({}, { 이유: 'unknown' }), {});
  const first = { id: 'limited', job: 'refresh', step: 'publish', state: 'error', ...classifyRun() };
  for (const c of [{ retryOf: 'past' }, { recoveryError: 'conflict' }, { step: 'confirm' }])
    assert.deepEqual(retryDelays({ ...first, ...c }), []);
  for (const firstMinutes of [57, 58]) {
    const result = await replay(t, first, { firstMinutes });
    assert.deepEqual(result.waits, [1]);
    assert.deepEqual(result.runs, ['first', 'limited']);
  }
  const late = await replay(t, first, { firstMinutes: 59 });
  assert.deepEqual(late.waits, []);
  assert.deepEqual(late.runs, ['first']);
});

// Exercise the actual server/PC split, ledger parsing and option wiring. Only
// the two workers are simulated so the test need not wait thirty minutes.
test('a clean runner deadline identifies exactly the unfinished PC files', t => {
  const root = temp(t);
  const names = ['tests/hermes-synk-validation-data.test.cjs', 'tests/synk-id-provision-guard.test.cjs',
    'tests/operations-home-automation-browser.test.cjs'];
  fs.mkdirSync(path.join(root, 'tests'));
  fs.writeFileSync(path.join(root, 'tests/remote.test.js'), "require('node:test')('done', () => {});");
  const keys = ['SYNK_SOLIO_PC_ORDER', 'SYNK_희소읽기'];
  const old = keys.map(k => process.env[k]);
  const tool = require.resolve('../tools/관련시험.js');
  const original = require.cache[tool];
  t.after(() => {
    keys.forEach((k,i) => { if (old[i] == null) delete process.env[k]; else process.env[k] = old[i]; });
    if (original) require.cache[tool] = original;
    else delete require.cache[tool];
  });
  process.env.SYNK_SOLIO_PC_ORDER = JSON.stringify([names[2]]);
  process.env.SYNK_희소읽기 = '끔';
  const tap = 'TAP version 13\nok 1 - done\n1..1\n# tests 1\n# suites 0\n# pass 1\n# fail 0\n# cancelled 0\n# skipped 0\n# todo 0\n# duration_ms 3\n';
  const ledger = rows => rows.map(x => JSON.stringify(x)).join('\n') + '\n';
  const worker = { 실행: () => ({ 몰이: { status: 0 }, 환경: [], 초: 1, taps: { 0: tap },
    장부글: ledger([{ 몰이판: 1, 수: 1 }, { 번호: 0, 시작: true }, { 번호: 0, 종료: 0 }, { 끝: true }]) }) };
  const cp = require('node:child_process'), spawn = cp.spawnSync;
  let status = 0;
  t.mock.method(cp, 'spawnSync', (exe, args, opts) => {
    if (!String(args[0]).endsWith('관련시험몰이.cjs')) return spawn(exe, args, opts);
    const job = JSON.parse(fs.readFileSync(args[1], 'utf8'));
    assert.deepEqual(job.시험, [names[2], names[0], names[1]]);
    assert.equal(opts.env.SYNK_SOLIO_PC_ORDER, undefined);
    fs.writeFileSync(path.join(job.폴더, '0.tap'), tap);
    fs.writeFileSync(path.join(job.폴더, '장부.jsonl'), ledger([{ 몰이판: 1, 수: 3 },
      { 번호: 0, 시작: true }, { 번호: 1, 시작: true }, { 번호: 2, 시작: true },
      { 번호: 0, 종료: 0 }, { 끊김: true }, { 끝: true }]));
    return { status };
  });
  delete require.cache[tool];
  const related = require(tool);
  const runSplit = () => related.돌리기({ root, 시험: ['tests/remote.test.js', ...names], 자리: false, 일꾼: worker });
  const pc = runSplit();
  const reason = '관련 시험이 깨졌다(0개 깨짐 · 끝까지 못 봄 · ' + pc.이유 + ') — 아무것도 올리지 않았다.';
  const stdout = JSON.stringify({ 결과: '멈춤', 이유: reason, 관련시험: { 결과: pc } });
  const classify = require('../tools/lib/solio-index-refresh.cjs').refusal;
  assert.deepEqual(classify({ status: 1, stdout }), { incompletePC: names.slice(0, 2) }, stdout);
  status = 2;
  assert.equal(runSplit().미완료PC, undefined);
});

test('완료 후 판이 바뀌면 원본과 비교 기준을 보존하고 한 번만 다시 측정한다', async t => {
  const dir = temp(t), io = storage(dir);
  const base = { busy: { marker: 'previous' } };
  io.save('baseline', base);
  const take = (_, save) => {
    const data = samples();
    delete data.inputs;
    data.rows.forEach(save);
    return data;
  };
  let rev = 0, summary;
  const runWatch = (record, save, store) =>
    watch(record, save, store, take, () => ++rev === 1 ? 'old' : 'new', () => 'a');
  assert.equal(run('watch', null, dir, null, 0, undefined, result => { summary = result; }, undefined, runWatch), 2);
  assert.match(summary.error, /checkout/);
  assert.deepEqual(summary.drift, { endRevision: 'new', endInputs: 'a' });
  assert.equal(summary.completed, 30);
  assert.equal(summary.requested, 30);
  assert.equal(io.read(summary.id).rows.length, 30);
  assert.deepEqual(io.read('watch-status'), summary);
  assert.deepEqual(io.read('baseline'), base);
  const result = await replay(t, summary);
  assert.deepEqual(result.waits, [1]);
  assert.deepEqual(result.runs, ['first', summary.id]);
  assert.equal(result.probes, 1);
  assert.equal(result.code, 1);
  assert.deepEqual(retryDelays({ ...summary, drift: { endRevision: 'old', endInputs: 'b' } }), [1]);
  for (const fix of [{ failed: { step: 'wal-commit' } }, { failed: { step: 'checkpoint' } },
      { state: 'miss' }, { retryOf: 'prior' }, { completed: 29 }, { requested: 29 },
      { recoveryError: 'fail' }, { drift: { endRevision: 'old', endInputs: 'a' } }]) {
    assert.deepEqual(retryDelays({ ...summary, ...fix }), []);
  }
  let n = 0;
  for (const changes of [{ newer: true }, { busy: true }, { slow: true }, { firstMinutes: 9 },
      { probe: { scan() { throw Error('still broken'); } } },
      { probe: { head: () => ++n } }, { probe: { head: () => 'old', hash: () => 'a' } }]) {
    const skipped = await replay(t, summary, changes);
    assert.deepEqual(skipped.runs, ['first']);
    assert.equal(skipped.code, 2);
  }
});

test('단계 통계는 빠진 값을 보간하거나 단건 기준을 대체하지 않는다', () => {
  const data = samples(30, 302, 7);
  for (const row of data.rows) {
    row.scanTiming = { readyMs: 30, setupMs: 10, childMs: 200 };
    row.scanEngineMs = 175;
    row.singleTiming = { setupMs: 1, childMs: 5, engineMs: 3, completionMs: 1, nodeCpuMs: 0 };
  }
  const result = assess(data, {});
  assert.equal(result.state, 'miss');
  assert.equal(result.groups.busy.phases.scanOuterMs.median, 62);
  assert.equal(result.groups.busy.phases.scanChildExtraMs.p95, 25);
  assert.equal(result.groups.busy.phases.singleChildExtraMs.max, 2);
  assert.equal(result.groups.busy.phases.singleNodeCpuMs.max, 0);
  delete data.rows[2].singleTiming;
  data.rows[1].scanEngineMs = 222;
  const phases = assess(data, {}).groups.busy.phases;
  assert.equal(phases.singleEngineMs, undefined);
  assert.equal(phases.scanChildExtraMs, undefined);
  assert.equal(phases.scanReadyMs.max, 30);
});

test('실행 파일, 참조 색인과 원문 변경을 따로 기록하고 느려진 수치를 보존한다', () => {
  const data = { ...samples(15), binary: 'one', index: 'two' };
  const prev = assess(data, {}).groups;
  for (const key of ['inputs', 'binary', 'index']) {
    const changed = { ...data, [key]: 'new' };
    assert.deepEqual(assess(changed, prev).groups.busy.changes, [key]);
    const result = assess({ ...changed, rows: samples(15, 310).rows }, prev);
    assert.equal(result.state, 'changed-inputs');
    assert.deepEqual(result.regressions[0].changes, [key]);
    assert.equal(result.totals.scan.under, 0);
  }
  assert.deepEqual(assess(data, assess(samples(15), {}).groups).groups.busy.changes, ['binary', 'index']);
});

function supplemented(t, { busy = 9, extraBusy = 1, problem, record = {}, ms = 0 } = {}) {
  const io = storage(temp(t)), calls = [];
  const prior = { normal: { marker: 'old' } };
  io.save('baseline', prior);
  function take(n, save) {
    calls.push(n);
    const extra = calls.length > 1;
    const data = { ...samples(extra ? extraBusy : busy), binary: 'one', index: 'two' };
    data.rows.length = n;
    data.scan = { samples: n };
    data.single = { samples: n };
    if (!extra && problem === 'miss') data.rows[0].scanMs = 300;
    if (extra && problem === 'later') data.rows.at(-1).singleMs = 5;
    if (extra && problem === 'index') data.index = 'changed';
    if (extra && problem === 'files') data.rows[0].files++;
    if (extra && problem === 'wal') {
      data.rows.length = 2;
      data.failed = { message: 'failed WAL', step: 'wal-commit' };
      data.notStarted = 7;
    }
    data.rows.forEach(save);
    return data;
  }
  const rev = () => calls.length === 2 && problem === 'checkout' ? 'changed' : 'stable';
  let probes = 0;
  const runIt = () => watch(record, () => io.save('checkpoint', record), io, take, rev,
    () => 'a', () => {
      if (++probes === 1) throw Object.assign(Error('timed out'), { code: 'ETIMEDOUT' });
      throw Error('disk counters unavailable');
    }, () => calls.length ? ms : 0);
  if (['index', 'files', 'wal', 'checkout'].includes(problem)) {
    assert.throws(runIt, /changed|failed WAL/);
    assert.deepEqual(io.read('baseline'), prior);
    const saved = io.read('checkpoint');
    assert.equal(saved.rows.length, record.rows.length);
    for (const row of [saved, record]) {
      assert.equal(row.scan, undefined);
      assert.equal(row.single, undefined);
    }
    assert.deepEqual(require('../tools/solio-maintenance.cjs').retryDelays({ ...record, job: 'watch',
      completed: record.rows.length, state: 'error' }), []);
  } else runIt();
  return { calls, record };
}

test('첫 30건의 파일 수와 판이 함께 바뀌면 먼저 변경된 판을 기록한다', t => {
  const io = storage(temp(t)), record = {};
  const data = samples(15);
  data.rows[1].files++;
  let n = 0;
  assert.throws(() => watch(record, () => {}, io, () => data,
    () => ++n === 1 ? 'old' : 'new', () => 'a'), /checkout changed/);
  assert.equal(record.drift.endRevision, 'new');
  assert.equal(io.read('baseline'), null);
});

test('고부하가 부족하면 새 임시 자료 10건만 추가하고 최초와 추가의 모든 시간 초과를 센다', t => {
  for (const problem of [undefined, 'miss', 'later']) {
    const { calls, record } = supplemented(t, { problem });
    assert.deepEqual(calls, [30, 10]);
    assert.equal(record.primary.groups.busy.samples, 9);
    assert.equal(record.groups.busy.samples, 10);
    assert.equal(record.groups.normal.samples, 21);
    assert.equal(record.scan.samples, 40);
    assert.equal(record.state, problem ? 'miss' : 'pass');
    assert.equal(record.pressure.diskMeanAtLeast20ms, null);
    assert.deepEqual(record.diskProbes.map(p => p.state), ['timeout', 'unavailable']);
    assert.ok(record.diskProbes.every(p => Number.isFinite(p.elapsedMs) && p.elapsedMs >= 0));
  }
  assert.equal(supplemented(t, { extraBusy: 0 }).record.state, 'insufficient');
  for (const options of [{ busy: 10 }, { record: { retryOf: 'old' } }, { ms: 120000 }]) {
    assert.deepEqual(supplemented(t, options).calls, [30]);
  }
});

test('추가 측정 중 오류가 나면 원래 30건과 추가 관측을 보존하고 비교 기준은 유지한다', t => {
  for (const problem of ['index', 'files', 'wal', 'checkout']) {
    const { calls, record } = supplemented(t, { problem });
    assert.deepEqual(calls, [30, 10]);
    assert.equal(record.rows.length, problem === 'wal' ? 32 : 40);
    assert.equal(record.primary.totals.scan.samples, 30);
  }
});

test('CPU 표본 수와 드라이브의 읽기 쓰기 평균을 구분하고 누락되거나 역행한 값은 제외한다', () => {
  const { pressure } = require('../tools/solio-maintenance.cjs');
  const start = { Name: 'C:', Frequency_PerfTime: 1000, Frequency_Sys100NS: 1000,
    PercentDiskReadTime: 10, PercentDiskWriteTime: 60, AvgDisksecPerRead: 10,
    AvgDisksecPerRead_Base: 2, AvgDisksecPerWrite: 60, AvgDisksecPerWrite_Base: 3 };
  const end = { ...start, PercentDiskReadTime: 50, PercentDiskWriteTime: 61,
    AvgDisksecPerRead: 50, AvgDisksecPerRead_Base: 4,
    AvgDisksecPerWrite: 61, AvgDisksecPerWrite_Base: 5 };
  const r = pressure(samples(9).rows, [start], [end]);
  assert.equal(r.busySamples, 9);
  assert.deepEqual(r.disks.map(d => d.meanMs), [20, 0.5]);
  assert.equal(r.diskMeanAtLeast20ms, true);
  for (const d of [start, { ...end, Frequency_PerfTime: 1 }, { ...end, AvgDisksecPerRead: 0, AvgDisksecPerWrite: null }]) {
    assert.equal(pressure([], [start], [d]).diskMeanAtLeast20ms, null);
  }
});

test('드라이브 누적 시간이 32비트를 넘어도 두 시점의 단위와 하위 값이 일치할 때만 계산한다', () => {
  const { pressure } = require('../tools/solio-maintenance.cjs');
  const wrap = 2 ** 32;
  const a = { Name: 'C:', Frequency_PerfTime: 1000, Frequency_Sys100NS: 1000,
    AvgDisksecPerRead_Base: 10, AvgDisksecPerRead: wrap - 10, PercentDiskReadTime: 2 * wrap - 10 };
  const b = { ...a, AvgDisksecPerRead_Base: 12, AvgDisksecPerRead: 30, PercentDiskReadTime: 2 * wrap + 30 };
  assert.equal(pressure([], [a], [b]).disks[0].meanMs, 20);
  for (const fix of [{ Frequency_Sys100NS: 1 }, { PercentDiskReadTime: 30 },
      { PercentDiskReadTime: 2 * wrap + 31 }, { PercentDiskReadTime: null }, { AvgDisksecPerRead_Base: 1 }]) {
    assert.equal(pressure([], [a], [{ ...b, ...fix }]).disks.length, 0);
  }
});

test('감시는 드라이브 원시값 조회 성공과 빈 응답을 구분하고 성공한 두 관측에서만 평균을 구한다', t => {
  const snap = n => [{ Name: 'C:', Frequency_PerfTime: 1000, Frequency_Sys100NS: 1000,
    AvgDisksecPerRead: n * 5, PercentDiskReadTime: n * 5, AvgDisksecPerRead_Base: n }];
  for (const both of [true, false]) {
    const data = samples(), record = {}, io = storage(temp(t));
    let calls = 0;
    watch(record, () => {}, io, (_, save) => {
      data.rows.forEach(save);
      return data;
    }, () => 'stable', () => 'a', () => ++calls === 1 || both ? snap(calls) : []);
    assert.equal(calls, 2);
    assert.deepEqual(record.diskProbes.map(p => p.state), ['read', both ? 'read' : 'unavailable']);
    assert.deepEqual(record.pressure.disks.map(d => d.meanMs), both ? [5] : []);
    assert.equal(record.state, 'pass');
  }
});

test('Windows build inputs bind both exported and installed index headers including Cargo.lock', t => {
  const { verifyInputs } = require('../tools/lib/solio-index-refresh.cjs');
  const root = temp(t);
  const files = ['src/refs.rs', 'src/policy.rs', 'src/source.rs', 'src/archive/content.rs']
    .map(name => 'tools/cortex-native/crates/cortex-scan/' + name)
    .concat('tools/cortex-native/solio-policy.json', 'tools/cortex-native/crates/cortex-scan/Cargo.toml', 'tools/Cargo.lock');
  const inputs = files.map((file, i) => {
    const dest = path.join(root, file);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    const value = String(i) + (i === 6 ? '\r\n' : '\n');
    fs.writeFileSync(dest, value);
    return value;
  });
  const fingerprint = sha256Hex(Buffer.from(inputs.join('')));
  const rows = Buffer.from('{"fingerprint":"' + fingerprint + '","docs":{\n}}');
  const digest = sha256Hex(rows);
  const bin = path.join(root, 'binary'), refs = path.join(root, 'table');
  const bytes = Buffer.from('executable/' + digest);
  fs.writeFileSync(bin, bytes);
  fs.writeFileSync(refs, rows);
  const installed = { bin, refs, digest, hash: sha256Hex(bytes) };
  assert.equal(verifyInputs(root, installed, rows), fingerprint);
  for (const [i, name] of files.entries()) {
    fs.appendFileSync(path.join(root, name), 'changed');
    assert.throws(() => verifyInputs(root, installed, rows), /SOLIO_BUILD_INPUT_MISMATCH/);
    if (i < 6) {
      for (const ending of ['\r\n', '\r', '\r\nmore\n']) {
        fs.writeFileSync(path.join(root, name), i + ending);
        for (const ops of [false, true]) {
          assert.throws(() => verifyInputs(root, installed, rows, ops), /SOLIO_BUILD_INPUT_MISMATCH: expected LF/);
        }
      }
    }
    fs.writeFileSync(path.join(root, name), inputs[i]);
  }
  fs.writeFileSync(path.join(root, files[6]), '6\n');
  assert.throws(() => verifyInputs(root, installed, rows), /SOLIO_BUILD_INPUT_MISMATCH/);
  assert.equal(verifyInputs(root, installed, rows, true), fingerprint);
  // An LF builder and matching LF pair used to agree with each other but not
  // with the Windows reference expected by the operations checkout.
  const lf = sha256Hex(Buffer.from(inputs.join('').replaceAll('\r\n', '\n')));
  const lfRows = Buffer.from(rows.toString().replace(fingerprint, lf));
  const lfDigest = sha256Hex(lfRows);
  const lfBin = Buffer.from('executable/' + lfDigest);
  const lfPair = { ...installed, hash: sha256Hex(lfBin), digest: lfDigest };
  fs.writeFileSync(bin, lfBin);
  fs.writeFileSync(refs, lfRows);
  assert.throws(() => verifyInputs(root, lfPair, lfRows), /requires CRLF/);
  assert.throws(() => verifyInputs(root, lfPair, lfRows, true), /SOLIO_BUILD_INPUT_MISMATCH/);
  fs.writeFileSync(bin, bytes);
  fs.writeFileSync(refs, rows);
  for (const invalid of ['6\r\n7\n', '6\r7\n']) {
    fs.writeFileSync(path.join(root, files[6]), invalid);
    for (const ops of [true, false]) {
      assert.throws(() => verifyInputs(root, installed, rows, ops), /mixed line endings/);
    }
  }
  fs.writeFileSync(path.join(root, files[6]), '6\n');
  assert.throws(() => verifyInputs(root, installed, Buffer.alloc(0), true), /SOLIO_BUILD_INPUT_MISMATCH/);
  fs.appendFileSync(refs, 'x');
  assert.throws(() => verifyInputs(root, installed, rows, true), /SOLIO_REFS_CHANGED/);
  fs.writeFileSync(refs, rows);
  fs.writeFileSync(bin, 'wrong');
  assert.throws(() => verifyInputs(root, installed, rows, true), /SOLIO_BINARY_CHANGED/);
  installed.hash = sha256Hex(Buffer.from('wrong'));
  assert.throws(() => verifyInputs(root, installed, rows, true), /SOLIO_EMBEDDED_INDEX_MISMATCH/);
});

test('the two fresh refresh scans keep their roots, reports and pins in order', () => {
  const { compareScans } = require('../tools/lib/solio-index-refresh.cjs');
  const expected = { hash: 'a'.repeat(64), digest: 'b'.repeat(64) };
  const reports = ['builder', 'ops'].map(repoRoot =>
    ({ repoRoot, scannedSourceFiles: 7, code: 0, exitCode: 0, violations: [], ok: true }));
  const runPair = (values, getPair = () => expected) => compareScans('builder', 'ops', expected, args => {
    assert.deepEqual(args, ['tools/lib/solio-index-refresh.cjs', '--verify-staged', 'ops', expected.hash, expected.digest]);
    return JSON.stringify(values);
  }, getPair);
  assert.deepEqual(runPair(reports), reports);
  assert.throws(() => runPair(reports.slice(0, 1)));
  assert.throws(() => runPair([...reports].reverse()));
  for (const bad of [{ violations: [{}] }, { exitCode: 2 }, { scannedSourceFiles: 0 }, { ok: false }]) {
    assert.throws(() => runPair([reports[0], { ...reports[1], ...bad }]));
  }
  for (let fail = 0; fail < 3; fail++) {
    let call = 0;
    assert.throws(() => runPair(reports, () => call++ === fail ? { ...expected, digest: 'changed' } : expected));
  }
});

test('preflight validates its arguments, rebuild hash and stable inputs without installing', t => {
  const dir = temp(t);
  const cli = path.join(dir, 'tools', 'solio-maintenance.cjs');
  fs.mkdirSync(path.join(dir, 'tools/lib'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'tools/cortex-native'));
  fs.copyFileSync(require.resolve('../tools/solio-maintenance.cjs'), cli);
  fs.writeFileSync(path.join(dir, 'tools/cortex-cold-times.cjs'), '');
  fs.writeFileSync(path.join(dir, 'tools/lib/cortex-common.cjs'), `
    exports.sha256Hex = rows => rows.toString();
    exports.sha256FileSync = file => file;
  `);
  fs.writeFileSync(path.join(dir, 'tools/lib/solio-index-refresh.cjs'), `
    let calls = 0, checks = 0;
    exports.pair = () => ({ bin: 'exe', hash: 'pin',
      digest: ++calls > 1 && process.env.TEST_CHANGE === 'pin' ? 'changed' : 'index' });
    exports.exportRows = () => Buffer.from('rows');
    exports.verifyInputs = (root, installed, rows, ops) => {
      if (++checks > 1 && process.env.TEST_CHANGE === 'lock') throw Error('changed inputs');
      return ops ? 'quick' : 'strict';
    };
  `);
  fs.writeFileSync(path.join(dir, 'tools/cortex-native/install.cjs'), `
    exports.build = () => process.env.TEST_CHANGE === 'build' ? 'wrong' : 'pin';
  `);
  // No platform or environment changes escape this disposable CLI process.
  const host = path.join(dir, 'host.cjs');
  fs.writeFileSync(host, `
    Object.defineProperty(process, 'platform', { value: 'win32' });
    Object.defineProperty(process, 'arch', { value: 'x64' });
  `);
  function invoke(args, change = '') {
    return require('node:child_process').spawnSync(process.execPath, ['--require', host, cli, 'preflight', ...args],
      { cwd: dir, timeout: 20000, windowsHide: true, encoding: 'utf8',
        env: { ...process.env, LOCALAPPDATA: dir, TEST_CHANGE: change } });
  }
  const full = ['--reproduce'];
  for (const [args, change, reason] of [
    [['--wrong'], '', /Windows x64/], [[...full, 'extra'], '', /Windows x64/],
    [full, 'build', /SOLIO_REPRODUCE_MISMATCH/], [full, 'pin', /changed/], [full, 'lock', /changed inputs/],
  ]) {
    const r = invoke(args, change);
    assert.equal(r.status, 2, r.stderr);
    assert.match(r.stderr, reason);
    assert.equal(r.stdout, '');
  }
  for (const args of [[], full]) {
    const r = invoke(args, args.length ? '' : 'build');
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(JSON.parse(r.stdout), { binary: 'pin', index: 'index', inputs: 'rows',
      fingerprint: args.length ? 'strict' : 'quick', reproduced: !!args.length });
  }
});

test('게시 뒤 다른 운영 갱신이 바쁘면 이전 조합과 교체 중인 두 파일만 기다린다', () => {
  const { confirmInstallation: confirm } = require('../tools/lib/solio-index-refresh.cjs');
  const confirmInstallation = (...args) => confirm(...args, () => false);
  const before = { [pins]: 'old', [seal]: 'old-index' };
  const after = { [pins]: 'new', [seal]: 'new-index' };
  const busy = JSON.stringify({ 결과: '올림', 운영따라가기: { 결과: '바쁨' } });
  const values = [before, { ...before, [pins]: after[pins] }, { ...before, [seal]: after[seal] }, after];
  let waited = 0;
  assert.equal(confirmInstallation(busy, before, after, () => values.shift(), () => waited++), 3);
  assert.equal(waited, 3);
  assert.equal(confirmInstallation(busy, before, after, () => after, assert.fail), 0);
  waited = 0;
  assert.throws(() => confirmInstallation(busy, before, after, () => before, () => waited++),
    { code: 'ERR_ASSERTION' });
  assert.equal(waited, 120);
  const noPause = () => { throw Error('unexpected pause'); };
  for (const log of ['bad', '{}', busy.replace('올림', '멈춤'), busy.replace('바쁨', '실패')]) {
    assert.throws(() => confirmInstallation(log, before, after, () => before, noPause), { code: 'ERR_ASSERTION' });
  }
  assert.throws(() => confirmInstallation(busy, before, after, () => ({ ...before, [pins]: 'third' }), noPause),
    { code: 'ERR_ASSERTION' });
  assert.throws(() => confirmInstallation(busy, before, after, () => { throw Error('unreadable'); }, noPause),
    /unreadable/);
});

test('파일이 먼저 교체돼도 운영 갱신 잠금이 풀린 뒤 읽고 일시적인 공유 오류만 다시 확인한다', () => {
  const { confirmInstallation } = require('../tools/lib/solio-index-refresh.cjs');
  const before = { [pins]: 'old', [seal]: 'old-index' }, after = { [pins]: 'new', [seal]: 'new-index' };
  const busy = JSON.stringify({ 결과: '올림', 운영따라가기: { 결과: '바쁨', 이유: '다른 갱신이 돌고 있다' } }, null, 2);
  let pauses = 0, reads = 0;
  const delays = ['ENOENT', 'EBUSY', 'EACCES', 'EPERM'];
  const count = confirmInstallation(busy, before, after, () => {
    assert.ok(pauses >= 2);
    reads++;
    if (delays.length) throw Object.assign(Error('locked'), { code: delays.shift() });
    return after;
  }, () => pauses++, () => pauses < 2);
  assert.equal(count, 6);
  assert.equal(reads, 5);
  pauses = 0;
  assert.throws(() => confirmInstallation(busy, before, after, assert.fail, () => pauses++, () => true),
    /SOLIO_OPERATIONS_STILL_BUSY/);
  assert.equal(pauses, 120);
  assert.throws(() => confirmInstallation(busy, before, after, () => {
    throw Object.assign(Error('still unavailable'), { code: 'EBUSY' });
  }, () => {}, () => false), /still unavailable/);
});

test('운영 잠금 파일 조회의 일시적 공유 오류와 영구 오류를 구분한다', t => {
  const { confirmInstallation } = require('../tools/lib/solio-index-refresh.cjs');
  const dir = temp(t);
  const previous = process.env.SYNK_운영사본_상태;
  process.env.SYNK_운영사본_상태 = dir;
  t.after(() => {
    if (previous === undefined) delete process.env.SYNK_운영사본_상태;
    else process.env.SYNK_운영사본_상태 = previous;
  });
  const lock = path.join(dir, '갱신.lock');
  const busy = JSON.stringify({ 결과: '올림', 운영따라가기: { 결과: '바쁨' } });
  const after = { [pins]: 'new', [seal]: 'new-index' };
  const real = fs.lstatSync;
  const errors = ['EPERM', 'EBUSY', 'EACCES'];
  let permanent = false;
  t.mock.method(fs, 'lstatSync', (file, ...opts) => {
    if (file === lock && (permanent || errors.length)) {
      throw Object.assign(Error('lock sharing'), { code: permanent ? 'EPERM' : errors.shift() });
    }
    return real(file, ...opts);
  });
  assert.equal(confirmInstallation(busy, {}, after, () => after, () => {}), 3);
  permanent = true;
  let pauses = 0;
  assert.throws(() => confirmInstallation(busy, {}, after, assert.fail, () => pauses++), /lock sharing/);
  assert.equal(pauses, 120);
});

test('운영 파일만 교체됐거나 커밋 뒤 파일이 달라지면 적용된 판을 보고하지 않는다', t => {
  const { confirmApplied } = require('../tools/lib/solio-index-refresh.cjs');
  const d = temp(t);
  const git = (...args) => execFileSync('git', ['-c', 'core.autocrlf=false', '-c', 'user.name=Fixture',
    '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgsign=false', ...args],
    { cwd: d, windowsHide: true, encoding: 'utf8' }).trim();
  git('init', '-q', '-b', 'test');
  fs.mkdirSync(path.dirname(path.join(d, pins)), { recursive: true });
  const after = { [pins]: 'new\n', [seal]: 'new-index\n' };
  for (const file of [pins, seal]) fs.writeFileSync(path.join(d, file), 'before\n');
  git('add', '--', pins, seal);
  git('commit', '-q', '-m', 'old');
  for (const file of [pins, seal]) fs.writeFileSync(path.join(d, file), after[file]);
  assert.throws(() => confirmApplied(d, after), { code: 'ERR_ASSERTION' });
  git('commit', '-qam', 'new');
  assert.equal(confirmApplied(d, after), git('rev-parse', 'HEAD'));
  fs.appendFileSync(path.join(d, seal), 'changed');
  assert.throws(() => confirmApplied(d, after), { code: 'ERR_ASSERTION' });
});

test('300ms 이상인 각 실행에서 먼저 한도를 넘긴 구간을 센다. 고부하 표본 부족과 판정은 유지한다', () => {
  const data = samples(7);
  function set(i, beforeNativeMs, scanEngineMs, extra, afterNativeMs) {
    const childMs = scanEngineMs + extra;
    Object.assign(data.rows[i], { scanMs: beforeNativeMs + childMs + afterNativeMs,
      scanTiming: { beforeNativeMs, afterNativeMs, childMs }, scanEngineMs });
  }
  set(0, 300, 305, 0, 0);
  set(1, 0, 300, 0, 0);
  set(2, 2, 10, 300, 5);
  set(3, 10, 1, 0, 300);
  set(4, 90, 120, 60, 30);
  set(5, 10, 301, -1, 0);
  data.rows[6].scanMs = 303;
  set(7, 0, 299, 0, 0);
  const result = assess(data, {});
  assert.equal(result.groups.busy.state, 'insufficient');
  assert.equal(result.state, 'miss');
  assert.deepEqual(result.scanMiss.busy, { samples: 7, misses: 7, beforeNative: 1,
    engine: 1, childOther: 1, afterNative: 1, combined: 1, unknown: 2 });
  assert.deepEqual(result.scanMiss.all, { ...result.scanMiss.busy, samples: 30 });
  assert.equal(result.totals.scan.under, 23);
});

test('저장된 표본의 검사 전후 우선순위가 다르면 재집계도 거부한다', () => {
  for (const key of ['priorityAtStart', 'priorityAfterScan']) {
    const data = samples();
    data.rows[0][key] = 10;
    assert.throws(() => assess(data, {}), /changed conditions/);
  }
});
test('only a fully settled, timeout-only initial comparison can restart serially', async t => {
  const { initialScans, pairResults } = require('../tools/lib/solio-index-refresh.cjs');
  const { retryDelays } = require('../tools/solio-maintenance.cjs');
  const good = { status: 'fulfilled', value: 'pass' };
  const timeout = { status: 'rejected', reason: new Error('CORTEX_NATIVE_TIMEOUT') };
  const violation = { status: 'rejected', reason: new Error('unsafe') };
  const verify = () => {};
  assert.deepEqual(pairResults([good, good], verify), ['pass', 'pass']);
  for (const results of [[timeout, violation], [violation, timeout]]) {
    assert.throws(() => pairResults(results, verify), /unsafe/);
  }
  assert.throws(() => pairResults([timeout, good], () => { throw Error('changed pin'); }), /changed pin/);
  for (const results of [[timeout, good], [good, timeout], [timeout, timeout]]) {
    assert.throws(() => pairResults(results, verify), { code: 'SOLIO_COMPARE_NATIVE_TIMEOUT' });
  }
  const initial = { id: 'pair', job: 'refresh', state: 'error', step: 'compare', parallel: true,
    revision: 'rev', previous: 'pin' };
  const clean = { status: 75, stdout: '', stderr: 'SOLIO_COMPARE_NATIVE_TIMEOUT\r\n', signal: null };
  function run(diff) {
    const record = { ...initial };
    const failure = Object.assign(Error('child failed'), clean, diff);
    assert.throws(() => initialScans('source', 'ops', {}, null, record, assert.fail,
      () => { throw failure; }), e => e === failure);
    return record;
  }
  for (const diff of [{ status: 1 }, { signal: 'SIGTERM' }, { code: 'ETIMEDOUT' },
    { stdout: 'partial' }, { stderr: 'CORTEX_NATIVE_TIMEOUT' }, { stderr: clean.stderr + 'more' }]) {
    assert.deepEqual(retryDelays(run(diff)), []);
  }
  const record = run({});
  assert.deepEqual(retryDelays(record), [1]);
  for (const diff of [{ step: 'publish' }, { job: 'watch' }, { retryOf: 'first' },
    { recoveryError: 'restore' }, { parallel: false }, { previous: '' }, { revision: '' }]) {
    assert.deepEqual(retryDelays({ ...record, ...diff }), []);
  }
  const result = await replay(t, record);
  assert.deepEqual(result.runs, ['first', 'pair']);
  assert.deepEqual(result.waits, [1]);
  const calls = [];
  assert.deepEqual(initialScans('source', 'ops', {}, null, { parallel: false },
    root => { calls.push(root); return root; }, assert.fail), ['source', 'ops']);
  assert.deepEqual(calls, ['source', 'ops']);
});


test('a stored timeout forces serial scans on retry even when both revisions match', t => {
  const mod = require('../tools/lib/solio-index-refresh.cjs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'solio-serial-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const io = storage(dir);
  const calls = [];
  t.mock.method(mod, 'refresh', (root, record) => {
    record.parallel = mod.parallelComparison(record, 'same', () => 'same');
    mod.initialScans(root, 'ops', {}, null, record, one => calls.push(one), () => calls.push('parallel'));
    return { state: 'current' };
  });
  io.save('timeout', { compareTimeout: true });
  io.save('publish', { queueTimeout: true });
  for (const prior of ['timeout', 'publish', undefined]) {
    assert.equal(run('refresh', 'source', dir, null, 0, prior), 0);
  }
  assert.deepEqual(calls, ['source', 'ops', 'parallel', 'parallel']);
  assert.equal(mod.parallelComparison({}, 'other', () => 'same'), false);
});

test('lock migration requires exact new header and unchanged extraction bytes on both trees', () => {
  const { requireSameDocs } = require('../tools/lib/solio-index-refresh.cjs');
  const next = 'a'.repeat(64);
  const rows = (fp, value) => Buffer.from('{"fingerprint":"' + fp + '","docs":{\n"x":' + value + '\n}}');
  const before = rows('b'.repeat(64), 1);
  requireSameDocs(before, rows(next, 1), next);
  assert.throws(() => requireSameDocs(Buffer.from('}}'), rows(next, 1), next), /SOLIO_OLD_BUILD_INPUT_MISMATCH/);
  assert.throws(() => requireSameDocs(before, before, next), /SOLIO_NEW_BUILD_INPUT_MISMATCH/);
  assert.throws(() => requireSameDocs(before, rows(next, 2), next), /SOLIO_EXTRACTION_CHANGED/);
});

test('lock migration reproduces the sealed revision privately and refuses changed native code or binary', t => {
  const { migrateLock, extractionFingerprint } = require('../tools/lib/solio-index-refresh.cjs');
  const root = fs.realpathSync.native(temp(t)), stage = path.join(root, '.tmp');
  const git = (...args) => execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid',
    '-c', 'commit.gpgsign=false', '-c', 'core.autocrlf=false', '-c', 'core.hooksPath=disabled', ...args],
  { cwd: root, windowsHide: true, encoding: 'utf8' }).trim();
  const write = (name, value) => {
    const dest = path.join(root, name);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, value);
    return dest;
  };
  git('init', '-q');
  write('.gitattributes', '* -text\n');
  for (const f of ['src/refs.rs', 'src/policy.rs', 'src/source.rs', 'src/archive/content.rs', 'Cargo.toml']) {
    write('tools/cortex-native/crates/cortex-scan/' + f, 'input\n');
  }
  write('tools/cortex-native/solio-policy.json', '{}\n');
  const previous = '[workspace]\nmembers = [\n    "other",\n]\n[profile.release]\nlto = "thin"\n';
  const current = previous.replace('    "other",\n', '');
  write('tools/Cargo.toml', previous);
  write('tools/field-cards-hook/Cargo.toml', 'dependency');
  write('tools/field-cards-hook/src/lib.rs', 'required');
  write('tools/other/Cargo.toml', 'member');
  write('tools/other/src/main.rs', 'must not run');
  write('tools/Cargo.lock', 'old\r\n');
  const rows = Buffer.from('{"fingerprint":"' + extractionFingerprint(root) + '","docs":{\n}}');
  const digest = sha256Hex(rows), hash = sha256Hex(Buffer.from(digest));
  const installed = { hash, digest, bin: write('bin', digest), refs: write('refs', rows) };
  write('tools/cortex-native/solio-index.sha256', digest + '\n');
  write('tools/cortex-native/pins.json', JSON.stringify({ binaries: { 'win32-x64': { sha256: hash } } }));
  git('add', '.'); git('commit', '-qm', 'seal');
  fs.mkdirSync(stage);
  let builds = 0;
  const run = () => migrateLock(root, root, installed, rows, rows, stage, manifest => {
    builds++;
    assert.equal(fs.readFileSync(manifest, 'utf8'), previous);
    assert.equal(fs.readFileSync(path.join(path.dirname(manifest), 'field-cards-hook/src/lib.rs'), 'utf8'), 'required');
    assert.equal(fs.existsSync(path.join(path.dirname(manifest), 'other/src/main.rs')), false);
    return installed.refs;
  }, {}, undefined, () => 'same');
  assert.throws(run, /SOLIO_LOCK_UNCHANGED/);
  write('tools/Cargo.toml', current.replace('thin', 'fat'));
  write('tools/Cargo.lock', 'new\r\n');
  git('commit', '-qam', 'lock');
  assert.throws(run, /SOLIO_BUILD_SETTINGS_CHANGED/);
  write('tools/Cargo.toml', current);
  write('tools/cortex-native/pins.json', JSON.stringify({ binaries: { 'win32-x64': { sha256: hash }, 'linux-x64': { sha256: 'a'.repeat(64) } } }));
  git('commit', '-qam', 'unrelated member and Linux pin');
  assert.throws(run, /cannot reproduce previous lock/);
  assert.equal(builds, 1);
  assert.deepEqual(fs.readdirSync(stage), []);
  assert.equal(git('status', '--porcelain'), '');
  const { refreshInputs } = require('../tools/lib/solio-index-refresh.cjs');
  const fp = extractionFingerprint(root), next = Buffer.from(rows.toString().replace(JSON.parse(rows).fingerprint, fp));
  const replay = (drift = false, tree = () => 'same') => {
    const events = [], record = {};
    const result = refreshInputs(root, root, installed, rows, rows, stage, manifest => {
      events.push(manifest ? 'prior' : 'current');
      return manifest ? installed.bin : 'candidate';
    }, record, step => events.push(step), (cwd, binary) => {
      assert.equal(cwd, root);
      assert.equal(binary, 'candidate');
      events.push('export');
      return drift && events.length === 5 ? Buffer.concat([next, Buffer.from(' ')]) : next;
    }, tree);
    assert.deepEqual(events, ['reproduce-lock', 'prior', 'current', 'export', 'export']);
    assert.equal(record.lockMigration.reproduced, true);
    assert.deepEqual(result, { rows: next, operating: next, fingerprint: fp, migrated: true });
  };
  replay();
  assert.throws(() => replay(true), /SOLIO_EXTRACTION_CHANGED/);
  assert.throws(() => replay(false, dir => dir), /SOLIO_DEPENDENCY_CHANGED/);
  assert.deepEqual(fs.readdirSync(stage), []);
  assert.equal(git('status', '--porcelain'), '');
  write('tools/cortex-native/crates/cortex-scan/src/refs.rs', 'changed');
  git('commit', '-qam', 'source');
  assert.throws(run, /SOLIO_NATIVE_INPUT_CHANGED/);
  assert.equal(builds, 1);
});

test('offline cargo tree normalizes the checkout path but binds enabled features', t => {
  const { dependencyTree } = require('../tools/lib/solio-index-refresh.cjs');
  const cargo = require('node:child_process').spawnSync('cargo', ['--version'], { windowsHide: true });
  if (cargo.error?.code === 'ENOENT') return t.skip('Cargo unavailable');
  assert.equal(cargo.status, 0);
  function graph(name, features) {
    const root = path.join(fs.realpathSync.native(temp(t)), name);
    const dir = path.join(root, 'tools');
    fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'src/main.rs'), 'fn main() {}');
    fs.writeFileSync(path.join(dir, 'Cargo.toml'),
      '[package]\nname="cortex-cli"\nversion="0.1.0"\nedition="2021"\n[features]\nextra=[]\ndefault=[' + features + ']\n');
    fs.writeFileSync(path.join(dir, 'Cargo.lock'), 'version = 3\n\n[[package]]\nname = "cortex-cli"\nversion = "0.1.0"\n');
    return dependencyTree(root);
  }
  const original = graph('old', '');
  assert.equal(graph('other path', ''), original);
  assert.notEqual(graph('new', '"extra"'), original);
});

test('same library version and features must also have the same source and checksum', () => {
  const { lockedSources } = require('../tools/lib/solio-index-refresh.cjs');
  const pkg = '[[package]]\nname = "lib"\nversion = "1.0.0"\nsource = "registry+one"\nchecksum = "' + 'a'.repeat(64) + '"\n';
  const graph = '1|lib v1.0.0| default\n';
  const base = lockedSources(pkg, graph);
  assert.notDeepEqual(lockedSources(pkg.replace('one', 'two'), graph), base);
  assert.notDeepEqual(lockedSources(pkg.replace('aaaa', 'cccc'), graph), base);
  assert.throws(() => lockedSources(pkg + '\n' + pkg, graph), /SOLIO_UNKNOWN_LOCK_ENTRY/);
});
