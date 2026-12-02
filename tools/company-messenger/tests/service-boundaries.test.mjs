import { mkdir, mkdtemp, readdir, rm, rmdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { createMessenger } from '../server.mjs';
import { createServer } from 'node:http';
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { initializeMessengerBaseSchema, initializeCollaborationSchema } from '../messenger-schema.mjs';
import { createUnitOfWork } from '../unit-of-work.mjs';
import { validateTaskTransition } from '../task-transition.mjs';
import { dispatchRequest, NOT_HANDLED } from '../routes/request-router.mjs';
import { createVoiceRoutes } from '../routes/voice.mjs';
import { createPublicAccountRoutes } from '../routes/public-account.mjs';
import { createMemberAccountRoutes } from '../routes/member-account.mjs';
import { createChannelsRoutes } from '../routes/channels.mjs';
import { createMessagesRoutes } from '../routes/messages.mjs';
import { createFilesRoutes } from '../routes/files.mjs';
import { createEventsRoutes } from '../routes/events.mjs';

const check = (ok, status, message) => { if (!ok) throw Object.assign(new Error(message), { status }); };

test('schema initialization upgrades legacy data once and preserves it on restart', t => {
  const db = new DatabaseSync(':memory:'); t.after(() => db.close());
  db.exec(`CREATE TABLE users(id TEXT PRIMARY KEY);
    CREATE TABLE channels(id TEXT PRIMARY KEY,system_key TEXT);
    CREATE TABLE messages(id INTEGER PRIMARY KEY,channel_id TEXT,user_id TEXT,body TEXT);
    CREATE TABLE message_tasks(id TEXT PRIMARY KEY,message_id INTEGER,assignee_id TEXT,creator_id TEXT,title TEXT,due_date TEXT,status TEXT,created_at TEXT,updated_at TEXT,revision INTEGER);
    INSERT INTO users VALUES('worker'); INSERT INTO channels VALUES('news','announcements');
    INSERT INTO messages VALUES(1,'news','worker','unchanged');
    INSERT INTO message_tasks VALUES('task',1,'worker','worker','legacy',NULL,'doing','before','before',4);`);
  initializeCollaborationSchema(db);
  assert.equal(db.prepare('SELECT ack_required FROM messages').get().ack_required, 1);
  const task = db.prepare('SELECT * FROM message_tasks').get();
  assert.equal(task.stage, 'doing'); assert.equal(task.revision, 4);
  db.exec("UPDATE message_tasks SET stage='review'; UPDATE messages SET ack_required=0;");
  initializeCollaborationSchema(db);
  assert.equal(db.prepare('SELECT stage FROM message_tasks').get().stage, 'review');
  assert.equal(db.prepare('SELECT ack_required FROM messages').get().ack_required, 0);
  assert.equal(db.prepare('SELECT body FROM messages').get().body, 'unchanged');
});

test('full schema bootstrap is idempotent and retains the same SQL definitions', t => {
  const db = new DatabaseSync(':memory:'); t.after(() => db.close());
  const options = { teamDescription: 'team', legacyTeamDescription: 'legacy' };
  initializeMessengerBaseSchema(db, options); initializeCollaborationSchema(db);
  const snapshot = () => db.prepare('SELECT type,name,sql FROM sqlite_master ORDER BY type,name').all();
  const before = snapshot(); initializeMessengerBaseSchema(db, options); initializeCollaborationSchema(db);
  assert.deepEqual(snapshot(), before);
  assert.equal(db.prepare('PRAGMA foreign_keys').get().foreign_keys, 1);
});

test('nested services publish after one commit; rollback discards all publications', () => {
  const log = [], transaction = work => { log.push('begin'); try { const result = work(); log.push('commit'); return result; } catch (error) { log.push('rollback'); throw error; } };
  const unit = createUnitOfWork(transaction);
  const saveChild = () => unit.run(({ afterCommit }) => { log.push('child'); afterCommit(() => log.push('notify')); });
  assert.equal(unit.run(({ afterCommit }) => { log.push('parent'); saveChild(); afterCommit(() => log.push('message')); return 42; }), 42);
  assert.deepEqual(log, ['begin','parent','child','commit','notify','message']);
  log.length = 0;
  assert.throws(() => unit.run(() => { saveChild(); throw Error('receipt failed'); }), /receipt failed/);
  assert.deepEqual(log, ['begin','child','rollback']);
  log.length = 0; saveChild(); assert.deepEqual(log, ['begin','child','commit','notify']);
});

test('publication failure never rolls back committed records and its owner can continue delivery', () => {
  const log = [], unit = createUnitOfWork(work => { const result = work(); log.push('committed'); return result; });
  assert.equal(unit.run(({ afterCommit }) => { afterCommit(() => { throw Error('offline'); }); afterCommit(() => log.push('second')); return 'saved'; }, { onPublishError: error => log.push(error.message) }), 'saved');
  assert.deepEqual(log, ['committed','offline','second']);
  assert.throws(() => unit.run(() => Promise.resolve()), /synchronous/);
  assert.throws(() => unit.run(() => { unit.run(() => Promise.resolve()); }), /synchronous/);
});

test('pure task policy protects review and closed results while retaining reviewer recovery', () => {
  const prior = { stage: 'review', assignee_id: 'worker', reviewer_id: 'away', creator_id: 'owner', title: 'task', due_date: null, result_message_id: 1 };
  const facts = { prior, next: { assigneeId: 'worker', reviewerId: 'new', title: 'task', dueDate: null, stage: 'review', result: { id: 1 } }, actor: { userId: 'owner', owner: true }, recovery: true, legacyStatus: false, allowedStages: [] };
  assert.doesNotThrow(() => validateTaskTransition(facts, check));
  assert.throws(() => validateTaskTransition({ ...facts, next: { ...facts.next, result: { id: 2 } } }, check), { status: 409 });
  assert.throws(() => validateTaskTransition({ ...facts, recovery: false }, check), { status: 409 });
  assert.throws(() => validateTaskTransition({ ...facts, actor: { userId: 'worker', owner: false } }, check), { status: 403 });
  assert.doesNotThrow(() => validateTaskTransition({ ...facts, recovery: false, next: { ...facts.next, reviewerId: 'away', stage: 'done' }, actor: { userId: 'away', owner: false }, allowedStages: ['done'] }, check));
});

test('router distinguishes streaming ownership from no match and retains declared precedence', async () => {
  const seen = [];
  assert.equal(await dispatchRequest({}, [() => { seen.push('miss'); return NOT_HANDLED; }, () => { seen.push('stream'); }, () => { seen.push('late'); }]), true);
  assert.deepEqual(seen, ['miss','stream']);
  assert.equal(await dispatchRequest({}, [() => NOT_HANDLED]), false);
});

test('a voice route consumes the revalidated actor after async provider work', async () => {
  let actor = { user: { id: 'old' }, auth: { token: 'old-token' } }, result;
  const route = createVoiceRoutes({ voiceService: { async sweep() {}, current(id, token) { return { id, token }; } }, requireChannel() {}, assert: check });
  const context = { p: '/api/voice/current', method: 'GET', get user() { return actor.user; }, get auth() { return actor.auth; }, revalidate() { actor = { user: { id: 'fresh' }, auth: { token: 'fresh-token' } }; }, respond(status, body) { result = { status, body }; } };
  await route(context);
  assert.deepEqual(result, { status: 200, body: { id: 'fresh', token: 'fresh-token' } });
});

test('legacy announcement adoption precedes acknowledgement backfill during startup', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'synk-schema-order-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const db = new DatabaseSync(join(dir, 'messenger.sqlite'));
  initializeMessengerBaseSchema(db, { teamDescription: 'team', legacyTeamDescription: 'legacy' });
  db.prepare('INSERT INTO users VALUES(?,?,?,?,?,?)').run('owner','owner','Owner','owner','unused','2026-01-01');
  db.prepare('INSERT INTO channels(id,name,description,kind,created_at) VALUES(?,?,?,?,?)').run('old-news','공지사항','팀에 필요한 소식을 모아 두세요','channel','2026-01-01');
  db.prepare('INSERT INTO messages(channel_id,user_id,body,created_at) VALUES(?,?,?,?)').run('old-news','owner','legacy news','2026-01-01');
  db.close();
  const app = createMessenger({ dataDir: dir, port: 0, backgroundJobsEnabled: false, driveStorage: { active: async () => null, status: async () => ({ provider: 'local' }) } });
  try {
    assert.equal(app.db.prepare('SELECT system_key FROM channels WHERE id=?').get('old-news').system_key, 'announcements');
    assert.equal(app.db.prepare('SELECT ack_required FROM messages WHERE channel_id=?').get('old-news').ack_required, 1);
  } finally { await app.close(); }
});

test('startup removes generated orphans and preserves local uploads across cleanup batches', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'synk-upload-cleanup-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const options = { dataDir: dir, backgroundJobsEnabled: false, voice: { enabled: false }, driveStorage: { active: async () => null } };
  const app = createMessenger(options);
  const uploads = join(dir, 'uploads');
  const names = Array.from({ length: 258 }, (_, i) => String(i).padStart(36, '0') + '.bin');
  try {
    app.db.exec("INSERT INTO users VALUES('staff','staff','Staff','member','unused','2026-01-01')");
    app.db.exec("INSERT INTO channels(id,name,kind,created_at) VALUES('room','Room','channel','2026-01-01')");
    const record = app.db.prepare(`INSERT INTO files(id,channel_id,uploader_id,name,size,mime,disk_name,created_at,storage_provider)
      VALUES(?,'room','staff','file',0,'application/octet-stream',?,'2026-01-01',?)`);
    record.run('first', names[0], 'local');
    record.run('last', names.at(-1), 'local');
    record.run('remote', names[1], 'google-drive');
    await app.startMounted();
    assert.deepEqual(await readdir(uploads), []);
    for (const name of [...names, 'notes.txt', 'preserve.bin']) await writeFile(join(uploads, name), '');
  } finally { await app.close(); }
  const reopened = createMessenger(options);
  try {
    let batches = 0;
    const prepare = reopened.db.prepare.bind(reopened.db);
    reopened.db.prepare = sql => {
      const statement = prepare(sql);
      if (sql.includes('SELECT item.value AS name FROM json_each')) {
        const select = statement.all.bind(statement);
        statement.all = (...args) => {
          batches++;
          if (batches === 2) throw new Error('temporary second batch failure');
          const rows = select(...args);
          if (batches === 1) {
            // Simulate a competing unlink on a known orphan from this batch.
            assert.ok(rows.length);
            unlinkSync(join(uploads, rows[0].name));
          }
          return rows;
        };
      }
      return statement;
    };
    await assert.rejects(reopened.startMounted(), /temporary second batch failure/);
    assert.equal(batches, 2);
    await reopened.startMounted();
    assert.ok(batches > 2);
    assert.deepEqual((await readdir(uploads)).sort(), [names[0], names.at(-1), 'notes.txt', 'preserve.bin'].sort());
    assert.equal(reopened.db.prepare('SELECT count(*) AS n FROM files').get().n, 3);
  } finally { await reopened.close(); }
});

test('concurrent initializers share failure and retry once after a blocked orphan is repaired', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'synk-cleanup-retry-'));
  const app = createMessenger({ dataDir: dir, voice: { enabled: false }, driveStorage: { active: async () => null } });
  const uploads = join(dir, 'uploads');
  const blocked = join(uploads, '11111111-1111-4111-8111-111111111111.bin');
  const started = [];
  const interval = globalThis.setInterval;
  t.mock.method(globalThis, 'setInterval', (...args) => {
    started.push(args[1]);
    return interval(...args);
  });
  try {
    await mkdir(blocked);
    const first = app.startMounted();
    const other = app.startMounted();
    assert.equal(first, other);
    const failures = await Promise.allSettled([first, other]);
    assert.ok(failures.every(result => result.status === 'rejected' && ['EPERM','EISDIR','EBUSY'].includes(result.reason.code)));
    assert.deepEqual(started, []);
    await rmdir(blocked);
    await writeFile(blocked, 'retry this orphan');
    await Promise.all([app.startMounted(), app.startMounted()]);
    await app.startMounted();
    assert.deepEqual(await readdir(uploads), []);
    assert.deepEqual(started.sort((a, b) => a - b), [15000, 60000]);
  } finally {
    await app.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test('closing during the initial directory read does not query the closed database or schedule jobs', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'synk-cleanup-close-'));
  const app = createMessenger({ dataDir: dir, voice: { enabled: false }, driveStorage: { active: async () => null } });
  const file = '11111111-1111-4111-8111-111111111111.bin';
  try {
    await writeFile(join(dir, 'uploads', file), 'existing bytes');
    const schedule = t.mock.method(globalThis, 'setInterval');
    const pending = app.startMounted();
    await Promise.all([app.close(), pending]);
    assert.equal(schedule.mock.callCount(), 0);
    assert.deepEqual(await readdir(join(dir, 'uploads')), [file]);
    await assert.rejects(app.listen(), error => error.status === 503);
  } finally {
    await app.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test('route boundaries revalidate after an asynchronous miss before another feature writes', async () => {
  let revoked=false,writes=0;
  const context={p:'/api/channels/room',revalidate(){if(revoked)throw Object.assign(new Error('revoked'),{status:401});}};
  await assert.rejects(dispatchRequest(context,[async()=>{revoked=true;return NOT_HANDLED;},()=>{writes++;}]),{status:401});
  assert.equal(writes,0);
  assert.equal(await dispatchRequest({p:'/styles.css',revalidate(){throw Error('static requires no session');}},[()=>NOT_HANDLED]),false);
});

test('synchronous route misses do not yield or reread directory authentication', () => {
  let validations=0,writes=0;
  const context={p:'/api/channels',revalidate(){validations++;}};
  assert.equal(dispatchRequest(context,[()=>NOT_HANDLED,()=>NOT_HANDLED,()=>{writes++;}]),true);
  assert.equal(writes,1);assert.equal(validations,0);
  assert.equal(dispatchRequest(context,[()=>NOT_HANDLED]),false);
});

test('every feature route rejects an unmatched path synchronously', () => {
  const context={p:'/api/not-a-route',method:'GET'};
  for(const create of [createPublicAccountRoutes,createVoiceRoutes,createMemberAccountRoutes,createChannelsRoutes,createMessagesRoutes,createFilesRoutes,createEventsRoutes]){
    assert.equal(create({})(context),NOT_HANDLED,create.name);
  }
});

test('unsupported message and file methods finish with 404 without writes or extra authentication', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'synk-method-fallthrough-'));
  let authentications = 0, directoryReads = 0;
  const origin = 'http://workspace.example.test';
  const integration = { origin, listUsers() { directoryReads++; return [{ id: 'company-admin', name: 'Admin', role: 'admin', active: true }]; }, listTeams: () => [],
    authenticate() { authentications++; return { companyUserId: 'company-admin', role: 'admin', canWrite: true, canManage: true, csrfToken: 'fixture-csrf', token: 'fixture-session' }; } };
  const app = createMessenger({ dataDir: dir, port: 0, backgroundJobsEnabled: false, integration, driveStorage: { active: async () => null, status: async () => ({ provider: 'local' }) } });
  const server = createServer(app.handler);
  t.after(async () => { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); await app.close(); await rm(dir, { recursive: true, force: true }); });
  await app.startMounted(); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const request = (method, path, body) => fetch('http://127.0.0.1:' + server.address().port + path, { method, headers: { Host: 'workspace.example.test', Origin: origin, 'X-CSRF-Token': 'fixture-csrf', 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(2000) });
  const boot = await (await request('GET', '/api/bootstrap')).json(), room = boot.channels.find(row => row.systemKey === 'social').id;
  const sent = await request('POST', `/api/channels/${room}/messages`, { body: 'fixture message' }); assert.equal(sent.status, 201);
  const message = (await sent.json()).message;
  app.db.prepare('INSERT INTO files(id,channel_id,uploader_id,name,size,mime,disk_name,created_at) VALUES(?,?,?,?,?,?,?,?)').run('fixture-file', room, boot.user.id, 'fixture.txt', 1, 'text/plain', 'fixture.txt', '2026-10-24');
  const snapshot = () => Object.fromEntries(['messages', 'files', 'memberships', 'reactions', 'message_pins'].map(table => [table, app.db.prepare('SELECT * FROM ' + table + ' ORDER BY rowid').all()]));
  const before = snapshot();
  for (const [method, path] of [['GET', `/api/channels/${room}/files`], ['GET', `/api/channels/${room}/read`], ['PUT', `/api/channels/${room}/messages`], ['POST', `/api/channels/${room}/pins`], ['POST', `/api/messages/${message.id}`], ['GET', `/api/messages/${message.id}/pin`], ['GET', `/api/messages/${message.id}/reactions`], ['POST', `/api/messages/${message.id}/replies`], ['PATCH', '/api/files/fixture-file'], ['HEAD', '/api/files/fixture-file']]) {
    const authBefore = authentications, directoryBefore = directoryReads;
    const response = await request(method, path); assert.equal(response.status, 404, method + ' ' + path); await response.text();
    assert.equal(authentications - authBefore, 3, method + ' authentication count');
    assert.equal(directoryReads - directoryBefore, 3, method + ' directory read count');
  }
  assert.deepEqual(snapshot(), before);
  const authBefore = authentications, response = await request('GET', `/api/channels/${room}/messages`);
  assert.equal(response.status, 200); assert.equal((await response.json()).messages[0].id, message.id);
  assert.equal(authentications - authBefore, 4);
});

test('lookup indexes preserve signed cache budgets on creation, restart and a partially failed migration', t => {
  for (const [configured, building] of [[-4096, -512], [128, -512], [-64, -64], [16, 16], [0, 0]]) {
    const db = new DatabaseSync(':memory:');
    t.after(() => db.close());
    db.exec('PRAGMA page_size=8192');
    const base = () => initializeMessengerBaseSchema(db, { teamDescription: 'team', legacyTeamDescription: 'legacy' });
    base();
    initializeCollaborationSchema(db);
    db.exec('DROP INDEX messages_channel_author; DROP INDEX events_weekly_stages; DROP INDEX tasks_assignee_due; DROP INDEX decisions_message');
    db.exec(`PRAGMA cache_size=${configured}`);
    const budget = () => db.prepare('PRAGMA main.cache_size').get().cache_size;
    const execute = db.exec.bind(db);
    const observed = [];
    let interrupt = true;
    db.exec = sql => {
      if (sql.includes('CREATE INDEX IF NOT EXISTS messages_channel_author') ||
          sql.includes('CREATE INDEX IF NOT EXISTS tasks_assignee_due')) {
        observed.push(budget());
      }
      if (interrupt && sql.includes('CREATE INDEX IF NOT EXISTS tasks_assignee_due')) {
        interrupt = false;
        execute(sql.split(';')[0]);
        throw new Error('interrupted migration');
      }
      return execute(sql);
    };
    base();
    assert.equal(budget(), configured);
    assert.throws(() => initializeCollaborationSchema(db), /interrupted migration/);
    assert.equal(budget(), configured);
    initializeCollaborationSchema(db);
    assert.equal(budget(), configured);
    assert.deepEqual(observed, [building, building, building]);
    assert.ok(db.prepare("SELECT 1 FROM sqlite_schema WHERE name='decisions_message'").get());
    observed.length = 0;
    base();
    initializeCollaborationSchema(db);
    assert.deepEqual(observed, []);
    assert.equal(budget(), configured);
  }
});


test('WAL data and partially installed indexes survive recovery across connections', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'synk-index-reopen-'));
  const filename = join(dir, 'synthetic.sqlite');
  let db = new DatabaseSync(filename);
  const reopen = () => { db.close(); db = new DatabaseSync(filename); };
  const installed = () => db.prepare("SELECT name FROM sqlite_schema WHERE type='index' AND name IN ('decisions_message','tasks_assignee_due') ORDER BY name").all().map(row => row.name);
  try {
    initializeMessengerBaseSchema(db, { teamDescription: 'team', legacyTeamDescription: 'legacy' });
    initializeCollaborationSchema(db);
    db.exec(`PRAGMA journal_mode=WAL;
      INSERT INTO users(id,username,name,role,password,created_at) VALUES('old','old','Existing','member','unused','2026-01-01');
      INSERT INTO channels(id,name,kind,created_at) VALUES('room','Existing room','channel','2026-01-01');
      INSERT INTO messages(id,channel_id,user_id,body,created_at) VALUES(1,'room','old','preserve this message','2026-01-01');
      DROP INDEX tasks_assignee_due; DROP INDEX decisions_message;`);
    reopen();
    db.exec('PRAGMA main.cache_size=-4096');
    const exec = db.exec.bind(db);
    db.exec = sql => {
      if (sql.includes('CREATE INDEX IF NOT EXISTS tasks_assignee_due')) {
        exec(sql.split(';')[0]);
        throw new Error('synthetic interrupted index build');
      }
      return exec(sql);
    };
    assert.throws(() => initializeCollaborationSchema(db), /synthetic interrupted index build/);
    assert.equal(db.prepare('PRAGMA main.cache_size').get().cache_size, -4096);
    reopen();
    assert.equal(installed().length, 1);
    initializeCollaborationSchema(db);
    reopen();
    assert.equal(db.prepare('PRAGMA main.journal_mode').get().journal_mode, 'wal');
    assert.deepEqual(installed(), ['decisions_message', 'tasks_assignee_due']);
    assert.equal(db.prepare('SELECT body FROM messages WHERE id=1').get().body, 'preserve this message');
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
  } finally {
    db.close();
    await rm(dir, { recursive: true, force: true });
  }
});
