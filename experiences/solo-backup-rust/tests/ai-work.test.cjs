'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const ai = require('../engine/src/ai-work.cjs');
const { BackupEngine } = require('../engine/src/engine.cjs');
const fakeStore = { encrypt: x => Buffer.from(x), decrypt: x => x.toString() };

async function sample(t) {
  const parent = await fs.mkdtemp(path.join(os.tmpdir(), 'solio-ai-case-'));
  const p = (...parts) => path.join(parent, ...parts);
  let db;
  t.after(async () => {
    if (db?.isOpen) db.close();
    assert.equal(path.dirname(parent), path.resolve(os.tmpdir()));
    await fs.rm(parent, { recursive: true, force: true, maxRetries: 3 });
  });
  const home = p('home'), workDir = p('cache');
  for (const name of ['home', 'cache', 'project', 'storage', 'keys', 'output']) await fs.mkdir(p(name));
  async function put(name, body = name) {
    const file = path.join(home, name);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, body);
    return file;
  }
  const session = await put('.codex/sessions/2026/03/rollout-a.jsonl', '{"text":"하던 일"}\n');
  await put('.claude/projects/a/memory/feedback_auth_flow.md');
  await put('.claude/plans/oauth-flow.md');
  await put('.claude/plans/credentials.md', 'omit-me');
  await put('.claude/projects/C--Users-me-auth-service/chat.jsonl');
  await put('.codex/skills/book/SKILL.md');
  await put('.codex/memories/auth-notes.md');
  await put('.codex/AGENTS.md');
  await put('.codex/generated_images/a/test.png');
  await put('.gemini/tmp/sample/chats/session-x.json');
  const sealed = await put('.claude/projects/a/memory/held.md');
  for (const name of ['.codex/auth.json', '.gemini/oauth_creds.json', '.claude/.credentials.json',
    '.codex/skills/a/.env.local', '.codex/skills/book/token.json', '.codex/skills/a/settings.json',
    '.gemini/tmp/b/other.json', '.claude/projects/a/.git/secret.jsonl']) await put(name, 'omit-me');
  await fs.link(session, p('home', '.codex/sessions/alias.jsonl'));
  await fs.unlink(p('home', '.codex/sessions/alias.jsonl'));
  const dbFile = p('home', '.codex', 'state_5.sqlite');
  db = new DatabaseSync(dbFile);
  db.exec("PRAGMA journal_mode=WAL; CREATE TABLE jobs(x TEXT); INSERT INTO jobs VALUES ('최신')");

  return { p, home, workDir, session, db, dbFile, put, sealed: f => f === sealed };
}
test('AI work preserves WAL, relative sources, instructions and digests while excluding login, sealed files and links', async t => {
  const ctx = await sample(t), { p, put } = ctx;
  const other = await put('not-consented/chat.jsonl', 'omit-me');
  await fs.link(other, p('home', '.codex/sessions/linked.jsonl'));
  await fs.symlink(path.dirname(other), p('home', '.codex/sessions/linked'), 'junction');
  await fs.mkdir(ctx.p('cache', ai.TAG));
  await fs.symlink(path.dirname(other), ctx.p('home', '.agents'), 'junction');
  const topics = [
    ...['C--work-auth-service', '--server-share-auth-service', '-Users-me-auth-service']
      .flatMap(id => ['chat.jsonl', 'memory/feedback_auth_flow.md'].map(name => '.claude/projects/' + id + '/' + name)),
    ...['token-helper', 'token-counter', 'secret-vault', 'oauth-client', 'env-manager', 'auth']
      .flatMap(id => ['SKILL.md', 'scripts/auth-helper.py', 'docs/token-counter.md'].map(name => '.codex/skills/' + id + '/' + name)),
    '.claude/plans/test-cookie.md', '.claude/skills/secret-vault/notes.md',
    '.gemini/skills/oauth-client/scripts/auth-helper.py', '.codex/memories/token/notes.md',
  ];
  for (const item of topics) await put(item);
  for (const name of ['.credentials.json', 'auth.json', 'work.token.json', 'oauth_creds.json', 'credentials.md',
    '.env.local', 'work-token.txt', '.ssh/notes.md', '.aws/session.json', 'node_modules/x.js', '.env.other/notes.md']) {
    await put('.codex/skills/token-helper/' + name, 'omit-me');
  }
  const stage = await ai.prepare(ctx);
  const doc = JSON.parse(await fs.readFile(path.join(stage.root, '복구 목록.json')));
  for (const item of topics) assert.ok(doc.files.some(f => f.original === item), item);
  assert.ok(doc.files.some(f => f.original.includes('auth-service/chat.jsonl')));
  assert.ok(doc.excluded.link >= 3);
  for (const filename of ['feedback_auth_flow.md', 'oauth-flow.md', 'auth-notes.md']) {
    assert.ok(doc.files.some(f => f.original.endsWith('/' + filename)));
  }
  assert.equal(doc.files.length, 10 + topics.length);
  assert.equal(stage.count, 10 + topics.length);
  assert.ok(stage.excluded >= 5);
  for (const f of doc.files) {
    const bytes = await fs.readFile(path.join(stage.root, f.file));
    assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'), f.sha256);
    assert.ok(!bytes.includes('omit-me'));
    assert.ok(!f.file.includes('held.md'));
  }
  const copy = new DatabaseSync(path.join(stage.root, 'codex', 'state_5.sqlite'), { readOnly: true });
  try { assert.equal(copy.prepare('SELECT x FROM jobs').get().x, '최신'); } finally { copy.close(); }
  assert.equal((await ai.prepare(ctx)).root, stage.root);
  await ai.clear(ctx.workDir);
  await assert.rejects(fs.stat(stage.root), { code: 'ENOENT' });
});
test('stale profile, read-only, malformed preference and 30 roots never enable collection', async t => {
  const { p } = await sample(t);
  const e = new BackupEngine({ stateDir: p('app'), secretStore: fakeStore, runner: async () => '' });
  await e.open();
  e.config = { vaultId: crypto.randomUUID(), repositoryId: 'c'.repeat(64), mode: 'backup', sources: [p('project')] };
  const { scope, enabled } = e.getState().aiWork;
  assert.equal(enabled, false);
  await assert.rejects(e.setAiWorkBackup(null), { code: 'AI_WORK_CHANGED' });
  await assert.rejects(e.setAiWorkBackup({ scope, enabled: 'true' }));
  await assert.rejects(e.setAiWorkBackup({ scope: 'stale', enabled: true }));
  e.config.readOnly = true;
  await assert.rejects(e.setAiWorkBackup({ scope, enabled: true }));
  e.config.readOnly = false;
  e.config.sources = Array(30).fill(p('project'));
  await assert.rejects(e.setAiWorkBackup({ scope, enabled: true }), { code: 'AI_WORK_FULL' });
  e.config.sources = [p('project')];
  await e.setAiWorkBackup({ scope, enabled: true });
  assert.equal(e.aiWorkEnabled(), true);
  e.config.repositoryId = 'd'.repeat(64);
  assert.equal(e.aiWorkEnabled(), false);
});
test('refuses unowned staging and corrupt DB, missing content cannot be verified', async t => {
  const ctx = await sample(t);
  const foreign = ctx.p('cache', ai.TAG);
  await fs.mkdir(foreign);
  await fs.writeFile(path.join(foreign, 'unrelated'), 'intact');
  await assert.rejects(ai.prepare(ctx));
  assert.equal(await fs.readFile(path.join(foreign, 'unrelated'), 'utf8'), 'intact');
  await fs.rename(foreign, ctx.p('foreign'));
  await ctx.put('.gemini/antigravity/conversations/bad.db', 'corrupt sqlite');
  await assert.rejects(ai.prepare(ctx));
  await ai.clear(ctx.workDir);
  const root = ai.slot(ctx.workDir);
  const snap = { id: 'a'.repeat(64), paths: [root] };
  const fake = { run: async (_, { consumeStdout }) => consumeStdout([Buffer.from(
    '{"message_type":"snapshot"}\n{"message_type":"node","type":"file","path":"/a.txt","size":7}\n')]) };
  const sizes = new Map([['a.txt', 7]]);
  await ai.verify(fake, snap, { root, sizes });
  sizes.set('a.txt', 6);
  await assert.rejects(ai.verify(fake, snap, { root, sizes }));
  sizes.set('a.txt', 7); sizes.set('b.txt', 1);
  await assert.rejects(ai.verify(fake, snap, { root, sizes }));
});

test('a busy repository preserves the previous result and cleanup cannot mask failure', async t => {
  const { p } = await sample(t);
  const e = new BackupEngine({ stateDir: p('app'), secretStore: fakeStore, runner: async () => '' });
  await e.open();
  e.config = { mode: 'backup', vaultId: crypto.randomUUID(), repositoryId: 'a'.repeat(64), sources: [p('project')], aiWorkIssue: null };
  const interrupted = new Error('handoff');
  e.firstBackupSignal = AbortSignal.abort(interrupted);
  for (const [error, want] of [[interrupted, null], [Object.assign(new Error('busy'), { exitCode: 11 }), null], [new Error('offline'), 'failed']]) {
    e.backupAndConfirm = async (_, attempt) => {
      attempt.started = true;
      e.config.aiWorkCleanup = true;
      throw error;
    };
    await assert.rejects(e.backupBody(), error);
    assert.equal(e.config.aiWorkIssue, want);
    assert.match(e.getState().warning, /임시 파일/);
  }
});

const resticPath = process.env.SOLO_BACKUP_RESTIC || process.env.WORKBACKUP_AI_RESTIC;
test('real restic, changed conversation and unsent project file restored with only the kit in a fresh profile', {
  skip: process.platform !== 'win32' || !resticPath, timeout: process.env.SOLO_BACKUP_SLOW_TEST === '1' ? 900000 : 240000,
}, async t => {
  const ctx = await sample(t), { p, home, session } = ctx;
  const make = name => new BackupEngine({ stateDir: p(name), secretStore: fakeStore, resticPath });
  const a = make('first');
  await a.open();
  const original = os.homedir;
  os.homedir = () => home;
  try {
    await fs.writeFile(p('project', 'uncommitted.txt'), 'draft');
    await a.setup({ sources: [p('project')], parent: p('storage') });
    await a.saveRecoveryKit(p('keys', 'key.txt'));
    const scope = a.getState().aiWork.scope;
    await a.setAiWorkBackup({ scope, enabled: true });
    await a.backupNow();
    assert.equal(a.config.aiWorkIssue, null);
    await fs.writeFile(session, '{"text":"최신"}\n');
    await a.backupNow();
    assert.equal(a.config.aiWorkIssue, null);
    assert.ok(a.config.aiWorkLast.count >= 9);
    await assert.rejects(fs.stat(ai.slot(a.workDir)), { code: 'ENOENT' });
    const previous = a.config.aiWorkLast;
    const marker = path.join(a.workDir, ai.TAG, '.owner');
    await fs.writeFile(marker, 'wrong-owner');
    await fs.writeFile(p('project','uncommitted.txt'), 'newer file');
    await a.backupNow();
    assert.equal(a.config.aiWorkIssue, 'failed');
    assert.equal(a.config.aiWorkLast.at, previous.at);
    await a.setAiWorkBackup({ scope, enabled: false });
    assert.equal(a.getState().aiWork.enabled, false);
    assert.equal(a.getState().aiWork.issue, null);
    assert.equal(await fs.readFile(marker, 'utf8'), 'wrong-owner');
    const repository = a.config.repository;
    const text = await fs.readFile(p('keys','key.txt'), 'utf8');
    await fs.writeFile(session, 'untouched');
    os.homedir = () => p('other');
    const b = make('new');
    await b.open();
    await b.importRecoveryKit({ text, repository });
    assert.equal(b.getState().aiWork.enabled, false);
    await b.restoreLatest({ parent: p('output') });
    const files = await fs.readdir(p('output'), { recursive: true });
    const read = suffix => fs.readFile(p('output', files.find(f => f.endsWith(suffix))), 'utf8');
    assert.equal(files.filter(f => f.endsWith('복구 목록.json')).length, 1);
    assert.equal(await read('rollout-a.jsonl'), '{"text":"최신"}\n');
    assert.equal(await read('uncommitted.txt'), 'newer file');
    const guide = await read('먼저 읽기.txt');
    assert.ok(guide.includes(JSON.parse(await read('복구 목록.json')).created));
    assert.match(guide, /이전 사본/);
    assert.equal(await fs.readFile(session,'utf8'), 'untouched');
    assert.ok(!files.some(f => f.endsWith('auth.json') || f.endsWith('token.json')));
  } finally { os.homedir = original; }
});
