'use strict';
// A scheduled run waits longer for short restic reads (engine.cjs PATIENT_MS): it runs below normal priority, and on a busy PC
// a 60 second read could end the run though nothing was wrong (12-17, 44 of this PC's 61 failed runs). The window keeps its limits.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { BackupEngine, PATIENT_MS } = require('../engine/src/engine.cjs');
const fakeStore = { encrypt: x => Buffer.from(x), decrypt: x => x.toString() };

async function folder(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'swb-patient-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true, maxRetries: 3 }));
  return dir;
}

test('a scheduled run gives short restic reads PATIENT_MS, the window keeps 60 seconds, long limits stay', async t => {
  const dir = await folder(t);
  const repositoryId = 'a'.repeat(64), repository = path.join(dir, 'repo');
  await fs.mkdir(repository);
  const seen = [];
  const runner = async (args, o) => { seen.push([o.engine.patient, args[0], o.timeoutMs]); return args[0] === 'cat' ? JSON.stringify({ id: repositoryId }) : '[]'; };
  for (const patient of [false, true]) {
    const e = new BackupEngine({ stateDir: path.join(dir, `state-${patient}`), secretStore: fakeStore, runner, patient });
    await e.open();
    e.config = { schema: 1, mode: 'backup', vaultId: crypto.randomUUID(), repository, repositoryId, sources: [] };
    e.secret = 'test-secret';
    await e.identity();
    await e.snapshots();
    assert.equal(e.resticLimit(120000), patient ? PATIENT_MS : 120000);
    assert.equal(e.resticLimit(1800000), 1800000);
    assert.equal(e.resticLimit(86400000), 86400000);
  }
  assert.deepEqual(seen, [[false, 'cat', 60000], [false, 'snapshots', 60000], [true, 'cat', PATIENT_MS], [true, 'snapshots', PATIENT_MS]]);
  assert.equal(PATIENT_MS, 15 * 60000);
});

test('only the scheduled runner opens its engines patient', async t => {
  const dir = await folder(t);
  const profilesModule = require('../engine/src/profiles.cjs');
  const Real = profilesModule.Profiles;
  let made = null;
  profilesModule.Profiles = class extends Real { constructor(options) { super(options); made = this; } };
  const runnerPath = require.resolve('../worker/runner.cjs');
  t.after(() => { profilesModule.Profiles = Real; delete require.cache[runnerPath]; });
  delete require.cache[runnerPath];
  const { createRunner } = require('../worker/runner.cjs');
  const run = await createRunner({ host: async () => null, root: dir, resticPath: 'fixture', restic: async () => '[]', server: null });
  try {
    assert.ok(made, 'the runner made its profiles');
    assert.deepEqual(Object.keys(made.engines).sort(), ['b2', 'local']);
    for (const [name, engine] of Object.entries(made.engines)) assert.equal(engine.patient, true, name);
  } finally { await run.stop(); }
  // The window's engines (no option) keep the short limits.
  const plain = new Real({ root: path.join(dir, 'app'), resticPath: 'fixture', secretStore: fakeStore, runner: async () => '' });
  assert.deepEqual(Object.keys(plain.engines).sort(), ['b2', 'local']);
  for (const [name, engine] of Object.entries(plain.engines)) assert.equal(engine.patient, false, name);
});

test('a real restic child is stopped at the raised limit, not at the one asked for', async t => {
  const dir = await folder(t);
  const repositoryId = 'b'.repeat(64), repository = path.join(dir, 'repo');
  await fs.mkdir(repository);
  const real = global.setTimeout, delays = [];
  global.setTimeout = (fn, ms, ...rest) => { delays.push(ms); return real(fn, ms, ...rest); };
  t.after(() => { global.setTimeout = real; });
  for (const patient of [false, true]) {
    // Opened with a stand-in (open() checks the pinned restic's hash), then without it: runRestic starts the real child.
    const e = new BackupEngine({ stateDir: path.join(dir, `state-${patient}`), resticPath: process.execPath, secretStore: fakeStore, runner: async () => '', patient });
    await e.open();
    e.runner = null;
    e.config = { schema: 1, mode: 'backup', vaultId: crypto.randomUUID(), repository, repositoryId, sources: [] };
    e.secret = 'test-secret';
    delays.length = 0;
    await assert.rejects(e.runRestic(['cat', 'config'], { timeoutMs: 60000 }));
    assert.equal(delays.includes(PATIENT_MS), patient, JSON.stringify(delays));
    assert.equal(delays.includes(60000), !patient, JSON.stringify(delays));
  }
});
