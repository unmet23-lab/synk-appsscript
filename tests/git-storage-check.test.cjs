'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync, spawnSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');
const { checkRepository, generatedKind, gitExecutable, validatePolicy } = require('../tools/git-storage-check.cjs');

const SCRIPT = path.resolve(__dirname, '../tools/git-storage-check.cjs');
const POLICY = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../tools/git-storage-policy.json'), 'utf8'));
const POLICY_PATH = 'tools/git-storage-policy.json';
const cleanEnv = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^GIT_/i.test(name)));

function fixture(t, policyChanges = {}, initial = {}, unborn = false) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-git-storage-test-'));
  const env = { ...cleanEnv, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: path.join(root, 'no-global-config'),
    GIT_AUTHOR_NAME: 'Storage Test', GIT_AUTHOR_EMAIL: 'storage-test@example.invalid',
    GIT_COMMITTER_NAME: 'Storage Test', GIT_COMMITTER_EMAIL: 'storage-test@example.invalid',
    GIT_TERMINAL_PROMPT: '0' };
  function git(args, overrides = {}) {
    return execFileSync('git', ['-c', 'core.hooksPath=' + path.join(root, 'no-hooks'), '-c', 'core.autocrlf=false', ...args], {
      cwd: root, env: { ...env, ...overrides }, maxBuffer: 16 * 1024 * 1024,
      windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'],
    }).toString('utf8').trim();
  }
  function write(name, value) {
    const file = path.join(root, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, value);
  }
  const policy = { ...structuredClone(POLICY), ...policyChanges };
  git(['init', '-q', '-b', 'main']);
  write(POLICY_PATH, JSON.stringify(policy, null, 2) + '\n');
  for (const [name, value] of Object.entries(initial)) write(name, value);
  git(['add', '--all']);
  if (!unborn) git(['commit', '-q', '-m', 'fixture baseline']);
  const check = (options = { cached: true }, overrides = {}) => checkRepository(options, root, { ...env, ...overrides });
  t.after(() => {
    const resolved = fs.realpathSync(root), temp = fs.realpathSync(os.tmpdir());
    assert.equal(path.dirname(resolved), temp);
    assert.match(path.basename(resolved), /^synk-git-storage-test-/);
    fs.rmSync(resolved, { recursive: true, force: true });
  });
  return { root, env, policy, git, write, check };
}

test('reads a staged large blob even when the worktree has a smaller replacement', async t => {
  const f = fixture(t, { maxBlobBytes: 64, maxTotalBytes: 10000 });
  f.write('assets/큰 그림.bin', Buffer.alloc(65, 1));
  f.git(['add', '--', 'assets/큰 그림.bin']);
  f.write('assets/큰 그림.bin', 'small unstaged version');
  const result = await f.check();
  assert.equal(result.ok, false);
  assert.equal(result.violations.find(row => row.code === 'blob-bytes').bytes, 65);
  assert.equal(result.violations[0].path, 'assets/큰 그림.bin');
});

test('internal sources are rejected using staged bytes, including renamed copies', async t => {
  const f = fixture(t);
  f.write('docs/public-copy.md', '<!-- synk:private -->\nInternal draft.\n');
  f.write('docs/_ops/NEXT/example.bin', 'internal');
  f.git(['add', '--', 'docs/public-copy.md', 'docs/_ops/NEXT/example.bin']);
  f.write('docs/public-copy.md', 'A sanitized unstaged replacement.\n');
  const result = await f.check();
  assert.equal(result.ok, false);
  assert.deepEqual(result.violations.map(x => x.code).sort(), ['internal-source-declaration', 'internal-source-path']);
});

test('a private document added then removed still blocks publication of its history', async t => {
  const f = fixture(t);
  const base = f.git(['rev-parse', 'HEAD']);
  f.write('notes.md', '<!-- synk:private -->\nPrivate fixture.\n');
  f.git(['add', '--', 'notes.md']);
  f.git(['commit', '-q', '-m', 'private fixture']);
  f.git(['rm', '-q', '--', 'notes.md']);
  f.git(['commit', '-q', '-m', 'remove fixture']);
  const result = await f.check({ base, head: 'HEAD' });
  assert.equal(result.ok, false);
  assert.equal(result.violations[0].code, 'internal-source-declaration');
});

test('existing exposure does not block unrelated fixes or deleting its current copy', async t => {
  const f = fixture(t, {}, { 'docs/_ops/NEXT/old.md': 'Old fixture.\n' });
  f.write('source.js', 'module.exports = true;\n');
  f.git(['add', '--', 'source.js']);
  assert.equal((await f.check()).ok, true);
  f.git(['rm', '-q', '--', 'docs/_ops/NEXT/old.md']);
  assert.equal((await f.check()).ok, true);
});

test('a large historical document copied to a new name is still inspected', async t => {
  const marked = '<!-- synk:private -->\n' + 'internal fixture\n'.repeat(20);
  const f = fixture(t, { maxBlobBytes: 64, maxTotalBytes: 10000 }, { 'old.md': marked });
  f.write('new.md', marked);
  f.git(['add', '--', 'new.md']);
  const result = await f.check();
  assert.equal(result.newBlobs, 0, 'the copy is an already-known blob');
  assert.deepEqual(result.violations.map(x => x.code), ['internal-source-declaration']);
});

test('UTF-16 private markers and edits to an exposed document cannot republish it', async t => {
  const marked = '<!-- synk:private -->\nPrivate fixture.\n';
  const f = fixture(t, {}, { 'old.md': marked });
  f.write('old.md', marked + 'An edit.\n');
  f.write('le.txt', Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(marked, 'utf16le')]));
  f.write('be.html', Buffer.concat([Buffer.from([0xfe, 0xff]), Buffer.from(marked, 'utf16le').swap16()]));
  f.git(['add', '--', 'old.md', 'le.txt', 'be.html']);
  const result = await f.check();
  assert.deepEqual(result.violations.map(x => x.path).sort(), ['be.html', 'le.txt', 'old.md']);
  assert.ok(result.violations.every(x => x.code === 'internal-source-declaration'));
});

test('grandfathers unchanged large originals and permits ordinary runtime images', async t => {
  const f = fixture(t, { maxBlobBytes: 64, maxTotalBytes: 10000 }, { 'assets/original.png': Buffer.alloc(256, 3) });
  f.write('source.js', 'module.exports = true;\n');
  f.write('assets/runtime.png', Buffer.from([137, 80, 78, 71]));
  f.git(['add', '--', 'source.js', 'assets/runtime.png']);
  const result = await f.check();
  assert.equal(result.ok, true);
  assert.equal(result.newBlobs, 2);
});

test('finds a large blob added and removed in intermediate commits', async t => {
  const f = fixture(t, { maxBlobBytes: 64, maxTotalBytes: 10000 });
  const base = f.git(['rev-parse', 'HEAD']);
  f.write('one-time.bin', Buffer.alloc(65, 8));
  f.git(['add', '--', 'one-time.bin']);
  f.git(['commit', '-q', '-m', 'temporary large input']);
  f.git(['rm', '-q', '--', 'one-time.bin']);
  f.git(['commit', '-q', '-m', 'remove temporary input']);
  assert.equal(f.git(['diff', '--name-only', base, 'HEAD']), '');
  const result = await f.check({ base, head: 'HEAD' });
  assert.equal(result.ok, false);
  assert.equal(result.violations.find(row => row.code === 'blob-bytes').path, 'one-time.bin');
});

test('divergent range excludes a blob already reachable from the base', async t => {
  const f = fixture(t, { maxBlobBytes: 64, maxTotalBytes: 10000 });
  const common = f.git(['rev-parse', 'HEAD']);
  const original = Buffer.alloc(128, 3);
  f.write('assets/original.bin', original);
  f.write('base-only.txt', 'base only\n');
  f.git(['add', '--', 'assets/original.bin', 'base-only.txt']);
  f.git(['commit', '-q', '-m', 'base already contains original']);
  const base = f.git(['rev-parse', 'HEAD']);
  const knownBlob = f.git(['rev-parse', 'HEAD:assets/original.bin']);
  f.git(['checkout', '-q', '-b', 'independent-history', common]);
  f.write('assets/original.bin', original);
  const added = 'new source\n';
  f.write('head-only.txt', added);
  f.git(['add', '--', 'assets/original.bin', 'head-only.txt']);
  f.git(['commit', '-q', '-m', 'independent original and new source']);
  // A range walk can list this object even though it is reachable from base.
  assert.ok(f.git(['rev-list', '--objects', '--no-object-names', base + '..HEAD']).split('\n').includes(knownBlob));
  const result = await f.check({ base, head: 'HEAD' });
  assert.equal(result.ok, true);
  assert.equal(result.newBlobs, 1);
  assert.equal(result.countedBytes, Buffer.byteLength(added));
});

test('divergent range still checks new deleted blobs and aliases of existing bytes', async t => {
  const f = fixture(t, { maxBlobBytes: 64, maxTotalBytes: 10000 });
  const common = f.git(['rev-parse', 'HEAD']);
  f.write('assets/original.png', 'existing image');
  f.git(['add', '--', 'assets/original.png']);
  f.git(['commit', '-q', '-m', 'base image']);
  const base = f.git(['rev-parse', 'HEAD']);
  f.git(['checkout', '-q', '-b', 'independent-history', common]);
  f.write('assets/original.png', 'existing image');
  f.write('qa/copied.png', 'existing image');
  f.write('temporary.bin', Buffer.alloc(65, 8));
  f.git(['add', '--', 'assets/original.png', 'qa/copied.png', 'temporary.bin']);
  f.git(['commit', '-q', '-m', 'new oversized object and existing image alias']);
  f.git(['rm', '-q', '--', 'temporary.bin']);
  f.git(['commit', '-q', '-m', 'delete temporary object']);
  const result = await f.check({ base, head: 'HEAD' });
  assert.equal(result.ok, false);
  assert.equal(result.newBlobs, 1);
  assert.equal(result.countedBytes, 65);
  assert.ok(result.violations.some(row => row.code === 'blob-bytes' && row.path === 'temporary.bin'));
  assert.ok(result.violations.some(row => row.code === 'qa-image' && row.path === 'qa/copied.png'));
});

test('blocks forced-added QA captures and excluded binary outputs irrespective of size', async t => {
  const f = fixture(t, {}, { '.gitignore': '**/qa/*.png\n*.zip\n' });
  f.write('experiences/new/qa/한글 캡처.png', 'tiny capture');
  f.write('recovery.zip', 'tiny archive');
  f.git(['add', '-f', '--', 'experiences/new/qa/한글 캡처.png', 'recovery.zip']);
  const result = await f.check();
  assert.deepEqual(new Set(result.violations.map(row => row.code)), new Set(['qa-image', 'excluded-binary']));
});

test('honors alternate GIT_INDEX_FILE rather than the shared index', async t => {
  const f = fixture(t);
  const alternate = { GIT_INDEX_FILE: path.join(f.root, 'alternate.index') };
  f.git(['read-tree', 'HEAD'], alternate);
  f.write('qa/image.png', 'capture');
  f.git(['add', '--', 'qa/image.png'], alternate);
  assert.equal((await f.check()).ok, true);
  const result = await f.check({ cached: true }, alternate);
  assert.equal(result.ok, false);
  assert.equal(result.violations[0].code, 'qa-image');
});

test('reads the staged policy and ignores unstaged relaxed rules', async t => {
  const f = fixture(t);
  f.write('qa/capture.png', 'capture');
  f.git(['add', '--', 'qa/capture.png']);
  f.write(POLICY_PATH, JSON.stringify({ ...f.policy, generatedImageDirectories: [] }));
  const result = await f.check();
  assert.equal(result.ok, false);
  assert.equal(result.policySource, 'index:' + POLICY_PATH);
});

test('invalid checked policy JSON fails closed even with bootstrap enabled', async t => {
  const f = fixture(t);
  f.write(POLICY_PATH, '{ invalid');
  f.git(['add', '--', POLICY_PATH]);
  await assert.rejects(f.check({ cached: true, bootstrapPolicy: true }), /Invalid policy JSON/);
});

test('missing policy needs explicit bootstrap, and range mode never bootstraps', async t => {
  const f = fixture(t);
  f.git(['rm', '-q', '--cached', POLICY_PATH]);
  await assert.rejects(f.check(), /has no tools\/git-storage-policy.json/);
  const result = await f.check({ cached: true, bootstrapPolicy: true });
  assert.equal(result.ok, true);
  assert.equal(result.policySource, 'bootstrap:tool-local-policy');
  assert.equal(result.warnings.length, 1);
  f.git(['commit', '-q', '-m', 'policy removed']);
  await assert.rejects(f.check({ base: 'HEAD~1', head: 'HEAD', bootstrapPolicy: true }), /has no tools\/git-storage-policy.json/);
});

test('accepts exact content-hash original exceptions and rejects changed bytes', async t => {
  const bytes = Buffer.alloc(65, 5), assetPath = 'approved/original.zip';
  const sha256 = crypto.createHash('sha256').update(bytes).digest('hex');
  const f = fixture(t, { maxBlobBytes: 64, maxTotalBytes: 64,
    exceptions: [{ path: assetPath, sha256, reason: 'Approved irreplaceable original' }] });
  f.write(assetPath, bytes);
  f.git(['add', '--', assetPath]);
  const accepted = await f.check();
  assert.equal(accepted.ok, true);
  assert.equal(accepted.exemptBlobs, 1);
  assert.equal(accepted.countedBytes, 0);
  f.write(assetPath, Buffer.alloc(65, 6));
  f.git(['add', '--', assetPath]);
  const rejected = await f.check();
  assert.equal(rejected.ok, false);
  assert.ok(rejected.violations.some(row => row.code === 'excluded-binary'));
  assert.ok(rejected.violations.some(row => row.code === 'blob-bytes'));
});

test('exception paths cannot use directory or filename wildcards', () => {
  assert.throws(() => validatePolicy({ ...structuredClone(POLICY), exceptions: [
    { path: 'assets/**', sha256: 'a'.repeat(64), reason: 'Approved original files' },
  ] }), /exact path/);
});

test('applies total budget to distinct new blobs, not duplicated content paths', async t => {
  const f = fixture(t, { maxBlobBytes: 64, maxTotalBytes: 100 });
  f.write('a.bin', Buffer.alloc(60, 1));
  f.write('copy-of-a.bin', Buffer.alloc(60, 1));
  f.git(['add', '--', 'a.bin', 'copy-of-a.bin']);
  const duplicate = await f.check();
  assert.equal(duplicate.ok, true);
  assert.equal(duplicate.newBlobs, 1);
  assert.equal(duplicate.countedBytes, 60);
  f.write('b.bin', Buffer.alloc(60, 2));
  f.git(['add', '--', 'b.bin']);
  const result = await f.check();
  assert.equal(result.ok, false);
  assert.equal(result.violations.find(row => row.code === 'total-bytes').bytes, 120);
});

test('runtime QA inputs bypass only generated-path policy, retaining size limits', async t => {
  const f = fixture(t, { maxBlobBytes: 64, maxTotalBytes: 10000 });
  const name = POLICY.generatedImageExceptions[0];
  f.write(name, Buffer.alloc(20, 7));
  f.git(['add', '--', name]);
  assert.equal((await f.check()).ok, true);
  f.write(name, Buffer.alloc(65, 7));
  f.git(['add', '--', name]);
  const result = await f.check();
  assert.deepEqual(result.violations.map(row => row.code), ['blob-bytes']);
});

test('range inspection detects a QA alias even if content already exists in base', async t => {
  const f = fixture(t, {}, { 'assets/runtime.png': 'same existing bytes' });
  const base = f.git(['rev-parse', 'HEAD']);
  f.write('qa/same.png', 'same existing bytes');
  f.git(['add', '--', 'qa/same.png']);
  f.git(['commit', '-q', '-m', 'copy existing bytes into QA']);
  const result = await f.check({ base, head: 'HEAD' });
  assert.equal(result.newBlobs, 0);
  assert.equal(result.violations[0].code, 'qa-image');
});

test('index mode works on detached HEAD and an unborn repository', async t => {
  const f = fixture(t);
  f.git(['checkout', '-q', '--detach', 'HEAD']);
  f.write('detached.txt', 'ok');
  f.git(['add', '--', 'detached.txt']);
  assert.equal((await f.check()).ok, true);
  const initial = fixture(t, {}, {}, true);
  const result = await initial.check();
  assert.equal(result.ok, true);
  assert.equal(result.base, null);
  assert.equal(result.newBlobs, 1);
});

test('a missing staged Git blob is an inspection failure, never a pass', async t => {
  const f = fixture(t);
  f.git(['update-index', '--add', '--cacheinfo', '100644,' + '1'.repeat(40) + ',missing.bin']);
  await assert.rejects(f.check(), /Missing or invalid Git object/);
});

test('batch text inspection preserves byte boundaries, alias-specific policy and exact exceptions', async t => {
  const marked = Buffer.from('prefix\0line\n<!-- synk:private -->\n');
  const f = fixture(t, { maxBlobBytes: 64, exceptions: [{ path:'second.txt', sha256:crypto.createHash('sha256').update(marked).digest('hex'), reason:'test fixture' }] });
  f.write('first.md', marked);
  f.write('second.txt', marked);
  f.write('docs/_ops/NEXT/shared.html', marked);
  f.write('plain.txt', 'content\n' + '0'.repeat(40) + ' blob 2\nxx\n');
  f.write('empty.txt', '');
  f.write('other.bin', marked);
  f.git(['add','--all']);
  const result = await f.check();
  assert.deepEqual(result.violations.map(v => [v.path,v.code]), [
    ['docs/_ops/NEXT/shared.html','internal-source-path'],
    ['first.md','internal-source-declaration'], ['second.txt','internal-source-declaration'],
  ]);
  f.write('second.txt', 'X'.repeat(65));
  f.git(['add', '--', 'second.txt']);
  const changed = await f.check();
  assert.ok(changed.violations.some(v => v.path === 'second.txt' && v.code === 'blob-bytes'));
});

test('CLI exits distinctly for violations and invalid requests', t => {
  const f = fixture(t);
  f.write('qa/image.png', 'capture');
  f.git(['add', '--', 'qa/image.png']);
  const failed = spawnSync(process.execPath, [SCRIPT, '--cached', '--json'], {
    cwd: f.root, env: f.env, encoding: 'utf8', windowsHide: true,
  });
  assert.equal(failed.status, 1);
  assert.equal(JSON.parse(failed.stdout).ok, false);
  const invalid = spawnSync(process.execPath, [SCRIPT, '--base', 'HEAD', '--head', 'missing-ref', '--json'], {
    cwd: f.root, env: f.env, encoding: 'utf8', windowsHide: true,
  });
  assert.equal(invalid.status, 2);
  assert.ok(JSON.parse(invalid.stdout).error);
});

test('blocks only correction outputs, preserving originals, masks and the canonical 4K directory', async t => {
  const f = fixture(t);
  const blocked = [];
  for (const { directory } of POLICY.derivedImageRules) {
    for (const filename of ['까몽_4K.png', '마린_480.png']) {
      const name = `${directory}/${filename}`;
      f.write(name, 'derived output');
      blocked.push(name);
    }
    for (const filename of ['원본_까몽_4K.png', '이전_마린_480.png', '몽글_생성원본_4K.png', '표정_마스크_480.png']) {
      f.write(`${directory}/${filename}`, 'preserved input');
    }
  }
  f.write('docs/캐릭터/정본_4K/까몽_4K.png', 'approved canonical input');
  f.git(['add', '--all']);
  const result = await f.check();
  assert.equal(result.ok, false);
  assert.deepEqual(result.violations.map(row => row.path).sort(), blocked.sort());
  assert.ok(result.violations.every(row => row.code === 'derived-image'));
});

test('partial clones fail closed by default and can explicitly fetch missing intermediate blobs', async t => {
  const f = fixture(t, { maxBlobBytes: 64, maxTotalBytes: 10000 });
  const base = f.git(['rev-parse', 'HEAD']);
  f.write('temporary.bin', Buffer.alloc(65, 9));
  f.git(['add', '--', 'temporary.bin']);
  f.git(['commit', '-q', '-m', 'large intermediate object']);
  const blob = f.git(['rev-parse', 'HEAD:temporary.bin']);
  f.git(['rm', '-q', '--', 'temporary.bin']);
  f.git(['commit', '-q', '-m', 'delete intermediate object']);
  f.git(['config', 'uploadpack.allowFilter', 'true']);
  f.git(['config', 'uploadpack.allowAnySHA1InWant', 'true']);
  const clone = path.join(f.root, 'partial-consumer');
  execFileSync('git', ['-c', 'protocol.file.allow=always', 'clone', '-q', '--no-local', '--no-checkout', '--filter=blob:none',
    pathToFileURL(f.root).href, clone], { env: f.env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  // Prepare the current policy only, leaving the deleted intermediate blob absent.
  execFileSync('git', ['-C', clone, 'cat-file', 'blob', 'HEAD:' + POLICY_PATH], {
    env: { ...f.env, GIT_NO_LAZY_FETCH: '0' }, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
  });
  const before = spawnSync('git', ['-C', clone, 'cat-file', '-e', blob], {
    env: { ...f.env, GIT_NO_LAZY_FETCH: '1' }, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
  });
  assert.notEqual(before.status, 0);
  await assert.rejects(checkRepository({ base, head: 'HEAD' }, clone, f.env), /Missing or invalid Git object|Git inspection failed/);
  const result = spawnSync(process.execPath, [SCRIPT, '--base', base, '--head', 'HEAD', '--allow-lazy-fetch', '--json'], {
    cwd: clone, env: f.env, encoding: 'utf8', windowsHide: true,
  });
  assert.equal(result.status, 1, result.stdout || result.stderr);
  const report = JSON.parse(result.stdout);
  assert.equal(report.allowLazyFetch, true);
  assert.ok(report.violations.some(row => row.code === 'blob-bytes' && row.path === 'temporary.bin'));
  assert.equal(spawnSync('git', ['-C', clone, 'cat-file', '-e', blob], {
    env: { ...f.env, GIT_NO_LAZY_FETCH: '1' }, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
  }).status, 0);
});

test('partial clone range check does not download blobs that only the base history has', async t => {
  const f = fixture(t, { maxBlobBytes: 4096, maxTotalBytes: 100000 });
  const history = [];
  for (let i = 0; i < 3; i++) {
    f.write('notes/history.txt', `base history ${i}\n`);
    f.git(['add', '--', 'notes/history.txt']);
    f.git(['commit', '-q', '-m', `base history ${i}`]);
    history.push(f.git(['rev-parse', 'HEAD:notes/history.txt']));
  }
  const base = f.git(['rev-parse', 'HEAD']);
  f.write('new.txt', 'new source\n');
  f.git(['add', '--', 'new.txt']);
  f.git(['commit', '-q', '-m', 'new source']);
  f.git(['config', 'uploadpack.allowFilter', 'true']);
  f.git(['config', 'uploadpack.allowAnySHA1InWant', 'true']);
  const clone = path.join(f.root, 'partial-consumer');
  execFileSync('git', ['-c', 'protocol.file.allow=always', 'clone', '-q', '--no-local', '--no-checkout', '--filter=blob:none',
    pathToFileURL(f.root).href, clone], { env: f.env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  const present = oid => spawnSync('git', ['-C', clone, 'cat-file', '-e', oid], {
    env: { ...f.env, GIT_NO_LAZY_FETCH: '1' }, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
  }).status === 0;
  // CI checks out blob:none. Listing base-history blobs there downloaded them one by one until the Git timeout (10-19).
  const older = history.slice(0, -1);
  assert.ok(older.every(oid => !present(oid)));
  const result = await checkRepository({ base, head: 'HEAD', allowLazyFetch: true }, clone, f.env);
  assert.equal(result.ok, true);
  assert.equal(result.newBlobs, 1);
  assert.ok(older.every(oid => !present(oid)), 'blobs only in the base history must stay missing');
});

// GIT_TRACE shows which Git commands ran. The file sits in .git so no fixture commit picks it up.
function traced(f) {
  const file = path.join(f.root, '.git', `trace-${crypto.randomUUID()}.log`);
  return { env: { GIT_TRACE: file }, calls: () => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '') };
}

test('partial clone range check fetches new and moved files together, and one by one only without an origin', async t => {
  const f = fixture(t, { maxBlobBytes: 4096, maxTotalBytes: 100000 });
  for (let i = 0; i < 3; i++) f.write(`old/${i}.txt`, `kept source ${i}\n`);
  f.git(['add', '--', 'old']);
  f.git(['commit', '-q', '-m', 'three files']);
  const base = f.git(['rev-parse', 'HEAD']);
  f.git(['mv', 'old', 'moved']);
  for (let i = 0; i < 3; i++) f.write(`new/${i}.txt`, `new source ${i}\n`);
  f.git(['add', '--', 'new']);
  f.git(['commit', '-q', '-m', 'move a folder and add three files']);
  f.git(['config', 'uploadpack.allowFilter', 'true']);
  f.git(['config', 'uploadpack.allowAnySHA1InWant', 'true']);
  async function fetches(remote) {
    const clone = path.join(f.root, `partial-${remote}`), trace = traced(f);
    execFileSync('git', ['-c', 'protocol.file.allow=always', 'clone', '-q', '-o', remote, '--no-local', '--no-checkout', '--filter=blob:none',
      pathToFileURL(f.root).href, clone], { env: f.env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    const result = await checkRepository({ base, head: 'HEAD', allowLazyFetch: true }, clone, { ...f.env, ...trace.env });
    assert.equal(result.ok, true);
    assert.equal(result.newBlobs, 3);
    const named = spawnSync('git', ['-C', clone, 'config', '--name-only', '--get-regexp', '^remote\\.'], { env: f.env, encoding: 'utf8', windowsHide: true });
    assert.ok(named.stdout.trim().split(/\r?\n/).every(key => key.startsWith(`remote.${remote}.`)), named.stdout);
    return (trace.calls().match(/built-in: git fetch/g) || []).length;
  }
  assert.equal(await fetches('origin'), 2, 'the policy file, then the six files together');
  assert.ok(await fetches('upstream') >= 7, 'the policy file and each file');
});

test('below the size limits the verdict matches the whole-history walk without running it', async t => {
  const f = fixture(t, { maxBlobBytes: 64, maxTotalBytes: 10000 }, { 'notes/old.md': 'first version\n', 'assets/runtime.png': 'existing bytes' });
  f.write('notes/old.md', 'second version\n');
  f.git(['add', '--', 'notes/old.md']);
  f.git(['commit', '-q', '-m', 'edit note']);
  const base = f.git(['rev-parse', 'HEAD']);
  f.write('notes/old.md', 'first version\n');
  f.write('new.txt', 'new source\n');
  f.write('qa/same.png', 'existing bytes');
  f.write('docs/private.md', '<!-- synk:private -->\nInternal.\n');
  f.git(['add', '--', 'notes/old.md', 'new.txt', 'qa/same.png', 'docs/private.md']);
  async function compare(options) {
    const trace = traced(f);
    const fast = await f.check(options, trace.env);
    const full = await f.check({ ...options, fullHistory: true });
    assert.match(trace.calls(), /ls-tree/);
    assert.doesNotMatch(trace.calls(), /--missing=print/);
    assert.equal(fast.baseHistoryChecked, false);
    assert.equal(full.baseHistoryChecked, true);
    assert.equal(fast.ok, false);
    assert.equal(fast.ok, full.ok);
    assert.deepEqual(fast.violations, full.violations);
    assert.deepEqual(fast.violations.map(row => [row.path, row.code]).sort(),
      [['docs/private.md', 'internal-source-declaration'], ['qa/same.png', 'qa-image']]);
    // Only the reverted note, an older base blob, is counted as new without the walk.
    assert.equal(full.newBlobs, 2);
    assert.equal(fast.newBlobs, full.newBlobs + 1);
  }
  await compare({ cached: true });
  f.git(['commit', '-q', '-m', 'revert note and add files']);
  await compare({ base, head: 'HEAD' });
});

test('a reverted large base blob is checked against the whole base history and stays grandfathered', async t => {
  const f = fixture(t, { maxBlobBytes: 64, maxTotalBytes: 10000 }, { 'assets/original.bin': Buffer.alloc(80, 1) });
  f.write('assets/original.bin', Buffer.alloc(90, 2));
  f.git(['add', '--', 'assets/original.bin']);
  f.git(['commit', '-q', '-m', 'replace original']);
  const base = f.git(['rev-parse', 'HEAD']);
  f.write('assets/original.bin', Buffer.alloc(80, 1));
  f.git(['add', '--', 'assets/original.bin']);
  const trace = traced(f);
  const staged = await f.check({ cached: true }, trace.env);
  assert.match(trace.calls(), /rev-list .*--missing=print/);
  assert.equal(staged.baseHistoryChecked, true);
  assert.equal(staged.ok, true);
  assert.equal(staged.newBlobs, 0);
  f.git(['commit', '-q', '-m', 'revert original']);
  const range = await f.check({ base, head: 'HEAD' });
  assert.equal(range.baseHistoryChecked, true);
  assert.equal(range.ok, true);
  assert.equal(range.newBlobs, 0);
  f.write('assets/original.bin', Buffer.alloc(80, 3));
  f.git(['add', '--', 'assets/original.bin']);
  const changed = await f.check();
  assert.equal(changed.baseHistoryChecked, true);
  assert.deepEqual(changed.violations.map(row => row.code), ['blob-bytes']);
});

test('a gitlink ID in the base snapshot does not hide a new large blob with the same ID', async t => {
  const f = fixture(t, { maxBlobBytes: 64, maxTotalBytes: 10000 });
  f.write('assets/large.bin', Buffer.alloc(80, 4));
  const oid = f.git(['hash-object', '--', 'assets/large.bin']);
  f.git(['update-index', '--add', '--cacheinfo', `160000,${oid},vendor/module`]);
  f.git(['commit', '-q', '-m', 'gitlink only']);
  const base = f.git(['rev-parse', 'HEAD']);
  f.git(['add', '--', 'assets/large.bin']);
  const staged = await f.check();
  assert.deepEqual(staged.violations.map(row => [row.path, row.code]), [['assets/large.bin', 'blob-bytes']]);
  assert.equal(staged.baseHistoryChecked, true);
  f.git(['commit', '-q', '-m', 'add the blob']);
  const range = await f.check({ base, head: 'HEAD' });
  assert.deepEqual(range.violations.map(row => [row.path, row.code]), [['assets/large.bin', 'blob-bytes']]);
});

test('on Windows the checker calls the real git.exe, so a timeout cannot leave the walk running', () => {
  const cwd = path.resolve(__dirname, '..');
  // Every Git call goes through the chosen executable; only the lookup itself uses PATH.
  const source = fs.readFileSync(SCRIPT, 'utf8');
  assert.equal(source.match(/execFileSync\('git'/g).length, 1);
  assert.equal((source.match(/spawn\('git'/g) || []).length, 0);
  if (process.platform !== 'win32') {
    assert.equal(gitExecutable(cleanEnv, false, cwd), 'git');
    return;
  }
  // PATH outside Git Bash finds cmd\git.exe, a launcher whose child survives the timeout kill.
  // Git builds whose exec path is not a git-core folder Node can open keep the PATH lookup.
  const raw = execFileSync('git', ['--exec-path'], { cwd, env: cleanEnv, windowsHide: true }).toString('utf8').trim();
  const dir = path.resolve(raw), real = path.join(dir, 'git.exe');
  const usable = path.isAbsolute(raw) && path.basename(dir).toLowerCase() === 'git-core' && fs.existsSync(real);
  assert.equal(gitExecutable(cleanEnv, false, cwd), usable ? real : 'git');
  // A trailing "/." on the same folder still names the real git.exe.
  if (usable) assert.equal(gitExecutable({ ...cleanEnv, GIT_EXEC_PATH: `${raw}/.` }, false, cwd), real);
  // A GIT_EXEC_PATH outside git-core, such as the launcher's cmd folder, keeps the PATH lookup.
  assert.equal(gitExecutable({ ...cleanEnv, GIT_EXEC_PATH: os.tmpdir() }, false, cwd), 'git');
  // An explicit lazy fetch keeps the PATH lookup so the fetch gets the launcher's ssh setup.
  assert.equal(gitExecutable(cleanEnv, true, cwd), 'git');
});

// ── Marketing episode media (2026-12-03) ─────────────────────────────────────
// 30 days added 5.9 GB to the repository, 94% of it PNG, WAV and JPG in the episode folders under
// docs/마케팅. New bytes there now stay in the shared working copy and the Drive archive.
const EPISODE_BLOCKED = [
  'docs/마케팅/LAB_가_20261203/표지.png',
  'docs/마케팅/LAB_가_20261203/remotion/public/vo/s1.WAV',
  'docs/마케팅/synkbrief_나_20261203/컷/01.Jpeg',
  'docs/마케팅/yuhobuilds_다_20261203/remotion/public/img/a.jpg',
  'docs/마케팅/PULSE_라_20261203/모델/b.webp',
  'docs/마케팅/PATH_마_20261203/c.avif',
  'docs/마케팅/프로필점검_바_20261203/d.mp3',
  'docs/마케팅/LAB_사_20261203/소리/e.M4A',
  'docs/마케팅/LAB_사_20261203/소리/f.flac',
  // Lookalikes of the two allowed folders stay blocked.
  'docs/마케팅/PULSE_AI모델_캐스팅_20260930/site/imgx/a.png',
  'docs/마케팅/PULSE_AI모델_캐스팅_20260930/site/a.png',
  'docs/마케팅/yuhobuilds_세션공유_20261017/remotion/output/a.wav',
];
const EPISODE_ALLOWED = [
  // Sources, ledgers and fonts inside an episode (tests/편틀.test.js compares the tracked fonts).
  'docs/마케팅/LAB_가_20261203/remotion/public/fonts/SUIT-Variable.woff2',
  'docs/마케팅/LAB_가_20261203/remotion/public/fonts/Pretendard.ttf',
  'docs/마케팅/LAB_가_20261203/컷표.json',
  'docs/마케팅/LAB_가_20261203/기록.jsonl',
  'docs/마케팅/LAB_가_20261203/기획.md',
  'docs/마케팅/LAB_가_20261203/대본.txt',
  'docs/마케팅/LAB_가_20261203/remotion/src/Root.tsx',
  'docs/마케팅/LAB_가_20261203/remotion/src/scene.ts',
  'docs/마케팅/LAB_가_20261203/remotion/render.mjs',
  'docs/마케팅/LAB_가_20261203/만들기.cjs',
  'docs/마케팅/LAB_가_20261203/도구.js',
  // Folders that are not episodes, and media outside docs/마케팅.
  'docs/마케팅/맞춤도구/아이콘.png',
  'docs/마케팅/제작양식/예시.jpg',
  'docs/마케팅/온라인마케팅지도/표지.webp',
  'docs/마케팅/현지화/안내.wav',
  'docs/마케팅/표지.png',
  'docs/마케팅/LAB표현소개_아맞다_20260927/컷.png',
  'docs/홍보물/LAB_가/표지.png',
  // The two allowed folders: conditional-qa inputs and the public casting site.
  'docs/마케팅/PULSE_AI모델_캐스팅_20260930/site/img/m01/wall.webp',
  'docs/마케팅/PULSE_AI모델_캐스팅_20260930/site/img/m02/face.png',
  'docs/마케팅/yuhobuilds_세션공유_20261017/remotion/out/full-a.wav',
];

/** Paths the fixture's .gitignore hides, asked before they are staged. */
function ignoredPaths(f, names) {
  const result = spawnSync('git', ['-c', 'core.quotepath=false', 'check-ignore', '-z', '--stdin'], {
    cwd: f.root, env: f.env, input: names.join('\0') + '\0', windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'],
  });
  assert.ok(result.status === 0 || result.status === 1, result.stderr.toString('utf8'));
  return new Set(result.stdout.toString('utf8').split('\0').filter(Boolean));
}

test('episode media: the real .gitignore hides exactly what the policy blocks, and a forced add is still stopped', async t => {
  const f = fixture(t, {}, { '.gitignore': fs.readFileSync(path.resolve(__dirname, '../.gitignore')) });
  for (const name of [...EPISODE_BLOCKED, ...EPISODE_ALLOWED]) f.write(name, `fixture bytes for ${name}\n`);
  // The older rule for the casting site's webp files (10-20) is stricter than the gate; leave it out of the comparison.
  const compared = [...EPISODE_BLOCKED, ...EPISODE_ALLOWED].filter(name => !name.endsWith('/wall.webp'));
  const ignored = ignoredPaths(f, compared);
  for (const name of compared) {
    assert.equal(ignored.has(name), generatedKind(name, POLICY) === 'marketing-media', name);
  }
  // A plain add of the whole tree stages the sources and fonts but none of the new media.
  f.git(['add', '--', 'docs']);
  const plain = await f.check();
  assert.equal(plain.ok, true, JSON.stringify(plain.violations));
  // `git add -f` is the only way in, and the check stops it with the archive guidance.
  f.git(['add', '-f', '--', ...EPISODE_BLOCKED, 'docs/마케팅/PULSE_AI모델_캐스팅_20260930/site/img/m01/wall.webp']);
  const forced = await f.check();
  assert.equal(forced.ok, false);
  assert.deepEqual(forced.violations.map(row => row.path).sort(), [...EPISODE_BLOCKED].sort());
  assert.ok(forced.violations.every(row => row.code === 'marketing-media'));
  for (const words of [/공용 작업본/, /Google Drive 원본창고/, /node tools\/예약사본\.js 넘기기 --실행/]) {
    assert.match(forced.violations[0].message, words);
  }
});

test('episode media: unchanged originals and a renamed episode pass, re-baked bytes are blocked in index and range', async t => {
  const voice = 'docs/마케팅/LAB_가_20261201/remotion/public/vo/s1.wav';
  const f = fixture(t, {}, { [voice]: Buffer.alloc(32, 1), 'docs/마케팅/LAB_가_20261201/표지.png': Buffer.alloc(16, 2) });
  const base = f.git(['rev-parse', 'HEAD']);
  // Editing a source next to existing media leaves the media untouched.
  f.write('docs/마케팅/LAB_가_20261201/컷표.json', '{"cut":1}\n');
  f.git(['add', '--', 'docs/마케팅/LAB_가_20261201/컷표.json']);
  assert.equal((await f.check()).ok, true);
  // Renaming the episode folder moves bytes the base already stores, so nothing new enters Git.
  f.git(['mv', 'docs/마케팅/LAB_가_20261201', 'docs/마케팅/LAB_가_20261203']);
  const moved = await f.check();
  assert.equal(moved.ok, true, JSON.stringify(moved.violations));
  assert.equal(moved.newBlobs, 1, 'only the edited cut sheet is new');
  f.git(['commit', '-q', '-m', 'rename the episode']);
  assert.equal((await f.check({ base, head: 'HEAD' })).ok, true);
  // Re-baked audio is new bytes at a tracked path.
  const renamed = f.git(['rev-parse', 'HEAD']), rebakedVoice = voice.replace('_20261201', '_20261203');
  f.write(rebakedVoice, Buffer.alloc(32, 9));
  f.git(['add', '--', rebakedVoice]);
  const rebaked = await f.check();
  assert.deepEqual(rebaked.violations.map(row => [row.path, row.code]), [[rebakedVoice, 'marketing-media']]);
  // Committed and restored again before the push: the range still sees the bytes that passed through.
  f.git(['commit', '-q', '-m', 're-bake the voice']);
  f.git(['checkout', renamed, '--', rebakedVoice]);
  f.git(['commit', '-q', '-m', 'restore the voice']);
  assert.equal(f.git(['diff', '--name-only', renamed, 'HEAD']), '');
  const range = await f.check({ base: renamed, head: 'HEAD' });
  assert.deepEqual(range.violations.map(row => [row.path, row.code]), [[rebakedVoice, 'marketing-media']]);
});

test('episode media: an exact path and SHA-256 exception admits one approved original only', async t => {
  const name = 'docs/마케팅/PULSE_가_20261203/승인/원본.png', bytes = Buffer.from('approved episode original');
  const sha256 = crypto.createHash('sha256').update(bytes).digest('hex');
  const f = fixture(t, { exceptions: [{ path: name, sha256, reason: 'Approved irreplaceable episode original' }] });
  f.write(name, bytes);
  f.git(['add', '--', name]);
  const accepted = await f.check();
  assert.equal(accepted.ok, true);
  assert.equal(accepted.exemptBlobs, 1);
  f.write(name, 'different bytes');
  f.git(['add', '--', name]);
  assert.deepEqual((await f.check()).violations.map(row => row.code), ['marketing-media']);
});

test('episode media rule: strict when present, absent in policies written before 2026-12-03', () => {
  const withRule = changes => ({ ...structuredClone(POLICY), marketingMedia: { ...structuredClone(POLICY.marketingMedia), ...changes } });
  assert.doesNotThrow(() => validatePolicy(withRule({})));
  const { marketingMedia, ...older } = structuredClone(POLICY);
  assert.ok(marketingMedia);
  assert.equal(generatedKind('docs/마케팅/LAB_가/a.png', validatePolicy(older)), null);
  for (const bad of [
    { allowedPathPrefixes: ['docs/마케팅/LAB_가/'] },          // a whole episode
    { allowedPathPrefixes: ['docs/마케팅/'] },
    { allowedPathPrefixes: ['docs/홍보물/LAB_가/img/'] },       // outside the directory
    { allowedPathPrefixes: ['docs/마케팅/LAB_가/img'] },        // not a folder
    { allowedPathPrefixes: ['docs/마케팅/LAB_*/img/'] },        // a wildcard
    { folderPrefixes: ['LAB_/'] }, { folderPrefixes: ['LAB_*'] }, { folderPrefixes: [''] }, { folderPrefixes: ['LAB_', 'LAB_'] },
    { extensions: ['.PNG'] }, { extensions: ['png'] },
    { directory: 'docs/마케팅/' }, { directory: '../docs' },
    { extra: [] },
  ]) assert.throws(() => validatePolicy(withRule(bad)), /marketingMedia/, JSON.stringify(bad));
  assert.throws(() => validatePolicy({ ...structuredClone(POLICY), marketingMedia: null }), /marketingMedia/);
});

test('episode media: the text report names the archive guidance once', t => {
  const f = fixture(t);
  for (const name of ['docs/마케팅/LAB_가/a.png', 'docs/마케팅/LAB_가/b.wav']) f.write(name, name);
  f.git(['add', '--', 'docs']);
  const out = spawnSync(process.execPath, [SCRIPT, '--cached'], { cwd: f.root, env: f.env, encoding: 'utf8', windowsHide: true });
  assert.equal(out.status, 1, out.stderr);
  assert.match(out.stdout, /marketing-media: docs\/마케팅\/LAB_가\/a\.png/);
  assert.match(out.stdout, /marketing-media: docs\/마케팅\/LAB_가\/b\.wav/);
  assert.equal(out.stdout.split('예약사본.js 넘기기').length - 1, 1);
});
