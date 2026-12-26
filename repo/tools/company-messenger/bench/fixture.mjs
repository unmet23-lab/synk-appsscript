import assert from 'node:assert/strict';
import { readdir, realpath } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { isAbsolute, relative, sep } from 'node:path';

// Build once with the old server, close/checkpoint, then clone identical bytes for both versions.
export async function createFixture({ dataDir, serverUrl }) {
  const rel = relative(await realpath(tmpdir()), await realpath(dataDir));
  assert.ok(rel && rel !== '..' && !rel.startsWith('..' + sep) && !isAbsolute(rel));
  assert.deepEqual(await readdir(dataDir), [], 'The fixture requires an empty temporary directory');
  const { createMessenger } = await import(serverUrl);
  const teams = Array.from({ length: 8 }, (_, i) => ({ id: 'team-' + i, name: '합성 팀 ' + i }));
  const people = Array.from({ length: 100 }, (_, i) => 'employee-' + String(i).padStart(3, '0'));
  const roster = people.map((id, i) => ({
    id: 'org-' + id, name: '합성 직원 ' + i, active: true, teamId: teams[i % teams.length].id,
    role: i === 0 ? 'admin' : i === 99 ? 'viewer' : i % 12 === 0 ? 'manager' : 'member',
  }));
  const app = createMessenger({
    dataDir, port: 0, backgroundJobsEnabled: false, voice: { enabled: false },
    driveStorage: { active: async () => null }, integration: { listUsers: () => [], listTeams: () => [] },
  });
  const db = app.db, actor = 1, focus = 12, hidden = 47;
  const roomId = i => 'room-' + String(i).padStart(3, '0');
  const epoch = Date.parse('2026-11-15T00:00:00Z');
  const stamp = i => new Date(epoch + Math.floor(i / 8) * 180000).toISOString();
  const idFor = (prefix, id) => prefix + '-' + String(id).padStart(5, '0');
  // Reproducible skew, including busy project rooms and long, quiet conversations.
  let state = 0x5a17c0de;
  function choose(length) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return Math.floor((state / 0x100000000) * length);
  }
  try {
    db.exec('BEGIN');
    const insertUser = db.prepare('INSERT INTO users VALUES(?,?,?,?,?,?)');
    const link = db.prepare('INSERT INTO company_identity_links VALUES(?,?,?)');
    for (const [i, id] of people.entries()) {
      insertUser.run(id, id, roster[i].name, i === 0 ? 'owner' : 'member', 'synthetic-unusable', stamp(i));
      link.run(roster[i].id, id, stamp(i));
    }
    const channel = db.prepare('INSERT INTO channels(id,name,kind,pair_key,created_at,category,creator_id,scope,team_id,system_key) VALUES(?,?,?,?,?,?,?,?,?,?)');
    const membership = db.prepare('INSERT INTO memberships VALUES(?,?,?)');
    const groups = [];
    for (let i = 0; i < 200; i++) {
      const team = i >= 3 && i < 11 ? teams[i - 3] : null;
      const kind = i < 65 ? 'channel' : i < 100 ? 'dm' : 'self';
      const scope = team ? 'team' : i < 41 ? 'public' : 'private';
      const ids = team ? people.filter((_, n) => roster[n].teamId === team.id)
        : scope === 'public' ? people : kind === 'self' ? [people[i - 100]]
        : kind === 'dm' ? [people[i - 65], people[i]]
        : people.filter((_, n) => (n + i) % 9 === 0 || n === 0);
      const pair = kind === 'dm' ? ids.slice().sort().join(':') : kind === 'self' ? 'self:' + ids[0] : null;
      channel.run(roomId(i), team?.name ?? '합성 방 ' + i, kind, pair, stamp(i), team ? 'team' : i >= 11 && i < 65 ? 'project' : 'generic', i >= 11 && i < 65 ? ids[0] : null, scope, team?.id ?? null, ['announcements','info','social'][i] ?? null);
      for (const id of ids) membership.run(roomId(i), id, choose(48000));
      groups.push(ids);
    }
    const msg = db.prepare('INSERT INTO messages(id,channel_id,user_id,body,created_at,reply_to_id,ack_required,workspace_link) VALUES(?,?,?,?,?,?,?,?)');
    const task = db.prepare('INSERT INTO message_tasks(id,message_id,assignee_id,creator_id,title,due_date,status,stage,reviewer_id,result_message_id,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)');
    const note = db.prepare('INSERT INTO notifications VALUES(?,?,?,?,?,?,?)');
    const decision = db.prepare('INSERT INTO message_decisions(id,message_id,summary,effective_date,kind,creator_id,created_at) VALUES(?,?,?,?,?,?,?)');
    const event = db.prepare('INSERT INTO productivity_events(message_id,actor_id,kind,task_id,changes,created_at) VALUES(?,?,?,?,?,?)');
    const saved = db.prepare('INSERT INTO saved_messages VALUES(?,?,?)');
    const reminder = db.prepare('INSERT INTO message_reminders VALUES(?,?,?,?,?,NULL)');
    const pin = db.prepare('INSERT INTO message_pins VALUES(?,?,?)');
    const reaction = db.prepare('INSERT INTO reactions VALUES(?,?,?)');
    const mention = db.prepare('INSERT INTO message_mentions VALUES(?,?)');
    const ack = db.prepare('INSERT INTO announcement_acks VALUES(?,?,?)');
    const file = db.prepare("INSERT INTO files(id,channel_id,uploader_id,message_id,name,size,mime,disk_name,created_at) VALUES(?,?,?,?,?,1024,'text/plain',?,?)");
    const last = [], messageRooms = [];
    const sample = {};
    for (let id = 1; id <= 50000; id++) {
      const ch = id <= 200 ? id - 1 : choose(5) === 0 ? focus : choose(3) === 0 ? choose(65) : choose(200);
      const group = groups[ch], author = ch === 0 ? people[0] : group[choose(group.length)];
      const when = stamp(id), previous = last[ch] ?? null;
      const body = (id % 29 === 0 ? '주간 검토' : '진행 기록') + ' ' + id + ' 자료와 일정을 확인해 주세요.';
      const linkData = id % 61 === 0 ? JSON.stringify({ type: 'plan', title: '합성 기획', url: '/?plan=fixture' }) : null;
      msg.run(id, roomId(ch), author, body, when, id % 7 === 0 ? previous : null, Number(ch === 0), linkData);
      last[ch] = id;
      messageRooms[id] = ch;
      if (ch === hidden) sample.hiddenMessageId = id;
      if (ch === focus && previous && id % 7 === 0) sample.replyParentId = previous;
      if (id % 10 === 0) {
        const stage = ['requested','accepted','doing','review','changes','done'][choose(6)];
        const taskId = idFor('task', id), assignee = group[choose(group.length)];
        const reviewer = group.length > 1 && id % 30 === 0 ? group[choose(group.length)] : null;
        const due = [null,'2026-11-30','2026-12-02','2026-12-04','2026-12-09'][choose(5)];
        task.run(taskId, id, assignee, author, '검토 업무 ' + id, due, stage === 'done' ? 'done' : ['doing','review','changes'].includes(stage) ? 'doing' : 'todo', stage, reviewer, stage === 'review' || stage === 'done' ? previous : null, when, when);
        event.run(id, author, 'task_created', taskId, JSON.stringify({ to: stage }), when);
        if (ch === focus) Object.assign(sample, { taskId, messageId: id });
      }
      if (id % 101 === 0) {
        const decisionId = idFor('decision', id);
        decision.run(decisionId, id, '주간 검토 결과 ' + id, '2026-12-02', id % 202 ? 'final' : 'decision', author, when);
        if (ch === focus) sample.decisionId = decisionId;
      }
      if (id % 37 === 0) {
        const fileId = idFor('file', id);
        file.run(fileId, roomId(ch), author, id, '검토-' + id + '.txt', fileId, when);
        if (ch === focus) sample.fileId = fileId;
      }
      if (id % 59 === 0) saved.run(id, id % 3 ? people[actor] : author, when);
      if (id % 137 === 0) reminder.run(idFor('reminder', id), id, people[actor], '2026-12-04T09:00:00Z', when);
      if (id % 71 === 0) pin.run(id, author, when);
      if (id % 13 === 0) reaction.run(id, group[choose(group.length)], '👍');
      if (id % 19 === 0) mention.run(id, group[choose(group.length)]);
      if (ch === 0 && id % 2 === 0) ack.run(id, people[actor], when);
    }
    for (let n = 1; n <= 20000; n++) {
      const id = choose(50000) + 1, group = groups[messageRooms[id]], key = idFor('note', n);
      const recipient = n % 20 === 0 ? people[actor] : group[choose(group.length)];
      note.run(key, recipient, id, n % 7 === 0 ? 'reply' : 'mention', key, stamp(n * 2), n % 4 === 0 ? stamp(49999) : null);
    }
    for (const [table, count] of Object.entries({ users: 100, channels: 200, messages: 50000, message_tasks: 5000, notifications: 20000 })) {
      assert.equal(db.prepare('SELECT count(*) AS n FROM ' + table).get().n, count);
    }
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
    db.exec('COMMIT');
    db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
    assert.ok(sample.messageId && sample.hiddenMessageId && sample.fileId && sample.decisionId);
    return { roster, teams, actor: roster[actor].id, viewer: roster[99].id, messengerActor: people[actor],
      teamId: roster[actor].teamId, room: roomId(focus), hiddenRoom: roomId(hidden), search: '주간 검토', ...sample };
  } finally {
    if (db.isTransaction) db.exec('ROLLBACK');
    await app.close();
  }
}
