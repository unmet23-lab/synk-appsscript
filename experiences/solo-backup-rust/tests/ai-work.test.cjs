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
  skip: process.platform !== 'win32' || !resticPath, timeout: process.env.SOLO_BACKUP_SLOW_TEST === '1' ? 900000 : 480000,
}, async t => {
  const ctx = await sample(t), { p, home, session } = ctx;
  const make = name => new BackupEngine({ stateDir: p(name), secretStore: fakeStore, resticPath });
  const a = make('first');
  await a.open();
  const original = os.homedir;
  os.homedir = () => home;
  try {
    await fs.mkdir(p('other'));
    const oldSession = JSON.stringify({ type:'event_msg', payload:{type:'user_message',message:'지난 요청은 유지해 주세요'} }) + '\n';
    await fs.writeFile(session, oldSession);
    await fs.writeFile(p('project', 'uncommitted.txt'), 'draft');
    await a.setup({ sources: [p('project')], parent: p('storage') });
    await a.saveRecoveryKit(p('keys', 'key.txt'));
    const scope = a.getState().aiWork.scope;
    await a.setAiWorkBackup({ scope, enabled: true });
    await a.backupNow();
    assert.equal(a.config.aiWorkIssue, null);
    assert.equal(a.config.aiDrill?.result, 'passed',JSON.stringify(a.config.aiDrill));
    assert.ok(a.config.aiDrill.files > 0);
    assert.equal(a.config.aiWorkLast.discovery.excerpts, 1);
    const firstId = a.config.lastBackup.id;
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
    const { context } = b.getState().aiWork;
    const points = await b.listRestorePoints({ context });
    assert.ok(points.items.some(item => item.id === firstId && item.ai));
    await assert.rejects(b.listRestorePoints({context: 'other'}));
    await assert.rejects(b.restoreLatest({parent:p('output'),point:{context,id:'b'.repeat(64)}}));
    await b.restoreLatest({parent:p('output'),point:{context,id:firstId}});
    const dir = b.config.lastRestore.path, names = await fs.readdir(dir,{recursive:true});
    const restored = suffix => path.join(dir,names.find(n => n.endsWith(suffix)));
    assert.equal(await fs.readFile(restored('uncommitted.txt'),'utf8'),'draft');
    assert.equal(await fs.readFile(restored('rollout-a.jsonl'),'utf8'),oldSession);
    assert.match(await fs.readFile(restored('업무 인계.txt'),'utf8'), /지난 요청/);
    const ready = b.getState().aiWork.ready;
    assert.ok(ready);
    const before = await b.previewAiResume(ready);
    assert.ok(before.available > 0);
    const result = await b.applyAiResume(before);
    assert.equal(result.failed,0);
    assert.equal(result.added,before.available);
    assert.equal(await fs.readFile(p('other',path.relative(home,session)),'utf8'),oldSession);
    await assert.rejects(fs.stat(p('other','.codex','AGENTS.md')), { code:'ENOENT' });
    await assert.rejects(b.applyAiResume(before));
    assert.equal((await b.previewAiResume(ready)).conflicts, result.added);
  } finally { os.homedir = original; }
});

test('handoff reads only supported staged user/assistant messages and compares work folders without opening them', async t => {
  const ctx = await sample(t);
  await fs.writeFile(ctx.session, [
    {type:'session_meta',payload:{cwd:'D:\\Desk\\Inside'}},
    {type:'turn_context',payload:{cwd:'D:\\DeskOther\\Outside'}},
    {type:'turn_context',payload:{cwd:'\\\\remote\\share'}},
    {type:'response_item',payload:{role:'user',content:[{type:'input_text',text:'그림을 그려 줘'}]}},
    {type:'event_msg',payload:{type:'user_message',message:'비밀번호 숨김자료'}},
    {type:'response_item',payload:{type:'function_call_output',output:'도구실행결과'}},
  ].map(x => JSON.stringify(x)).join('\n') + '\n');
  await ctx.put('.claude/projects/sample/chat.jsonl',JSON.stringify({message:{role:'assistant',content:[{type:'text',text:'가격을 확정했습니다.'}]}}));
  await ctx.put('.gemini/tmp/example/chats/file.json',JSON.stringify({messages:[{type:'user',content:'다음 할 일은 그림 올리기'}]}));
  for (let n=0; n<14; n++) {
    await ctx.put('.claude/projects/sample/run-'+n+'.jsonl',JSON.stringify({message:{role:'user',content:'가격을 확정했습니다.'}}));
  }
  const stage = await ai.prepare({...ctx,sources:['D:\\Desk'],previous:['Codex']});
  const content = await fs.readFile(path.join(stage.root,'업무 인계.txt'),'utf8');
  assert.match(content,/그림을 그려 줘/);
  assert.match(content,/가격을 확정/);
  assert.match(content,/다음 할 일은 그림/);
  assert.doesNotMatch(content,/숨김자료|도구실행결과/);
  assert.equal(stage.discovery.outside,1);
  assert.deepEqual(stage.discovery.folders,['Outside']);
  assert.ok(stage.discovery.newTools.includes('Claude Code'));
  assert.ok(!stage.discovery.newTools.includes('Codex'));
  assert.ok(!JSON.stringify(stage.discovery).includes('그림'));
  assert.equal(stage.discovery.first,false);
  await ai.clear(ctx.workDir);
  const next = await ai.prepare({...ctx,previous:stage.discovery});
  assert.deepEqual(next.discovery.newTools,stage.discovery.newTools);
  await ai.clear(ctx.workDir);
  assert.equal((await ai.prepare(ctx)).discovery.first,true);
  await ai.clear(ctx.workDir);
  const helper = require('../engine/src/ai-handoff.cjs');
  t.mock.method(helper,'describe',async()=>{throw Error('derived data failed');});
  const fallback=await ai.prepare({...ctx,previous:stage.discovery});
  assert.equal(fallback.discovery.missing,true);
  assert.deepEqual(fallback.discovery.newTools,stage.discovery.newTools);
});

test('drill detects a byte change with the same size and never treats a missing sample as passed', async () => {
  const resume = require('../engine/src/ai-resume.cjs');
  const original = 'C:\\a\\ai-work-v1\\AI 작업';
  const files = [{original:'.codex/sessions/s.jsonl',file:'codex/sessions/s.jsonl',size:3,sha256:crypto.createHash('sha256').update('one').digest('hex')}];
  const snapshots = [{hostname:'abc', id:'a'.repeat(64),paths:[original],time:new Date().toISOString()}];
  const engine = {now: Date.now,hostName:'abc', run: (args,opts) => opts.consumeStdout([Buffer.from(args[2].endsWith('.json') ? JSON.stringify({version:1,files}) : 'two')])};
  assert.equal((await resume.drill(engine, snapshots)).result,'failed');
  assert.equal((await resume.drill(engine, [])).result,'unavailable');
  engine.run = async () => { throw new Error('ciphertext verification failed'); };
  assert.equal((await resume.drill(engine, snapshots)).result,'failed');
  engine.run = async () => { throw new Error('offline'); };
  assert.equal((await resume.drill(engine, snapshots)).result,'unavailable');
  for (const rel of ['.codex/sessions/../bad.jsonl','.codex/sessions/aux.jsonl','.codex/sessions/file:stream.jsonl','.codex/sessions/dir./x.jsonl','.codex/auth.json','.claude/projects/test/.git/chat.jsonl']) assert.equal(ai.permitted(rel),false);
});

test('preview never trusts the restored manifest, blocks junctions, rechecks conflicts and expires', async t => {
  const ctx = await sample(t);
  const {p,session} = ctx, resume = require('../engine/src/ai-resume.cjs');
  const stage = await ai.prepare(ctx);
  const manifest = JSON.parse(await fs.readFile(path.join(stage.root,ai.MANIFEST),'utf8'));
  const real = JSON.stringify(manifest);
  const engine = {now:Date.now,hostName:'abc', forbidden:()=>[], vaultSealedMatcher:async()=>async()=>false,
    config:{repositoryId:'A',lastRestore:{path:path.dirname(stage.root),at:'now'}}, identity:async()=>{},assertNoRemoteMaintenance:async()=>{},
    run:(args,opts)=>opts.consumeStdout([Buffer.from(real)])};
  const home = p('profile'), original = os.homedir;
  await fs.mkdir(home);
  os.homedir=()=>home;
  try {
    resume.remember(engine,{selector:'verified',name:ai.LABEL,backupAt:'then'});
    const {id}=resume.ready(engine);
    const rel=path.relative(ctx.home,session).replaceAll('\\','/');
    const rec=manifest.files.find(x=>x.original===rel);
    const bad=Buffer.alloc(rec.size,88);
    rec.sha256=crypto.createHash('sha256').update(bad).digest('hex');
    await fs.writeFile(path.join(stage.root,rec.file),bad);
    await fs.writeFile(path.join(stage.root,ai.MANIFEST),JSON.stringify(manifest));
    let plan=await resume.preview(engine,id);
    assert.ok((await resume.apply(engine,plan.token)).failed >= 1);
    await assert.rejects(fs.stat(path.join(home,rel)),{code:'ENOENT'});
    plan=await resume.preview(engine,id);
    engine.aiPreview.until=Date.now()-1;
    await assert.rejects(resume.apply(engine,plan.token));
    plan=await resume.preview(engine,id);
    await fs.writeFile(path.join(home,rel),'fresh');
    assert.ok((await resume.apply(engine,plan.token)).conflicts >= 1);
    assert.equal(await fs.readFile(path.join(home,rel),'utf8'),'fresh');
    await fs.mkdir(p('other'));
    await fs.mkdir(p('escape'));
    os.homedir=()=>p('other');
    plan=await resume.preview(engine,id);
    await fs.symlink(p('escape'),p('other','.codex'),'junction');
    assert.ok((await resume.apply(engine,plan.token)).failed >= 1);
    assert.deepEqual(await fs.readdir(p('escape')),[]);
    plan=await resume.preview(engine,id);
    engine.config.repositoryId='B';
    await assert.rejects(resume.apply(engine,plan.token));
  } finally { os.homedir=original; }
});
