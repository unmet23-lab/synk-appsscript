import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { copyFile, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { getHeapStatistics } from 'node:v8';
import { createFixture } from './fixture.mjs';
import { extractBackend, snapshotSources } from './source-snapshot.mjs';

const { output } = parseArgs({ options: { output: { type: 'string' } } }).values;
assert.ok(output, 'Supply --output <result.json>');
assert.ok(global.gc && process.threadCpuUsage && typeof getHeapStatistics().total_allocated_bytes === 'number',
  'Use Node 26.13 or later with --expose-gc, V8 total_allocated_bytes and process.threadCpuUsage');
const original = '6f8e2306f7df8638a1ecd8320369da9737bdbc5c';
const previous = '082491e84402fcfbe617a26973d1838110a95f54';
const publishedSeed = '30a9287ca0cfba98943cc3cc9fcd77aee67da4b106e1ba8912fd5bc2dc63436a';
const clock = '2026-12-02T03:00:00.000Z';
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const bench = dirname(fileURLToPath(import.meta.url)), repo = resolve(bench, '../../..');
const temp = await realpath(tmpdir()), root = await mkdtemp(join(temp, 'synk-message-shape-'));
const versions = ['original', 'previous', 'candidate'], pages = ['first','previous'];
const blocks = 16, iterations = 300, openApps = [];
const report = { node: process.version, platform: process.platform, arch: process.arch, original, previous,
  clock, blocks, iterations, complete: false, sources: {}, contracts: {}, samples: [],
  protocol: 'Two real HTTP pages of 50 rows per build; exact data checked before and after measurement. Timed path starts from preloaded source rows, runs the actual enrichment queries and object shaping, excludes authentication, HTTP and JSON serialization. Thread CPU is user + system on this thread. V8 total_allocated_bytes measures allocations, not retained heap or peak RSS. Eight forward/reverse pairs; GC before each timed block outside counters.',
};

function measure(shape, rows, actor) {
  global.gc();
  const allocatedStart = getHeapStatistics().total_allocated_bytes;
  const cpuStart = process.threadCpuUsage(), start = performance.now();
  for (let i = 0; i < iterations; i++) shape(rows, actor);
  const elapsedMs = performance.now() - start, cpu = process.threadCpuUsage(cpuStart);
  const allocatedBytes = getHeapStatistics().total_allocated_bytes - allocatedStart;
  return { elapsedMs, threadUserUs: cpu.user, threadSystemUs: cpu.system, allocatedBytes,
    msPerPage: elapsedMs / iterations, cpuMsPerPage: (cpu.user + cpu.system) / 1000 / iterations,
    bytesPerPage: allocatedBytes / iterations };
}

try {
  const paths = {
    original: await extractBackend(repo, original, join(root, 'original')),
    previous: await extractBackend(repo, previous, join(root, 'previous')),
    candidate: join(root, 'candidate', 'server.mjs'),
  };
  for (const version of versions) {
    const dir = dirname(paths[version]);
    report.sources[version] = version === 'candidate' ? await snapshotSources(dirname(bench), dir) : await snapshotSources(dir);
  }
  const seed = join(root, 'seed'); await mkdir(seed);
  const fixture = await createFixture({ dataDir: seed, serverUrl: pathToFileURL(paths.original) });
  const seedFile = join(seed, 'messenger.sqlite');
  report.fixtureSha256 = sha(await readFile(seedFile));
  assert.equal(report.fixtureSha256, publishedSeed, 'Use the exact original synthetic DB');
  const RealDate = Date;
  globalThis.Date = class extends RealDate {
    constructor(...args) { super(...(args.length ? args : [clock])); }
    static now() { return RealDate.parse(clock); }
  };
  const goldHttp = {}, goldObject = {}, versionsUnderTest = {};
  for (const tag of versions) {
    const target = paths[tag], src = await readFile(target, 'utf8');
    const slot = 'server, db, handler, startMounted: initialize, disconnectRevoked,';
    assert.equal(src.split(slot).length, 2, 'Missing or ambiguous test accessor location');
    await writeFile(target, src.replace(slot, slot + ' benchShapePage: collaboration.messageShapes,'));
    // Seed creation already imported the unmodified original module.
    const url = pathToFileURL(target); url.searchParams.set('bench', 'shape');
    const { createMessenger } = await import(url.href);
    const dataDir = join(root, 'db-' + tag); await mkdir(dataDir);
    await copyFile(seedFile, join(dataDir, 'messenger.sqlite'));
    const actor = fixture.roster.find(u => u.id === fixture.actor), origin = 'http://127.0.0.1';
    const app = createMessenger({ dataDir, port: 0, platformUrl: origin, backgroundJobsEnabled: false,
      driveStorage: { active: async () => null }, voice: { enabled: false }, integration: {
        origin, directoryRevision: () => 1, listTeams: () => fixture.teams, listUsers: () => fixture.roster,
        authenticate: () => ({ companyUserId: actor.id, role: actor.role, token: 'fixture-' + actor.id,
          csrfToken: 'fixture-csrf', canWrite: actor.role !== 'viewer', canManage: actor.role === 'admin', parentOrigin: origin }),
      } });
    openApps.push(app); await app.startMounted();
    await new Promise((done, fail) => app.server.once('error', fail).listen(0, '127.0.0.1', done));
    const endpoint = origin + ':' + app.server.address().port + '/api/channels/' + fixture.room + '/messages';
    const inputs = {}, shapes = {};
    let cursor;
    for (const page of pages) {
      const response = await fetch(endpoint + (cursor ? '?before=' + cursor : ''), { headers: { origin } });
      assert.equal(response.status, 200);
      const bytes = Buffer.from(await response.arrayBuffer()), value = JSON.parse(bytes);
      assert.equal(value.hasMore, true); assert.equal(value.messages.length, 50);
      goldHttp[page] ??= value;
      assert.deepEqual(value, goldHttp[page], tag + ' HTTP ' + page);
      const ids = value.messages.map(row => row.id);
      inputs[page] = app.db.prepare('SELECT m.* FROM json_each(?) j JOIN messages m ON m.id=j.value ORDER BY j.key')
        .all(JSON.stringify(ids));
      assert.deepEqual(inputs[page].map(row => String(row.id)), ids);
      shapes[page] = app.benchShapePage(inputs[page], fixture.messengerActor);
      assert.deepEqual(JSON.parse(JSON.stringify(shapes[page])), value.messages);
      goldObject[page] ??= shapes[page];
      assert.deepEqual(shapes[page], goldObject[page], tag + ' shaped ' + page);
      const evidence = { status: response.status, sha256: sha(bytes), ids };
      report.contracts[page] ??= evidence;
      assert.deepEqual(evidence, report.contracts[page]);
      cursor = ids[0];
    }
    assert.deepEqual(report.contracts.first.ids.filter(id => report.contracts.previous.ids.includes(id)), []);
    await new Promise(done => { app.server.close(done); app.server.closeIdleConnections(); });
    versionsUnderTest[tag] = { shape: app.benchShapePage, inputs };
  }
  const actor = fixture.messengerActor;
  for (const { shape, inputs } of Object.values(versionsUnderTest)) {
    for (let i = 0; i < 20; i++) for (const page of pages) shape(inputs[page], actor);
  }
  for (let block = 0; block < blocks; block++) {
    const order = block % 2 ? [...versions].reverse() : versions;
    const pageOrder = block % 2 ? [...pages].reverse() : pages;
    for (const tag of order) for (const page of pageOrder) {
      const { shape, inputs } = versionsUnderTest[tag];
      report.samples.push({ block: block + 1, order, tag, page, ...measure(shape, inputs[page], actor) });
    }
  }
  for (const tag of versions) for (const page of pages) {
    const { shape, inputs } = versionsUnderTest[tag];
    assert.deepEqual(shape(inputs[page], actor), goldObject[page], tag + ' after measurement ' + page);
  }
  report.complete = true;
  await writeFile(output, JSON.stringify(report, null, 2) + '\n');
  console.log('Verified 2 HTTP pages and 16 blocks per page/build. Wrote ' + output);
} finally {
  for (const app of openApps) await app.close();
  assert.equal(dirname(root), temp); assert.match(basename(root), /^synk-message-shape-/);
  await rm(root, { recursive: true, force: true });
}
