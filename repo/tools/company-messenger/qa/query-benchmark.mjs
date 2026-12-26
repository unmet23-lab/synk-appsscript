// node tools/company-messenger/qa/query-benchmark.mjs [path/to/server.mjs]
// Only the module under test is selectable. All requests use an ephemeral
// loopback server backed by a fresh, synthetic SQLite database.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { DatabaseSync, StatementSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';

const target = process.argv[2] ? pathToFileURL(resolve(process.argv[2])) : new URL('../server.mjs', import.meta.url);
const { createMessenger } = await import(target);
const rounds = 7;
const visibleRoom = 'room-0';
const privateRoom = 'room-19';
const reader = 'person-1';
const created = '2026-01-01T00:00:00.000Z';

function seed(db, roster, people) {
  const insertUser = db.prepare('INSERT INTO users(id,username,name,role,password,created_at) VALUES(?,?,?,?,?,?)');
  const link = db.prepare('INSERT INTO company_identity_links VALUES(?,?,?)');
  const room = db.prepare("INSERT INTO channels(id,name,kind,scope,category,system_key,created_at) VALUES(?,?,'channel',?,?,?,?)");
  const member = db.prepare('INSERT INTO memberships(channel_id,user_id) VALUES(?,?)');
  const message = db.prepare('INSERT INTO messages(id,channel_id,user_id,body,created_at,reply_to_id,ack_required) VALUES(?,?,?,?,?,?,?)');
  const mention = db.prepare('INSERT INTO message_mentions VALUES(?,?)');
  const ack = db.prepare('INSERT INTO announcement_acks VALUES(?,?,?)');
  const reaction = db.prepare('INSERT INTO reactions VALUES(?,?,?)');
  const pin = db.prepare('INSERT INTO message_pins VALUES(?,?,?)');
  const saved = db.prepare('INSERT INTO saved_messages VALUES(?,?,?)');
  const task = db.prepare("INSERT INTO message_tasks(id,message_id,assignee_id,creator_id,title,status,created_at,updated_at) VALUES(?,?,?,?,?,'todo',?,?)");
  const notification = db.prepare("INSERT INTO notifications(id,user_id,message_id,kind,dedupe_key,created_at,read_at) VALUES(?,?,?,'mention',?,?,?)");
  const expectedNotifications = [];
  db.exec('BEGIN');
  try {
    for (let i = 0; i < people; i++) {
      const id = `person-${i}`, company = { id: `company-${i}`, name: `합성 구성원 ${i}`, role: i === 0 ? 'admin' : 'member' };
      roster.push(company);
      insertUser.run(id, id, company.name, i === 0 ? 'owner' : 'member', 'fixture-only', created);
      link.run(company.id, id, created);
    }
    for (let ch = 0; ch < 20; ch++) {
      const id = `room-${ch}`;
      room.run(id, `합성 대화방 ${ch}`, id === privateRoom ? 'private' : 'public', ch < 3 ? 'generic' : 'project', ['announcements', 'info', 'social'][ch] ?? null, created);
      for (let i = 0; i < people; i++) {
        if (id !== privateRoom || i === 0) member.run(id, `person-${i}`);
      }
    }
    for (let seq = 0; seq < 1000; seq++) {
      for (let ch = 0; ch < 20; ch++) {
        const id = seq * 20 + ch + 1, roomId = `room-${ch}`;
        const stamp = new Date(Date.parse(created) + id * 1000).toISOString();
        const author = ch === 0 || roomId === privateRoom ? 'person-0' : `person-${seq % people}`;
        const asksAck = ch === 0 && seq % 3 === 0;
        message.run(id, roomId, author, `합성 대화 ${id}`, stamp, seq > 0 && seq % 5 === 0 ? id - 20 : null, Number(asksAck));
        if (seq % 4 === 0 && roomId !== privateRoom) mention.run(id, reader);
        if (asksAck) ack.run(id, reader, stamp);
        if (seq % 7 === 0 && roomId !== privateRoom) reaction.run(id, reader, '👍');
        if (seq % 17 === 0) pin.run(id, author, stamp);
        if (seq % 19 === 0 && roomId !== privateRoom) saved.run(id, reader, stamp);
        if (seq % 23 === 0 && roomId !== privateRoom) task.run(`task-${id}`, id, reader, author, `합성 업무 ${id}`, stamp, stamp);
        if (seq % 100 === 0) {
          const item = `note-${id}`, readAt = seq % 300 === 0 ? stamp : null;
          notification.run(item, reader, id, item, stamp, readAt);
          if (roomId !== privateRoom) expectedNotifications.unshift({ id: item, unread: !readAt });
        }
      }
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  return expectedNotifications;
}

// Count calls with instrumentation in a separate request so measurements of
// elapsed time include only the unmodified SQLite methods.
async function countSql(action) {
  const counts = { statements: 0, prepares: 0 };
  const restore = [];
  try {
    for (const [type, method, counter] of [
      [DatabaseSync, 'prepare', 'prepares'], [DatabaseSync, 'exec', 'statements'],
      ...['all', 'get', 'run', 'iterate'].map(name => [StatementSync, name, 'statements']),
    ]) {
      const original = type.prototype[method];
      type.prototype[method] = function (...args) {
        counts[counter]++;
        return original.apply(this, args);
      };
      restore.push(() => { type.prototype[method] = original; });
    }
    await action();
  } finally {
    for (const reset of restore) reset();
  }
  return counts;
}

function fingerprint(value) {
  // The task workday is always today's local workday. Leave its grouping and
  // all other fields in the digest and canonicalize JSON object key order.
  function stable(item, key) {
    if (Array.isArray(item)) return item.map(entry => stable(entry));
    if (item && typeof item === 'object') return Object.fromEntries(Object.keys(item).sort().map(k => [k, key === 'workday' && k === 'date' ? 'today' : stable(item[k], k)]));
    return item;
  }
  return createHash('sha256').update(JSON.stringify(stable(value))).digest('hex');
}

async function measure(get) {
  const expected = fingerprint(await get());
  const samples = [];
  for (let round = 0; round < rounds; round++) {
    const started = performance.now();
    const result = await get();
    samples.push(Number((performance.now() - started).toFixed(3)));
    assert.equal(fingerprint(result), expected);
  }
  const counts = await countSql(get);
  return { ...counts, medianMs: [...samples].sort((a, b) => a - b)[Math.floor(rounds / 2)], samplesMs: samples, sha256: expected };
}

async function benchmark(people) {
  const dataDir = await mkdtemp(join(tmpdir(), 'synk-messenger-query-'));
  const roster = [];
  const integration = {
    origin: 'http://127.0.0.1:0', listUsers: () => roster,
    authenticate: () => ({ companyUserId: 'company-1', role: 'member', canWrite: true, canManage: false, token: 'fixture', csrfToken: 'fixture', parentOrigin: integration.origin }),
  };
  let app, server;
  try {
    app = createMessenger({ dataDir, port: 0, integration, backgroundJobsEnabled: false, driveStorage: { active: async () => null }, voice: { enabled: false } });
    const expected = seed(app.db, roster, people);
    server = createServer(app.handler);
    await new Promise((done, fail) => server.once('error', fail).listen(0, '127.0.0.1', done));
    integration.origin = `http://127.0.0.1:${server.address().port}`;
    async function get(route, status = 200) {
      const response = await fetch(integration.origin + route);
      const value = await response.json();
      if (response.status !== status) assert.fail(`Expected HTTP ${status}, received ${response.status}: ${JSON.stringify(value).slice(0, 200)}`);
      return value;
    }
    const messagesUrl = `/api/channels/${visibleRoom}/messages`;
    await get(`/api/channels/${privateRoom}/messages`, 404);
    const first = await get(messagesUrl);
    assert.deepEqual(first.messages.map(m => Number(m.id)), Array.from({ length: 50 }, (_, i) => (950 + i) * 20 + 1));
    assert.equal(first.hasMore, true);
    const previous = await get(`${messagesUrl}?before=${first.messages[0].id}`);
    assert.deepEqual(previous.messages.map(m => Number(m.id)), Array.from({ length: 50 }, (_, i) => (900 + i) * 20 + 1));
    const allIds = [];
    let offset = 0;
    do {
      const page = await get(`/api/notifications?offset=${offset}`);
      assert.equal(page.unreadCount, expected.filter(row => row.unread).length);
      assert.equal(page.items.length, Math.min(50, expected.length - allIds.length));
      allIds.push(...page.items.map(row => row.id));
      offset = page.nextOffset;
      assert.equal(page.hasMore, offset !== null);
      if (offset !== null) assert.equal(offset, allIds.length);
    } while (offset !== null);
    assert.deepEqual(allIds, expected.map(row => row.id));
    return {
      people, rooms: 20, messages: 20000, notifications: 200, visibleNotifications: allIds.length,
      messagesPage: await measure(() => get(messagesUrl)),
      notificationsPage: await measure(() => get('/api/notifications')),
    };
  } finally {
    if (server?.listening) await new Promise(done => { server.close(done); server.closeIdleConnections(); });
    await app?.close();
    assert.equal(dirname(resolve(dataDir)), resolve(tmpdir()));
    assert.ok(basename(dataDir).startsWith('synk-messenger-query-'));
    await rm(dataDir, { recursive: true, force: true });
  }
}

const results = [];
for (const people of [50, 100]) results.push(await benchmark(people));
console.log(JSON.stringify({ node: process.version, rounds, results }, null, 2));
