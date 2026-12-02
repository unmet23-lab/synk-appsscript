import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { DatabaseSync, StatementSync } from 'node:sqlite';
import test from 'node:test';
import { createMessenger } from '../server.mjs';
import { createMessagesRoutes } from '../routes/messages.mjs';

async function fixture(t) {
  const directory = await mkdtemp(join(tmpdir(), 'synk-message-page-'));
  const origin = 'http://fixture.test';
  const people = ['author', 'reader', 'peer'].map(key => ({
    id: key, name: 'Synthetic ' + key, role: key === 'author' ? 'admin' : 'member',
    active: true, teamId: 'team-a',
  }));
  const app = createMessenger({
    dataDir: directory, backgroundJobsEnabled: false, workNotificationsEnabled: true, voice: {},
    driveStorage: { active: async () => null, status: async () => ({ provider: 'local' }) },
    integration: {
      origin, listUsers: () => people, listTeams: () => [{ id: 'team-a', name: 'Synthetic A' }],
      authenticate(req) {
        const person = people.find(row => row.id === req.headers['x-fixture-person'] && row.active);
        return person ? { companyUserId: person.id, role: person.role, canWrite: true,
          canManage: person.role === 'admin', csrfToken: 'fixture', token: 'fixture-' + person.id } : null;
      },
    },
  });
  await app.startMounted();
  const server = createServer(app.handler);
  await new Promise(resolveListen => server.listen(0, '127.0.0.1', resolveListen));
  t.after(async () => {
    await new Promise(resolveClose => server.close(resolveClose));
    await app.close();
    assert.ok(resolve(directory).startsWith(resolve(tmpdir()) + sep + 'synk-message-page-'));
    await rm(directory, { recursive: true, force: true });
  });
  async function request(key, path, { method = 'GET', body, status = 200, headers = {} } = {}) {
    const binary = body instanceof Uint8Array;
    const response = await fetch('http://127.0.0.1:' + server.address().port + path, {
      method, headers: { Origin: origin, 'X-Fixture-Person': key, 'X-CSRF-Token': 'fixture',
        'Content-Type': binary ? 'application/octet-stream' : 'application/json', ...headers },
      body: binary ? body : JSON.stringify(body),
    });
    const value = await response.json();
    assert.equal(response.status, status, method + ' ' + path + ' ' + JSON.stringify(value));
    return value;
  }
  const boot = await request('author', '/api/bootstrap');
  const memberId = key => boot.members.find(member => member.name === 'Synthetic ' + key).id;
  async function send(room, body, extras = {}) {
    return (await request('author', '/api/channels/' + room + '/messages', {
      method: 'POST', body: { body, ...extras }, status: 201,
    })).message;
  }
  return { people, request, send, boot, memberId, db: app.db, databasePath: join(directory, 'messenger.sqlite') };
}

test('a repeated head revalidates the reader, committed data, page size and Korean workday', async t => {
  const f = await fixture(t);
  const room = f.boot.channels.find(channel => channel.systemKey === 'social').id;
  const path = '/api/channels/' + room + '/messages';
  await f.send(room, 'Older');
  const latest = await f.send(room, 'Latest');
  await f.request('author', '/api/messages/' + latest.id + '/task', { method: 'POST', status: 201,
    body: { assigneeId: f.memberId('reader'), title: 'Task' } });
  const midnight = Date.parse('2026-12-03T00:00:00+09:00');
  t.mock.timers.enable({ apis: ['Date'], now: midnight - 1000 });
  let scans = 0;
  const all = StatementSync.prototype.all;
  t.mock.method(StatementSync.prototype, 'all', function (...args) {
    if (this.sourceSQL.startsWith('SELECT * FROM messages WHERE channel_id=? AND id<?')) scans++;
    return all.apply(this, args);
  });
  const first = await f.request('reader', path);
  assert.equal(first.messages.at(-1).task.workday.date, '2026-12-02');
  assert.deepEqual(await f.request('reader', path), first);
  assert.equal(scans, 1);
  assert.deepEqual((await f.request('reader', path + '?limit=1')).messages.map(row => row.id), [latest.id]);
  const otherRoom = f.boot.channels.find(channel => channel.systemKey === 'announcements').id;
  assert.deepEqual((await f.request('reader', '/api/channels/' + otherRoom + '/messages?limit=1')).messages, []);
  assert.equal(scans, 3);
  await f.request('peer', path + '?limit=1');
  await f.request('reader', path + '?limit=1');
  assert.equal(scans, 5);
  const get = StatementSync.prototype.get;
  let crossedMidnight = false;
  t.mock.method(StatementSync.prototype, 'get', function (...args) {
    const result = get.apply(this, args);
    if (!crossedMidnight && this.sourceSQL.startsWith('SELECT data_version AS external')) {
      crossedMidnight = true;
      t.mock.timers.setTime(midnight);
    }
    return result;
  });
  assert.equal((await f.request('reader', path + '?limit=1')).messages[0].task.workday.date, '2026-12-03');
  assert.equal(crossedMidnight, true);
  assert.equal(scans, 6);
  f.db.prepare('UPDATE messages SET body=? WHERE id=?').run('Same connection', latest.id);
  assert.equal((await f.request('reader', path + '?limit=1')).messages[0].body, 'Same connection');
  const writer = new DatabaseSync(f.databasePath);
  try {
    writer.prepare('UPDATE messages SET body=? WHERE id=?').run('Another connection', latest.id);
    assert.equal((await f.request('reader', path + '?limit=1')).messages[0].body, 'Another connection');
  } finally { writer.close(); }
  // An outer write transaction can roll back without advancing total_changes again.
  f.db.exec('BEGIN');
  try {
    f.db.prepare('UPDATE messages SET body=? WHERE id=?').run('Tentative', latest.id);
    assert.equal((await f.request('reader', path)).messages.at(-1).body, 'Tentative');
  } finally { f.db.exec('ROLLBACK'); }
  assert.equal((await f.request('reader', path)).messages.at(-1).body, 'Another connection');
  f.people.find(p => p.id === 'reader').active = false;
  await f.request('reader', path, { status: 401 });
});

test('a roster-only revision invalidates the head and room authorization runs even on reuse', t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-02T12:00:00+09:00') });
  let revision = 1, reads = 0, permitted = true;
  const route = createMessagesRoutes({
    db: { isTransaction: false }, directoryRevision: () => revision,
    collaboration: { readSnapshot: read => read(), messageShapes: rows => rows },
    one: () => ({ local: '0', external: 1, schema: 1 }),
    all: () => { reads++; return [{ name: 'Name ' + revision }]; },
    assert: ok => assert.ok(ok),
    requireChannel() { if (!permitted) throw Error('lost room access'); },
  });
  const p = '/api/channels/room/messages';
  const get = () => route({ p, method: 'GET', user: { id: 'reader' }, url: new URL(p, 'http://fixture.test'),
    respond: (_status, body) => JSON.parse(body).messages[0].name });
  assert.equal(get(), 'Name 1');
  assert.equal(get(), 'Name 1');
  assert.equal(reads, 1);
  revision++;
  assert.equal(get(), 'Name 2');
  assert.equal(reads, 2);
  permitted = false;
  assert.throws(get, /lost room access/);
});

test('large heads and cursor pages are read afresh', async t => {
  const f = await fixture(t);
  const room = f.boot.channels.find(channel => channel.systemKey === 'social').id;
  const first = await f.send(room, 'First');
  const last = await f.send(room, 'Last');
  f.db.prepare('UPDATE messages SET body=? WHERE id=?').run('한'.repeat(23000), last.id);
  let reads = 0;
  const all = StatementSync.prototype.all;
  t.mock.method(StatementSync.prototype, 'all', function (...args) {
    if (this.sourceSQL.startsWith('SELECT * FROM messages WHERE channel_id=? AND id<?')) reads++;
    return all.apply(this, args);
  });
  for (let i = 0; i < 2; i++) {
    assert.equal((await f.request('reader', '/api/channels/' + room + '/messages')).messages.at(-1).body.length, 23000);
  }
  for (let i = 0; i < 2; i++) {
    assert.equal((await f.request('reader', '/api/channels/' + room + '/messages?before=' + last.id)).messages.at(-1).id, first.id);
  }
  assert.equal(reads, 4);
});

test('message history and its pin come from the same WAL snapshot', async t => {
  const f = await fixture(t);
  const room = f.boot.channels.find(channel => channel.systemKey === 'social').id;
  const message = await f.send(room, 'Pinned during the first read');
  await f.request('author', '/api/messages/' + message.id + '/pin', { method: 'POST', body: {} });
  const writer = new DatabaseSync(f.databasePath);
  let removed = 0;
  const all = StatementSync.prototype.all;
  try {
    t.mock.method(StatementSync.prototype, 'all', function (...args) {
      const result = all.apply(this, args);
      if (!removed && this.sourceSQL.startsWith('SELECT * FROM messages WHERE channel_id=? AND id<?')) {
        removed = writer.prepare('DELETE FROM message_pins WHERE message_id=?').run(message.id).changes;
      }
      return result;
    });
    const url = '/api/channels/' + room + '/messages';
    const first = await f.request('reader', url);
    assert.equal(removed, 1);
    assert.equal(first.messages.find(row => row.id === message.id).pinned, true);
    const next = await f.request('reader', url);
    assert.equal(next.messages.find(row => row.id === message.id).pinned, false);
  } finally { writer.close(); }
});

test('message pages preserve parent attachments, per-reader state and company directory changes', async t => {
  const f = await fixture(t);
  const room = f.boot.channels.find(channel => channel.systemKey === 'announcements').id;
  const path = '/api/channels/' + room;
  const { file } = await f.request('author', path + '/files', { method: 'POST',
    headers: { 'X-File-Name': 'fixture.txt' }, body: Buffer.from('fixture'), status: 201 });
  const parent = await f.send(room, 'Parent', { fileIds: [file.id] });
  const reply = await f.send(room, 'Reply', { replyToId: parent.id,
    mentionIds: [f.memberId('reader'), f.memberId('peer')] });
  const messagePath = '/api/messages/' + reply.id;
  for (const actor of ['reader', 'peer']) {
    await f.request(actor, messagePath + '/ack', { method: 'POST', body: {} });
    await f.request(actor, messagePath + '/reactions', { method: 'POST', body: { emoji: '👍' } });
  }
  await f.request('reader', messagePath + '/save', { method: 'POST', body: {} });
  await f.request('reader', messagePath + '/reminder', { method: 'PUT',
    body: { remindAt: new Date(Date.now() + 3600000).toISOString() } });
  await f.request('author', messagePath + '/pin', { method: 'POST', body: {} });
  await f.request('author', messagePath + '/task', { method: 'POST', status: 201,
    body: { assigneeId: f.memberId('author'), title: 'Synthetic task' } });

  for (const key of ['reader', 'author']) {
    const { messages, hasMore } = await f.request(key, path + '/messages?limit=1');
    assert.equal(hasMore, true);
    const [latest] = messages;
    assert.deepEqual(latest, (await f.request(key, messagePath)).message);
    assert.equal(latest.id, reply.id);
    assert.equal(latest.replyTo.body, 'Parent');
    assert.deepEqual(latest.replyTo.files.map(f => f.id), [file.id]);
    assert.equal(latest.user.teamName, 'Synthetic A');
    assert.equal(latest.pinnedBy.id, f.memberId('author'));
    assert.equal(latest.task.assignee.id, f.memberId('author'));
    assert.equal(latest.ackCount, 2);
    assert.equal(latest.acknowledged, key === 'reader');
    assert.deepEqual(latest.reactions, [{ emoji: '👍', count: 2, mine: key === 'reader' }]);
    assert.deepEqual(latest.mentions.map(m => m.id).sort(), [f.memberId('reader'), f.memberId('peer')].sort());
    assert.equal(latest.saved, key === 'reader');
    assert.equal(latest.reminder?.messageId ?? null, key === 'reader' ? reply.id : null);
    const earlier = await f.request(key, path + '/messages?limit=1&before=' + reply.id);
    assert.deepEqual(earlier.messages.map(m => [m.id, m.replyCount]), [[parent.id, 1]]);
    assert.equal(earlier.hasMore, false);
  }
  f.people.find(person => person.id === 'peer').active = false;
  f.people.find(person => person.id === 'reader').name = 'Synthetic renamed';
  const latest = (await f.request('reader', path + '/messages?limit=1')).messages[0];
  assert.equal(latest.ackCount, 1);
  assert.deepEqual(latest.mentions.map(m => m.name), ['Synthetic renamed']);
  await f.request('author', '/api/messages/' + parent.id, { method: 'DELETE' });
  const afterDelete = (await f.request('reader', path + '/messages')).messages;
  assert.deepEqual(afterDelete.map(m => m.id), [reply.id]);
  assert.deepEqual(afterDelete[0].replyTo, { id: parent.id, body: '', user: null, files: [], deleted: true });
});

test('room pages and notification pagination follow membership after leaving a project', async t => {
  const f = await fixture(t);
  const open = f.boot.channels.find(channel => channel.systemKey === 'social').id;
  const { channel } = await f.request('author', '/api/channels', { method: 'POST', status: 201,
    body: { name: 'Synthetic project', category: 'project', memberIds: [f.memberId('reader')] } });
  const mention = { mentionIds: [f.memberId('reader')] };
  const first = await f.send(open, 'First', mention);
  const privateMessage = await f.send(channel.id, 'Project only', mention);
  const last = await f.send(open, 'Last', mention);
  const roomPath = '/api/channels/' + channel.id;
  assert.deepEqual((await f.request('reader', roomPath + '/messages')).messages.map(m => m.id), [privateMessage.id]);
  assert.deepEqual((await f.request('peer', '/api/channels/' + open + '/messages')).messages.map(m => m.id), [first.id, last.id]);
  await f.request('peer', roomPath + '/messages', { status: 404 });
  await f.request('reader', roomPath + '/leave', { method: 'POST', body: {} });
  await f.request('reader', roomPath + '/messages', { status: 404 });
  const head = await f.request('reader', '/api/notifications?limit=1');
  assert.equal(head.unreadCount, 2);
  assert.equal(head.hasMore, true);
  assert.deepEqual(head.items.map(n => n.message.id), [last.id]);
  const tail = await f.request('reader', '/api/notifications?limit=1&offset=' + head.nextOffset);
  assert.equal(tail.hasMore, false);
  assert.equal(tail.unreadCount, 2);
  assert.deepEqual(tail.items.map(n => n.message.id), [first.id]);
});
