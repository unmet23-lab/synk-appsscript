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

