import assert from 'node:assert/strict';
import { readFile, realpath } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { DatabaseSync, StatementSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';

// This isolated process serves only the benchmark. Keep dates in response bodies,
// calendar groupings, expiration checks and lag calculations identical in both builds.
const fixedTime = Date.parse('2026-12-02T03:00:00.000Z');
const RealDate = Date;
globalThis.Date = class extends RealDate {
  constructor(...args) { super(...(args.length ? args : [fixedTime])); }
  static now() { return fixedTime; }
};

function startTrace(db) {
  const plans = new Map();
  const restorers = [];
  let statements = 0;
  let prepares = 0;
  function record(sql, args) {
    let record = plans.get(sql);
    if (!record) {
      record = { sql, args, calls: 0, rows: 0, fullScanSteps: 0, sorts: 0 };
      plans.set(sql, record);
    }
    record.calls++;
    statements++;
    return record;
  }
  function replace(proto, key, wrap) {
    const original = proto[key];
    proto[key] = wrap(original);
    restorers.push(() => { proto[key] = original; });
  }
  replace(DatabaseSync.prototype, 'prepare', original => function (...args) {
    prepares++;
    return original.apply(this, args);
  });
  replace(DatabaseSync.prototype, 'exec', original => function (sql) {
    record(sql, []);
    return original.call(this, sql);
  });
  for (const method of ['all', 'get', 'run', 'iterate']) {
    replace(StatementSync.prototype, method, original => function (...args) {
      const entry = record(this.sourceSQL, args);
      const steps = this.stat?.('fullscanStep') ?? 0;
      const sorts = this.stat?.('sort') ?? 0;
      const result = original.apply(this, args);
      entry.rows += method === 'all' ? result.length : Number(method === 'get' && result !== undefined);
      entry.fullScanSteps += (this.stat?.('fullscanStep') ?? 0) - steps;
      entry.sorts += (this.stat?.('sort') ?? 0) - sorts;
      return result;
    });
  }
  return () => {
    for (const restore of restorers.reverse()) restore();
    const queries = [];
    for (const { args, ...entry } of plans.values()) {
      // Run plans only after restoring prototypes. Bind the first real request's
      // parameters, including its IN lists and LIKE expressions.
      const plan = /^(?:SELECT|WITH|INSERT|UPDATE|DELETE|REPLACE)\b/i.test(entry.sql.trim())
        ? db.prepare('EXPLAIN QUERY PLAN ' + entry.sql).all(...args).map(row => row.detail) : [];
      queries.push({ ...entry, plan });
    }
    return { statements, prepares, queries };
  };
}

assert.ok(process.send, 'Launch through profile.mjs');
const [modulePath, directory, serviceId] = process.argv.slice(2);
const dataDir = await realpath(directory);
const root = dirname(dataDir);
assert.equal(dirname(root), await realpath(tmpdir()));
assert.match(basename(root), /^synk-sql-profile-/);
assert.match(basename(dataDir), /^db-(before|after)$/);
const dbFile = join(dataDir, 'messenger.sqlite');
assert.equal(resolve(await realpath(dbFile)), resolve(dbFile));
const data = JSON.parse(await readFile(join(root, 'fixture.json'), 'utf8'));
const origin = 'http://127.0.0.1';
const integration = {
  origin, directoryRevision: () => 1, listUsers: () => data.roster, listTeams: () => data.teams,
  authenticate(req) {
    const who = req.headers['x-fixture-user'];
    const id = who === 'actor' ? data.actor : who === 'viewer' ? data.viewer : null;
    const profile = data.roster.find(user => user.id === id);
    if (!profile) return null;
    return { companyUserId: id, role: profile.role, token: 'fixture-' + id, csrfToken: 'fixture-csrf',
      canManage: profile.role === 'admin', canWrite: profile.role !== 'viewer', parentOrigin: origin };
  },
};
const { createMessenger } = await import(pathToFileURL(modulePath));
const app = createMessenger({ dataDir, port: 0, integration, platformUrl: origin,
  voice: { enabled: false }, driveStorage: { active: async () => null }, backgroundJobsEnabled: false });
await app.startMounted();
let server = app.server;
if (serviceId) {
  assert.ok(['voice-audit', 'voice-state', 'push-discovery'].includes(serviceId));
  const { createServiceCases } = await import('./service-cases.mjs');
  const invoke = await createServiceCases({ db: app.db, serverUrl: pathToFileURL(modulePath), fixture: data });
  server = createServer(async (req, res) => {
    try {
      assert.equal(req.url, '/bench/' + serviceId);
      const value = await invoke(serviceId);
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(value));
    } catch (error) {
      res.writeHead(500, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: error.stack }));
    }
  });
}
server.listen(0, '127.0.0.1', () => {
  process.send({ origin: origin + ':' + server.address().port, idleRssKiB: process.memoryUsage.rss() / 1024 });
});
let finishTrace;
process.on('message', async message => {
  try {
    if (message === 'trace') {
      const peakRssKiB = process.resourceUsage().maxRSS;
      finishTrace = startTrace(app.db);
      process.send({ peakRssKiB });
    } else if (message === 'collect') {
      const result = finishTrace();
      finishTrace = undefined;
      process.send(result);
    } else if (message === 'stop') {
      if (server !== app.server) {
        await new Promise(done => { server.close(done); server.closeIdleConnections(); });
      }
      await app.close();
      process.disconnect();
    }
  } catch (error) {
    process.send({ error: error.stack });
  }
});
