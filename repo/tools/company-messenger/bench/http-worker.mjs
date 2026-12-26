import assert from 'node:assert/strict';
import { readFile, realpath } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { startTrace } from './sql-trace.mjs';
import { pathToFileURL } from 'node:url';

// This isolated process serves only the benchmark. Keep dates in response bodies,
// calendar groupings, expiration checks and lag calculations identical in both builds.
const fixedTime = Date.parse('2026-12-02T03:00:00.000Z');
const RealDate = Date;
globalThis.Date = class extends RealDate {
  constructor(...args) { super(...(args.length ? args : [fixedTime])); }
  static now() { return fixedTime; }
};

assert.ok(process.send, 'Launch through profile.mjs');
const [modulePath, directory, serviceId, writeId, mode] = process.argv.slice(2);
const phases = mode === 'message-first' ? {} : null;
function phase(name) {
  if (!phases) return;
  const { rss, heapUsed, heapTotal, external, arrayBuffers } = process.memoryUsage();
  phases[name] = { elapsedMs: performance.now(), rss, heapUsed, heapTotal, external, arrayBuffers,
    peakRss: process.resourceUsage().maxRSS * 1024 };
}
phase('workerEntry');
const dataDir = await realpath(directory);
const root = dirname(dataDir);
assert.equal(dirname(root), await realpath(tmpdir()));
assert.match(basename(root), /^synk-sql-profile-/);
assert.match(basename(dataDir), mode === 'message-first-sql' ? /^db-trace$/ : /^db-(before|after)$/);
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
const writes = writeId ? await import('./write-cases.mjs') : null;
if (writes) {
  assert.ok(['send-message', 'create-task'].includes(writeId));
  writes.installFixtureUuids();
}
phase('fixtureLoaded');
const { createMessenger } = await import(pathToFileURL(modulePath));
phase('serverImported');
const traceSqlCalls = mode === 'message-first-sql' ? (await import('./startup-probe.mjs')).traceSqlCalls : null;
const stopStartupTrace = traceSqlCalls?.({ schema: true });
const app = createMessenger({ dataDir, port: 0, integration, platformUrl: origin,
  voice: { enabled: false }, driveStorage: { active: async () => null }, backgroundJobsEnabled: false });
phase('appCreated');
await app.startMounted();
phase('mounted');
const startupSql = stopStartupTrace?.();
const originalLastId = writes ? app.db.prepare('SELECT MAX(id) AS id FROM messages').get().id : null;
let server = app.server;
if (serviceId) {
  let invoke;
  if (['push-producer', 'weekly-summary'].includes(serviceId)) {
    const { createProducerCases } = await import('./producer-cases.mjs');
    invoke = await createProducerCases({ app, fixture: data });
  } else {
    assert.ok(['voice-audit', 'voice-state', 'push-discovery'].includes(serviceId));
    const { createServiceCases } = await import('./service-cases.mjs');
    invoke = await createServiceCases({ db: app.db, serverUrl: pathToFileURL(modulePath), fixture: data });
  }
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
  phase('listening');
  process.send({ origin: origin + ':' + server.address().port, ...(phases ? { phases } : {}), ...(startupSql ? { startupSql } : {}), idleRssKiB: process.memoryUsage.rss() / 1024 });
});
let finishTrace, finishDurations;
process.on('message', async message => {
  try {
    if (message === 'start-sql-timing' && traceSqlCalls) {
      finishDurations = traceSqlCalls();
      process.send({ ready: true });
    } else if (message === 'collect-sql-timing' && finishDurations) {
      const durations = finishDurations();
      finishDurations = null;
      process.send({ durations });
    } else if (message?.phase && phases) {
      assert.ok(['firstResponse', 'after100', 'after500'].includes(message.phase));
      phase(message.phase);
      process.send({ phase: phases[message.phase] });
    } else if (message === 'created-rows') {
      process.send({ rows: writes.captureCreatedRows(app.db, originalLastId) });
    } else if (message === 'peak') {
      process.send({ peakRssKiB: process.resourceUsage().maxRSS });
    } else if (message === 'prepare-inbox') {
      // Concentrated synthetic notifications already have a read timestamp.
      // Re-open one pre-existing item from a departed room in both private copies.
      const row = app.db.prepare('SELECT n.id FROM notifications n JOIN messages m ON m.id=n.message_id WHERE n.user_id=? AND n.read_at IS NOT NULL AND NOT EXISTS(SELECT 1 FROM memberships s WHERE s.user_id=n.user_id AND s.channel_id=m.channel_id) ORDER BY n.id LIMIT 1').get(data.messengerActor);
      assert.ok(row);
      app.db.prepare('UPDATE notifications SET read_at=NULL WHERE id=?').run(row.id);
      process.send({ id: row.id });
    } else if (message === 'inbox-state') {
      const rows = app.db.prepare('SELECT n.id,n.user_id,n.read_at,m.channel_id FROM notifications n JOIN messages m ON m.id=n.message_id ORDER BY n.id').all();
      const own = rows.filter(row => row.user_id === data.messengerActor);
      const joined = new Set(app.db.prepare('SELECT channel_id FROM memberships WHERE user_id=?').all(data.messengerActor).map(row => row.channel_id));
      const hidden = own.filter(row => !joined.has(row.channel_id));
      const hash = values => createHash('sha256').update(JSON.stringify(values)).digest('hex');
      process.send({ state: {
        count: rows.length, all: hash(rows), ownUnread: own.filter(row => !row.read_at).length,
        hiddenUnread: hidden.filter(row => !row.read_at).length, hidden: hash(hidden),
        others: hash(rows.filter(row => row.user_id !== data.messengerActor)),
      } });
    } else if (message === 'reset-unread') {
      const reset = app.db.prepare('UPDATE notifications SET read_at=NULL WHERE id=? AND user_id=? AND read_at IS NOT NULL').run(data.notificationId, data.messengerActor);
      assert.equal(reset.changes, 1);
      process.send({ ready: true });
    } else if (typeof message === 'object' && message.state) {
      const required = {
        'save-message': ['SELECT created_at FROM saved_messages WHERE message_id=? AND user_id=?', data.messageId, data.messengerActor],
        'mark-read': ['SELECT last_read FROM memberships WHERE channel_id=? AND user_id=?', data.room, data.messengerActor],
        'read-notification': ['SELECT read_at FROM notifications WHERE id=? AND user_id=?', data.notificationId, data.messengerActor],
      }[message.state];
      const [sql, ...args] = required;
      process.send({ state: app.db.prepare(sql).get(...args) ?? null });
    } else if (message === 'trace') {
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
