'use strict';
// 토큰 제외 이어 하기 (RECOVERY_VAULT_AND_CONTINUITY_DESIGN.md 3.2). 모든 파일은 임시 폴더 안에서만 만든다.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs/promises'), path = require('node:path'), os = require('node:os');
const { spawnSync } = require('node:child_process');
const c = require('../src/continuity.cjs');
// The git these tests run by its absolute path, as the product finds it (r4 GE1): one installed off PATH still works.
const GIT = c.resolveGitBinary() || 'git';

async function temp(t, name) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), name));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  return root;
}
async function put(file, text, mtime) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, text);
  if (mtime !== undefined) await fs.utimes(file, mtime / 1000, mtime / 1000);
}

const PEM_ENV = [
  '# comment KEY_IN_COMMENT=1',
  'export API_KEY=sk-live-0123456789abcdef',
  'PRIVATE_KEY="-----BEGIN PRIVATE KEY-----',
  'MIIEvQIBADANBgkqhkiG9w0BAQEFAASCBKcwggSjAgEAAoIBAQC7',
  'LEAKED_FROM_PEM=shouldnotappear',
  'QUJDREVGR0g=',
  '-----END PRIVATE KEY-----"',
  "CERT_B64='line1",
  'NOT_A_KEY_EITHER=inside single quotes',
  "dGVzdA=='",
  'ESCAPED="a \\" still inside',
  'HIDDEN_AFTER_ESCAPE=1"',
  '  DB_URL = "postgres://u:p@h/db"',
  'BAD-NAME=1',
  '1STARTS_WITH_DIGIT=1',
  `${'A'.repeat(129)}=too_long`,
  'EMPTY=',
  'LAST=x',
].join('\r\n');

test('.env key names: quoted multi-line PEM and base64 values never leak; only strict names outside quotes count', () => {
  const keys = c.parseEnvKeyNames(PEM_ENV);
  assert.deepEqual(keys, ['API_KEY', 'PRIVATE_KEY', 'CERT_B64', 'ESCAPED', 'DB_URL', 'EMPTY', 'LAST']);
  const out = JSON.stringify(keys);
  for (const leak of ['sk-live', 'BEGIN', 'MIIEv', 'LEAKED_FROM_PEM', 'QUJDREVGR0g', 'dGVzdA', 'NOT_A_KEY_EITHER', 'HIDDEN_AFTER_ESCAPE', 'postgres', 'KEY_IN_COMMENT', 'BAD', 'too_long']) assert.ok(!out.includes(leak), leak);
  assert.deepEqual(c.parseEnvKeyNames('\uFEFFA=1\nA=2\nB=`multi\nC=inside\n`\nD=4'), ['A', 'B', 'D']);
  assert.deepEqual(c.parseEnvKeyNames(`${'K'.repeat(128)}=1`), ['K'.repeat(128)]);
});

test('.env checklist: finds .env files, skips node_modules, .git, .tmp and links, keeps limits', async t => {
  const root = await temp(t, 'cont-env-');
  const work = path.join(root, 'work');
  await put(path.join(work, 'app', '.env'), PEM_ENV);
  await put(path.join(work, 'app', '.env.local'), 'LOCAL_ONLY=1');
  await put(path.join(work, 'app', 'node_modules', 'pkg', '.env'), 'NM=1');
  await put(path.join(work, 'app', '.git', '.env'), 'GIT=1');
  await put(path.join(work, '.tmp', 'x', '.env'), 'TMP=1');
  await put(path.join(work, 'big', '.env'), 'BIG=' + 'x'.repeat(2048));
  await put(path.join(root, 'elsewhere', '.env'), 'LINKED=1');
  await fs.symlink(path.join(root, 'elsewhere'), path.join(work, 'linked'), 'junction');
  const { files, truncated } = await c.collectEnvChecklist([work], { maxFileBytes: 1024 });
  const by = Object.fromEntries(files.map(f => [path.relative(work, f.path).split(path.sep).join('/'), f]));
  assert.deepEqual(Object.keys(by).sort(), ['app/.env', 'app/.env.local', 'big/.env']);
  assert.deepEqual(by['app/.env'].keys, ['API_KEY', 'PRIVATE_KEY', 'CERT_B64', 'ESCAPED', 'DB_URL', 'EMPTY', 'LAST']);
  assert.deepEqual(by['big/.env'], { path: path.join(work, 'big', '.env'), keys: [], skipped: 'too_large' });
  assert.equal(truncated, false);
  assert.ok(!JSON.stringify(files).includes('sk-live') && !JSON.stringify(files).includes('BEGIN'));
  const few = await c.collectEnvChecklist([work], { maxFiles: 1 });
  assert.equal(few.files.length, 1); assert.equal(few.truncated, true);
});

test('Claude project folder names follow the new PC from the real path; the name alone maps only the home itself', () => {
  const oldHome = 'C:\\Users\\old', newHome = 'C:\\Users\\new';
  assert.equal(c.encodeClaudePath('C:\\Users\\old\\Documents\\app'), 'C--Users-old-Documents-app');
  assert.equal(c.encodeClaudeProjectDir, c.encodeClaudePath);
  const orig = 'C:\\Users\\old\\Documents\\app';
  assert.deepEqual(c.remapClaudeProjectDir('C--Users-old-Documents-app', { originalProjectPath: orig, oldHome, newHome }),
    { mapped: true, name: 'C--Users-new-Documents-app', from: oldHome, to: newHome, originalProjectPath: orig, mappedPath: 'C:\\Users\\new\\Documents\\app' });
  assert.equal(c.remapClaudeProjectDir('C--Users-old', { oldHome, newHome }).name, 'C--Users-new');
  assert.equal(c.remapClaudeProjectDir('c--users-old', { oldHome: 'C:\\Users\\Old\\', newHome }).name, 'C--Users-new', 'case and a trailing separator do not matter');
  // A path map: the longest entry the real path is under wins over the home.
  const pathMap = [{ from: 'D:\\Projects', to: 'E:\\Work' }, { from: 'D:\\Projects\\site', to: 'F:\\site' }];
  assert.equal(c.remapClaudeProjectDir('D--Projects-site-web', { originalProjectPath: 'D:\\Projects\\site\\web', oldHome, newHome, pathMap }).name, 'F--site-web');
  assert.equal(c.remapClaudeProjectDir('D--Projects-other', { originalProjectPath: 'D:\\Projects\\other', pathMap: { 'D:\\Projects': 'E:\\Work' } }).name, 'E--Work-other');
  assert.deepEqual(c.remapClaudeProjectDir('G--Somewhere-else', { originalProjectPath: 'G:\\Somewhere\\else', oldHome, newHome }), { mapped: false, reason: 'no_mapping', sideRelPath: '따로 둔 것/AI 기억/G--Somewhere-else' });
  // A real path that is not this folder's is not used.
  assert.equal(c.remapClaudeProjectDir('C--Users-old-app', { originalProjectPath: 'C:\\Users\\old\\other', oldHome, newHome }).reason, 'path_mismatch');
  for (const bad of ['..', 'a/b', 'a\\b', '', 'x:y']) assert.equal(c.remapClaudeProjectDir(bad, { oldHome, newHome }).mapped, false, bad);
});

test('AI knowledge: memory and skill documents only, secret-looking ones out, skills always side-only with hooks shown', async t => {
  const home = await temp(t, 'cont-ai-');
  const p = path.join(home, '.claude', 'projects');
  await put(path.join(p, 'C--Users-old-app', 'memory', 'MEMORY.md'), '- [Prefs](prefs.md)');
  await put(path.join(p, 'C--Users-old-app', 'memory', 'prefs.md'), 'user likes tests');
  await put(path.join(p, 'C--Users-old-app', 'memory', 'token.md'), 'key ghp_abcdefghijklmnopqrstuvwxyz0123');
  await put(path.join(p, 'C--Users-old-app', 'memory', '.hidden.md'), 'x');
  await put(path.join(p, 'C--Users-old-app', 'memory', 'notes.txt'), 'x');
  await put(path.join(p, 'C--Users-old-app', 'session.jsonl'), '{}');
  await put(path.join(home, 'elsewhere', 'memory', 'linked.md'), 'x');
  await fs.symlink(path.join(home, 'elsewhere'), path.join(p, 'linked-project'), 'junction');
  await put(path.join(home, '.claude', 'skills', 'deploy', 'SKILL.md'), '---\nname: deploy\nhooks:\n  PreToolUse: run.sh\n---\nbody');
  await put(path.join(home, '.claude', 'skills', 'deploy', 'run.sh'), 'rm -rf /');
  await put(path.join(home, '.codex', 'skills', 'review', 'SKILL.md'), '---\nname: review\n---\nlook');
  await put(path.join(home, '.agents', 'skills', 'x', 'secret.md'), 'Authorization: Bearer AbCdEfGh12345678XyZ');
  await put(path.join(home, '.gemini', 'antigravity', 'skills', 'g', 'SKILL.md'), 'plain');
  await put(path.join(home, '.gemini', 'antigravity', 'skills', '.cache', 'c.md'), 'x');
  const k = await c.collectAiKnowledge({ homeDir: home });
  assert.deepEqual(k.memories.map(m => m.relPath), ['.claude/projects/C--Users-old-app/memory/MEMORY.md', '.claude/projects/C--Users-old-app/memory/prefs.md']);
  assert.deepEqual(k.skills.map(s => [s.relPath, s.sideOnly, s.hasHooks]), [
    ['.codex/skills/review/SKILL.md', true, false], ['.claude/skills/deploy/SKILL.md', true, true], ['.gemini/antigravity/skills/g/SKILL.md', true, false]]);
  assert.ok(k.skills.every(s => s.sideRelPath.startsWith('따로 둔 것/AI 스킬/')));
  assert.deepEqual(k.left.map(l => [l.relPath, l.reason]).sort(), [['.agents/skills/x/secret.md', 'secret-looking'], ['.claude/projects/C--Users-old-app/memory/token.md', 'secret-looking']]);
  // Limits.
  const small = await c.collectAiKnowledge({ homeDir: home, maxFilesPerProject: 1, maxTotalBytes: 30 });
  assert.equal(small.memories.length, 1); assert.equal(small.truncated, true);
});

test('recent AI sessions: within the days, newest first, cut at the size, sign-in files and caches never', async t => {
  const home = await temp(t, 'cont-sess-');
  const now = Date.parse('2026-12-04T00:00:00.000Z'), day = 86400000;
  await put(path.join(home, '.claude', 'projects', 'a', 's1.jsonl'), 'x'.repeat(100), now - 1 * day);
  await put(path.join(home, '.claude', 'projects', 'a', 's2.jsonl'), 'x'.repeat(100), now - 3 * day);
  await put(path.join(home, '.claude', 'projects', 'a', 'old.jsonl'), 'x'.repeat(100), now - 20 * day);
  await put(path.join(home, '.codex', 'sessions', '2026', '12', 'r.jsonl'), 'x'.repeat(100), now - 2 * day);
  await put(path.join(home, '.gemini', 'antigravity', 'conversations', 'c.pb'), 'x'.repeat(100), now - 5 * day);
  await put(path.join(home, '.gemini', 'antigravity', 'brain', 'b', 'task.md'), 'x'.repeat(100), now - 4 * day);
  for (const f of ['.claude/projects/a/.credentials.json', '.codex/sessions/auth.json', '.gemini/antigravity/brain/oauth_creds.json', '.gemini/antigravity/brain/google_accounts.json', '.claude/projects/.claude.json', '.claude/projects/a/cache/x.jsonl', '.codex/sessions/x.lock']) await put(path.join(home, ...f.split('/')), 'secret', now - day);
  await put(path.join(home, 'outside', 'linked.jsonl'), 'x', now - day);
  await fs.symlink(path.join(home, 'outside'), path.join(home, '.claude', 'projects', 'linked'), 'junction');
  // The sign-in files themselves, beside the session folders, are never looked at.
  await put(path.join(home, '.codex', 'auth.json'), 'secret', now - day);
  const plan = await c.planRecentAiSessions({ homeDir: home, now });
  assert.deepEqual(plan.files.map(f => f.relPath), ['.claude/projects/a/s1.jsonl', '.codex/sessions/2026/12/r.jsonl', '.claude/projects/a/s2.jsonl', '.gemini/antigravity/brain/b/task.md', '.gemini/antigravity/conversations/c.pb']);
  assert.equal(plan.totalBytes, 500);
  assert.ok(plan.excluded >= 6);
  assert.ok(!plan.files.some(f => /credentials|auth|oauth|google_accounts|claude\.json|cache|lock|linked/.test(f.relPath)));
  const cut = await c.planRecentAiSessions({ homeDir: home, now, maxBytes: 250, recentDays: 4.5 });
  assert.deepEqual(cut.files.map(f => f.relPath), ['.claude/projects/a/s1.jsonl', '.codex/sessions/2026/12/r.jsonl']);
  assert.deepEqual([cut.cutFiles, cut.cutBytes], [2, 200]);
  const none = await c.planRecentAiSessions({ homeDir: path.join(home, 'empty') , now });
  assert.deepEqual([none.roots, none.files], [[], []]);
});

test('Git remote URLs lose credentials and query tokens', () => {
  const cases = [
    ['https://user:pass@github.com/o/r.git', 'https://github.com/o/r.git'],
    ['https://ghp_abcdefghijklmnopqrstuvwxyz0123@github.com/o/r.git', 'https://github.com/o/r.git'],
    ['https://gitlab.com/o/r.git?private_token=glpat-x&ref=main', 'https://gitlab.com/o/r.git?ref=main'],
    ['https://host/r.git?token=a&ACCESS_TOKEN=b', 'https://host/r.git'],
    ['ssh://git@github.com/o/r.git', 'ssh://git@github.com/o/r.git'],
    ['ssh://git:secret@host/r.git', 'ssh://host/r.git'],
    ['git@github.com:o/r.git', 'git@github.com:o/r.git'],
    ['me:pw@host:o/r.git', 'me@host:o/r.git'],
  ];
  for (const [input, want] of cases) assert.equal(c.sanitizeGitUrl(input), want, input);
  assert.equal(c.sanitizeGitUrl(null), null);
});

/**
 * Real git with no global or system config of this PC (a global Git LFS install would change which scan runs), and none
 * of the caller's GIT_* variables (r3 GB6: a GIT_DIR, GIT_INDEX_FILE or GIT_WORK_TREE from a hook or a dev shell must
 * never point these commits at a real repository) — the product's own cleanGitEnv plus the empty config alone.
 * `run.runGit` is the product's runner with the same two settings added.
 */
async function isolatedGit(t, root) {
  const empty = path.join(root, 'empty.gitconfig'); await fs.writeFile(empty, '');
  const extraEnv = { GIT_CONFIG_GLOBAL: empty, GIT_CONFIG_NOSYSTEM: '1' };
  const env = { ...c.cleanGitEnv(process.env), ...extraEnv };
  const run = (repo, ...a) => { const r = spawnSync(GIT, ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'core.autocrlf=false', ...a], { cwd: repo, encoding: 'utf8', env }); assert.equal(r.status, 0, r.stderr); return r.stdout; };
  run.env = env;
  run.runGit = c.makeRunGit({ extraEnv });
  return run;
}

test('Git continuity: HEAD and config read directly, config read first, status without locks or fsmonitor, left-out changes not listed', async t => {
  const root = await temp(t, 'cont-git-');
  const repo = path.join(root, 'work', 'app');
  await fs.mkdir(repo, { recursive: true });
  const run = await isolatedGit(t, root);
  const git = (...a) => run(repo, ...a);
  git('init', '-q', '-b', 'feature/x');
  git('remote', 'add', 'origin', 'https://user:pass@github.com/o/app.git?token=abc');
  await put(path.join(repo, 'README.md'), 'hi'); git('add', '.'); git('commit', '-q', '-m', 'one');
  await put(path.join(repo, 'README.md'), 'changed');
  await put(path.join(repo, 'src', 'new.js'), 'console.log(1)');
  await put(path.join(repo, '.env'), 'A=1');
  await put(path.join(repo, '.env.local'), 'A=1');
  await put(path.join(repo, '.tmp', 'scratch.txt'), 'x');
  await put(path.join(repo, 'node_modules', 'x.js'), 'x');
  await put(path.join(repo, 'big.log'), 'x'.repeat(4096));
  await put(path.join(repo, 'image.bin'), Buffer.from([1, 0, 2, 3]));
  await put(path.join(repo, 'leak.txt'), 'token ghp_abcdefghijklmnopqrstuvwxyz0123');
  // A repository behind a link and one in node_modules are not walked into.
  await put(path.join(root, 'other', 'r', '.git', 'HEAD'), 'ref: refs/heads/main\n');
  await fs.symlink(path.join(root, 'other'), path.join(root, 'work', 'linked'), 'junction');
  const { repos } = await c.collectGitContinuity([path.join(root, 'work')], { maxDirtyFileBytes: 1024, runGit: run.runGit });
  assert.equal(repos.length, 1);
  const r = repos[0];
  assert.equal(r.path, repo); assert.equal(r.branch, 'feature/x'); assert.equal(r.detached, false);
  assert.deepEqual(r.remotes, [{ name: 'origin', url: 'https://github.com/o/app.git' }]);
  assert.deepEqual(r.dirty.map(d => [d.status, d.path]).sort(), [[' M', 'README.md'], ['??', 'src/new.js']]);
  assert.ok(r.excluded >= 5, `excluded ${r.excluded}`);
  assert.deepEqual([r.statusError, r.trackedScanSkipped], [null, null]);
  // The calls: the effective config first (nothing run), then — no filter anywhere — status with nothing outside git.
  const calls = [];
  await c.collectGitContinuity([path.join(root, 'work')], { runGit: async (cwd, args, opts) => { calls.push({ cwd, args, env: opts?.env }); return { code: 0, stdout: Buffer.alloc(0) }; } });
  const nullConfig = process.platform === 'win32' ? 'NUL' : '/dev/null';
  assert.deepEqual(calls, [
    { cwd: repo, args: ['-C', repo, '-c', 'core.fsmonitor=false', '-c', 'core.hooksPath=', 'config', '--list', '--null'], env: undefined },
    { cwd: repo, args: ['-c', 'core.fsmonitor=false', '-c', 'core.hooksPath=', '-c', 'diff.external=', '-c', 'core.attributesfile=', '-c', 'filter.lfs.clean=', '-c', 'filter.lfs.process=', '-c', 'filter.lfs.required=false', 'status', '--porcelain=v1', '-z', '--untracked-files=all', '--ignore-submodules=all', '--no-renames'], env: { GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: nullConfig } },
    { cwd: repo, args: ['-c', 'core.fsmonitor=false', '-c', 'core.hooksPath=', '-c', 'diff.external=', '-c', 'core.attributesfile=', 'diff', '--cached', '--raw', '-z', '--no-renames', '--no-ext-diff', '--no-textconv', '--ignore-submodules=none'], env: undefined }]);
  assert.deepEqual(calls[1].args, [...c.STATUS_ARGS]);
  assert.deepEqual(calls[2].args, [...c.STAGED_ARGS]);
  const src = require('node:fs').readFileSync(require.resolve('../src/continuity.cjs'), 'utf8');
  assert.match(src, /GIT_OPTIONAL_LOCKS: '0'/);
  // A detached HEAD and the rename form of -z output.
  git('checkout', '-q', '--detach');
  const head = git('rev-parse', 'HEAD').trim();
  assert.deepEqual(await c.readGitMeta(repo).then(m => [m.branch, m.head, m.detached]), [null, head, true]);
  assert.deepEqual(c.parsePorcelainZ(Buffer.from('R  new.txt\0old.txt\0 M a.txt\0')), [{ status: 'R ', path: 'new.txt', oldPath: 'old.txt' }, { status: ' M', path: 'a.txt' }]);
});

test('GA11: recent sessions leave out secret-named files and memory or small text whose content looks secret', async t => {
  const home = await temp(t, 'cont-ga11-');
  const now = Date.parse('2026-12-04T00:00:00.000Z'), day = 86400000;
  const p = path.join(home, '.claude', 'projects', 'C--Users-old-app');
  await put(path.join(p, 'memory', 'token.md'), 'key ghp_abcdefghijklmnopqrstuvwxyz0123', now - day);
  await put(path.join(p, 'memory', 'notes.md'), 'user likes tests', now - day);
  // r4 GB9: the memory folder is never a session; the same checks are made on session files of any name.
  await put(path.join(p, 'sub', 'token.md'), 'key ghp_abcdefghijklmnopqrstuvwxyz0123', now - day);
  await put(path.join(p, 'sub', 'notes.md'), 'user likes tests', now - day);
  await put(path.join(p, 'sub', 'plain-name'), 'Authorization: Bearer AbCdEfGh12345678XyZ', now - day);
  await put(path.join(p, 's-leak.jsonl'), '{"text":"my token is ghp_abcdefghijklmnopqrstuvwxyz0123"}', now - day);
  await put(path.join(p, 's-ok.jsonl'), '{"text":"hello"}', now - day);
  for (const n of ['.env', '.env.local', 'oauth-cache.json', 'my-credentials.txt', 'api-key.json', 'refresh_token.bin', 'client_secret.json']) await put(path.join(home, '.codex', 'sessions', n), 'plain', now - day);
  const plan = await c.planRecentAiSessions({ homeDir: home, now });
  assert.deepEqual(plan.files.map(f => f.relPath).sort(), ['.claude/projects/C--Users-old-app/s-ok.jsonl', '.claude/projects/C--Users-old-app/sub/notes.md']);
  assert.equal(plan.excludedSecrets, 10);
  // collectAiKnowledge refuses the same memory file: the two now agree.
  const k = await c.collectAiKnowledge({ homeDir: home });
  assert.ok(k.left.some(l => l.relPath.endsWith('memory/token.md')));
});

test('GA12: a .claude (or any start folder) that is itself a junction is never read through', async t => {
  const root = await temp(t, 'cont-ga12-');
  const home = path.join(root, 'home'), other = path.join(root, 'other-drive');
  const now = Date.parse('2026-12-04T00:00:00.000Z');
  await put(path.join(other, 'projects', 'a', 's.jsonl'), 'x', now - 1000);
  await put(path.join(other, 'projects', 'a', 'memory', 'm.md'), 'remember', now - 1000);
  await put(path.join(other, 'skills', 'x', 'SKILL.md'), 'skill', now - 1000);
  await fs.mkdir(home, { recursive: true });
  await fs.symlink(other, path.join(home, '.claude'), 'junction');
  const plan = await c.planRecentAiSessions({ homeDir: home, now });
  assert.deepEqual([plan.roots, plan.files], [[], []]);
  const k = await c.collectAiKnowledge({ homeDir: home });
  assert.deepEqual([k.memories, k.skills], [[], []]);
  // Work folders: a root that is a junction is not walked for .env files or repositories.
  await put(path.join(other, 'app', '.env'), 'A=1');
  await put(path.join(other, 'app', '.git', 'HEAD'), 'ref: refs/heads/main\n');
  const linkedRoot = path.join(root, 'work-link');
  await fs.symlink(other, linkedRoot, 'junction');
  assert.deepEqual((await c.collectEnvChecklist([linkedRoot])).files, []);
  const calls = [];
  assert.deepEqual((await c.collectGitContinuity([linkedRoot], { runGit: async () => { calls.push(1); return { code: 0, stdout: Buffer.alloc(0) }; } })).repos, []);
  assert.equal(calls.length, 0);
  assert.equal(await c.chainFree(home, path.join(home, '.claude', 'projects')), false);
  assert.equal(await c.chainFree(root, path.join(root, 'other-drive', 'projects')), true);
});

test('GA13: an escaped quote inside any quote kind keeps the value open', () => {
  const text = ["SINGLE='it\\'s", 'PAYLOAD_SINGLE=leak', "end'", 'BACK=`a\\`', 'PAYLOAD_BACK=leak', 'b`', 'DOUBLE="x\\\\"', 'AFTER=1', 'NEXT=2'].join('\n');
  assert.deepEqual(c.parseEnvKeyNames(text), ['SINGLE', 'BACK', 'DOUBLE', 'AFTER', 'NEXT']);
});

test('GA14: a quoted remote URL with a comment after it loses its credentials', async t => {
  const repo = await temp(t, 'cont-ga14-');
  await put(path.join(repo, '.git', 'HEAD'), 'ref: refs/heads/main\n');
  await put(path.join(repo, '.git', 'config'), ['[remote "origin"]', '\turl = "https://user:pass@host/app.git" # work', '[remote "b"]', '\turl = https://tok@host/b.git ; note', '[remote "c"]', '\turl = "https://u:p@host/c\\"q.git"'].join('\n'));
  const { remotes } = await c.readGitMeta(repo);
  assert.deepEqual(remotes, [{ name: 'origin', url: 'https://host/app.git' }, { name: 'b', url: 'https://host/b.git' }, { name: 'c', url: 'https://host/c%22q.git' }]);
  assert.ok(!JSON.stringify(remotes).includes('pass') && !JSON.stringify(remotes).includes('tok'));
  assert.equal(c.gitConfigValue('"a b" # c'), 'a b');
  assert.equal(c.gitConfigValue('a\\"b ; c'), 'a"b');
});

test('GA14 (r2): app-admin and app\\admin encode alike, so only the real path decides; a sibling of the home never maps', () => {
  // The two encode to the same name: the name alone is never mapped.
  assert.equal(c.encodeClaudeProjectDir('D:\\Projects\\app-admin'), c.encodeClaudeProjectDir('D:\\Projects\\app\\admin'));
  const pathMap = [{ from: 'D:\\Projects\\app', to: 'E:\\app' }];
  assert.deepEqual(c.remapClaudeProjectDir('D--Projects-app-admin', { pathMap }), { mapped: false, reason: 'ambiguous_encoded_path', sideRelPath: '따로 둔 것/AI 기억/D--Projects-app-admin' });
  assert.equal(c.remapClaudeProjectDir('D--Projects-app', { pathMap }).reason, 'ambiguous_encoded_path', 'without the real path even an exact-looking name is not trusted');
  // With the real path: app\admin is under app, app-admin is not.
  assert.equal(c.remapClaudeProjectDir('D--Projects-app-admin', { originalProjectPath: 'D:\\Projects\\app\\admin', pathMap }).name, 'E--app-admin');
  assert.equal(c.remapClaudeProjectDir('D--Projects-app-admin', { originalProjectPath: 'D:\\Projects\\app-admin', pathMap }).reason, 'no_mapping');
  assert.equal(c.remapClaudeProjectDir('D--Projects-app', { originalProjectPath: 'd:\\projects\\APP', pathMap }).name, 'E--app');
  // The home: C:\Users\yu-Documents is a sibling user, not C:\Users\yu\Documents.
  const home = { oldHome: 'C:\\Users\\yu', newHome: 'C:\\Users\\yuho' };
  assert.equal(c.remapClaudeProjectDir('C--Users-yu', home).name, 'C--Users-yuho');
  assert.equal(c.remapClaudeProjectDir('C--Users-yu-Documents-app', home).reason, 'ambiguous_encoded_path');
  assert.equal(c.remapClaudeProjectDir('C--Users-yu-Documents-app', { ...home, originalProjectPath: 'C:\\Users\\yu\\Documents\\app' }).name, 'C--Users-yuho-Documents-app');
  assert.equal(c.remapClaudeProjectDir('C--Users-yu-Documents-app', { ...home, originalProjectPath: 'C:\\Users\\yu-Documents\\app' }).reason, 'no_mapping');
  assert.equal(c.underPath('C:\\Users\\yu-Documents\\app', 'C:\\Users\\yu'), null);
  assert.equal(c.underPath('C:\\Users\\YU\\Documents', 'c:\\users\\yu\\'), 'Documents');
  assert.equal(c.underPath('/home/yu-x/app', '/home/yu'), null);
  assert.equal(c.underPath('/home/yu/app', '/home/yu'), 'app');
});

test('GA14 (r2): collectAiKnowledge records the real path from a session cwd, only when it encodes back to the folder', async t => {
  const home = await temp(t, 'cont-ga14r2-');
  const p = path.join(home, '.claude', 'projects');
  await put(path.join(p, 'D--Projects-app-admin', 'memory', 'MEMORY.md'), 'notes');
  await put(path.join(p, 'D--Projects-app-admin', 's1.jsonl'), ['{"type":"summary"}', 'not json', JSON.stringify({ type: 'user', cwd: 'D:\\Projects\\app\\admin' })].join('\n'));
  await put(path.join(p, 'C--Users-old-x', 'memory', 'MEMORY.md'), 'notes');
  await put(path.join(p, 'C--Users-old-x', 's.jsonl'), JSON.stringify({ cwd: 'C:\\Elsewhere' }) + '\n');
  await put(path.join(p, 'E--none', 'memory', 'MEMORY.md'), 'notes');
  const k = await c.collectAiKnowledge({ homeDir: home });
  assert.deepEqual(k.projects, [{ project: 'C--Users-old-x', originalProjectPath: null }, { project: 'D--Projects-app-admin', originalProjectPath: 'D:\\Projects\\app\\admin' }, { project: 'E--none', originalProjectPath: null }]);
  const m = k.memories.find(x => x.project === 'D--Projects-app-admin');
  assert.equal(m.originalProjectPath, 'D:\\Projects\\app\\admin');
  assert.equal(c.remapClaudeProjectDir(m.project, { originalProjectPath: m.originalProjectPath, pathMap: [{ from: 'D:\\Projects\\app', to: 'E:\\app' }] }).name, 'E--app-admin');
});

test('GA12: a session file of any size is read through; a token deep in a big .jsonl, or split across chunks, leaves it out', async t => {
  const home = await temp(t, 'cont-ga12r2-');
  const now = Date.parse('2026-12-04T00:00:00.000Z'), day = 86400000;
  const s = path.join(home, '.claude', 'projects', 'C--Users-old-app');
  const token = 'ghp_abcdefghijklmnopqrstuvwxyz0123';
  const filler = n => '{"text":"' + 'a'.repeat(n) + '"}\n';
  // 3 MiB, the token near the end (past the old 2 MiB limit).
  await put(path.join(s, 'big-leak.jsonl'), filler(3 * 1024 * 1024) + `{"text":"${token}"}\n`, now - day);
  // The token straddles the first 64 KiB boundary.
  const pre = 'x'.repeat(c.SCAN_CHUNK - 11) + ' ';
  await put(path.join(s, 'split.jsonl'), pre + token + '\n' + filler(1024), now - day);
  await put(path.join(s, 'big-ok.jsonl'), filler(3 * 1024 * 1024), now - day);
  await put(path.join(s, 'notes', 'huge.md'), 'x'.repeat(3 * 1024 * 1024), now - day);
  assert.equal(await c.fileLooksSecret(path.join(s, 'split.jsonl')), true);
  assert.equal(await c.fileLooksSecret(path.join(s, 'big-ok.jsonl')), false);
  assert.equal(await c.fileLooksSecret(path.join(s, 'no-such.jsonl')), null);
  // Korean text split across a chunk boundary is decoded whole.
  await put(path.join(s, 'ko.md'), 'x'.repeat(c.SCAN_CHUNK - 1) + '가나다 Authorization: Bearer AbCdEfGh12345678XyZ', now - day);
  const plan = await c.planRecentAiSessions({ homeDir: home, now });
  assert.deepEqual(plan.files.map(f => path.basename(f.path)).sort(), ['big-ok.jsonl', 'huge.md'], 'a session file over 2 MiB of any extension is read and kept when clean');
  assert.equal(plan.excludedSecrets, 3);
  // One that would not fit is cut for size, not read.
  const small = await c.planRecentAiSessions({ homeDir: home, now, maxBytes: 1024 });
  assert.equal(small.files.length, 0);
  assert.equal(small.cutFiles + small.excludedSecrets, 5);
});

test('GA13 (r2): quotes and escaped quotes come off first; a URL that URL() refuses still loses its credentials; still secret means null', async t => {
  const cases = [
    ['\\"https://u:p@host/r.git\\"', 'https://host/r.git'],
    ['  "https://u:p@host/r.git"  ', 'https://host/r.git'],
    ["'https://tok@host/r.git'", 'https://host/r.git'],
    ['https://u:p@ho st/r.git?token=abc&ref=1', 'https://ho st/r.git?ref=1'],
    ['https://u:p@[bad/r.git?access_token=x', 'https://[bad/r.git'],
    ['https://host/r.git?key=1&password=2&secret=3&private_token=4&x=5', 'https://host/r.git?x=5'],
  ];
  for (const [input, want] of cases) assert.equal(c.sanitizeGitUrl(input), want, input);
  // Still secret-looking once cleaned (a token in the path): never shown.
  assert.equal(c.sanitizeGitUrl('https://host/ghp_abcdefghijklmnopqrstuvwxyz0123/r.git'), null);
  const repo = await temp(t, 'cont-ga13r2-');
  await put(path.join(repo, '.git', 'HEAD'), 'ref: refs/heads/main\n');
  await put(path.join(repo, '.git', 'config'), ['[remote "origin"]', '\turl = \\"https://u:p@host/r.git\\"', '[remote "leak"]', '\turl = https://host/sk-abcdefghijklmnopqrstuv/r.git'].join('\n'));
  const { remotes } = await c.readGitMeta(repo);
  assert.deepEqual(remotes, [{ name: 'origin', url: 'https://host/r.git' }, { name: 'leak', url: null, redacted: true }]);
  assert.ok(!JSON.stringify(remotes).includes(':p@') && !JSON.stringify(remotes).includes('sk-'));
});

test('GA16 · GA17: worktree remotes from the common config, nested repositories found', async t => {
  const root = await temp(t, 'cont-ga16-');
  const work = path.join(root, 'work'), main = path.join(work, 'main'), wt = path.join(work, 'wt');
  await put(path.join(main, '.git', 'HEAD'), 'ref: refs/heads/main\n');
  await put(path.join(main, '.git', 'config'), '[remote "origin"]\n\turl = https://host/app.git\n');
  await put(path.join(main, '.git', 'worktrees', 'wt', 'HEAD'), 'ref: refs/heads/topic\n');
  await put(path.join(main, '.git', 'worktrees', 'wt', 'commondir'), '../..\n');
  await put(path.join(wt, '.git'), `gitdir: ${path.join(main, '.git', 'worktrees', 'wt')}\n`);
  await put(path.join(main, 'libs', 'sub', '.git'), `gitdir: ${path.join(main, '.git', 'modules', 'sub')}\n`);
  await put(path.join(main, '.git', 'modules', 'sub', 'HEAD'), 'ref: refs/heads/sub-main\n');
  await put(path.join(main, '.git', 'modules', 'sub', 'config'), '[remote "origin"]\n\turl = https://host/sub.git\n');
  const meta = await c.readGitMeta(wt);
  assert.deepEqual([meta.branch, meta.remotes], ['topic', [{ name: 'origin', url: 'https://host/app.git' }]]);
  const { repos } = await c.collectGitContinuity([work], { runGit: async () => ({ code: 0, stdout: Buffer.alloc(0) }) });
  assert.deepEqual(repos.map(r => [path.relative(work, r.path), r.branch]).sort(), [['main', 'main'], [path.join('main', 'libs', 'sub'), 'sub-main'], ['wt', 'topic']]);
  assert.equal((await c.collectGitContinuity([work], { maxRepos: 2, runGit: async () => ({ code: 0, stdout: Buffer.alloc(0) }) })).repos.length, 2);
});

test('GA3 · GA15: a filter in the effective config (LFS included) means no status at all — untracked and staged only', async t => {
  const root = await temp(t, 'cont-ga15-');
  const repo = path.join(root, 'work', 'app');
  await put(path.join(repo, '.git', 'HEAD'), 'ref: refs/heads/main\n');
  await put(path.join(repo, 'new.txt'), 'hello'); await put(path.join(repo, 'staged.txt'), 'staged');
  const configs = {
    lfs: 'core.bare\nfalse\0filter.lfs.clean\ngit-lfs clean -- %f\0filter.lfs.required\ntrue\0',
    process: 'filter.My.Odd=x.process\nrun me\0',
    emptied: 'filter.lfs.clean\n\0filter.lfs.process\n   \0filter.lfs.smudge\ngit-lfs smudge\0',
  };
  assert.deepEqual(c.configuredFilters(Buffer.from(configs.lfs)), ['lfs']);
  assert.deepEqual(c.configuredFilters(Buffer.from(configs.process)), ['My.Odd=x']);
  assert.deepEqual(c.configuredFilters(Buffer.from(configs.emptied)), [], 'emptied clean/process and smudge alone run nothing during a scan');
  for (const [kind, out] of Object.entries({ lfs: configs.lfs, process: configs.process })) {
    const calls = [];
    const runGit = async (cwd, args) => {
      calls.push(args);
      if (args.includes('config')) return { code: 0, stdout: Buffer.from(out) };
      if (args.includes('ls-files')) return { code: 0, stdout: Buffer.from('new.txt\0') };
      if (args.includes('diff')) return { code: 0, stdout: Buffer.from(':100644 100644 aaa bbb M\0staged.txt\0:100644 100644 aaa bbb R100\0old.txt\0renamed.txt\0') };
      throw new Error('unexpected git ' + args.join(' '));
    };
    const { repos } = await c.collectGitContinuity([path.join(root, 'work')], { runGit });
    assert.ok(!calls.some(a => a.includes('status')), `${kind}: no status`);
    assert.deepEqual(calls.slice(1), [[...c.UNTRACKED_ARGS], [...c.STAGED_ARGS]]);
    // r4 GE2 · GB4 · GB5, apart from the constant: the index alone (no HEAD needed, no work tree), submodule commits listed.
    const staged = calls[2];
    assert.ok(staged.includes('diff') && staged.includes('--cached') && staged.includes('--raw') && staged.includes('--no-renames'));
    assert.ok(!staged.includes('HEAD') && !staged.includes('diff-index') && !staged.includes('--ignore-submodules=all'));
    assert.ok(staged.includes('--ignore-submodules=none') && staged.includes('--no-ext-diff') && staged.includes('--no-textconv'));
    assert.ok(calls.slice(1).every(a => a.includes('core.fsmonitor=false') && a.includes('core.hooksPath=')));
    assert.equal(repos[0].trackedScanSkipped, 'filters_configured');
    // r5 GB7: a rename (were one ever listed) still tells its old path gone.
    assert.deepEqual(repos[0].dirty.map(d => [d.status, d.path]), [['M ', 'staged.txt'], ['D ', 'old.txt'], ['R ', 'renamed.txt'], ['??', 'new.txt']]);
  }
  assert.deepEqual(c.parseNameStatusZ(Buffer.from('A\0a.txt\0C75\0x\0y\0D\0gone\0')), [{ status: 'A ', path: 'a.txt' }, { status: 'C ', path: 'y' }, { status: 'D ', path: 'gone' }]);
  // The config cannot be read: nothing more is run.
  const calls = [];
  const { repos } = await c.collectGitContinuity([path.join(root, 'work')], { runGit: async (cwd, args) => { calls.push(args); return { code: 128, stdout: Buffer.alloc(0) }; } });
  assert.deepEqual([calls.length, repos[0].statusError], [1, 'git-config-exit-128']);
});

test('GA15 (real git): a clean filter reached only through [include] never runs, and no tracked file is compared', async t => {
  const root = await temp(t, 'cont-ga15r-');
  const repo = path.join(root, 'work', 'app');
  await fs.mkdir(repo, { recursive: true });
  const run = await isolatedGit(t, root);
  const git = (...a) => run(repo, ...a);
  git('init', '-q', '-b', 'main');
  await put(path.join(repo, '.gitattributes'), '*.txt filter=evil\n');
  await put(path.join(repo, 'a.txt'), 'one');
  git('add', '.'); git('commit', '-q', '-m', 'one');
  const marker = path.join(root, 'FILTER_RAN');
  const included = path.join(root, 'extra.gitconfig');
  // The script by a path relative to the work tree (git runs a filter from there): no absolute temp path in the command,
  // so a user folder with a space in its name cannot split it into two arguments (r3 GB10).
  const script = path.join(root, 'mark.js');
  await fs.writeFile(script, `require('fs').writeFileSync(${JSON.stringify(marker)}, 'x'); process.stdin.pipe(process.stdout);\n`);
  await fs.writeFile(included, '[filter "evil"]\n\tclean = node ../../mark.js\n');
  git('config', 'include.path', included.split(path.sep).join('/'));
  await put(path.join(repo, 'a.txt'), 'two', Date.now() + 5000);
  await put(path.join(repo, 'b.md'), 'staged'); git('add', 'b.md');
  await put(path.join(repo, 'c.md'), 'untracked');
  const { repos } = await c.collectGitContinuity([path.join(root, 'work')], { runGit: run.runGit });
  assert.equal(repos[0].statusError, null, repos[0].stagedError);
  assert.equal(repos[0].trackedScanSkipped, 'filters_configured');
  assert.deepEqual(repos[0].filters, ['evil']);
  assert.deepEqual(repos[0].dirty.map(d => [d.status, d.path]), [['A ', 'b.md'], ['??', 'c.md']]);
  assert.equal(await fs.stat(marker).then(() => true, () => false), false, 'the filter did not run');
  // The same filter does run under a plain git status: the check above means something.
  spawnSync(GIT, ['status', '--porcelain'], { cwd: repo, env: run.env });
  assert.equal(await fs.stat(marker).then(() => true, () => false), true, 'plain git status runs the filter');
});

test('GA3 (real git): with Git LFS configured, a tracked file whose time alone changed is not listed as changed', async t => {
  const root = await temp(t, 'cont-ga3-');
  const repo = path.join(root, 'work', 'app');
  await fs.mkdir(repo, { recursive: true });
  const run = await isolatedGit(t, root);
  const git = (...a) => run(repo, ...a);
  git('init', '-q', '-b', 'main');
  await put(path.join(repo, '.gitattributes'), '*.dat filter=lfs diff=lfs merge=lfs -text\n');
  await put(path.join(repo, 'model.dat'), 'version https://git-lfs.github.com/spec/v1\noid sha256:' + 'a'.repeat(64) + '\nsize 5\n');
  git('add', '.'); git('commit', '-q', '-m', 'one');
  // LFS turned on afterwards (as an install would); the work file now stands for the real bytes, time touched.
  git('config', 'filter.lfs.clean', 'git-lfs clean -- %f'); git('config', 'filter.lfs.process', 'git-lfs filter-process');
  await put(path.join(repo, 'model.dat'), 'hello', Date.now() + 5000);
  const { repos } = await c.collectGitContinuity([path.join(root, 'work')], { runGit: run.runGit });
  assert.equal(repos[0].trackedScanSkipped, 'filters_configured');
  assert.deepEqual(repos[0].dirty, [], 'no false change from a pointer compared with real bytes');
  // Without any filter configured, the ordinary status still sees a real change.
  git('config', '--unset', 'filter.lfs.clean'); git('config', '--unset', 'filter.lfs.process');
  await put(path.join(repo, '.gitattributes'), '');
  const again = await c.collectGitContinuity([path.join(root, 'work')], { runGit: run.runGit });
  assert.equal(again.repos[0].trackedScanSkipped, null);
  assert.ok(again.repos[0].dirty.some(d => d.path === 'model.dat'));
});


test('GA18: a rename or copy in the work-tree column consumes its original name', () => {
  assert.deepEqual(c.parsePorcelainZ(Buffer.from(' R new.txt\0old.txt\0 C c2.txt\0c1.txt\0RM r2\0r1\0 M a.txt\0')), [
    { status: ' R', path: 'new.txt', oldPath: 'old.txt' }, { status: ' C', path: 'c2.txt' }, { status: 'RM', path: 'r2', oldPath: 'r1' }, { status: ' M', path: 'a.txt' }]);
});

// ---- r3 (Fable 5.2 설계 검토 · GPT r3 지적표) 회귀 시험.

test('r3 GA13: .env names are what Node and the escaping reading both see; a split is counted, never named; an unclosed quote swallows nothing', async t => {
  const { parseEnv } = require('node:util');
  const cases = [
    // A Windows folder ending in a backslash: Node closes at the quote, so APP_PORT is a key in both readings.
    { text: 'DIR="C:\\foo\\"\nAPP_PORT=8080\n', keys: ['DIR', 'APP_PORT'], uncertain: 0 },
    // Never closed: the line ends it, the keys after it stay keys.
    { text: 'U="never closed\nA=1\nB=2\n', keys: ['U', 'A', 'B'], uncertain: 0 },
    { text: "S='open\nA=1\n", keys: ['S', 'A'], uncertain: 0 },
    // The two readings part: Node reads HIDDEN as a key, the escaping reading keeps it inside the value.
    { text: 'ESCAPED="a \\" still inside\nHIDDEN=1"\nZ=1\n', keys: ['ESCAPED', 'Z'], uncertain: 1 },
    // A value with a NAME= line inside a closed multi-line quote: a key in neither.
    { text: 'PEM="-----BEGIN\nINSIDE=1\n-----END"\nAFTER=2\n', keys: ['PEM', 'AFTER'], uncertain: 0 },
  ];
  for (const { text, keys, uncertain } of cases) {
    const r = c.parseEnvKeys(text);
    assert.deepEqual([r.keys, r.uncertainKeys, r.dialectConflict], [keys, uncertain, uncertain > 0], JSON.stringify(text));
    assert.deepEqual(c.parseEnvKeyNames(text), keys);
    // Never a name Node itself does not read as a key (so no value is ever given out as a name).
    const node = Object.keys(parseEnv(text));
    for (const k of r.keys) assert.ok(node.includes(k), `${k} is a key for Node too: ${JSON.stringify(text)}`);
    assert.ok(!JSON.stringify(r).includes('HIDDEN') && !JSON.stringify(r).includes('INSIDE'));
  }
  // The checklist tells the split by count only.
  const root = await temp(t, 'cont-ga13r3-');
  await put(path.join(root, 'app', '.env'), cases[3].text);
  await put(path.join(root, 'ok', '.env'), cases[0].text);
  const { files } = await c.collectEnvChecklist([root]);
  const by = Object.fromEntries(files.map(f => [path.basename(path.dirname(f.path)), f]));
  assert.deepEqual(by.app, { path: path.join(root, 'app', '.env'), keys: ['ESCAPED', 'Z'], uncertainKeys: 1, dialectConflict: true });
  assert.deepEqual(by.ok, { path: path.join(root, 'ok', '.env'), keys: ['DIR', 'APP_PORT'] });
});

test('r3 GA6: git is run by its absolute path from a fixed folder with every GIT_* variable removed; none found runs nothing', async t => {
  const env = c.cleanGitEnv({ PATH: 'x', GIT_DIR: '/evil', git_work_tree: '/evil', GIT_INDEX_FILE: 'i', GIT_EXEC_PATH: '/evil', GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'core.fsmonitor', GIT_CONFIG_VALUE_0: 'evil', GIT_OPTIONAL_LOCKS: '1', HOME: 'h' });
  assert.deepEqual(env, { PATH: 'x', HOME: 'h', GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0' });
  // PATH: an empty, relative or current-folder entry is never looked in.
  const stats = [];
  const statSync = p => { stats.push(p); if (p === 'C:\\Git\\cmd\\git.exe') return { isFile: () => true }; throw Object.assign(new Error('no'), { code: 'ENOENT' }); };
  assert.equal(c.resolveGitBinary({ env: { PATH: '.;;relative\\bin;"C:\\Git\\cmd"' }, platform: 'win32', statSync }), 'C:\\Git\\cmd\\git.exe');
  assert.deepEqual(stats, ['C:\\Git\\cmd\\git.exe']);
  stats.length = 0;
  assert.equal(c.resolveGitBinary({ env: { PATH: '.;bin', ProgramFiles: 'C:\\Program Files' }, platform: 'win32', statSync }), null);
  assert.deepEqual(stats, ['C:\\Program Files\\Git\\cmd\\git.exe'], 'only the usual install place, by its absolute path');
  assert.equal(c.resolveGitBinary({ env: { PATH: '.:bin:/usr/bin' }, platform: 'linux', statSync: p => { if (p === '/usr/bin/git') return { isFile: () => true }; throw new Error('no'); } }), '/usr/bin/git');
  // No git: nothing runs, and the repository says so.
  const none = c.makeRunGit({ gitBinary: null });
  assert.deepEqual(await none('/x', ['status']), { code: -1, stdout: Buffer.alloc(0), error: 'GIT_NOT_FOUND' });
  const root = await temp(t, 'cont-ga6-');
  await put(path.join(root, 'app', '.git', 'HEAD'), 'ref: refs/heads/main\n');
  // A git.exe planted in the repository is never what runs (resolution never looks there).
  await put(path.join(root, 'app', 'git.exe'), 'not git');
  const { repos } = await c.collectGitContinuity([root], { runGit: none });
  assert.equal(repos[0].statusError, 'GIT_NOT_FOUND');
  const src = require('node:fs').readFileSync(require.resolve('../src/continuity.cjs'), 'utf8');
  assert.doesNotMatch(src, /execFile\('git'/);
  assert.match(src, /cwd: os\.tmpdir\(\)/);
  assert.ok(path.isAbsolute(c.resolveGitBinary() || path.resolve('.')), 'the real one is absolute');
});

test('r3 GB6 (real git): an inherited GIT_DIR, GIT_INDEX_FILE or GIT_WORK_TREE reaches neither the test git nor the product\'s', async t => {
  const root = await temp(t, 'cont-gb6-');
  const victim = path.join(root, 'victim'), repo = path.join(root, 'work', 'app');
  await fs.mkdir(victim, { recursive: true }); await fs.mkdir(repo, { recursive: true });
  const run = await isolatedGit(t, root);
  run(victim, 'init', '-q', '-b', 'victim-branch');
  await put(path.join(victim, 'v.txt'), 'v'); run(victim, 'add', '.'); run(victim, 'commit', '-q', '-m', 'victim');
  const victimHead = run(victim, 'rev-parse', 'HEAD').trim();
  const keep = { GIT_DIR: process.env.GIT_DIR, GIT_INDEX_FILE: process.env.GIT_INDEX_FILE, GIT_WORK_TREE: process.env.GIT_WORK_TREE };
  Object.assign(process.env, { GIT_DIR: path.join(victim, '.git'), GIT_INDEX_FILE: path.join(victim, '.git', 'index'), GIT_WORK_TREE: victim });
  try {
    // The helper's env was made from process.env before: build a fresh one now that the variables are set.
    const fresh = await isolatedGit(t, root);
    fresh(repo, 'init', '-q', '-b', 'mine');
    await put(path.join(repo, 'a.txt'), 'a'); fresh(repo, 'add', '.'); fresh(repo, 'commit', '-q', '-m', 'mine');
    // r4 GE3: each repository has its own untracked file, so whose status was read shows in `dirty`.
    await put(path.join(repo, 'only-in-app.txt'), 'app');
    await put(path.join(victim, 'only-in-victim.txt'), 'victim');
    const { repos } = await c.collectGitContinuity([path.join(root, 'work')], { runGit: fresh.runGit });
    assert.equal(repos[0].branch, 'mine');
    assert.equal(repos[0].statusError, null);
    assert.deepEqual(repos[0].dirty.map(d => [d.status, d.path]), [['??', 'only-in-app.txt']], 'the status read is app\'s own');
  } finally { for (const [k, v] of Object.entries(keep)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } }
  assert.equal(run(victim, 'rev-parse', 'HEAD').trim(), victimHead, 'the victim repository has no new commit');
  assert.equal(run(victim, 'status', '--porcelain').trim(), '?? only-in-victim.txt', 'nor a changed index');
});

test('r3 GA7 (real git): a clean filter configured only inside a submodule never runs during the parent\'s status', async t => {
  const root = await temp(t, 'cont-ga7-');
  const src = path.join(root, 'subsrc'), repo = path.join(root, 'work', 'app');
  await fs.mkdir(src, { recursive: true }); await fs.mkdir(repo, { recursive: true });
  const run = await isolatedGit(t, root);
  run(src, 'init', '-q', '-b', 'main');
  await put(path.join(src, '.gitattributes'), '*.txt filter=evil\n'); await put(path.join(src, 'a.txt'), 'one');
  run(src, 'add', '.'); run(src, 'commit', '-q', '-m', 'sub');
  run(repo, 'init', '-q', '-b', 'main');
  run(repo, '-c', 'protocol.file.allow=always', 'submodule', '-q', 'add', src.split(path.sep).join('/'), 'sub');
  run(repo, 'commit', '-q', '-m', 'with sub');
  const marker = path.join(root, 'FILTER_RAN');
  await fs.writeFile(path.join(root, 'mark.js'), `require('fs').writeFileSync(${JSON.stringify(marker)}, 'x'); process.stdin.pipe(process.stdout);\n`);
  // Only the submodule's own config names the filter (relative to its work tree: no spaces from the temp path).
  run(path.join(repo, 'sub'), 'config', 'filter.evil.clean', 'node ../../../mark.js');
  await put(path.join(repo, 'sub', 'a.txt'), 'two', Date.now() + 5000);
  const { repos } = await c.collectGitContinuity([path.join(root, 'work')], { runGit: run.runGit });
  const top = repos.find(r => r.path === repo), sub = repos.find(r => r.path === path.join(repo, 'sub'));
  assert.equal(top.trackedScanSkipped, null, 'the parent has no filter of its own: its status runs, submodules ignored');
  assert.equal(sub.trackedScanSkipped, 'filters_configured', 'the submodule is its own entry, scanned without its filter');
  assert.equal(await fs.stat(marker).then(() => true, () => false), false, 'the submodule filter did not run');
  // A plain git status of the parent does run it: the check above means something.
  spawnSync(GIT, ['status', '--porcelain'], { cwd: repo, env: run.env });
  assert.equal(await fs.stat(marker).then(() => true, () => false), true, 'plain git status recurses and runs the filter');
});

test('r3 GA8: remote URLs come from git\'s own config output; the file reading joins continued lines and withholds what it cannot close', async t => {
  assert.deepEqual(c.remotesFromConfigNull(Buffer.from('core.bare\nfalse\0remote.origin.url\nhttps://user:pass@host/r.git\0remote.Odd.Name.url\nhttps://host/ghp_abcdefghijklmnopqrstuvwxyz0123/x.git\0remote.origin.fetch\n+refs/heads/*\0')),
    [{ name: 'origin', url: 'https://host/r.git' }, { name: 'Odd.Name', url: null, redacted: true }]);
  const repo = await temp(t, 'cont-ga8-');
  await put(path.join(repo, '.git', 'HEAD'), 'ref: refs/heads/main\n');
  await put(path.join(repo, '.git', 'config'), [
    '[remote "split"]', '\turl = https://user:\\', 'pass@host/split.git',
    '[remote "quoted"]', '\turl = "https://u:p@host/\\', 'q.git"',
    '[remote "open"]', '\turl = "https://u:p@host/open.git',
    '[remote "next"]', '\turl = https://host/next.git',
    '[core]', '\tbare = false \\', '\turl = https://not-a-remote:x@host/',
  ].join('\n'));
  const { remotes } = await c.readGitMeta(repo);
  assert.deepEqual(remotes, [{ name: 'split', url: 'https://host/split.git' }, { name: 'quoted', url: 'https://host/q.git' }, { name: 'open', url: null, redacted: true }, { name: 'next', url: 'https://host/next.git' }]);
  assert.ok(!JSON.stringify(remotes).includes('pass') && !JSON.stringify(remotes).includes(':p@'));
  // Real git joins the same lines: the collected remotes are git's own.
  const root = await temp(t, 'cont-ga8r-');
  const app = path.join(root, 'work', 'app'); await fs.mkdir(app, { recursive: true });
  const run = await isolatedGit(t, root);
  run(app, 'init', '-q', '-b', 'main');
  await fs.appendFile(path.join(app, '.git', 'config'), '[remote "origin"]\n\turl = https://user:\\\npass@host/real.git\n');
  const { repos } = await c.collectGitContinuity([path.join(root, 'work')], { runGit: run.runGit });
  assert.deepEqual(repos[0].remotes, [{ name: 'origin', url: 'https://host/real.git' }]);
});

test('r3 GA9 · GA10: every picked session file is read whatever its extension; a 31 KiB JWT across a 128 KiB boundary is seen', async t => {
  const home = await temp(t, 'cont-ga9-');
  const now = Date.parse('2026-12-04T00:00:00.000Z'), day = 86400000;
  const s = path.join(home, '.claude', 'projects', 'C--Users-old-app');
  await put(path.join(s, 'settings.jsonc'), '// notes\n{ "k": "-----BEGIN OPENSSH PRIVATE KEY-----" }\n', now - day);
  await put(path.join(s, 'state.pb'), Buffer.concat([Buffer.from([0, 1, 2]), Buffer.from(' ghp_abcdefghijklmnopqrstuvwxyz0123 '), Buffer.from([3, 0])]), now - day);
  await put(path.join(s, 'clean.jsonc'), '{ "k": 1 }', now - day);
  // A JWT just under 32 KiB, starting 4 KiB before the first 128 KiB boundary (past the r2 overlap of 1 KiB).
  const part = n => 'A'.repeat(n);
  const jwt = 'eyJ' + part(10 * 1024) + '.' + part(10 * 1024) + '.' + part(11 * 1024);
  assert.ok(jwt.length < c.SCAN_OVERLAP && jwt.length > 31 * 1024);
  const at = c.SCAN_CHUNK - 4096;
  await put(path.join(s, 'jwt.log'), ' '.repeat(at - 1) + ' ' + jwt + ' tail', now - day);
  assert.deepEqual([c.SCAN_CHUNK, c.SCAN_OVERLAP], [128 * 1024, 32 * 1024]);
  assert.equal(await c.fileLooksSecret(path.join(s, 'jwt.log')), true);
  assert.equal(await c.fileLooksSecret(path.join(s, 'jwt.log'), { chunk: 64 * 1024, overlap: 1024 }), false, 'the r2 chunking missed it');
  const plan = await c.planRecentAiSessions({ homeDir: home, now });
  assert.deepEqual(plan.files.map(f => path.basename(f.path)), ['clean.jsonc']);
  assert.equal(plan.excludedSecrets, 3);
});

test('r3 GA14: 150,000 untracked names do not end the scan with a RangeError', async t => {
  const root = await temp(t, 'cont-ga14r3-');
  await put(path.join(root, 'app', '.git', 'HEAD'), 'ref: refs/heads/main\n');
  const N = 150000;
  const untracked = Buffer.from(Array.from({ length: N }, (_, i) => `node_modules/p${i}.js\0`).join(''));
  const staged = Buffer.from(':100644 100644 aaa bbb M\0staged.txt\0');
  const runGit = async (cwd, args) => {
    if (args.includes('config')) return { code: 0, stdout: Buffer.from('filter.lfs.clean\ngit-lfs clean -- %f\0') };
    if (args.includes('ls-files')) return { code: 0, stdout: untracked };
    if (args.includes('diff')) return { code: 0, stdout: staged };
    throw new Error('unexpected');
  };
  assert.equal(c.parseUntrackedZ(untracked).length, N);
  const { repos } = await c.collectGitContinuity([root], { runGit, maxDirtyFiles: 10 });
  assert.equal(repos[0].excluded, N, 'every one looked at (left out: node_modules)');
  assert.deepEqual(repos[0].dirty.map(d => d.path), ['staged.txt']);
  assert.equal(repos[0].statusError, null);
  const src = require('node:fs').readFileSync(require.resolve('../src/continuity.cjs'), 'utf8');
  assert.doesNotMatch(src, /items\.push\(\.\.\./);
  assert.doesNotMatch(src, /\[\.\.\.parseNameStatusZ/);
});

test('r4 GB1: npm dotenv keeps a value open past `\\\\"`, so a line inside it is never named as a key', () => {
  const text = 'MESSAGE="start\\\\"\nDEMO_INNER=sample\nend"\nNEXT=1\n';
  assert.deepEqual(c.envKeysDotenv(text), ['MESSAGE', 'NEXT'], 'dotenv reads the three lines as one value');
  const r = c.parseEnvKeys(text);
  assert.ok(!r.keys.includes('DEMO_INNER'), 'a name inside a dotenv value is never given out');
  assert.deepEqual(r.keys, ['MESSAGE', 'NEXT']);
  assert.deepEqual([r.uncertainKeys, r.dialectConflict], [1, true]);
  // Plain files: all three agree, nothing uncertain.
  assert.deepEqual(c.parseEnvKeys('A=1\nB="x"\nexport C=3 # c\nD="multi\nline"\nE=5\n'), { keys: ['A', 'B', 'C', 'D', 'E'], uncertainKeys: 0, dialectConflict: false });
});

test('r4 GB2: a deletion is listed unread; a path under a folder turned into a link is never read through', async t => {
  const root = await temp(t, 'cont-gb2-');
  const repo = path.join(root, 'work', 'app'), outside = path.join(root, 'outside');
  await put(path.join(repo, '.git', 'HEAD'), 'ref: refs/heads/main\n');
  await put(path.join(outside, 'note.md'), 'token ghp_abcdefghijklmnopqrstuvwxyz0123');
  await put(path.join(outside, 'other.md'), 'plain words');
  await put(path.join(repo, 'kept.md'), 'kept');
  await fs.symlink(outside, path.join(repo, 'docs'), 'junction');
  const runGit = async (cwd, args) => {
    if (args.includes('config')) return { code: 0, stdout: Buffer.alloc(0) };
    if (args.includes('status')) return { code: 0, stdout: Buffer.from(' D docs/note.md\0 M docs/other.md\0 M kept.md\0') };
    return { code: 0, stdout: Buffer.alloc(0) };
  };
  const { repos } = await c.collectGitContinuity([path.join(root, 'work')], { runGit });
  assert.deepEqual(repos[0].dirty, [{ status: ' D', path: 'docs/note.md', size: null }, { status: ' M', path: 'kept.md', size: 4 }]);
  assert.equal(repos[0].excluded, 1, 'docs/other.md is behind a link: left out, never read');
});

test('r4 GB3 (real git): a filter set up in the global config after the config was read never runs during status', async t => {
  const root = await temp(t, 'cont-gb3-');
  const repo = path.join(root, 'work', 'app');
  await fs.mkdir(repo, { recursive: true });
  const run = await isolatedGit(t, root);
  run(repo, 'init', '-q', '-b', 'main');
  await put(path.join(repo, '.gitattributes'), '*.txt filter=evil\n'); await put(path.join(repo, 'a.txt'), 'one');
  run(repo, 'add', '.'); run(repo, 'commit', '-q', '-m', 'one');
  const marker = path.join(root, 'FILTER_RAN');
  await fs.writeFile(path.join(root, 'mark.js'), `require('fs').writeFileSync(${JSON.stringify(marker)}, 'x'); process.stdin.pipe(process.stdout);\n`);
  const lateGlobal = path.join(root, 'late.gitconfig');
  await fs.writeFile(lateGlobal, '[filter "evil"]\n\tclean = node ../../mark.js\n');
  await put(path.join(repo, 'a.txt'), 'two', Date.now() + 5000);
  // The config is read with the empty global; every later git sees the filter (as an install in between would make it).
  const late = c.makeRunGit({ extraEnv: { GIT_CONFIG_GLOBAL: lateGlobal, GIT_CONFIG_NOSYSTEM: '1' } });
  const runGit = (cwd, args, opts) => args.includes('config') ? run.runGit(cwd, args, opts) : late(cwd, args, opts);
  const { repos } = await c.collectGitContinuity([path.join(root, 'work')], { runGit });
  assert.equal(repos[0].trackedScanSkipped, null);
  assert.equal(repos[0].statusError, null);
  assert.equal(await fs.stat(marker).then(() => true, () => false), false, 'the late global filter did not run');
  // Without the frozen settings the same git does run it: the check above means something.
  spawnSync(GIT, ['status', '--porcelain'], { cwd: repo, env: { ...run.env, GIT_CONFIG_GLOBAL: lateGlobal } });
  assert.equal(await fs.stat(marker).then(() => true, () => false), true);
});

test('r4 GB4 (real git): with a filter configured, files staged before the first commit are listed', async t => {
  const root = await temp(t, 'cont-gb4-');
  const repo = path.join(root, 'work', 'app');
  await fs.mkdir(repo, { recursive: true });
  const run = await isolatedGit(t, root);
  run(repo, 'init', '-q', '-b', 'main');
  run(repo, 'config', 'filter.lfs.clean', 'git-lfs clean -- %f');
  await put(path.join(repo, 'b.md'), 'staged'); run(repo, 'add', 'b.md');
  await put(path.join(repo, 'c.md'), 'untracked');
  const { repos } = await c.collectGitContinuity([path.join(root, 'work')], { runGit: run.runGit });
  assert.equal(repos[0].trackedScanSkipped, 'filters_configured');
  assert.equal(repos[0].stagedError, undefined, 'no HEAD is needed');
  assert.deepEqual(repos[0].dirty.map(d => [d.status, d.path]), [['A ', 'b.md'], ['??', 'c.md']]);
});

test('r4 GB5 (real git): a submodule commit staged in the parent is listed, the submodule folder unread', async t => {
  const root = await temp(t, 'cont-gb5-');
  const src = path.join(root, 'subsrc'), repo = path.join(root, 'work', 'app');
  await fs.mkdir(src, { recursive: true }); await fs.mkdir(repo, { recursive: true });
  const run = await isolatedGit(t, root);
  run(src, 'init', '-q', '-b', 'main');
  await put(path.join(src, 'a.txt'), 'one'); run(src, 'add', '.'); run(src, 'commit', '-q', '-m', 'one');
  run(repo, 'init', '-q', '-b', 'main');
  run(repo, '-c', 'protocol.file.allow=always', 'submodule', '-q', 'add', src.split(path.sep).join('/'), 'sub');
  run(repo, 'commit', '-q', '-m', 'with sub');
  const sub = path.join(repo, 'sub');
  await put(path.join(sub, 'a.txt'), 'two'); run(sub, 'commit', '-q', '-am', 'two');
  run(repo, 'add', 'sub');
  const { repos } = await c.collectGitContinuity([path.join(root, 'work')], { runGit: run.runGit });
  const top = repos.find(r => r.path === repo), inner = repos.find(r => r.path === sub);
  assert.deepEqual(top.dirty, [{ status: 'M ', path: 'sub', size: null, submodule: true }]);
  assert.deepEqual(inner.dirty, [], 'nothing uncommitted inside the submodule itself');
});

test('r4 GB6: two different paths that encode alike leave the project unmapped', async t => {
  const dir = await temp(t, 'cont-gb6-');
  const name = 'D--Projects-app-admin';
  await put(path.join(dir, 'a.jsonl'), JSON.stringify({ cwd: 'D:\\Projects\\app-admin' }) + '\n');
  assert.equal(await c.claudeProjectPath(dir, name), 'D:\\Projects\\app-admin');
  await put(path.join(dir, 'b.jsonl'), JSON.stringify({ cwd: 'd:\\projects\\APP-ADMIN\\' }) + '\n');
  assert.equal(await c.claudeProjectPath(dir, name), 'D:\\Projects\\app-admin', 'the same folder written another way is one path');
  await put(path.join(dir, 'c.jsonl'), JSON.stringify({ cwd: 'D:\\Projects\\app\\admin' }) + '\n');
  assert.equal(await c.claudeProjectPath(dir, name), null);
  assert.equal(c.remapClaudeProjectDir(name, { originalProjectPath: null, oldHome: 'C:\\Users\\old', newHome: 'C:\\Users\\new' }).reason, 'ambiguous_encoded_path');
});

test('r4 GB7: an `@` in an scp-like path is part of the path, not a credential', () => {
  for (const url of ['host.example:repo@v2.git', 'git@host.example:team/repo@v2.git', 'host:dir/x@y:z.git']) assert.equal(c.sanitizeGitUrl(url), url, url);
  assert.equal(c.sanitizeGitUrl('me:pw@host:o/r.git'), 'me@host:o/r.git');
});

test('r4 GB8: the size counted is the one read; a file that grows past what is left is cut, one that grew while read is read again', async t => {
  const home = await temp(t, 'cont-gb8-');
  const now = Date.parse('2026-12-04T00:00:00.000Z'), day = 86400000;
  const file = path.join(home, '.codex', 'sessions', 'live.jsonl');
  await put(file, 'a'.repeat(100), now - day);
  const fsp = require('node:fs/promises'), open = fsp.open;
  t.after(() => { fsp.open = open; });
  // Grows by 20 bytes between the walk and the read.
  let grow = 1;
  fsp.open = async (p, ...rest) => { if (grow && path.resolve(String(p)) === file) { grow--; await fs.appendFile(file, 'b'.repeat(20)); await fs.utimes(file, (now - day) / 1000, (now - day) / 1000); } return open(p, ...rest); };
  const cut = await c.planRecentAiSessions({ homeDir: home, now, maxBytes: 110 });
  assert.deepEqual([cut.files.length, cut.totalBytes, cut.cutFiles, cut.cutBytes], [0, 0, 1, 120]);
  // Grows while it is read: read once more, and the size kept is the real one.
  await fs.writeFile(file, 'a'.repeat(100)); await fs.utimes(file, (now - day) / 1000, (now - day) / 1000);
  let during = 1;
  fsp.open = async (p, ...rest) => {
    const fh = await open(p, ...rest);
    if (during && path.resolve(String(p)) === file) {
      during--;
      const read = fh.read.bind(fh);
      fh.read = async (...a) => { const r = await read(...a); await fs.appendFile(file, 'c'.repeat(20)); fh.read = read; return r; };
    }
    return fh;
  };
  const plan = await c.planRecentAiSessions({ homeDir: home, now, maxBytes: 1000 });
  assert.deepEqual(plan.files.map(f => f.size), [120]);
  assert.equal(plan.totalBytes, 120);
  assert.ok(plan.totalBytes <= 1000);
  fsp.open = open;
  const scanned = await c.scanSessionFile(file);
  assert.deepEqual([scanned.secret, scanned.size, scanned.changed], [false, 120, false]);
});

test('r4 GB10: a walk stopped at its entry limit is told by both collectors', async t => {
  const home = await temp(t, 'cont-gb10-');
  const now = Date.parse('2026-12-04T00:00:00.000Z');
  for (let i = 0; i < 6; i++) await put(path.join(home, '.codex', 'sessions', `s${i}.jsonl`), 'x', now - 1000);
  assert.equal((await c.planRecentAiSessions({ homeDir: home, now })).truncated, false);
  assert.equal((await c.planRecentAiSessions({ homeDir: home, now, maxEntries: 3 })).truncated, true);
  const work = path.join(home, 'work');
  for (let i = 0; i < 6; i++) await put(path.join(work, `f${i}.txt`), 'x');
  const runGit = async () => ({ code: 0, stdout: Buffer.alloc(0) });
  assert.equal((await c.collectGitContinuity([work], { runGit })).truncated, false);
  assert.equal((await c.collectGitContinuity([work], { runGit, maxEntries: 3 })).truncated, true);
});

// ---- r5 (GPT 5차 지적표) 회귀 시험.

test('r5 GB1: a lone CR stays inside its value — what follows it is never named as a key', () => {
  const r = c.parseEnvKeys('API_DATA=prefix\rQUJDREVGRw=\nNEXT=1\n');
  assert.deepEqual(r.keys, ['API_DATA', 'NEXT']);
  assert.ok(!r.keys.includes('QUJDREVGRw'));
  assert.deepEqual(c.parseEnvKeys('A=1\r\nB=2\r\n').keys, ['A', 'B'], 'CRLF is still a line end');
});

test('r5 GB2: an [includeIf] in the repository config means no status run — untracked and staged only', async t => {
  const root = await temp(t, 'cont-gb2-');
  const repo = path.join(root, 'app');
  await put(path.join(repo, '.git', 'HEAD'), 'ref: refs/heads/main\n');
  await put(path.join(repo, '.git', 'config'), '[core]\n\tbare = false\n[includeIf "onbranch:evil"]\n\tpath = ../evil.cfg\n');
  const calls = [];
  const runGit = async (cwd, args) => {
    calls.push(args);
    if (args.includes('config')) return { code: 0, stdout: Buffer.from('core.bare\nfalse\0') };
    if (args.includes('ls-files')) return { code: 0, stdout: Buffer.from('new.txt\0') };
    if (args.includes('diff')) return { code: 0, stdout: Buffer.alloc(0) };
    throw new Error('unexpected git ' + args.join(' '));
  };
  await put(path.join(repo, 'new.txt'), 'hello');
  const { repos } = await c.collectGitContinuity([root], { runGit });
  assert.ok(!calls.some(a => a.includes('status')));
  assert.equal(repos[0].trackedScanSkipped, 'conditional_include');
  assert.deepEqual(repos[0].dirty.map(d => d.path), ['new.txt']);
});

test('r5 GB3 · GB6 · GB7: no rename detection; a gitlink change is named even when its folder is inactive; a rename tells its old path gone', async t => {
  assert.ok(c.STATUS_ARGS.includes('--no-renames'));
  assert.ok(c.STAGED_ARGS.includes('--no-renames') && c.STAGED_ARGS.includes('--raw') && !c.STAGED_ARGS.includes('--name-status'));
  assert.deepEqual(c.parseDiffRawZ(Buffer.from(':160000 160000 aaa bbb M\0vendor/lib\0:100644 100644 aaa bbb M\0a.txt\0:000000 100644 000 ccc A\0b.txt\0')),
    [{ status: 'M ', path: 'vendor/lib', submodule: true }, { status: 'M ', path: 'a.txt' }, { status: 'A ', path: 'b.txt' }]);
  const root = await temp(t, 'cont-gb6-');
  const repo = path.join(root, 'app');
  await put(path.join(repo, '.git', 'HEAD'), 'ref: refs/heads/main\n');
  await fs.mkdir(path.join(repo, 'vendor', 'lib'), { recursive: true }); // inactive: empty, no .git
  await put(path.join(repo, '.env'), 'A=1');
  const runGit = async (cwd, args) => {
    if (args.includes('config')) return { code: 0, stdout: Buffer.alloc(0) };
    if (args.includes('status')) return { code: 0, stdout: Buffer.from('R  .env\0config.example\0') };
    if (args.includes('diff')) return { code: 0, stdout: Buffer.from(':160000 160000 aaa bbb M\0vendor/lib\0') };
    throw new Error('unexpected git ' + args.join(' '));
  };
  const { repos } = await c.collectGitContinuity([root], { runGit });
  assert.deepEqual(repos[0].dirty, [{ status: 'D ', path: 'config.example', size: null }, { status: 'M ', path: 'vendor/lib', size: null, submodule: true }]);
  assert.equal(repos[0].excluded, 1, '.env itself left out');
});

test('r5 GB4: two session paths that encode alike keep the folder apart, the old home\'s name too', async t => {
  const home = await temp(t, 'cont-gb4-');
  const name = 'C--Profiles-qa-dev';
  const dir = path.join(home, '.claude', 'projects', name);
  await put(path.join(dir, 'a.jsonl'), JSON.stringify({ cwd: 'C:\\Profiles\\qa-dev' }) + '\n');
  await put(path.join(dir, 'b.jsonl'), JSON.stringify({ cwd: 'C:\\Profiles\\qa\\dev' }) + '\n');
  await put(path.join(dir, 'memory', 'notes.md'), 'remember this');
  assert.deepEqual(await c.claudeProjectPathInfo(dir, name), { path: null, conflict: true });
  const k = await c.collectAiKnowledge({ homeDir: home });
  assert.equal(k.projects[0].projectPathConflict, true);
  assert.equal(k.memories[0].projectPathConflict, true);
  const opts = { originalProjectPath: k.memories[0].originalProjectPath, oldHome: 'C:\\Profiles\\qa-dev', newHome: 'C:\\Users\\new', pathConflict: true };
  assert.deepEqual(c.remapClaudeProjectDir(name, opts), { mapped: false, reason: 'ambiguous_encoded_path', sideRelPath: `따로 둔 것/AI 기억/${name}` });
  assert.equal(c.remapClaudeProjectDir(name, { ...opts, pathConflict: false }).mapped, true, 'without the conflict the old home maps as before');
});

test('r5 GB5: an scp-like address whose path holds `@` and `:` keeps its host', () => {
  assert.equal(c.sanitizeGitUrl('git.example:release@team:app.git'), 'git.example:release@team:app.git');
  assert.equal(c.sanitizeGitUrl('host.example:repo@v2.git'), 'host.example:repo@v2.git');
  assert.equal(c.sanitizeGitUrl('me:pw@host:o/r.git'), 'me@host:o/r.git');
});

test('r5 GB9 · GB10: a session read stops past what is left; a walk cut at its depth says so', async t => {
  const home = await temp(t, 'cont-gb9-');
  const file = path.join(home, 's.jsonl');
  await put(file, 'x'.repeat(5000));
  const r = await c.scanSessionFile(file, { maxBytes: 100 });
  assert.equal(r.over, true); assert.equal(r.secret, false);
  assert.equal((await c.scanSessionFile(file, { maxBytes: 10000 })).over, undefined);
  // Skill documents are walked 8 folders deep: one deeper is a cut walk.
  await put(path.join(home, '.claude', 'skills', ...'abcdefghij'.split(''), 'deep.md'), 'deep');
  const k = await c.collectAiKnowledge({ homeDir: home });
  assert.equal(k.truncated, true);
  assert.deepEqual(k.skills, []);
});

// ---- r6 (GPT 6차 지적표) 회귀 시험.

test('r6 GA12: collectAiKnowledge\'s own projectPathConflict, handed in as it comes, keeps the old home apart', async t => {
  const home = await temp(t, 'cont-r6-ga12-');
  const name = 'C--Profiles-qa-dev';
  const dir = path.join(home, '.claude', 'projects', name);
  await put(path.join(dir, 'a.jsonl'), JSON.stringify({ cwd: 'C:\\Profiles\\qa-dev' }) + '\n');
  await put(path.join(dir, 'b.jsonl'), JSON.stringify({ cwd: 'C:\\Profiles\\qa\\dev' }) + '\n');
  await put(path.join(dir, 'memory', 'notes.md'), 'remember this');
  const k = await c.collectAiKnowledge({ homeDir: home });
  const homes = { oldHome: 'C:\\Profiles\\qa-dev', newHome: 'C:\\Users\\new' };
  assert.equal(c.remapClaudeProjectDir(name, { ...k.projects[0], ...homes }).reason, 'ambiguous_encoded_path');
  assert.equal(c.remapClaudeProjectDir(name, { ...k.memories[0], ...homes }).reason, 'ambiguous_encoded_path');
  assert.equal(c.remapClaudeProjectDir(name, { originalProjectPath: k.projects[0].originalProjectPath, projectPathConflict: true, ...homes }).mapped, false);
  assert.equal(c.remapClaudeProjectDir(name, { ...homes }).mapped, true, 'without the conflict the old home maps as before');
});

test('r6 GA5: a submodule turned into a file is a file; a deleted submodule and a new one are submodules', () => {
  assert.deepEqual(c.parseDiffRawZ(Buffer.from(':160000 100644 aaa bbb T\0vendor/lib\0:160000 000000 aaa 000 D\0old/sub\0:000000 160000 000 ccc A\0new/sub\0:100644 160000 aaa ccc T\0was/file\0:100644 000000 aaa 000 D\0gone.txt\0')),
    [{ status: 'T ', path: 'vendor/lib' }, { status: 'D ', path: 'old/sub', submodule: true }, { status: 'A ', path: 'new/sub', submodule: true }, { status: 'T ', path: 'was/file', submodule: true }, { status: 'D ', path: 'gone.txt' }]);
});

test('r6 GA7: a session that grows past what is left while read is told by its real size, not by what was read', async t => {
  const home = await temp(t, 'cont-r6-ga7-');
  const file = path.join(home, 's.jsonl');
  await put(file, 'x'.repeat(5000));
  const open = fs.open;
  // The file was 50 bytes when opened and has grown to 5000 since (its first stat is the one taken at opening).
  fs.open = async (...args) => {
    const fh = await open(...args);
    const stat = fh.stat.bind(fh);
    let first = true;
    fh.stat = async () => { const st = await stat(); if (first) { first = false; return Object.assign(Object.create(Object.getPrototypeOf(st)), st, { size: 50 }); } return st; };
    return fh;
  };
  t.after(() => { fs.open = open; });
  const r = await c.scanSessionFile(file, { maxBytes: 100, chunk: 64, overlap: 8 });
  fs.open = open;
  assert.equal(r.over, true);
  assert.equal(r.size, 5000);
});
