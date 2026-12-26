// node tools/company-messenger/bench/message-first.mjs --output <result.json>
import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { copyFile, mkdir, mkdtemp, readFile, realpath, rm, stat, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { createFixture } from './fixture.mjs';
import { extractBackend, snapshotSources } from './source-snapshot.mjs';

const { output, preliminary, 'fresh-processes': repetitions } = parseArgs({ options: {
  output: { type: 'string' }, preliminary: { type: 'boolean', default: false }, 'fresh-processes': { type: 'string' },
} }).values;
assert.ok(output, 'Supply --output <result.json>');
const freshProcesses = repetitions === undefined ? 0 : Number(repetitions);
if (repetitions !== undefined) assert.ok(Number.isSafeInteger(freshProcesses) && freshProcesses > 0 && !preliminary);
const bench = dirname(fileURLToPath(import.meta.url));
const repo = resolve(bench, '../../..');
const original = '6f8e2306f7df8638a1ecd8320369da9737bdbc5c';
const previous = '082491e84402fcfbe617a26973d1838110a95f54';
const seedSha256 = '30a9287ca0cfba98943cc3cc9fcd77aee67da4b106e1ba8912fd5bc2dc63436a';
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const precision = ms => Number(ms.toFixed(3));
const tempRoot = await realpath(tmpdir());
const root = await mkdtemp(join(tempRoot, 'synk-sql-profile-'));
let expectedBody;
const report = {
  benchmark: 'message-first', version: 1, node: process.version, platform: process.platform, arch: process.arch,
  original, previous, preliminary, seedSha256, complete: false,
  protocol: {
    cold: 'New process on an exact copy of the published old-schema synthetic DB. Includes real migrations. OS file cache is uncontrolled.',
    restart: 'New process on the same migrated DB after an orderly close. SQLite and V8 in-process caches start empty again.',
    samples: 'Parent fetch initialized against a separate loopback server. First application request without warmup, then independent consecutive batches of 100 and 500 sequential requests. Wall time through client JSON decoding. No SQL tracing, forced GC, or memory polling inside the timing loops.',
    memory: 'Server-only bytes: heapUsed/RSS sampled at named checkpoints, peakRss is the OS process high-water mark so far. This does not measure transient V8 heap peaks between checkpoints.',
    sql: 'Startup SQL and bound EXPLAIN for first/second GET in independent workers using identical DB copies, excluded from all timed batches. Startup exec can include multiple SQL statements; schema-changing calls have before/after memory checkpoints. A separate 25-request diagnostic records native SQL time by statement.',
    order: 'Original, previous, candidate in round 1. Candidate, previous, original in round 2.',
  },
  sources: {}, runs: [],
};

function distribution(samples) {
  const sorted = [...samples].sort((a, b) => a - b);
  const quantile = q => precision(sorted[Math.ceil(sorted.length * q) - 1]);
  return { n: sorted.length, p50: quantile(.5), p95: quantile(.95), p99: quantile(.99),
    max: precision(sorted.at(-1)), samplesMs: samples.map(precision) };
}

async function describeDb(dataDir) {
  const path = join(dataDir, 'messenger.sqlite');
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    const schema = db.prepare("SELECT type,name,sql FROM sqlite_schema WHERE sql IS NOT NULL ORDER BY type,name").all();
    return { bytes: (await stat(path)).size, pageCount: db.prepare('PRAGMA page_count').get().page_count,
      pageSize: db.prepare('PRAGMA page_size').get().page_size,
      schemaSha256: hash(JSON.stringify(schema)), indexes: schema.filter(row => row.type === 'index').map(row => row.name) };
  } finally { db.close(); }
}

async function serve(source, dataDir, path, diagnostic, firstOnly = false) {
  const startupStart = performance.now();
  const worker = fork(join(bench, 'http-worker.mjs'), [source, dataDir, '', '', diagnostic ? 'message-first-sql' : 'message-first'], {
    stdio: ['ignore', 'inherit', 'inherit', 'ipc'], windowsHide: true,
  });
  const exit = once(worker, 'exit').then(([code, signal]) => ({ code, signal }));
  async function receive(command) {
    const next = once(worker, 'message').then(([value]) => value);
    if (command) worker.send(command);
    const value = await Promise.race([next, exit]);
    if ('signal' in value || value.error) throw Error(value.error || 'Server exited: ' + JSON.stringify(value));
    return value;
  }
  try {
    const ready = await receive();
    const startupMs = precision(performance.now() - startupStart);
    async function request() {
      const response = await fetch(ready.origin + path, {
        headers: { 'x-fixture-user': 'actor', origin: 'http://127.0.0.1', 'x-csrf-token': 'fixture-csrf' },
      });
      const body = await response.json();
      assert.equal(response.status, 200);
      return body;
    }
    function check(body) {
      assert.equal(body.messages.length, 50);
      assert.equal(body.hasMore, true);
      const bytes = Buffer.from(JSON.stringify(body));
      const actual = { bytes: bytes.length, sha256: hash(bytes) };
      expectedBody ??= actual;
      assert.deepEqual(actual, expectedBody, 'Message JSON, including array order, changed');
      return actual;
    }
    if (diagnostic) {
      async function tracedRequest() {
        await receive('trace');
        const body = await request();
        const sql = await receive('collect');
        return { body: check(body), ...sql };
      }
      assert.ok(ready.startupSql.some(entry => entry.memory?.length), 'Missing startup memory checkpoints');
      const first = await tracedRequest();
      const second = await tracedRequest();
      await receive('start-sql-timing');
      let body;
      const count = 25;
      for (let i = 0; i < count; i++) body = await request();
      const { durations } = await receive('collect-sql-timing');
      check(body);
      return { startupSql: ready.startupSql, first, second, warmSqlDurations: { count, statements: durations } };
    }
    const startFirst = performance.now();
    const firstBody = await request();
    const firstMs = precision(performance.now() - startFirst);
    const phases = ready.phases;
    phases.firstResponse = (await receive({ phase: 'firstResponse' })).phase;
    const body = check(firstBody);
    if (firstOnly) return { startupMs, firstMs, peakRss: phases.firstResponse.peakRss, body };
    const batches = {};
    for (const count of [100, 500]) {
      const times = [];
      let lastBody;
      for (let i = 0; i < count; i++) {
        const start = performance.now();
        lastBody = await request();
        times.push(performance.now() - start);
      }
      phases['after' + count] = (await receive({ phase: 'after' + count })).phase;
      check(lastBody);
      batches[count] = distribution(times);
    }
    return { startupMs, firstMs, phases, batches, body };
  } finally {
    if (worker.connected) {
      worker.send('stop');
      const timeout = setTimeout(() => worker.kill(), 10000);
      try { const result = await exit; assert.equal(result.code, 0); } finally { clearTimeout(timeout); }
    }
  }
}

async function freshCopy(seedDir, name) {
  const directory = join(root, name);
  await mkdir(directory);
  await copyFile(join(seedDir, 'messenger.sqlite'), join(directory, 'messenger.sqlite'));
  return directory;
}

try {
  const sources = {
    original: await extractBackend(repo, original, join(root, 'original')),
    previous: await extractBackend(repo, previous, join(root, 'previous')),
    candidate: join(root, 'candidate', 'server.mjs'),
  };
  for (const tag of ['original','previous','candidate']) {
    const path = dirname(sources[tag]);
    report.sources[tag] = tag === 'candidate' ? await snapshotSources(dirname(bench), path) : await snapshotSources(path);
  }
  const seed = join(root, 'seed');
  await mkdir(seed);
  const fixture = await createFixture({ dataDir: seed, serverUrl: pathToFileURL(sources.original) });
  assert.equal(hash(await readFile(join(seed, 'messenger.sqlite'))), seedSha256, 'Old fixture bytes diverged from published run');
  await writeFile(join(root, 'fixture.json'), JSON.stringify(fixture));
  report.seed = await describeDb(seed);
  const path = '/api/channels/' + encodeURIComponent(fixture.room) + '/messages';
  // Warm Node's parent-side fetch implementation without making any request to
  // the server under test. Its very first real HTTP request remains cold.
  const calibration = createServer((_req, res) => { res.end('{}'); });
  await new Promise((done, fail) => calibration.once('error', fail).listen(0, '127.0.0.1', done));
  try {
    const response = await fetch('http://127.0.0.1:' + calibration.address().port);
    await response.json();
  } finally {
    await new Promise(done => { calibration.close(done); calibration.closeIdleConnections(); });
  }
  if (freshProcesses) {
    const directories = {};
    const tags = ['original', 'candidate'];
    report.protocol = {
      samples: 'One genuine first GET per newly launched Node process, including loopback and client JSON decoding. Alternate version order for each pair. Each version reopens its own migrated copy of the same original fixture.',
      memory: 'Per-process OS peak resident set in bytes through its first response. No warm GETs, instrumentation or forced GC.',
      setup: 'One discarded worker per version opens the legacy fixture and completes schema upgrades. Exclude both setup workers from all reported percentiles.',
    };
    for (const tag of tags) {
      directories[tag] = await freshCopy(seed, tag === 'original' ? 'db-before' : 'db-after');
      await serve(sources[tag], directories[tag], path, false, true);
    }
    for (let pair = 0; pair < freshProcesses; pair++) {
      const order = pair % 2 ? ['candidate', 'original'] : tags;
      for (const tag of order) {
        const first = await serve(sources[tag], directories[tag], path, false, true);
        report.runs.push({ round: pair + 1, order, tag, ...first });
      }
    }
    report.distributions = Object.fromEntries(tags.map(tag => {
      const measured = report.runs.filter(row => row.tag === tag);
      return [tag, { first: distribution(measured.map(row => row.firstMs)), startup: distribution(measured.map(row => row.startupMs)),
        maxPeakRss: Math.max(...measured.map(row => row.peakRss)) }];
    }));
  }
  const orders = freshProcesses ? [] : preliminary ? [['original','candidate']] : [['original','previous','candidate'], ['candidate','previous','original']];
  for (const [index, order] of orders.entries()) {
    for (const tag of order) {
      const source = sources[tag];
      const dataDir = await freshCopy(seed, tag === 'original' ? 'db-before' : 'db-after');
      const cold = await serve(source, dataDir, path, false);
      const dbAfterCold = await describeDb(dataDir);
      const restart = await serve(source, dataDir, path, false);
      const dbAfterRestart = await describeDb(dataDir);
      assert.equal(dbAfterRestart.schemaSha256, dbAfterCold.schemaSha256);
      await rm(dataDir, { recursive: true });
      const traceDir = await freshCopy(seed, 'db-trace');
      const coldTrace = await serve(source, traceDir, path, true);
      const restartTrace = await serve(source, traceDir, path, true);
      await rm(traceDir, { recursive: true });
      report.runs.push({ round: index + 1, order, tag, path, cold, restart, dbAfterCold, dbAfterRestart, coldTrace, restartTrace });
      await writeFile(output, JSON.stringify(report, null, 2) + '\n');
      console.error('round=' + (index + 1) + ' ' + tag + ' cold start=' + cold.startupMs + 'ms; first=' + cold.firstMs
        + 'ms; warm p95=' + cold.batches[500].p95 + 'ms; restart p95=' + restart.batches[500].p95 + 'ms');
    }
  }
  report.complete = true;
  report.response = expectedBody;
  await writeFile(output, JSON.stringify(report, null, 2) + '\n');
} finally {
  assert.equal(dirname(root), tempRoot);
  assert.match(basename(root), /^synk-sql-profile-/);
  await rm(root, { recursive: true, force: true });
}
