// node tools/company-messenger/bench/profile.mjs [--samples 100] [--output file.json]
import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { copyFile, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { DatabaseSync, StatementSync } from 'node:sqlite';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { createFixture } from './fixture.mjs';
import { cases } from './routes.mjs';
import { extraCases, extraIds, measureWrite } from './write-cases.mjs';

import { extractBackend, snapshotSources } from './source-snapshot.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, '../../..');
const options = parseArgs({ options: {
  samples: { type: 'string', default: '100' }, output: { type: 'string' },
  baseline: { type: 'string', default: '6f8e2306f7df8638a1ecd8320369da9737bdbc5c' },
  routes: { type: 'string' }, reference: { type: 'string' }, 'candidate-first': { type: 'boolean', default: false },
} }).values;
const samples = Number(options.samples);
assert.ok(Number.isSafeInteger(samples) && samples >= 1);
assert.match(options.baseline, /^[a-f0-9]{40}$/);
const selected = options.routes && options.routes.split(',');
const root = await mkdtemp(join(await realpath(tmpdir()), 'synk-sql-profile-'));
const output = options.output ? resolve(options.output) : null;
if (output && options.reference) assert.notEqual(output, resolve(options.reference));
const reference = options.reference ? JSON.parse(await readFile(resolve(options.reference), 'utf8')) : null;
const worker = join(here, 'http-worker.mjs');
const fixtureDir = join(root, 'fixture');
const sourceDir = resolve(here, '..');
const origin = 'http://127.0.0.1';
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const rounded = value => Math.round(value * 1000) / 1000;

function checkBody(entry, body) {
  assert.ok(body && typeof body === 'object', entry.id + ' response');
  if (entry.code) assert.equal(body.code, entry.code, entry.id);
  if (entry.nonempty) {
    const field = body[entry.nonempty];
    const populated = Array.isArray(field) ? field.length > 0 : Boolean(field);
    assert.ok(populated, entry.id + ' needs seeded ' + entry.nonempty);
    if (entry.maxItems) assert.ok(Array.isArray(field) && field.length <= entry.maxItems);
  }
}

async function run(entry, source, tag) {
  const dataDir = join(root, 'db-' + tag);
  await mkdir(dataDir);
  await copyFile(join(fixtureDir, 'messenger.sqlite'), join(dataDir, 'messenger.sqlite'));
  const child = fork(worker, [source, dataDir, entry.service ? entry.id : '', entry.newWrite ? entry.id : ''], {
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
    async function request(payload = entry.body, status = entry.status, reader = entry.as || 'actor', captureBytes = false) {
      const method = entry.method || 'GET';
      const response = await fetch(ready.origin + entry.path, { method, headers: {
        'x-fixture-user': reader, origin, 'x-csrf-token': entry.csrf || 'fixture-csrf',
        ...(method === 'GET' ? {} : { 'content-type': 'application/json' }),
      }, body: method === 'GET' ? undefined : JSON.stringify(payload ?? {}) });
      const bytes = captureBytes ? Buffer.from(await response.arrayBuffer()) : null;
      const body = bytes ? JSON.parse(bytes.toString('utf8')) : await response.json();
      if (response.status !== status) {
        assert.fail(entry.id + ' expected ' + status + ' received ' + response.status + ' ' + JSON.stringify(body).slice(0, 700));
      }
      return bytes ? { body, bytes } : body;
    }
    if (entry.id === 'alternating-readers' || entry.id === 'after-message-edit') {
      const initial = await request();
      assert.equal(initial.messages.length, 50);
      const id = initial.messages.at(-1).id;
      const writer = entry.id === 'after-message-edit' ? new DatabaseSync(join(dataDir, 'messenger.sqlite')) : null;
      try {
        const edit = writer?.prepare('UPDATE messages SET body=? WHERE id=?');
        const history = createHash('sha256');
        const times = [];
        let sql, peakRssKiB;
        for (let i = 0; i <= samples; i++) {
          const freshBody = 'Synthetic committed edit ' + i;
          if (edit) assert.equal(edit.run(freshBody, id).changes, 1);
          const reader = !edit && i % 2 === 0 ? 'viewer' : 'actor';
          if (i === samples) ({ peakRssKiB } = await receive('trace'));
          const start = performance.now();
          const { body, bytes } = await request(undefined, 200, reader, true);
          const elapsed = performance.now() - start;
          if (i === samples) sql = await receive('collect');
          else times.push(elapsed);
          assert.equal(body.messages.length, 50);
          assert.equal(body.messages.at(-1).id, id);
          if (edit) assert.equal(body.messages.at(-1).body, freshBody);
          history.update(String(bytes.length) + ':').update(bytes);
        }
        const sequenceHash = history.digest('hex');
        const sorted = [...times].sort((a,b) => a-b);
        const percentile = q => rounded(sorted[Math.ceil(sorted.length * q) - 1]);
        return { body: sequenceHash, state: null, metrics: { status: 200, bodySha256: sequenceHash, resultItems: 50,
          p50: percentile(.5), p95: percentile(.95), p99: percentile(.99), samplesMs: times.map(rounded),
          idleRssKiB: ready.idleRssKiB, peakRssKiB, ...sql } };
      } finally { writer?.close(); }
    }
    if (entry.id === 'read-all') {
      const seeded = await receive('prepare-inbox');
      const initial = (await receive('inbox-state')).state;
      const times = [];
      let timedPeak;
      if (samples > 1) {
        const reset = new DatabaseSync(join(dataDir, 'messenger.sqlite'));
        try {
          reset.exec('CREATE TEMP TABLE initially_unread (id TEXT PRIMARY KEY) WITHOUT ROWID');
          reset.prepare('INSERT INTO initially_unread SELECT id FROM notifications WHERE user_id=? AND read_at IS NULL').run(entry.userId);
          const restore = reset.prepare('UPDATE notifications SET read_at=NULL WHERE id IN (SELECT id FROM initially_unread) AND read_at IS NOT NULL');
          for (let i = 0; i <= samples; i++) {
            const start = performance.now();
            const response = await request();
            const elapsed = performance.now() - start;
            if (i > 0) times.push(elapsed);
            assert.deepEqual(response, { ok: true, unreadCount: 0 });
            assert.ok(restore.run().changes > 0);
          }
          assert.deepEqual((await receive('inbox-state')).state, initial);
          timedPeak = (await receive('peak')).peakRssKiB;
        } finally { reset.close(); }
      }
      await receive('trace');
      const body = await request();
      const { peakRssKiB } = await receive('peak');
      const sql = await receive('collect');
      const written = (await receive('inbox-state')).state;
      assert.deepEqual(body, { ok: true, unreadCount: 0 });
      assert.equal(initial.count, 20000);
      assert.equal(written.count, initial.count);
      assert.ok(initial.ownUnread > written.ownUnread);
      assert.ok(initial.hiddenUnread > 0);
      assert.equal(written.hidden, initial.hidden);
      assert.equal(written.others, initial.others);
      const sorted = [...times].sort((a, b) => a - b);
      const percentile = q => sorted.length ? rounded(sorted[Math.ceil(sorted.length * q) - 1]) : null;
      return { body, state: { seeded, initial, written }, metrics: {
        status: entry.status, bodySha256: digest(JSON.stringify(body)), idleRssKiB: ready.idleRssKiB,
        peakRssKiB: timedPeak ?? peakRssKiB, samplesMs: times.map(rounded), p50: percentile(.5), p95: percentile(.95), p99: percentile(.99), ...sql,
      } };
    }
    if (entry.newWrite) return await measureWrite({ entry, receive, request, samples, idleRssKiB: ready.idleRssKiB });
    // Transport, V8 and prepared statements warm up before the uninstrumented timings.
    const recordsState = ['save-message', 'mark-read', 'read-notification'].includes(entry.id);
    const inspectState = async () => (await receive({ state: entry.id })).state;
    const initial = recordsState ? await inspectState() : null;
    const expected = await request();
    const written = recordsState ? await inspectState() : null;
    const state = recordsState ? { initial, written } : null;
    if (entry.id === 'save-message') assert.ok(written?.created_at);
    if (entry.id === 'mark-read') assert.ok(written.last_read >= Number(entry.body.messageId));
    if (entry.id === 'read-notification') {
      assert.equal(initial.read_at, null);
      assert.equal(written.read_at, report.clock);
    }
    checkBody(entry, expected);
    const times = [];
    if (!entry.contractOnly) {
      for (let round = 0; round < samples; round++) {
        if (entry.id === 'read-notification') await receive('reset-unread');
        const t0 = performance.now();
        await request();
        times.push(performance.now() - t0);
      }
    }
    // Snapshot the kernel's process high-water mark before SQL collection and EXPLAIN.
    if (entry.id === 'read-notification') await receive('reset-unread');
    const { peakRssKiB } = await receive('trace');
    assert.deepEqual(await request(), expected, entry.id + ' repeated response');
    const sql = await receive('collect');
    const sorted = [...times].sort((a, b) => a - b);
    const percentile = q => sorted.length ? rounded(sorted[Math.ceil(q * sorted.length) - 1]) : null;
    return {
      body: expected, state,
      metrics: { status: entry.status, resultItems: Array.isArray(expected[entry.nonempty]) ? expected[entry.nonempty].length : null, bodySha256: digest(JSON.stringify(expected)),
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
  architecture: process.arch, sqliteStatementStats: typeof StatementSync.prototype.stat === 'function', samples, clock: '2026-12-02T03:00:00.000Z', complete: false, verified: 0,
  measurement: {
    latency: 'Nearest-rank milliseconds over sequential loopback requests through JSON decoding after one warmup. Services use a local test HTTP adapter.',
    memory: 'OS-reported peak resident set (KiB) of a separate server process per scenario and version, from startup through warm timings, prior to SQL instrumentation. Includes schema migration, SQLite cache, Node and service setup; not incremental request allocations. Client excluded.',
    sql: 'One extra request, including transactions/SAVEPOINT/RELEASE. Counts executed prepared statements and db.exec calls. Per distinct SQL: first bound plan, actual returned rows, SQLite fullscanStep and sort statistics.',
    notificationRead: 'Each measured and traced read starts with read_at=NULL, restored outside timing and SQL tracing.',
    newWrites: 'Each sample sends a new deterministic request ID, then retries that same ID. HTTP 201 and 200 timings and SQL are recorded separately. The pair totals cover both requests. The first warmup and final trace pair also persist one record each.',
    equivalence: 'Exact JSON object equality including array order, expected HTTP status and nonempty seeded fields. Successful writes also compare the affected SQLite record before and after the first request.',
  }, results: [] };
try {
  const baseline = await extractBackend(repo, options.baseline, join(root, 'baseline'));
  const currentDir = join(root, 'candidate');
  const current = join(currentDir, 'server.mjs');
  report.source = {
    before: await snapshotSources(dirname(baseline)),
    after: await snapshotSources(sourceDir, currentDir),
  };
  await mkdir(fixtureDir);
  const fixture = await createFixture({ dataDir: fixtureDir, serverUrl: pathToFileURL(baseline) });
  const seedFile = join(fixtureDir, 'messenger.sqlite');
  const db = new DatabaseSync(seedFile, { readOnly: true });
  try {
    fixture.previousCursor = db.prepare('SELECT id FROM messages WHERE channel_id=? ORDER BY id DESC LIMIT 1 OFFSET 49').get(fixture.room).id;
    fixture.notificationId = db.prepare('SELECT n.id FROM notifications n JOIN messages m ON m.id=n.message_id WHERE n.user_id=? AND m.channel_id=? AND n.read_at IS NULL LIMIT 1').get(fixture.messengerActor, fixture.room).id;
    fixture.colleague = db.prepare('SELECT user_id FROM memberships WHERE channel_id=? AND user_id>? ORDER BY user_id LIMIT 1').get(fixture.room, fixture.messengerActor).user_id;
    const tables = ['users', 'channels', 'messages', 'message_tasks', 'notifications'];
    report.fixture = Object.fromEntries(tables.map(table => [table, db.prepare('SELECT count(*) AS n FROM ' + table).get().n]));
    report.sqliteVersion = db.prepare('SELECT sqlite_version() AS v').get().v;
  } finally { db.close(); }
  report.fixtureSha256 = digest(await readFile(seedFile));
  await writeFile(join(root, 'fixture.json'), JSON.stringify(fixture));
  // The longer first-send/retry benchmark has its own report and can be selected independently.
  const allCases = cases(fixture);
  for (const id of ['alternating-readers', 'after-message-edit']) {
    if (selected?.includes(id)) allCases.push({ id, path: '/api/channels/' + fixture.room + '/messages', status: 200 });
  }
  if (selected?.includes('read-all')) {
    allCases.push({ id: 'read-all', path: '/api/notifications/read-all', method: 'POST', status: 200,
      userId: fixture.messengerActor, contractOnly: samples === 1 });
  }
  if (selected?.some(id => extraIds.includes(id))) allCases.push(...extraCases(fixture, fixture.colleague));
  const scenarios = allCases.filter(entry => !selected || selected.includes(entry.id));
  if (selected) assert.equal(scenarios.length, new Set(selected).size, 'Unknown route id');
  if (reference) {
    assert.equal(reference.complete, true, 'Use a completed reference report');
    assert.equal(reference.verified, reference.planned);
    for (const key of ['fixtureSha256', 'baseline', 'clock', 'node', 'sqliteVersion', 'platform', 'architecture']) {
      assert.equal(reference[key], report[key], 'Reference mismatch: ' + key);
    }
    assert.equal(reference.source.before.sha256, report.source.before.sha256, 'Reference baseline files changed');
    report.reference = { filename: basename(options.reference), sha256: digest(await readFile(resolve(options.reference))),
      baselineSamples: reference.samples, candidateSamples: samples,
      comparison: 'Reused baseline timing/SQL; candidate response hashes and SQLite write results compared to the completed reference.' };
  }
  report.planned = scenarios.length;
  async function saveProgress() {
    if (output) await writeFile(output, JSON.stringify(report, null, 2) + '\n');
  }
  await saveProgress();
  for (const [i, entry] of scenarios.entries()) {
    const pair = {};
    const firstCandidate = Boolean(i % 2) !== options['candidate-first'];
    const order = reference ? ['after'] : firstCandidate ? ['after', 'before'] : ['before', 'after'];
    if (reference) {
      const previous = reference.results.find(row => row.id === entry.id);
      assert.ok(previous?.equivalent, 'Missing verified reference: ' + entry.id);
      assert.equal(previous.method, entry.method || 'GET');
      assert.equal(previous.path, entry.path);
      pair.before = { metrics: previous.before, state: previous.writeState };
      pair.after = await run(entry, current, 'after');
      assert.deepEqual(pair.after.metrics.status, previous.before.status, entry.id + ' changed HTTP status');
      assert.equal(pair.after.metrics.bodySha256, previous.before.bodySha256, entry.id + ' changed HTTP JSON bytes');
    } else {
      for (const tag of order) pair[tag] = await run(entry, tag === 'before' ? baseline : current, tag);
      assert.deepEqual(pair.after.body, pair.before.body, entry.id + ' changed HTTP response');
    }
    assert.deepEqual(pair.after.state, pair.before.state, entry.id + ' changed SQLite result');
    report.results.push({ order, writeState: pair.after.state, id: entry.id, method: entry.method || 'GET', path: entry.path, contractOnly: Boolean(entry.contractOnly),
      equivalent: true, before: pair.before.metrics, after: pair.after.metrics });
    report.verified = report.results.length;
    await saveProgress();
    console.error(entry.id + ' OK | SQL ' + pair.before.metrics.statements + ' -> ' + pair.after.metrics.statements
      + ' | p50 ' + pair.before.metrics.p50 + ' -> ' + pair.after.metrics.p50 + ' ms');
  }
  report.complete = report.verified === report.planned;
  await saveProgress();
  if (!output) console.log(JSON.stringify(report, null, 2));
} finally {
  assert.equal(dirname(root), await realpath(tmpdir()));
  assert.match(basename(root), /^synk-sql-profile-/);
  await rm(root, { recursive: true, force: true });
}
