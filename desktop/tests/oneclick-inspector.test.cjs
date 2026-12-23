'use strict';
// 솔리오 점검실 원클릭 본체 점검(src/oneclick-inspector.cjs): AI 도구 5종, 비밀키 위생(진짜 Git 저장소), AI 캐시 크기, 사무실 최신화.
// 실제 사용자 폴더 · 계정 · CLI는 쓰지 않는다. 모두 임시 폴더와 가짜 실행 파일, 주입한 execFile이다(비밀키 위생만 이 PC의 git을 쓴다).
const test = require('node:test');
const {after} = test;
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {execFile, execFileSync} = require('node:child_process');
const {createOneclickInspector, secretKind, versionOf, LIMITS, SECRET_PATHSPECS} = require('../src/oneclick-inspector.cjs');
const {candidatePaths} = require('../src/subscription-common.cjs');

const WIN = process.platform === 'win32';
const YUHO = {synk_user_id: 'owner-1234567890'};
const OTHER = {synk_user_id: 'tester-1234567890'};
const made = [];
after(() => { for (const dir of made) fs.rmSync(dir, {recursive: true, force: true, maxRetries: 5}); });
function temp(name = 'oneclick-') {
  const dir = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), name));
  made.push(dir);
  return dir;
}
function auth(account = YUHO, generation = 1) {
  const state = {value: {signedIn: true, sessionGeneration: generation, account}};
  return {get: () => state.value, as(a, g = 1) { state.value = a ? {signedIn: true, sessionGeneration: g, account: a} : {signedIn: false, account: null}; }};
}
const touch = (file, text = '') => { fs.mkdirSync(path.dirname(file), {recursive: true}); fs.writeFileSync(file, text); };
const exe = name => (WIN ? name + '.exe' : name);
const ABSOLUTE = /[A-Za-z]:\\|[A-Za-z]:\/|\/Users\/|\/home\/|\/tmp\//;
function noLeak(value, ...extra) {
  const text = JSON.stringify(value);
  assert.doesNotMatch(text, ABSOLUTE, 'no absolute path');
  for (const s of extra) assert.ok(!text.includes(s), 'leaks ' + s);
}
const realGit = (() => {
  for (const file of candidatePaths('git', {platform: process.platform, env: process.env, home: os.homedir()})) {
    if ((!WIN || file.toLowerCase().endsWith('.exe')) && fs.existsSync(file)) return file;
  }
  return null;
})();

/* ── 순수 도우미 ── */
test('secretKind: risky file names are caught by name only, and samples or tokenizer files are not', () => {
  for (const [file, kind] of [['.env', 'env'], ['app/.env.local', 'env'], ['.env.production', 'env'], ['certs/server.pem', 'key-file'], ['a/b.key', 'key-file'],
    ['cert.p12', 'key-file'], ['cert.PFX', 'key-file'], ['credentials.json', 'credentials'], ['gcp/service-account-prod.json', 'credentials'],
    ['.ssh/id_rsa', 'ssh-key'], ['id_ed25519', 'ssh-key'], ['client_secret.json', 'secret-json'], ['oauth-token.json', 'secret-json'], ['비밀 폴더/.env', 'env']]) {
    assert.equal(secretKind(file), kind, file);
  }
  for (const file of ['.env.example', '.env.sample', '.env.template', 'config/.env.example', 'README.md', 'id_rsa.pub', 'tokenizer.json', 'tokenizer_config.json',
    'special_tokens_map.json', 'package.json', 'keyboard.js', 'secret.txt', 'environment.ts']) {
    assert.equal(secretKind(file), null, file);
  }
});

test('secretKind: sample env files, credential source files and design token files are not flagged; real secret files still are', () => {
  for (const file of ['.env.local.example', '.env.dist', '.env.defaults', 'a/.env.schema', '.env.types', '.env.production.sample', '.env.TEMPLATE',
    'src/CredentialsForm.tsx', 'lib/credentials.ts', 'credentials.js', 'docs/credentials.md', 'service-account-setup.py', 'icons/credentials.svg', 'credentials.png',
    'design-tokens.json', 'theme/style-tokens.json', 'color_tokens.json', 'brand-tokens.json', 'tokenizer.json']) {
    assert.equal(secretKind(file), null, file);
  }
  for (const [file, kind] of [['credentials', 'credentials'], ['credentials.json', 'credentials'], ['service-account-prod.json', 'credentials'], ['aws/credentials.ini', 'credentials'],
    ['credentials.yaml', 'credentials'], ['.env.prod', 'env'], ['token.json', 'secret-json'], ['oauth_token.json', 'secret-json'], ['access_token.json', 'secret-json'],
    ['client_secret.json', 'secret-json'], ['app-secret.json', 'secret-json'], ['.ENV', 'env']]) {
    assert.equal(secretKind(file), kind, file);
  }
});

test('versionOf keeps only the version number from the first output', () => {
  assert.equal(versionOf('2.1.3 (Claude Code)\n'), '2.1.3');
  assert.equal(versionOf('git version 2.47.1.windows.1\n'), '2.47.1.windows.1');
  assert.equal(versionOf('v22.11.0\n'), '22.11.0');
  assert.equal(versionOf('\u001b[32mcodex-cli 0.98.0\u001b[0m'), '0.98.0');
  assert.equal(versionOf('C:\\Users\\yuho\\bin\\tool: no version'), null);
});

/* ── AI 도구 ── */
function toolFixture({subs = null, extraBins = [], geminiOk = false} = {}) {
  const root = temp(), bin = path.join(root, 'bin');
  for (const name of ['claude', 'node', 'git', ...extraBins]) touch(path.join(bin, exe(name)));
  if (WIN) touch(path.join(bin, 'codex.cmd')); else touch(path.join(bin, 'codex'));
  const calls = [];
  const env = {PATH: bin, LOCALAPPDATA: path.join(root, 'local'), APPDATA: path.join(root, 'roaming'), ComSpec: 'C:\\Windows\\System32\\cmd.exe'};
  const execFileImpl = (file, args, opts, cb) => {
    calls.push({file, args, opts});
    // 무작위 임시 폴더 이름에 git 같은 글자가 끼면 다른 도구로 잘못 가린다(12-24 GitHub). 폴더를 뺀 나머지 경로로만 가린다.
    const joined = [file, ...args].join(' ').split(root).join('');
    setImmediate(() => {
      if (/claude/.test(joined)) cb(null, '2.1.3 (Claude Code)\n');
      else if (/codex/.test(joined)) cb(null, 'codex-cli 0.98.0\n');
      else if (/node/.test(joined)) cb(Object.assign(new Error('timed out'), {killed: true, signal: 'SIGTERM'}), '');
      else if (/git/.test(joined)) cb(null, 'git version 2.47.1.windows.1\n');
      else if (/agy|gemini/.test(joined)) geminiOk ? cb(null, '0.20.0\n') : cb(Object.assign(new Error('spawn EACCES'), {code: 'EACCES'}), '');
      else cb(new Error('unexpected ' + joined));
    });
  };
  const a = auth();
  const inspector = createOneclickInspector({getAuthState: a.get, env, home: root, platform: process.platform, execFileImpl,
    getSubscriptionsSnapshot: subs, viewersFile: null, getOfficeRoots: async () => []});
  return {root, bin, calls, inspector, a};
}

test('ai-runtime: installed tools report their version, a missing one is missing, and a timeout is unknown, never missing', async () => {
  const {root, calls, inspector} = toolFixture({subs: async () => ({rows: [
    {service: 'claude', state: 'needs-login', email: 'yuho@example.com', token: 'sk-ant-' + 'a'.repeat(30)},
    {service: 'gpt', state: 'ok', email: 'yuho@example.com'}, {service: 'gemini', state: 'error'}]})});
  const out = await inspector.run({scope: 'ai-runtime'});
  assert.equal(out.ok, true);
  const by = Object.fromEntries(out.aiRuntime.tools.map(t => [t.id, t]));
  assert.deepEqual(Object.keys(by), ['claude', 'codex', 'gemini', 'node', 'git']);
  assert.deepEqual([by.claude.status, by.claude.version, by.claude.authState], ['warn', '2.1.3', 'needs-login'], 'needs a new login');
  assert.deepEqual([by.codex.status, by.codex.version, by.codex.authState], ['ok', '0.98.0', 'ok']);
  assert.deepEqual([by.gemini.status, by.gemini.authState], ['missing', 'error'], 'neither gemini nor agy is installed');
  assert.deepEqual([by.node.status, by.node.reason, by.node.version], ['unknown', 'TIMEOUT', null], 'a timeout is not a missing tool');
  assert.deepEqual([by.git.status, by.git.version], ['ok', '2.47.1.windows.1']);
  assert.equal(by.node.authState, undefined, 'node has no login');
  assert.equal(out.aiRuntime.status, 'warn');
  noLeak(out, root, 'yuho@example.com', 'sk-ant-');
  for (const c of calls) {
    assert.equal(c.opts.shell, false);
    assert.equal(c.opts.timeout, LIMITS.versionMs);
    assert.equal(c.opts.maxBuffer, 8 * 1024);
  }
  if (WIN) {
    const codex = calls.find(c => /codex\.cmd/.test(c.args.join(' ')));
    assert.ok(codex, '.cmd runs through cmd.exe with fixed quoting (subscription-common commandFor)');
    assert.equal(codex.file, 'C:\\Windows\\System32\\cmd.exe');
    assert.equal(codex.opts.windowsVerbatimArguments, true);
    assert.deepEqual(codex.args.slice(0, 3), ['/d', '/s', '/c']);
  }
});

test('ai-runtime: a found tool that fails to run is unknown, and the agy fallback is used for Gemini', async () => {
  const {inspector} = toolFixture({extraBins: ['agy']});
  const out = await inspector.run({scope: 'ai-runtime'});
  const gemini = out.aiRuntime.tools.find(t => t.id === 'gemini');
  assert.deepEqual([gemini.status, gemini.reason, gemini.authState], ['unknown', 'FAILED', null]);
});

test('ai-runtime: with the subscription board wired, an installed AI tool is ok only when its login is confirmed', async () => {
  const runWith = async subs => {
    const {inspector} = toolFixture({subs, extraBins: ['gemini'], geminiOk: true});
    const out = await inspector.run({scope: 'ai-runtime'});
    return Object.fromEntries(out.aiRuntime.tools.map(t => [t.id, t]));
  };
  // 빈 판: 어떤 구독도 연결하지 않았다
  let by = await runWith(async () => ({ok: true, rows: []}));
  for (const id of ['claude', 'codex', 'gemini']) assert.deepEqual([by[id].status, by[id].authState, by[id].reason], ['unknown', 'unlinked', 'LOGIN_UNLINKED'], id);
  assert.equal(by.git.status, 'ok', 'tools without a login are untouched');
  // Gemini가 이 PC에서 로그아웃(다른 곳에 있다는데 까닭이 없음)
  by = await runWith(async () => ({rows: [{service: 'claude', state: 'ok'}, {service: 'gpt', state: 'elsewhere', awayReason: 'other-device'},
    {service: 'gemini', state: 'elsewhere', awayReason: 'none'}]}));
  assert.deepEqual([by.claude.status, by.claude.authState], ['ok', 'ok']);
  assert.deepEqual([by.codex.status, by.codex.authState, by.codex.reason], ['unknown', 'elsewhere', 'LOGIN_ELSEWHERE']);
  assert.deepEqual([by.gemini.status, by.gemini.authState, by.gemini.version], ['warn', 'needs-login', '0.20.0']);
  // 판을 못 읽음: 로그인을 모르니 ok가 아니다
  for (const subs of [async () => ({ok: false, code: 'STORAGE'}), async () => { throw new Error('down'); }, async () => null, async () => ({ok: true})]) {
    by = await runWith(subs);
    for (const id of ['claude', 'codex', 'gemini']) assert.deepEqual([by[id].status, by[id].authState, by[id].reason], ['unknown', null, 'LOGIN_UNVERIFIED'], id);
  }
});

test('run: bad scopes, signed-out calls, and a login change while running are refused; results stay with their login', async () => {
  const {inspector, a} = toolFixture();
  for (const bad of ['all', {scope: 'everything'}, {scope: 'C:\\x'}, 5, null]) assert.deepEqual(await inspector.run(bad), {ok: false, code: 'VALUE'}, JSON.stringify(bad));
  const before = await inspector.snapshot();
  assert.deepEqual([before.aiRuntime.status, before.pcHygiene.secrets.status, before.checkedAt.aiRuntime], ['idle', 'idle', null], 'not run yet is idle, never ok');
  const done = inspector.run({scope: 'ai-runtime'});
  a.as(OTHER, 2);
  assert.deepEqual(await done, {ok: false, code: 'AUTH_CHANGED'});
  inspector.accountChanged();
  assert.equal((await inspector.snapshot()).aiRuntime.status, 'idle', 'the old result is not shown to the new login');
  await inspector.run({scope: 'ai-runtime'});
  assert.equal((await inspector.snapshot()).aiRuntime.tools.length, 5);
  a.as(YUHO, 3);
  inspector.accountChanged();
  assert.equal((await inspector.snapshot()).aiRuntime.status, 'idle', 'a new session generation of the same member starts clean');
  a.as(null);
  assert.deepEqual(await inspector.snapshot(), {ok: false, code: 'SIGN_IN_REQUIRED'});
  assert.deepEqual(await inspector.run({scope: 'all'}), {ok: false, code: 'SIGN_IN_REQUIRED'});
});

/* ── 비밀키 위생 ── */
function git(cwd, ...args) { execFileSync(realGit, ['-c', 'user.name=t', '-c', 'user.email=t@example.test', '-c', 'commit.gpgsign=false', ...args], {cwd, windowsHide: true, stdio: 'pipe'}); }

test('secrets: tracked, staged and untracked risky names are told apart in a real repository, without reading contents', {skip: !realGit && 'git not installed'}, async () => {
  const root = temp(), repo = path.join(root, '한글 저장소');
  fs.mkdirSync(repo);
  git(repo, 'init', '--quiet');
  touch(path.join(repo, '.env'), 'API_KEY=SECRET_VALUE_TRACKED');
  touch(path.join(repo, 'config', '.env.example'), 'API_KEY=');
  touch(path.join(repo, 'README.md'), '# hi');
  touch(path.join(repo, '.gitignore'), 'ignored.key\n');
  git(repo, 'add', '.');
  git(repo, 'commit', '--quiet', '-m', 'first');
  touch(path.join(repo, 'keys', 'server.pem'), '-----BEGIN PRIVATE KEY-----SECRET_VALUE_STAGED');
  git(repo, 'add', 'keys/server.pem');
  touch(path.join(repo, '비밀 폴더', 'credentials.json'), '{"secret":"SECRET_VALUE_UNTRACKED"}');
  touch(path.join(repo, '.env.local'), 'X=1');
  touch(path.join(repo, 'models', 'tokenizer.json'), '{}');
  touch(path.join(repo, 'ignored.key'), 'ignored');
  const notRepo = path.join(root, 'plain');
  fs.mkdirSync(notRepo);
  const seen = [];
  const execFileImpl = (file, args, opts, cb) => { seen.push({file, args, opts}); return execFile(file, args, opts, cb); };
  const a = auth();
  const inspector = createOneclickInspector({getAuthState: a.get, env: {PATH: path.dirname(realGit)}, home: root, platform: process.platform, execFileImpl,
    viewersFile: null, getOfficeRoots: async () => [repo, repo + path.sep, notRepo, 'relative/folder', 42, null]});
  const out = await inspector.run({scope: 'pc-hygiene'});
  assert.equal(out.ok, true);
  const s = out.pcHygiene.secrets;
  assert.deepEqual([s.status, s.reposChecked, s.failedRepos, s.riskCount], ['warn', 1, 0, 4]);
  assert.deepEqual(s.items, [
    {repoName: '한글 저장소', file: 'keys/server.pem', kind: 'staged', type: 'key-file'},
    {repoName: '한글 저장소', file: '.env', kind: 'tracked', type: 'env'},
    {repoName: '한글 저장소', file: '.env.local', kind: 'untracked', type: 'env'},
    {repoName: '한글 저장소', file: '비밀 폴더/credentials.json', kind: 'untracked', type: 'credentials'},
  ]);
  noLeak(out, root, 'SECRET_VALUE');
  const gitCalls = seen.filter(c => c.file === realGit);
  assert.equal(gitCalls.length, 2, 'one repository after removing duplicates and non-repositories');
  for (const c of gitCalls) {
    assert.deepEqual(c.args.slice(0, 2), ['-c', 'core.fsmonitor=false']);
    assert.deepEqual([c.opts.env.GIT_OPTIONAL_LOCKS, c.opts.env.GIT_CONFIG_NOSYSTEM, c.opts.env.GIT_TERMINAL_PROMPT], ['0', '1', '0']);
    assert.deepEqual([c.opts.shell, c.opts.timeout, c.opts.maxBuffer], [false, 4000, 256 * 1024]);
    assert.equal(c.opts.cwd, repo);
  }
  assert.ok(gitCalls.some(c => c.args.includes('ls-files') && ['-z', '--cached', '--others', '--exclude-standard'].every(x => c.args.includes(x))));
  assert.ok(gitCalls.some(c => c.args.includes('diff') && ['--cached', '--name-only', '-z'].every(x => c.args.includes(x))));
});

test('secrets: only candidate paths are listed, case-insensitively and in nested folders, and an index-removed .env is untracked, not staged', {skip: !realGit && 'git not installed'}, async () => {
  const root = temp(), repo = path.join(root, 'big');
  fs.mkdirSync(repo);
  git(repo, 'init', '--quiet');
  for (let i = 0; i < 600; i++) touch(path.join(repo, 'src', 'm' + (i % 10), `file${i}.js`), 'x');
  touch(path.join(repo, '.env'), 'A=1');
  touch(path.join(repo, 'README.md'), '# hi');
  git(repo, 'add', '.');
  git(repo, 'commit', '--quiet', '-m', 'first');
  git(repo, 'rm', '--cached', '--quiet', '.env');
  touch(path.join(repo, 'CFG', '.ENV'), 'B=1');
  touch(path.join(repo, 'sub', 'deep', '.env.prod'), 'C=1');
  touch(path.join(repo, 'sub', 'Credentials.JSON'), '{}');
  git(repo, 'add', 'sub/Credentials.JSON');
  const outputs = [];
  const execFileImpl = (file, args, opts, cb) => execFile(file, args, opts, (err, stdout, stderr) => { outputs.push({args, bytes: stdout ? stdout.length : 0}); cb(err, stdout, stderr); });
  const a = auth();
  const inspector = createOneclickInspector({getAuthState: a.get, env: {PATH: path.dirname(realGit)}, home: root, platform: process.platform, execFileImpl,
    viewersFile: null, getOfficeRoots: async () => [repo]});
  const s = (await inspector.run({scope: 'pc-hygiene'})).pcHygiene.secrets;
  assert.equal(s.status, 'warn');
  assert.deepEqual(s.items.map(i => [i.file, i.kind, i.type]), [
    ['sub/Credentials.JSON', 'staged', 'credentials'],
    ['.env', 'untracked', 'env'],
    ['CFG/.ENV', 'untracked', 'env'],
    ['sub/deep/.env.prod', 'untracked', 'env'],
  ]);
  assert.equal(outputs.length, 2);
  for (const o of outputs) {
    assert.ok(o.bytes < 300, `git printed only the candidates (${o.bytes} bytes)`);
    assert.deepEqual(o.args.slice(o.args.indexOf('--') + 1), [...SECRET_PATHSPECS]);
  }
  assert.ok(outputs.some(o => o.args.includes('diff') && o.args.includes('--diff-filter=ACMRT')));
});

test('secrets: an unreadable office folder list is unknown, not idle', async () => {
  const a = auth();
  for (const getOfficeRoots of [async () => null, async () => { throw new Error('office down'); }]) {
    const inspector = createOneclickInspector({getAuthState: a.get, env: {PATH: ''}, home: temp(), platform: process.platform, viewersFile: null, getOfficeRoots});
    const s = (await inspector.run({scope: 'pc-hygiene'})).pcHygiene.secrets;
    assert.deepEqual(s, {status: 'unknown', reposChecked: 0, failedRepos: 0, riskCount: 0, items: [], reason: 'FOLDERS_UNREADABLE'});
  }
});

test('secrets: no registered folder is idle (not ok), and a failing or oversized git answer is unknown', async () => {
  const root = temp(), bin = path.join(root, 'bin');
  touch(path.join(bin, exe('git')));
  const repos = ['one', 'two'].map(n => { const d = path.join(root, n); fs.mkdirSync(path.join(d, '.git'), {recursive: true}); return d; });
  const a = auth();
  let mode = 'fail';
  const execFileImpl = (file, args, opts, cb) => setImmediate(() => mode === 'fail'
    ? cb(Object.assign(new Error('fatal: not a git repository'), {code: 128}), Buffer.alloc(0))
    : cb(Object.assign(new Error('maxBuffer length exceeded'), {code: 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER'}), Buffer.alloc(0)));
  let roots = [];
  const inspector = createOneclickInspector({getAuthState: a.get, env: {PATH: bin}, home: root, platform: process.platform, execFileImpl, viewersFile: null, getOfficeRoots: async () => roots});
  let s = (await inspector.run({scope: 'pc-hygiene'})).pcHygiene.secrets;
  assert.deepEqual(s, {status: 'idle', reposChecked: 0, failedRepos: 0, riskCount: 0, items: []});
  roots = repos;
  s = (await inspector.run({scope: 'pc-hygiene'})).pcHygiene.secrets;
  assert.deepEqual([s.status, s.reposChecked, s.failedRepos, s.riskCount], ['unknown', 0, 2, 0]);
  mode = 'big';
  s = (await inspector.run({scope: 'pc-hygiene'})).pcHygiene.secrets;
  assert.deepEqual([s.status, s.failedRepos], ['unknown', 2]);
  // 아홉 개를 넘겨도 여덟 개까지만 본다
  roots = Array.from({length: 12}, (_, i) => { const d = path.join(root, 'r' + i); fs.mkdirSync(path.join(d, '.git'), {recursive: true}); return d; });
  s = (await inspector.run({scope: 'pc-hygiene'})).pcHygiene.secrets;
  assert.equal(s.failedRepos, 8);
  noLeak(s, root);
});

/* ── AI 캐시 ── */
test('aiCaches: measures known cache folders, skips links and junctions, stops at depth 6, and reports a capped result', async () => {
  const root = temp(), outside = temp('oneclick-outside-');
  const env = {PATH: '', LOCALAPPDATA: path.join(root, 'local'), OLLAMA_MODELS: 'D:\\models'};
  touch(path.join(outside, 'huge.bin'), Buffer.alloc(50_000));
  const hf = path.join(root, '.cache', 'huggingface');
  touch(path.join(hf, 'hub', 'model.safetensors'), Buffer.alloc(1000));
  touch(path.join(hf, 'token'), 'hf_secret_token_value');
  fs.symlinkSync(outside, path.join(hf, 'moved'), 'junction');
  // 깊이 7의 파일은 세지 않고 capped로 알린다
  let deep = path.join(hf, 'deep');
  for (let i = 0; i < 7; i++) deep = path.join(deep, 'd' + i);
  touch(path.join(deep, 'far.bin'), Buffer.alloc(7777));
  // 다른 드라이브로 옮기고 링크만 남긴 Playwright, OLLAMA_MODELS로 옮긴 Ollama는 아예 재지 않는다
  const playwright = WIN ? path.join(env.LOCALAPPDATA, 'ms-playwright') : process.platform === 'darwin' ? path.join(root, 'Library', 'Caches', 'ms-playwright') : path.join(root, '.cache', 'ms-playwright');
  fs.mkdirSync(path.dirname(playwright), {recursive: true});
  fs.symlinkSync(outside, playwright, 'junction');
  touch(path.join(root, '.ollama', 'models', 'blob'), Buffer.alloc(3000));
  const npm = WIN ? path.join(env.LOCALAPPDATA, 'npm-cache') : path.join(root, '.npm');
  touch(path.join(npm, '_cacache', 'index-v5', 'a', 'b', 'entry'), Buffer.alloc(200));
  const a = auth();
  const inspector = createOneclickInspector({getAuthState: a.get, env, home: root, platform: process.platform, viewersFile: null, getOfficeRoots: async () => []});
  const c = (await inspector.run({scope: 'pc-hygiene'})).pcHygiene.aiCaches;
  const by = Object.fromEntries(c.items.map(i => [i.id, i]));
  assert.deepEqual(Object.keys(by).sort(), ['huggingface', 'npm']);
  assert.equal(by.huggingface.bytes, 1000 + 'hf_secret_token_value'.length, 'the junction and the depth-7 file are not counted');
  assert.equal(by.huggingface.capped, true);
  assert.deepEqual([by.npm.bytes, by.npm.capped], [200, false]);
  assert.equal(c.totalBytes, by.huggingface.bytes + 200);
  assert.equal(c.capped, true);
  noLeak(c, root, 'hf_secret_token_value');
  assert.ok(fs.existsSync(path.join(hf, 'hub', 'model.safetensors')), 'nothing is deleted');
});

test('aiCaches: a folder inside an existing cache that cannot be read marks the result capped', async () => {
  const root = temp();
  const env = {PATH: '', LOCALAPPDATA: path.join(root, 'local')};
  const hf = path.join(root, '.cache', 'huggingface');
  touch(path.join(hf, 'ok', 'a.bin'), Buffer.alloc(10));
  touch(path.join(hf, 'locked', 'b.bin'), Buffer.alloc(99));
  const fsImpl = {...fs, promises: {...fs.promises, readdir: async (dir, opts) => {
    if (path.basename(dir) === 'locked') throw Object.assign(new Error('EPERM'), {code: 'EPERM'});
    return fs.promises.readdir(dir, opts);
  }}};
  const a = auth();
  const inspector = createOneclickInspector({getAuthState: a.get, env, home: root, platform: process.platform, viewersFile: null, fsImpl});
  const c = (await inspector.run({scope: 'pc-hygiene'})).pcHygiene.aiCaches;
  const by = Object.fromEntries(c.items.map(i => [i.id, i]));
  assert.deepEqual([by.huggingface.bytes, by.huggingface.capped], [10, true]);
  assert.equal(c.capped, true);
  assert.equal(by.npm, undefined, 'a cache folder that does not exist is just skipped');
});

test('aiCaches: the 3,000-entry and 2.5-second budgets mark the result capped', async () => {
  const root = temp();
  const env = {PATH: '', LOCALAPPDATA: path.join(root, 'local')};
  const hf = path.join(root, '.cache', 'huggingface', 'blobs');
  fs.mkdirSync(hf, {recursive: true});
  for (let i = 0; i < LIMITS.cacheEntries + 5; i++) fs.writeFileSync(path.join(hf, 'b' + i), 'x');
  const a = auth();
  let inspector = createOneclickInspector({getAuthState: a.get, env, home: root, platform: process.platform, viewersFile: null});
  let c = (await inspector.run({scope: 'pc-hygiene'})).pcHygiene.aiCaches;
  assert.equal(c.items[0].capped, true);
  assert.ok(c.items[0].bytes < LIMITS.cacheEntries + 5 && c.items[0].bytes > 0);
  let clock = 0;
  inspector = createOneclickInspector({getAuthState: a.get, env, home: root, platform: process.platform, viewersFile: null, now: () => (clock += 1000)});
  c = (await inspector.run({scope: 'pc-hygiene'})).pcHygiene.aiCaches;
  assert.equal(c.capped, true, 'the time budget stops the walk');
  assert.ok(c.items[0].bytes < 10);
});

/* ── 사무실 최신화 ── */
function refreshFixture({packaged = false, ops = true, repo = true, account = YUHO, summary = true, fsImpl = fs} = {}) {
  const root = temp(), bin = path.join(root, 'bin');
  touch(path.join(bin, exe('node')));
  const local = path.join(root, 'local');
  const opsScript = path.join(local, 'synk', 'ops', 'SYNK-appsscript', 'tools', '계정건강.js');
  const repoRoot = path.join(root, 'repo'), repoScript = path.join(repoRoot, 'tools', '계정건강.js');
  if (ops) touch(opsScript);
  if (repo) touch(repoScript);
  const viewersFile = path.join(root, 'viewers.json');
  fs.writeFileSync(viewersFile, JSON.stringify({synk_user_ids: [YUHO.synk_user_id]}));
  const calls = [], pending = [];
  let changes = 0;
  const execFileImpl = (file, args, opts, cb) => { calls.push({file, args, opts}); pending.push({cb, args}); };
  const a = auth(account);
  // 옛 호출처럼 summaryFile을 넘겨도 무시한다(요약 자리는 도구가 정한다)
  const summaryFile = summary ? path.join(local, 'synk', 'sns-health', 'summary.json') : null;
  const inspector = createOneclickInspector({getAuthState: a.get, env: {PATH: bin, LOCALAPPDATA: local, ELECTRON_RUN_AS_NODE: '1'}, home: root, platform: process.platform,
    isPackaged: packaged, repoRoot, viewersFile, execFileImpl, summaryFile, fsImpl, onChanged: () => { changes++; }});
  return {root, inspector, summaryFile, a, calls, pending, opsScript, repoScript, repoRoot, changes: () => changes, finish};
  // 요약을 쓰는 일은 도구(계정건강.js --요약쓰기)가 잠금 안에서 혼자 한다. 원클릭은 끝났는지만 받는다
  function finish(err = null) {
    const {cb} = pending.shift();
    cb(err, '{}');
  }
}
const tick = () => new Promise(r => setImmediate(r));

test('refreshOffice: only viewers run the SNS tool, visits stay snapshot-only, and junk targets are refused', async () => {
  let f = refreshFixture({account: OTHER});
  assert.deepEqual(await f.inspector.refreshOffice({target: 'sns'}), {ok: true, skipped: true, reason: 'NOT_ALLOWED'});
  assert.equal(f.calls.length, 0);
  f = refreshFixture();
  assert.deepEqual(await f.inspector.refreshOffice({target: 'visits'}), {ok: true, skipped: true, reason: 'SNAPSHOT_ONLY'});
  for (const bad of [undefined, 'sns', {target: 'rsi'}, {target: 'C:\\x'}, []]) assert.deepEqual(await f.inspector.refreshOffice(bad), {ok: false, code: 'VALUE'});
  assert.equal(f.calls.length, 0, 'nothing ran');
  f.a.as(null);
  assert.deepEqual(await f.inspector.refreshOffice({target: 'sns'}), {ok: false, code: 'SIGN_IN_REQUIRED'});
});

test('refreshOffice: development falls back to the repository; one run at a time per target; finishing notifies', async () => {
  const f = refreshFixture({ops: false});
  const first = f.inspector.refreshOffice({target: 'sns'});
  const second = f.inspector.refreshOffice({target: 'sns'});
  await tick();
  assert.equal(f.calls.length, 1, 'single flight');
  const c = f.calls[0];
  assert.deepEqual(c.args, [f.repoScript, '--요약쓰기'], 'the single writer is called with no temporary output or location override');
  assert.ok(c.file.endsWith(exe('node')));
  assert.deepEqual([c.opts.shell, c.opts.timeout, c.opts.cwd], [false, 25000, f.repoRoot]);
  assert.equal(c.opts.env.ELECTRON_RUN_AS_NODE, undefined, 'Electron variables do not leak to the child');
  assert.equal((await f.inspector.snapshot()).running.includes('office:sns'), true);
  const before = f.changes();
  f.finish();
  const [r1, r2] = await Promise.all([first, second]);
  assert.equal(r1.ok, true);
  assert.equal(r1.target, 'sns');
  assert.deepEqual(r1, r2);
  assert.ok(f.changes() > before, 'onChanged after finishing');
  assert.equal((await f.inspector.snapshot()).running.includes('office:sns'), false);
  noLeak(r1, f.root);
});

test('refreshOffice: the installed app runs only the operations copy, never the repository', async () => {
  let f = refreshFixture({packaged: true, ops: false});
  assert.deepEqual(await f.inspector.refreshOffice({target: 'sns'}), {ok: false, code: 'SCRIPT_MISSING'});
  assert.equal(f.calls.length, 0);
  if (!WIN) return; // 운영 사본 자리(%LOCALAPPDATA%\synk\ops)는 Windows에만 있다
  f = refreshFixture({packaged: true});
  const done = f.inspector.refreshOffice({target: 'sns'});
  await tick();
  assert.deepEqual(f.calls[0].args, [f.opsScript, '--요약쓰기']);
  f.finish(Object.assign(new Error('timeout'), {killed: true, signal: 'SIGTERM'}));
  assert.deepEqual(await done, {ok: false, code: 'TIMEOUT'});
});

test('refreshOffice: a login change while running aborts the old tool at once, answers AUTH_CHANGED, and the new member can run', async () => {
  const f = refreshFixture({ops: false});
  const viewers = path.join(f.root, 'viewers.json');
  fs.writeFileSync(viewers, JSON.stringify({synk_user_ids: [YUHO.synk_user_id, OTHER.synk_user_id]}));
  const done = f.inspector.refreshOffice({target: 'sns'});
  await tick();
  const signal = f.calls[0].opts.signal;
  assert.ok(signal instanceof AbortSignal, 'the child gets an abort signal');
  assert.equal(signal.aborted, false);
  f.a.as(OTHER, 2);
  f.inspector.accountChanged();
  assert.equal(signal.aborted, true, 'the account change aborts the running child right away');
  assert.equal((await f.inspector.snapshot()).running.includes('office:sns'), false, 'the old run leaves the list at once');
  // execFile answers an aborted child with an AbortError
  f.finish(Object.assign(new Error('The operation was aborted'), {name: 'AbortError', code: 'ABORT_ERR'}));
  assert.deepEqual(await done, {ok: false, code: 'AUTH_CHANGED'});
  const again = f.inspector.refreshOffice({target: 'sns'});
  await tick();
  assert.equal(f.calls.length, 2);
  assert.equal(f.calls[1].opts.signal.aborted, false);
  f.finish();
  assert.equal((await again).ok, true, 'the new member runs its own tool');
});

test('refreshOffice: the one-click never touches the summary itself; the tool alone writes it, and a tool failure is reported as is', async () => {
  const f = refreshFixture({ops: false});
  touch(f.summaryFile, '{"앞":"요약"}');
  let done = f.inspector.refreshOffice({target: 'sns'});
  await tick();
  assert.deepEqual(f.calls[0].args, [f.repoScript, '--요약쓰기']);
  f.finish(Object.assign(new Error('exit 1'), {code: 1}));
  assert.deepEqual(await done, {ok: false, code: 'FAILED'});
  assert.equal(fs.readFileSync(f.summaryFile, 'utf8'), '{"앞":"요약"}', 'the live summary is left to the tool');
  assert.deepEqual(fs.readdirSync(path.dirname(f.summaryFile)), ['summary.json'], 'no temporary file or lock is made by the app');
  done = f.inspector.refreshOffice({target: 'sns'});
  await tick();
  f.finish(Object.assign(new Error('big'), {code: 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER'}));
  assert.deepEqual(await done, {ok: false, code: 'TOO_LARGE'});
  done = f.inspector.refreshOffice({target: 'sns'});
  await tick();
  f.finish();
  const out = await done;
  assert.equal(out.ok, true);
  assert.deepEqual(Object.keys(out).sort(), ['ok', 'refreshedAt', 'target']);
  assert.equal(f.calls.length, 3);
  assert.deepEqual(fs.readdirSync(path.dirname(f.summaryFile)), ['summary.json']);
});

test('refreshOffice: a login change before the tool starts runs nothing, and one while it runs answers AUTH_CHANGED', async () => {
  for (const change of [a => a.as(null), a => a.as(OTHER), a => a.as(YUHO, 2)]) {
    // 로그인 묶음을 잡은 뒤 볼 계정 목록을 읽는 사이(도구를 띄우기 전)에 로그인이 바뀐다
    let flip = null;
    const fsImpl = {...fs, readFileSync(file, ...rest) {
      const out = fs.readFileSync(file, ...rest);
      if (flip && String(file).endsWith('viewers.json')) { flip(); flip = null; }
      return out;
    }};
    const f = refreshFixture({ops: false, fsImpl});
    flip = () => change(f.a);
    const done = f.inspector.refreshOffice({target: 'sns'});
    assert.deepEqual(await done, {ok: false, code: 'AUTH_CHANGED'});
    assert.equal(f.calls.length, 0, 'the tool is not started for a login that is gone');
  }
  for (const change of [a => a.as(null), a => a.as(OTHER), a => a.as(YUHO, 2)]) {
    const f = refreshFixture({ops: false});
    const done = f.inspector.refreshOffice({target: 'sns'});
    await tick();
    assert.equal(f.calls.length, 1);
    change(f.a);
    f.finish();
    assert.deepEqual(await done, {ok: false, code: 'AUTH_CHANGED'});
  }
});

test('secretKind: auth token files named tokens.json or *-tokens.json are caught; only ML and design token files are skipped', () => {
  for (const file of ['tokens.json', 'deploy-tokens.json', 'user_tokens.json', 'gmail-tokens.json', 'kakao_tokens.json', 'fcm-tokens.json', 'config/tokens.json']) {
    assert.equal(secretKind(file), 'secret-json', file);
  }
  for (const file of ['design-tokens.json', 'style-tokens.json', 'brand-tokens.json', 'tokenizer.json', 'typography_tokens.json']) {
    assert.equal(secretKind(file), null, file);
  }
});

test('secretKind: credentials and service-account files with backup or unknown extensions are caught; only source, docs and assets are skipped', () => {
  for (const file of ['credentials.json.bak', 'service-account-prod.json.bak', 'credentials.old', 'credentials.json', 'credentials', 'gcp/service-account.json~', 'credentials.p8']) {
    assert.equal(secretKind(file), 'credentials', file);
  }
  for (const file of ['credentials.ts', 'src/CredentialsForm.tsx', 'credentials.md', 'service-account-setup.py', 'icons/credentials.svg']) {
    assert.equal(secretKind(file), null, file);
  }
});

test('secrets: a symlinked .env replaced by a regular file and staged (type change) is reported as staged', {skip: (!realGit || WIN) && 'needs git and symlinks'}, async () => {
  const root = temp(), repo = path.join(root, 'typechange');
  fs.mkdirSync(repo);
  git(repo, 'init', '--quiet');
  touch(path.join(repo, 'env.real'), 'A=1');
  fs.symlinkSync('env.real', path.join(repo, '.env'));
  git(repo, 'add', '.');
  git(repo, 'commit', '--quiet', '-m', 'link');
  fs.rmSync(path.join(repo, '.env'));
  touch(path.join(repo, '.env'), 'API_KEY=REAL');
  git(repo, 'add', '.env');
  const a = auth();
  const inspector = createOneclickInspector({getAuthState: a.get, env: {PATH: path.dirname(realGit)}, home: root, platform: process.platform,
    viewersFile: null, getOfficeRoots: async () => [repo]});
  const s = (await inspector.run({scope: 'pc-hygiene'})).pcHygiene.secrets;
  assert.deepEqual(s.items.map(i => [i.file, i.kind]), [['.env', 'staged']]);
});

test('secrets: the staged list asks git for type changes too (ACMRT)', async () => {
  const root = temp(), bin = path.join(root, 'bin');
  touch(path.join(bin, exe('git')));
  const repo = path.join(root, 'r');
  fs.mkdirSync(path.join(repo, '.git'), {recursive: true});
  const seen = [];
  const execFileImpl = (file, args, opts, cb) => { seen.push(args); setImmediate(() => cb(null, Buffer.from(args.includes('diff') ? '.env\0' : 'H .env\0'))); };
  const a = auth();
  const inspector = createOneclickInspector({getAuthState: a.get, env: {PATH: bin}, home: root, platform: process.platform, execFileImpl, viewersFile: null, getOfficeRoots: async () => [repo]});
  const s = (await inspector.run({scope: 'pc-hygiene'})).pcHygiene.secrets;
  assert.ok(seen.some(args => args.includes('diff') && args.includes('--diff-filter=ACMRT')));
  assert.deepEqual(s.items.map(i => [i.file, i.kind]), [['.env', 'staged']]);
});

test('secretKind: figma and singular token files are secrets; only plural design token files and ML tokenizers are skipped', () => {
  for (const file of ['figma-token.json', 'figma-tokens.json', 'figma.tokens.json', 'ui.tokens.json', 'tokens.json', 'deploy-tokens.json', 'token.json', 'design-token.json']) {
    assert.equal(secretKind(file), 'secret-json', file);
  }
  for (const file of ['design-tokens.json', 'style-tokens.json', 'brand-tokens.json', 'tokenizer.json']) assert.equal(secretKind(file), null, file);
});

/* ── 5차 재검수 GA1: 로그아웃 · 계정 전환은 잠금을 쥔 채 도는 계정건강.js 자식을 바로 멈춘다 ── */
test('refreshOffice: signing out aborts a delayed child before it finishes; the same login keeps its run', async () => {
  for (const change of [a => a.as(null), a => a.as(OTHER), a => a.as(YUHO, 2)]) {
    const seen = [];
    const execFileImpl = (file, args, opts, cb) => {
      seen.push(opts);
      const timer = setTimeout(() => cb(null, '{}'), 60000);
      opts.signal?.addEventListener('abort', () => { clearTimeout(timer); cb(Object.assign(new Error('aborted'), {name: 'AbortError', code: 'ABORT_ERR'}), ''); }, {once: true});
    };
    const f = refreshFixture({ops: false});
    const inspector = createOneclickInspector({getAuthState: f.a.get, env: {PATH: path.join(f.root, 'bin'), LOCALAPPDATA: path.join(f.root, 'local')}, home: f.root,
      platform: process.platform, repoRoot: f.repoRoot, viewersFile: path.join(f.root, 'viewers.json'), execFileImpl});
    const done = inspector.refreshOffice({target: 'sns'});
    await tick();
    assert.equal(seen.length, 1);
    inspector.accountChanged();
    assert.equal(seen[0].signal.aborted, false, 'the same login does not abort its own run');
    change(f.a);
    const started = Date.now();
    inspector.accountChanged();
    assert.equal(seen[0].signal.aborted, true);
    assert.deepEqual(await done, {ok: false, code: 'AUTH_CHANGED'});
    assert.ok(Date.now() - started < 5000, 'it does not wait for the child to finish');
  }
});

test('refreshOffice: a real child holding the OS lock is killed on sign-out and the lock is free again', {timeout: 30000}, async () => {
  const root = temp(), repoRoot = path.join(root, 'repo'), lockFile = path.join(root, 'summary.json.lock.sqlite'), marker = path.join(root, 'held');
  const lib = path.resolve(__dirname, '..', '..', 'tools', 'lib', 'OS잠금.js');
  touch(path.join(repoRoot, 'tools', '계정건강.js'), [
    `const { OS잠금 } = require(${JSON.stringify(lib)});`,
    `const lock = OS잠금(${JSON.stringify(lockFile)});`,
    `if (lock.busy) process.exit(3);`,
    `require('node:fs').writeFileSync(${JSON.stringify(marker)}, String(process.pid));`,
    'setInterval(() => {}, 1000);',
  ].join('\n'));
  const viewersFile = path.join(root, 'viewers.json');
  fs.writeFileSync(viewersFile, JSON.stringify({synk_user_ids: [YUHO.synk_user_id]}));
  const a = auth();
  // node --test의 NODE_TEST_CONTEXT 같은 값이 자식에 새면 자식이 스크립트를 돌지 않고 끝난다. 실제 앱처럼 필요한 값만 넘긴다
  const inspector = createOneclickInspector({getAuthState: a.get, env: {PATH: path.dirname(process.execPath), ...(process.env.SystemRoot ? {SystemRoot: process.env.SystemRoot} : {})}, home: root,
    platform: process.platform, repoRoot, viewersFile});
  const done = inspector.refreshOffice({target: 'sns'});
  // 본문이 깨져도 검사기가 띄운 자식을 로그아웃 길로 끄고 끝난 것을 본 뒤에 나간다. 이 시험에는 자식 끄기 뒷정리가 없어서
  // 아래 확인이 깨지면 setInterval로 사는 자식이 검사기의 시간 한도(25초)까지 잠금 파일을 쥐고 시험 파일을 붙들었다(12-17).
  let 끝났다 = false;
  done.then(() => { 끝났다 = true; }, () => { 끝났다 = true; });
  try {
    const until = Date.now() + 15000;
    while (!fs.existsSync(marker) && Date.now() < until) await new Promise(r => setTimeout(r, 50));
    assert.ok(fs.existsSync(marker), 'the child took the lock');
    const {OS잠금} = require(lib);
    const busy = OS잠금(lockFile);
    assert.equal(busy.busy, true, 'the lock is held while the child runs');
    a.as(null);
    inspector.accountChanged();
    assert.deepEqual(await done, {ok: false, code: 'AUTH_CHANGED'});
    const free = OS잠금(lockFile, {기다림ms: 2000});
    assert.notEqual(free.busy, true, 'the kernel released the lock of the killed child');
    free.풀기();
  } finally {
    if (!끝났다) { a.as(null); inspector.accountChanged(); }
    await done;
  }
});

/* ── 6차 재검수 GA1: 같은 계정의 토큰 재발급(restoring)은 실행 중인 자식을 끊지 않는다 ── */
test('refreshOffice: a token refresh (restoring) for the same login keeps the child running and the run finishes normally', async () => {
  for (const restoring of [{status: 'restoring', signedIn: false, sessionGeneration: 1, account: null},
    {status: 'restoring', signedIn: false, sessionGeneration: 1, account: YUHO}]) {
    const seen = [];
    const execFileImpl = (file, args, opts, cb) => {
      seen.push({opts, cb});
      opts.signal?.addEventListener('abort', () => cb(Object.assign(new Error('aborted'), {name: 'AbortError', code: 'ABORT_ERR'}), ''), {once: true});
    };
    const f = refreshFixture({ops: false});
    let state = {status: 'signed-in', signedIn: true, sessionGeneration: 1, account: YUHO};
    const inspector = createOneclickInspector({getAuthState: () => state, env: {PATH: path.join(f.root, 'bin'), LOCALAPPDATA: path.join(f.root, 'local')}, home: f.root,
      platform: process.platform, repoRoot: f.repoRoot, viewersFile: path.join(f.root, 'viewers.json'), execFileImpl});
    const done = inspector.refreshOffice({target: 'sns'});
    await tick();
    assert.equal(seen.length, 1);
    state = restoring;
    inspector.accountChanged();
    assert.equal(seen[0].opts.signal.aborted, false, 'restoring the same login does not abort the child');
    state = {status: 'signed-in', signedIn: true, sessionGeneration: 1, account: YUHO};
    inspector.accountChanged();
    assert.equal(seen[0].opts.signal.aborted, false);
    seen[0].cb(null, '{}');
    const result = await done;
    assert.equal(result.ok, true);
    assert.equal(result.target, 'sns');
  }
  // 재발급 중이라도 다른 계정이나 다른 세대면 바로 끊는다
  for (const other of [{status: 'restoring', signedIn: false, sessionGeneration: 1, account: OTHER},
    {status: 'restoring', signedIn: false, sessionGeneration: 2, account: YUHO}]) {
    const seen = [];
    const execFileImpl = (file, args, opts, cb) => {
      seen.push(opts);
      opts.signal?.addEventListener('abort', () => cb(Object.assign(new Error('aborted'), {name: 'AbortError', code: 'ABORT_ERR'}), ''), {once: true});
    };
    const f = refreshFixture({ops: false});
    let state = {status: 'signed-in', signedIn: true, sessionGeneration: 1, account: YUHO};
    const inspector = createOneclickInspector({getAuthState: () => state, env: {PATH: path.join(f.root, 'bin'), LOCALAPPDATA: path.join(f.root, 'local')}, home: f.root,
      platform: process.platform, repoRoot: f.repoRoot, viewersFile: path.join(f.root, 'viewers.json'), execFileImpl});
    const done = inspector.refreshOffice({target: 'sns'});
    await tick();
    state = other;
    inspector.accountChanged();
    assert.equal(seen[0].signal.aborted, true);
    assert.deepEqual(await done, {ok: false, code: 'AUTH_CHANGED'});
  }
});

/* ── 7차 재검수 GA1: 복원(restoring)이 끝나기 전에 자식이 먼저 끝나도 같은 계정 · 같은 세대면 정상 결과를 버리지 않는다 ── */
test('refreshOffice: a child that finishes while the same login is still restoring completes ok; other accounts, generations and sign-out end in AUTH_CHANGED', async () => {
  const start = () => {
    const seen = [];
    const execFileImpl = (file, args, opts, cb) => {
      seen.push({opts, cb});
      opts.signal?.addEventListener('abort', () => cb(Object.assign(new Error('aborted'), {name: 'AbortError', code: 'ABORT_ERR'}), ''), {once: true});
    };
    const f = refreshFixture({ops: false});
    const box = {state: {status: 'signed-in', signedIn: true, sessionGeneration: 1, account: YUHO}};
    const inspector = createOneclickInspector({getAuthState: () => box.state, env: {PATH: path.join(f.root, 'bin'), LOCALAPPDATA: path.join(f.root, 'local')}, home: f.root,
      platform: process.platform, repoRoot: f.repoRoot, viewersFile: path.join(f.root, 'viewers.json'), execFileImpl});
    return {seen, box, inspector, done: inspector.refreshOffice({target: 'sns'})};
  };
  for (const restoring of [{status: 'restoring', signedIn: false, sessionGeneration: 1, account: null},
    {status: 'restoring', signedIn: false, sessionGeneration: 1, account: YUHO}, {status: 'restoring', signedIn: false, account: YUHO}]) {
    const run = start();
    await tick();
    assert.equal(run.seen.length, 1);
    run.box.state = restoring;
    run.inspector.accountChanged();
    assert.equal(run.seen[0].opts.signal.aborted, false);
    // 복원이 끝나기 전에 자식이 먼저 끝난다
    run.seen[0].cb(null, '{}');
    const result = await run.done;
    assert.equal(result.ok, true, JSON.stringify(result));
    assert.equal(result.target, 'sns');
  }
  for (const other of [{status: 'restoring', signedIn: false, sessionGeneration: 1, account: OTHER},
    {status: 'restoring', signedIn: false, sessionGeneration: 2, account: YUHO}, {status: 'signed_out', signedIn: false, sessionGeneration: 1, account: null}]) {
    // accountChanged가 불리면 자식을 바로 끊는다
    const run = start();
    await tick();
    run.box.state = other;
    run.inspector.accountChanged();
    assert.equal(run.seen[0].opts.signal.aborted, true, JSON.stringify(other));
    assert.deepEqual(await run.done, {ok: false, code: 'AUTH_CHANGED'});
    // 알림 없이 바뀐 채로 자식이 끝나도 결과를 버린다
    const quiet = start();
    await tick();
    quiet.box.state = other;
    quiet.seen[0].cb(null, '{}');
    assert.deepEqual(await quiet.done, {ok: false, code: 'AUTH_CHANGED'}, JSON.stringify(other));
  }
});
