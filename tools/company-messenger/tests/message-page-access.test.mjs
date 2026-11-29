import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import test from 'node:test';
import { createMessenger } from '../server.mjs';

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
  return { people, request, send, boot, memberId };
}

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
