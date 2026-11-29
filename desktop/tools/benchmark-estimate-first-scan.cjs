'use strict';

// node desktop/tools/benchmark-estimate-first-scan.cjs [--source <src>] [--compare <baseline src>] [--repeat 4]
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { setEnvironmentData } = require('node:worker_threads');
const fixture = require('./estimate-first-scan-fixture.cjs');

function option(key, fallback) {
  const index = process.argv.indexOf(key);
  return index < 0 ? fallback : process.argv[index + 1];
}

async function run(name, source, inline) {
  const { openVault } = require(path.join(source, 'estimate-store.cjs'));
  const backgroundPath = path.join(source, 'estimate-background.cjs');
  const background = !inline && fs.existsSync(backgroundPath);
  const createService = background ? require(backgroundPath).createBackgroundEstimateService :
    require(path.join(source, 'estimate-service.cjs')).createEstimateService;
  // Only the OS key wrapper is substituted. The vault encrypts actual SQLite rows.
  let syntheticKey;
  const safe = {
    isEncryptionAvailable: () => true,
    encryptString: value => { syntheticKey = value; return Buffer.from('fixture'); },
    decryptString: token => { assert.equal(token.toString(), 'fixture'); return syntheticKey; },
  };
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'estimate-first-scan-'));
  const providerClock = new BigInt64Array(new SharedArrayBuffer(8));
  setEnvironmentData('estimate-fixture-logout', providerClock.buffer);
  const owner = 'benchmark-fixture';
  const initialVault = openVault({ root, owner, safe });
  initialVault.register({ provider: 'naver', subject: fixture.address, label: fixture.address,
    credential: { address: fixture.address, password: fixture.password } });
  initialVault.close();
  const { groups, length } = fixture.cases[name];
  const finished = Promise.withResolvers();
  let vault, refresh, heartbeat, timeout, snapshots = 0;
  const readScreen = async () => {
    const state = await service.snapshot();
    assert.equal(state.ok, true, state.message);
    snapshots++;
    const [box] = state.data.boxes;
    if (box.phase === 'complete') finished.resolve();
    if (box.phase === 'partial') finished.reject(Error(box.detail));
  };
  const service = createService({
    root, owner, safe, isCurrent: () => true, readConfig: async () => ({}),
    onChange() {
      // The estimate window groups its change notifications over 200 ms.
      if (!refresh) refresh = setTimeout(() => {
        refresh = null; readScreen().catch(finished.reject);
      }, 200);
    },
  });
  try {
    timeout = setTimeout(() => finished.reject(Error('Fixture scan timed out')), 120000);
    const cpuStart = process.cpuUsage();
    const startedNs = process.hrtime.bigint();
    const start = performance.now();
    let previous = start, maxGap = 0;
    function sample() {
      const current = performance.now();
      maxGap = Math.max(maxGap, current - previous);
      previous = current;
    }
    heartbeat = setInterval(sample, 1);
    const opened = await service.opened();
    if (opened?.ok === false) throw Error(opened.message);
    await finished.promise;
    clearTimeout(refresh);
    sample();
    const elapsed = previous - start;
    const cpu = process.cpuUsage(cpuStart);
    const providerFinishedNs = Atomics.load(providerClock, 0);
    assert.ok(providerFinishedNs >= startedNs, 'Expected completed fixture scan');
    clearInterval(heartbeat);
    vault = openVault({ root, owner, safe });
    const all = vault.snapshot({}, groups);
    assert.equal(all.threadCount, groups);
    assert.equal(all.threads.length, groups);
    const stable = all.threads.map(({ evidenceId, ...thread }) => ({
      ...thread, ref: vault.originalTarget({ threadId: thread.id, evidenceId }).ref,
    })).sort((a, b) => a.id.localeCompare(b.id));
    const digest = createHash('sha256').update(JSON.stringify(stable)).digest('hex');
    const byUid = new Map(stable.map(thread => [thread.ref.uid, thread]));
    let quotes = 0;
    for (let group = 0; group < groups; group++) {
      const latestUid = group < 3 ? groups + 3 * (length - 2) + group + 1 : group + 1;
      const thread = byUid.get(latestUid);
      assert.ok(thread, 'Expected original message UID ' + latestUid);
      assert.equal(thread.ref.folder, 'INBOX');
      assert.equal(thread.ref.uidvalidity, 1);
      if (group % 4 === 3) {
        assert.equal(thread.status, 'excluded');
        assert.equal(thread.kind, 'general');
      } else {
        assert.equal(thread.status, 'reply');
        assert.equal(thread.kind, 'quote');
        assert.equal(thread.quoteRequest.quantity, 3);
        assert.equal(thread.quoteRequest.unit, '편');
        assert.equal(thread.quoteRequest.revisions, 1);
        quotes++;
      }
    }
    return { case: name, mode: background ? 'worker' : 'inline', threads: groups, messages: groups + 3 * (length - 1), length, quotes,
      elapsedMs: Math.round(elapsed), scanMs: Math.round(Number(providerFinishedNs - startedNs) / 1e6),
      processCpuMs: Math.round((cpu.user + cpu.system) / 1000),
      maxLoopGapMs: Number(maxGap.toFixed(1)), snapshots, digest };
  } finally {
    clearInterval(heartbeat); clearTimeout(refresh); clearTimeout(timeout);
    await service.close(); vault?.close();
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 });
  }
}

async function main() {
  const source = path.resolve(option('--source', path.join(__dirname, '../src')));
  const inline = process.argv.includes('--inline');
  if (process.env.ESTIMATE_SYNTHETIC_CASE) {
    console.log(JSON.stringify(await run(process.env.ESTIMATE_SYNTHETIC_CASE, source, inline)));
    return;
  }
  const repeat = Number(option('--repeat', 4));
  assert.ok(Number.isInteger(repeat) && repeat > 0);
  const compare = option('--compare');
  const stages = compare ? [['before',path.resolve(compare)], ['after',source]] : [['current',source]];
  for (let trial = 1; trial <= repeat; trial++) {
    const order = trial % 2 ? stages : [...stages].reverse();
    for (const name of Object.keys(fixture.cases)) {
      let digest;
      for (const [stage,src] of order) {
        const proc = spawnSync(process.execPath, ['--require', require.resolve('./estimate-first-scan-fixture.cjs'),
          __filename, '--source', src, ...(inline ? ['--inline'] : [])], {
          encoding: 'utf8', env: { ...process.env, ESTIMATE_SYNTHETIC_CASE: name }, stdio: ['ignore','pipe','inherit'],
        });
        if (proc.error) throw proc.error;
        assert.equal(proc.status, 0);
        const row = JSON.parse(proc.stdout);
        if (digest) assert.equal(row.digest, digest);
        digest = row.digest;
        console.log(JSON.stringify({ trial, stage, node: process.version, ...row }));
      }
    }
  }
}

if (require.main === module) main().catch(error => { console.error(error); process.exitCode = 1; });
