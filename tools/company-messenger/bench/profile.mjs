// node tools/company-messenger/bench/profile.mjs [--samples 100] [--output file.json]
import assert from 'node:assert/strict';
import { execFileSync, fork } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { copyFile, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { createFixture } from './fixture.mjs';
import { cases } from './routes.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, '../../..');
const options = parseArgs({ options: {
  samples: { type: 'string', default: '100' }, output: { type: 'string' },
  baseline: { type: 'string', default: '6f8e2306f7df8638a1ecd8320369da9737bdbc5c' },
  routes: { type: 'string' },
} }).values;
const samples = Number(options.samples);
assert.ok(Number.isSafeInteger(samples) && samples >= 1);
assert.match(options.baseline, /^[a-f0-9]{40}$/);
const selected = options.routes && options.routes.split(',');
const root = await mkdtemp(join(await realpath(tmpdir()), 'synk-sql-profile-'));
const output = options.output ? resolve(options.output) : null;
const worker = join(here, 'http-worker.mjs');
const fixtureDir = join(root, 'fixture');
const current = resolve(here, '../server.mjs');
const origin = 'http://127.0.0.1';
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const rounded = value => Math.round(value * 1000) / 1000;

async function extractBaseline() {
  const git = args => execFileSync('git', args, { cwd: repo, encoding: 'utf8' });
  const files = git(['ls-tree', '-r', '--name-only', options.baseline, '--', 'tools/company-messenger'])
    .split(/\r?\n/).filter(name => /^tools\/company-messenger\/(?:routes\/)?[^/]+\.mjs$/.test(name));
  assert.ok(files.includes('tools/company-messenger/server.mjs'));
  // Extract only backend JS source. No checkout hooks or servers are launched by Git.
  for (const name of files) {
    const destination = join(root, 'baseline', name);
    await mkdir(dirname(destination), { recursive: true });
    await writeFile(destination, git(['show', options.baseline + ':' + name]));
  }
  return join(root, 'baseline', 'tools/company-messenger/server.mjs');
}

function checkBody(entry, body) {
  assert.ok(body && typeof body === 'object', entry.id + ' response');
  if (entry.nonempty) {
    const field = body[entry.nonempty];
    const populated = Array.isArray(field) ? field.length > 0 : Boolean(field);
    assert.ok(populated, entry.id + ' needs seeded ' + entry.nonempty);
  }
}

async function run(entry, source, tag) {
  const dataDir = join(root, 'db-' + tag);
  await mkdir(dataDir);
  await copyFile(join(fixtureDir, 'messenger.sqlite'), join(dataDir, 'messenger.sqlite'));
  const child = fork(worker, [source, dataDir, entry.service ? entry.id : ''], {
    stdio: ['ignore', 'inherit', 'inherit', 'ipc'], windowsHide: true,
  });
  const ended = once(child, 'exit').then(([code, signal]) => ({ code, signal }));
  async function receive(command) {
    const message = once(child, 'message').then(([value]) => value);
    if (command) child.send(command);
    const response = await Promise.race([message, ended]);
    if ('signal' in response) throw new Error('Server exited early ' + JSON.stringify(response));
    if (response.error) throw new Error(response.error);
    return response;
  }
  try {
    const ready = await receive();
    async function request() {
      const method = entry.method || 'GET';
      const response = await fetch(ready.origin + entry.path, { method, headers: {
        'x-fixture-user': entry.as || 'actor', origin, 'x-csrf-token': entry.csrf || 'fixture-csrf',
        ...(method === 'GET' ? {} : { 'content-type': 'application/json' }),
      }, body: method === 'GET' ? undefined : '{}' });
      const body = await response.json();
      if (response.status !== entry.status) {
        assert.fail(entry.id + ' expected ' + entry.status + ' received ' + response.status + ' ' + JSON.stringify(body).slice(0, 700));
      }
      return body;
    }
    // Transport, V8 and prepared statements warm up before the uninstrumented timings.
    const expected = await request();
    checkBody(entry, expected);
    const times = [];
    if (!entry.contractOnly) {
      for (let round = 0; round < samples; round++) {
        const t0 = performance.now();
        await request();
        times.push(performance.now() - t0);
      }
    }
    // Snapshot the kernel's process high-water mark before SQL collection and EXPLAIN.
    const { peakRssKiB } = await receive('trace');
    assert.deepEqual(await request(), expected, entry.id + ' repeated response');
    const sql = await receive('collect');
    const sorted = [...times].sort((a, b) => a - b);
    const percentile = q => sorted.length ? rounded(sorted[Math.ceil(q * sorted.length) - 1]) : null;
    return {
      body: expected,
      metrics: { status: entry.status, bodySha256: digest(JSON.stringify(expected)),
        p50: percentile(.50), p95: percentile(.95), p99: percentile(.99),
        peakRssKiB, idleRssKiB: ready.idleRssKiB,
        samplesMs: times.map(rounded), ...sql },
    };
  } finally {
    if (child.connected) {
      child.send('stop');
      const timer = setTimeout(() => child.kill(), 5000);
      try { await ended; } finally { clearTimeout(timer); }
    }
    await rm(dataDir, { recursive: true, force: true });
  }
}

const report = { baseline: options.baseline, node: process.version, platform: process.platform,
  architecture: process.arch, samples, clock: '2026-12-02T03:00:00.000Z', results: [] };
try {
  const baseline = await extractBaseline();
  await mkdir(fixtureDir);
  const fixture = await createFixture({ dataDir: fixtureDir, serverUrl: pathToFileURL(baseline) });
  const seedFile = join(fixtureDir, 'messenger.sqlite');
  const db = new DatabaseSync(seedFile, { readOnly: true });
  try {
    fixture.previousCursor = db.prepare('SELECT id FROM messages WHERE channel_id=? ORDER BY id DESC LIMIT 1 OFFSET 49').get(fixture.room).id;
    const tables = ['users', 'channels', 'messages', 'message_tasks', 'notifications'];
    report.fixture = Object.fromEntries(tables.map(table => [table, db.prepare('SELECT count(*) AS n FROM ' + table).get().n]));
    report.sqliteVersion = db.prepare('SELECT sqlite_version() AS v').get().v;
  } finally { db.close(); }
  report.fixtureSha256 = digest(await readFile(seedFile));
  await writeFile(join(root, 'fixture.json'), JSON.stringify(fixture));
  const scenarios = cases(fixture).filter(entry => !selected || selected.includes(entry.id));
  if (selected) assert.equal(scenarios.length, new Set(selected).size, 'Unknown route id');
  for (const [i, entry] of scenarios.entries()) {
    const order = i % 2 ? ['after', 'before'] : ['before', 'after'];
    const pair = {};
    for (const tag of order) {
      pair[tag] = await run(entry, tag === 'before' ? baseline : current, tag);
    }
    assert.deepEqual(pair.after.body, pair.before.body, entry.id + ' changed HTTP response');
    report.results.push({ id: entry.id, method: entry.method || 'GET', path: entry.path, contractOnly: Boolean(entry.contractOnly),
      equivalent: true, before: pair.before.metrics, after: pair.after.metrics });
    if (output) await writeFile(output, JSON.stringify(report, null, 2) + '\n');
    console.error(entry.id + ' OK | SQL ' + pair.before.metrics.statements + ' -> ' + pair.after.metrics.statements
      + ' | p50 ' + pair.before.metrics.p50 + ' -> ' + pair.after.metrics.p50 + ' ms');
  }
  if (!output) console.log(JSON.stringify(report, null, 2));
} finally {
  assert.equal(dirname(root), await realpath(tmpdir()));
  assert.match(basename(root), /^synk-sql-profile-/);
  await rm(root, { recursive: true, force: true });
}
