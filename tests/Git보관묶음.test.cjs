'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { 큰견줌 } = require('./lib/큰견줌.cjs');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), crypto = require('node:crypto');
const { execFileSync, spawnSync } = require('node:child_process');
const { Readable } = require('node:stream');
const { createBundle, preserveRecord, BundleInspector, fileDigest, verifyDriveCoverage, selection, isolatedBundleRepository, archiveRefs,
  verifyPrerequisites } = require('../tools/Git보관묶음.cjs');
const { reconcileEncryptedArchives, onlyArchiveTransferPending, deferNewSinceApply, PREFIX } = require('../tools/GitHub백업.cjs');
const cryptoPath = process.env.SYNK_QA_CRYPTO_MODULE || path.join(os.homedir(), 'Documents/SYNK_원본창고/암호.js');
const crypt = fs.existsSync(cryptoPath) ? require(cryptoPath) : null;

test('local-only history restores from a standalone encrypted bundle and needs exact Drive evidence', async t => {
  const f = fixture(t), calls = [];
  const git = (args, input) => { calls.push(args); return f.git(args, f.source, input); };
  const record = require('../tools/GitHub백업.cjs').inspectRepository(f.source, { git });
  const beforeRefs = f.git(['show-ref']).toString(), beforeIndex = fs.readFileSync(path.join(f.source, '.git', 'index'));
  const pub = path.join(f.root, 'fixture-public.pem'); fs.writeFileSync(pub, 'synthetic encryption fixture');
  // Built-in encryption keeps this routing/restore regression runnable in hosted CI.
  // Production still injects the existing archive encryption module and public key.
  const key = crypto.randomBytes(32);
  const { pipeline } = require('node:stream/promises');
  const encryptStream = async (_pub, input, destination) => {
    const sha = crypto.createHash('sha256'); let bytes = 0;
    input.on('data', chunk => { bytes += chunk.length; sha.update(chunk); });
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    fs.writeFileSync(destination, iv, { flag: 'wx' });
    await pipeline(input, cipher, fs.createWriteStream(destination, { flags: 'a' }));
    fs.appendFileSync(destination, cipher.getAuthTag());
    return { bytes, sha256: sha.digest('hex') };
  };
  const receipt = await preserveRecord(record, f.root, { PUB: () => pub, encryptStream }, () => {}, { git });
  assert.equal(receipt.originVisibility, 'local-only'); assert.equal(receipt.selfContained, true);
  assert.deepEqual(receipt.prerequisites, []); assert.deepEqual(receipt.requiredCommits, []);
  assert.equal(receipt.remoteWrites, false);
  assert.equal((await verifyDriveCoverage(receipt, f.root)).code, 'GIT_ARCHIVE_AWAITING_DRIVE');
  const decrypt = file => {
    const body = fs.readFileSync(file), decipher = crypto.createDecipheriv('aes-256-gcm', key, body.subarray(0, 12));
    decipher.setAuthTag(body.subarray(-16));
    return Buffer.concat([decipher.update(body.subarray(12, -16)), decipher.final()]);
  };
  const plain = decrypt(receipt.filePath);
  const restored = path.join(f.root, 'fixture.bundle'), empty = path.join(f.root, 'empty');
  fs.writeFileSync(restored, plain); f.git(['init', '--bare', empty], f.root);
  f.git(['bundle', 'verify', restored], empty);
  for (const head of receipt.heads) f.git(['fetch', restored, head.ref + ':' + head.ref], empty);
  큰견줌(f.git(['show', 'refs/heads/archive-source:history.bin'], empty), fs.readFileSync(path.join(f.source, 'history.bin')));
  const state = path.join(f.root, 'github-backup-status.json'), report = { repositories: [record] };
  await reconcileEncryptedArchives(report, state, false);
  assert.equal(record.status, 'attention');
  const verifiedFiles = [];
  for (const relative of [receipt.relativePath, receipt.manifestRelativePath]) {
    const digest = await fileDigest(path.join(f.root, 'Git-보관', relative));
    verifiedFiles.push({ path: relative, id: 'synthetic-' + verifiedFiles.length, ...digest, ownedByMe: true,
      trashed: false, remoteMd5: digest.md5, remoteSha256: digest.sha256 });
  }
  const verification = path.join(f.root, '상태', 'Git-보관', 'verify-status.json'); fs.mkdirSync(path.dirname(verification), { recursive: true });
  fs.writeFileSync(verification, JSON.stringify({ status: 'success', group: 'Git-보관', account: '77yuhbs@gmail.com',
    checkedAt: new Date().toISOString(), missing_or_bad: 0, historicalBad: 0, verifiedFiles }));
  await reconcileEncryptedArchives(report, state, false);
  assert.equal(record.status, 'success'); assert.ok(record.refs.every(row => row.status === 'encrypted-drive-verified'));
  assert.equal(calls.some(args => ['push', 'ls-remote'].includes(args[0]) || args.includes('get-url')), false);
  assert.equal(f.git(['show-ref']).toString(), beforeRefs); assert.deepEqual(fs.readFileSync(path.join(f.source, '.git', 'index')), beforeIndex);
  fs.writeFileSync(path.join(f.source, 'later.md'), '# next local-only commit\n');
  f.git(['add', 'later.md']); f.git(['commit', '-m', 'later local-only history']);
  const later = require('../tools/GitHub백업.cjs').inspectRepository(f.source, { git });
  const incremental = await preserveRecord(later, f.root, { PUB: () => pub, encryptStream }, () => {}, { git });
  assert.deepEqual(incremental.chain, [receipt.manifestRelativePath]);
  assert.ok(incremental.prerequisites.every(row => row.bundle === receipt.manifestRelativePath));
  assert.equal(incremental.restore.instruction.includes('Clone the public GitHub'), false);
  fs.writeFileSync(restored, decrypt(incremental.filePath)); f.git(['bundle', 'verify', restored], empty);
  f.git(['fetch', restored, 'refs/heads/archive-source:refs/heads/archive-source'], empty);
  assert.equal(f.git(['show', 'refs/heads/archive-source:later.md'], empty).toString(), '# next local-only commit\n');
  assert.deepEqual(fs.readdirSync(path.join(f.root, '.git-bundle-staging')), [], 'temporary header and pinned refs are removed after incremental verification');
  assert.equal(calls.some(args => ['push', 'ls-remote'].includes(args[0])), false);
  f.git(['remote', 'add', 'origin', f.restore]);
  await assert.rejects(preserveRecord(record, f.root, { PUB: () => pub, encryptStream }, () => {}, { git }), /BUNDLE_ORIGIN_MISMATCH/);
});

// Git for Windows' cmd launcher starts another process for every fixture command.
// Use the same installation's executable for the local synthetic repositories.
let fixtureExecutable;
function fixtureGit() {
  if (process.platform !== 'win32' || process.env.GIT_EXEC_PATH) return 'git';
  const found = spawnSync('where.exe', ['git.exe'], {encoding: 'utf8', windowsHide: true});
  if (found.status !== 0) return 'git';
  const bin = path.dirname(found.stdout.trim().split(/\r?\n/)[0]);
  const direct = path.resolve(bin, '../mingw64/bin/git.exe');
  return path.basename(bin).toLowerCase() === 'cmd' && fs.existsSync(direct) ? direct : 'git';
}
// Write a real tree and commit in one Git call, including arbitrary binary content.
function importFile(git, repo, branch, parent, name, bytes) {
  const prefix = [
    'commit refs/heads/' + branch, 'mark :1', 'committer Synthetic restore <test@example.invalid> 1700000000 +0000',
    'data ' + Buffer.byteLength(name), name, ...(parent ? ['from ' + parent] : []), 'M 100644 inline ' + name, 'data ' + bytes.length, ''
  ].join('\n');
  const input = Buffer.concat([Buffer.from(prefix), bytes, Buffer.from('\n\nget-mark :1\ndone\n')]);
  return git(['fast-import', '--quiet'], repo, input).toString().trim();
}
function fixture(t, { baseOnly = false, publicOrigin = false } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'git-bundle-test-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const source = path.join(root, 'source'), restore = path.join(root, 'restore');
  const executable = fixtureExecutable ??= fixtureGit();
  function git(args, cwd = source, input) { return execFileSync(executable, args, { cwd, input, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] }); }
  if (publicOrigin) {
    // Start the remote with only published objects. Later local imports cannot be fetched from it.
    const remote = path.join(root, 'public.git');
    git(['init', '--bare', '-b', 'main', remote], root);
    const base = importFile(git, remote, 'main', null, 'README.md', Buffer.from('# remote base\n'));
    git(['clone', remote, source], root);
    const head = importFile(git, source, 'archive-source', base, 'history.bin', crypto.randomBytes(200000));
    git(['switch', 'archive-source']);
    return { root, source, git, base, head, remote };
  }
  git(['init', '-b', 'main', source], root);
  git(['config', 'user.name', 'Synthetic restore']); git(['config', 'user.email', 'test@example.invalid']);
  fs.writeFileSync(path.join(source, 'README.md'), '# remote base\n');
  git(['add', '.']); git(['commit', '-m', 'base']);
  const base = git(['rev-parse', 'HEAD']).toString().trim();
  if (baseOnly) return { root, source, git, base };
  git(['clone', source, restore], root);
  git(['switch', '-c', 'archive-source']);
  fs.writeFileSync(path.join(source, 'history.bin'), crypto.randomBytes(200000));
  git(['add', '.']); git(['commit', '-m', 'history']);
  const head = git(['rev-parse', 'HEAD']).toString().trim();
  return { root, source, restore, git, base, head };
}
test('bundle verification keeps headers short and absolute and removes them on callback rejection', async t => {
  const f = fixture(t), longDir = path.join(f.root, 'nested-' + 'x'.repeat(120));
  fs.mkdirSync(longDir);
  const longStaging = path.join(longDir, 'synthetic-' + 'x'.repeat(100) + '.enc');
  assert.ok(longStaging.length > 260);
  const headerPrefix = `synk-git-header-${process.pid}-`;
  const headers = () => fs.readdirSync(os.tmpdir()).filter(name => name.startsWith(headerPrefix)).sort();
  const before = headers();
  const heads = [{ ref: 'refs/heads/archive-source', sha: f.head }];
  for (const staging of [longStaging, path.relative(process.cwd(), path.join(f.root, 'relative.enc'))]) {
    let verified = false;
    await assert.rejects(createBundle({ repo: f.source, heads, exclusions: [f.base], staging,
      pubPem: 'synthetic fixture', encryptStream: async (_pub, input) => {
        let bytes = 0; const sha = crypto.createHash('sha256');
        for await (const chunk of input) { bytes += chunk.length; sha.update(chunk); }
        return { bytes, sha256: sha.digest('hex') };
      }, onHeader(inspector) {
        assert.deepEqual(inspector.prerequisites, [f.base]); verified = true;
        throw new Error('SYNTHETIC_HEADER_CALLBACK_REJECTED');
      } }), /SYNTHETIC_HEADER_CALLBACK_REJECTED/);
    assert.equal(verified, true);
    assert.deepEqual(headers(), before);
  }
});
test('stdout bundle is encrypted, header and pack validated, and fixture history restores exactly', { skip: !crypt && 'local archive encryption module unavailable' }, async t => {
  const f = fixture(t), keys = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const pubPem = keys.publicKey.export({ type: 'spki', format: 'pem' });
  const encrypted = path.join(f.root, 'only-encrypted.enc');
  const heads = [{ ref: 'refs/heads/archive-source', sha: f.head }];
  let headerCalled = false;
  const receipt = await createBundle({ repo: f.source, heads, exclusions: [f.base], pubPem,
    encryptStream: crypt.encryptStream, staging: encrypted, onHeader(inspector) {
      assert.deepEqual(inspector.prerequisites, [f.base]); headerCalled = true;
    } });
  assert.equal(headerCalled, true); assert.equal(receipt.headerVerified, true);
  assert.deepEqual(receipt.heads, heads); assert.ok(receipt.pack.objects > 0);
  assert.equal(fs.existsSync(path.join(f.root, 'history.bundle')), false);
  // Only synthetic test data is decrypted. Production never requests or unlocks the private key.
  const bundle = path.join(f.root, 'synthetic-restored.bundle');
  const decrypted = await crypt.decryptFile(keys.privateKey, encrypted, bundle);
  assert.equal(decrypted.sha256, receipt.plaintext.sha256);
  assert.equal((await fileDigest(bundle)).bytes, receipt.plaintext.bytes);
  f.git(['bundle', 'verify', bundle], f.restore);
  f.git(['fetch', bundle, 'refs/heads/archive-source:refs/heads/recovered'], f.restore);
  assert.equal(f.git(['rev-parse', 'recovered'], f.restore).toString().trim(), f.head);
  assert.deepEqual(f.git(['show', 'recovered:history.bin'], f.restore), fs.readFileSync(path.join(f.source, 'history.bin')));
  assert.equal(f.git(['rev-parse', 'main'], f.restore).toString().trim(), f.base);
});
test('bundle inspection rejects a changed head and a damaged pack checksum', async t => {
  const f = fixture(t), heads = [{ ref: 'refs/heads/archive-source', sha: f.head }];
  const body = f.git(['bundle', 'create', '--version=2', '-', 'refs/heads/archive-source', '^' + f.base]);
  async function inspect(data, expected) {
    const inspector = new BundleInspector(expected); Readable.from([data]).pipe(inspector);
    for await (const chunk of inspector) void chunk;
  }
  await assert.rejects(inspect(body, [{ ...heads[0], sha: f.base }]), /BUNDLE_SOURCE_REF_MOVED/);
  const damaged = Buffer.from(body); damaged[damaged.length - 1] ^= 1;
  await assert.rejects(inspect(damaged, heads), /BUNDLE_PACK_CHECKSUM_FAILED/);
});
test('fallback requires recent remote evidence for both exact archive and manifest bytes', async t => {
  const vault = fs.mkdtempSync(path.join(os.tmpdir(), 'git-archive-coverage-'));
  t.after(() => fs.rmSync(vault, { recursive: true, force: true }));
  const now = Date.now(), paths = ['fixture/history.bundle.enc', 'fixture/history.manifest.json'];
  const receipt = { relativePath: paths[0], manifestRelativePath: paths[1], finishedAt: new Date(now - 10000).toISOString() };
  const rows = [];
  for (const relative of paths) {
    const file = path.join(vault, 'Git-보관', relative); fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, 'synthetic content ' + relative);
    const digest = await fileDigest(file);
    rows.push({ path: relative, id: 'synthetic-' + rows.length, ...digest, ownedByMe: true,
      trashed: false, remoteMd5: digest.md5, remoteSha256: digest.sha256 });
  }
  const evidence = { group: 'Git-보관', status: 'success', account: '77yuhbs@gmail.com', checkedAt: new Date(now).toISOString(),
    missing_or_bad: 0, historicalBad: 0, verifiedFiles: rows };
  assert.equal((await verifyDriveCoverage(receipt, vault, { now, verification: evidence })).ok, true);
  assert.equal((await verifyDriveCoverage(receipt, vault, { now, verification: {} })).code, 'GIT_ARCHIVE_AWAITING_DRIVE');
  assert.equal((await verifyDriveCoverage(receipt, vault, { now, verification: { ...evidence,
    account: 'other@example.invalid' } })).code, 'GIT_ARCHIVE_DRIVE_EVIDENCE_INVALID');
  assert.equal((await verifyDriveCoverage(receipt, vault, { now, verification: { ...evidence,
    status: 'failed' } })).code, 'GIT_ARCHIVE_DRIVE_VERIFICATION_FAILED');
  assert.equal((await verifyDriveCoverage(receipt, vault, { now, verification: { ...evidence,
    missing_or_bad: 1 } })).code, 'GIT_ARCHIVE_DRIVE_FILE_MISMATCH');
  for (const change of [{ checkedAt: new Date(now - 37 * 3600000).toISOString() }, { account: 'other@example.invalid' },
    { verifiedFiles: [rows[0]] }, { verifiedFiles: [{ ...rows[0], trashed: true }, rows[1]] },
    { verifiedFiles: [{ ...rows[0], remoteMd5: '0'.repeat(32) }, rows[1]] }, { status: 'failed' }])
    assert.equal((await verifyDriveCoverage(receipt, vault, { now, verification: { ...evidence, ...change } })).ok, false);
  fs.appendFileSync(path.join(vault, 'Git-보관', paths[1]), 'changed after verification');
  assert.equal((await verifyDriveCoverage(receipt, vault, { now, verification: evidence })).ok, false);
});
test('detached commits bundle from isolated refs without changing any original ref, HEAD, index, or files', { skip: !crypt && 'local archive encryption module unavailable' }, async t => {
  const f = fixture(t), keys = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  f.git(['switch', '--detach', f.head]); f.git(['branch', '-D', 'archive-source']);
  const beforeRefs = f.git(['show-ref']).toString(), beforeHead = f.git(['rev-parse', 'HEAD']).toString();
  const beforeIndex = fs.readFileSync(path.join(f.source, '.git', 'index'));
  const beforeFile = fs.readFileSync(path.join(f.source, 'history.bin'));
  const record = { name: 'fixture', repository: 'unmet23-lab/fixture', refs: [{ sha: f.head,
    status: 'blocked-by-content-policy', sourceRefs: ['refs/detached-current-head', 'refs/detached-worktree/' + f.head] }] };
  const selected = selection(record, f.root);
  assert.equal(selected.heads.length, 1); assert.equal(selected.sourceMappings.length, 2);
  const isolated = isolatedBundleRepository(f.source, selected.heads, path.join(f.root, 'staging'));
  const enc = path.join(f.root, 'detached.enc'), restored = path.join(f.root, 'detached.bundle');
  try {
    const receipt = await createBundle({ repo: isolated.path, heads: selected.heads, exclusions: [f.base],
      pubPem: keys.publicKey.export({ type: 'spki', format: 'pem' }), encryptStream: crypt.encryptStream, staging: enc });
    await crypt.decryptFile(keys.privateKey, enc, restored);
    f.git(['bundle', 'verify', restored], f.restore);
    f.git(['fetch', restored, selected.heads[0].ref + ':refs/heads/recovered-detached'], f.restore);
    assert.equal(f.git(['rev-parse', 'recovered-detached'], f.restore).toString().trim(), f.head);
    assert.equal(receipt.heads[0].sha, f.head);
  } finally { isolated.cleanup(); }
  assert.equal(fs.existsSync(isolated.path), false);
  assert.equal(f.git(['show-ref']).toString(), beforeRefs);
  assert.equal(f.git(['rev-parse', 'HEAD']).toString(), beforeHead);
  assert.deepEqual(fs.readFileSync(path.join(f.source, '.git', 'index')), beforeIndex);
  assert.deepEqual(fs.readFileSync(path.join(f.source, 'history.bin')), beforeFile);
});
test('public unpublished heads, stash, and detached history archive only what the public origin lacks, without a remote write (10-19)',
  { skip: !crypt && 'local archive encryption module unavailable' }, async t => {
  const f = fixture(t, { publicOrigin: true }), remote = f.remote, empty = path.join(f.root, 'empty.git');
  f.git(['update-ref', 'refs/stash', f.head]); f.git(['switch', '--detach', f.head]);
  const beforeRemote = f.git(['show-ref'], remote).toString(), beforeLocal = f.git(['show-ref']).toString();
  const beforeIndex = fs.readFileSync(path.join(f.source, '.git', 'index'));
  const keys = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }), pub = path.join(f.root, 'public.pem');
  fs.writeFileSync(pub, keys.publicKey.export({ type: 'spki', format: 'pem' }));
  const calls = [], record = { name: 'public-fixture', path: f.source, repository: 'unmet23-lab/public-fixture', private: false,
    refs: [{ sha: f.head, status: 'public-origin-unpublished', sourceRefs: ['refs/heads/archive-source', 'refs/stash', 'refs/detached-current-head'] }] };
  const dependencies = { github: { private: false, full_name: record.repository }, git(args, input) {
    calls.push(args);
    if (args[0] === 'remote' && args[1] === 'get-url') return Buffer.from('git@github.com:unmet23-lab/public-fixture.git\n');
    return f.git(args, f.source, input);
  } };
  const cryptoTool = { PUB: () => pub, encryptStream: crypt.encryptStream };
  const receipt = await preserveRecord(record, f.root, cryptoTool, () => {}, dependencies);
  assert.equal(receipt.selfContained, false); assert.equal(receipt.remoteWrites, false);
  // 공개 원격에 이미 있는 base는 묶지 않고, 그 커밋에 닿는 공개 가지만 적는다(10-19).
  assert.deepEqual(receipt.requiredCommits, [f.base]);
  assert.deepEqual(receipt.prerequisites.map(({ sha, ref, public: shown }) => ({ sha, ref, shown })),
    [{ sha: f.base, ref: 'refs/heads/main', shown: true }]);
  assert.equal(receipt.heads.length, 3); assert.equal(calls.some(args => args[0] === 'push'), false);
  assert.equal((await verifyDriveCoverage(receipt, f.root)).code, 'GIT_ARCHIVE_AWAITING_DRIVE');
  const again = await preserveRecord(record, f.root, cryptoTool, () => {}, dependencies);
  assert.equal(again.reused, true); assert.equal(again.encrypted.sha256, receipt.encrypted.sha256);
  const report = { repositories: [record] }, state = path.join(f.root, 'github-backup-status.json');
  await reconcileEncryptedArchives(report, state, false);
  assert.equal(record.status, 'attention'); assert.equal(record.refs[0].fallback.code, 'GIT_ARCHIVE_AWAITING_DRIVE');
  assert.equal(onlyArchiveTransferPending({ ...report, archiveTransfer: { status: 'running', active: true, enabled: true },
    issues: [{ code: record.refs[0].fallback.code }] }), true);
  const verification = path.join(f.root, '상태', 'Git-보관', 'verify-status.json'), verifiedFiles = [];
  for (const relative of [receipt.relativePath, receipt.manifestRelativePath]) {
    const digest = await fileDigest(path.join(f.root, 'Git-보관', relative));
    verifiedFiles.push({ path: relative, id: 'synthetic-' + verifiedFiles.length, ...digest,
      ownedByMe: true, trashed: false, remoteMd5: digest.md5, remoteSha256: digest.sha256 });
  }
  fs.mkdirSync(path.dirname(verification), { recursive: true });
  fs.writeFileSync(verification, JSON.stringify({ status: 'success', group: 'Git-보관', account: '77yuhbs@gmail.com',
    checkedAt: new Date().toISOString(), missing_or_bad: 0, historicalBad: 0, verifiedFiles }));
  await reconcileEncryptedArchives(report, state, false);
  assert.equal(record.status, 'success'); assert.equal(record.refs[0].status, 'encrypted-drive-verified');
  const restored = path.join(f.root, 'public-restored.bundle'), publicClone = path.join(f.root, 'public-clone.git');
  await crypt.decryptFile(keys.privateKey, receipt.filePath, restored);
  f.git(['init', '--bare', empty], f.root);
  assert.throws(() => f.git(['bundle', 'verify', restored], empty), 'an empty repository lacks the public prerequisite');
  f.git(['clone', '--bare', remote, publicClone], f.root); f.git(['bundle', 'verify', restored], publicClone);
  const targets = receipt.heads.map((_, i) => 'refs/heads/recovered-' + i);
  f.git(['fetch', restored, ...receipt.heads.map((head, i) => head.ref + ':' + targets[i])], publicClone);
  assert.deepEqual(f.git(['rev-parse', ...targets], publicClone).toString().trim().split(/\s+/), targets.map(() => f.head));
  // All three recovered refs name the same immutable commit, so inspect that commit's blob once.
  assert.deepEqual(f.git(['show', targets[0] + ':history.bin'], publicClone), fs.readFileSync(path.join(f.source, 'history.bin')));
  assert.equal(f.git(['show-ref'], remote).toString(), beforeRemote);
  assert.equal(f.git(['show-ref']).toString(), beforeLocal);
  assert.deepEqual(fs.readFileSync(path.join(f.source, '.git', 'index')), beforeIndex);
  assert.equal(archiveRefs({ private: false, refs: [] }).length, 0);
});

test('a new branch name on a bundled commit stays covered by the last verified bundle; a newer commit waits for the next apply',
  { skip: !crypt && 'local archive encryption module unavailable' }, async t => {
  const f = fixture(t), keys = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }), pub = path.join(f.root, 'public.pem');
  fs.writeFileSync(pub, keys.publicKey.export({ type: 'spki', format: 'pem' }));
  const remote = path.join(f.root, 'public.git');
  f.git(['init', '--bare', remote], f.root); f.git(['remote', 'add', 'origin', remote]); f.git(['push', 'origin', 'main']);
  const record = { name: 'public-fixture', path: f.source, repository: 'unmet23-lab/public-fixture', private: false,
    refs: [{ sha: f.head, status: 'public-origin-unpublished', sourceRefs: ['refs/heads/archive-source'] }] };
  const dependencies = { github: { private: false, full_name: record.repository }, git(args, input) {
    if (args[0] === 'remote' && args[1] === 'get-url') return Buffer.from('git@github.com:unmet23-lab/public-fixture.git\n');
    return f.git(args, f.source, input);
  } };
  const receipt = await preserveRecord(record, f.root, { PUB: () => pub, encryptStream: crypt.encryptStream }, () => {}, dependencies);
  fs.writeFileSync(path.join(f.root, 'git-bundle-status.json'), JSON.stringify({ status: 'awaiting-drive-verification', bundles: [receipt] }));
  const verifiedFiles = [];
  for (const relative of [receipt.relativePath, receipt.manifestRelativePath]) {
    const digest = await fileDigest(path.join(f.root, 'Git-보관', relative));
    verifiedFiles.push({ path: relative, id: 'synthetic-' + verifiedFiles.length, ...digest, ownedByMe: true, trashed: false,
      remoteMd5: digest.md5, remoteSha256: digest.sha256 });
  }
  const verification = path.join(f.root, '상태', 'Git-보관', 'verify-status.json');
  fs.mkdirSync(path.dirname(verification), { recursive: true });
  fs.writeFileSync(verification, JSON.stringify({ status: 'success', group: 'Git-보관', account: '77yuhbs@gmail.com',
    checkedAt: new Date().toISOString(), missing_or_bad: 0, historicalBad: 0, verifiedFiles }));
  f.git(['branch', 'renamed-copy', f.head]); f.git(['switch', '-c', 'later-work']);
  fs.writeFileSync(path.join(f.source, 'later.md'), '# later\n'); f.git(['add', 'later.md']); f.git(['commit', '-m', 'later']);
  const later = f.git(['rev-parse', 'HEAD']).toString().trim();
  const current = { ...record, refs: [
    { sha: f.head, status: 'public-origin-unpublished', sourceRefs: ['refs/heads/archive-source', 'refs/heads/renamed-copy'] },
    { sha: later, status: 'public-origin-unpublished', sourceRefs: ['refs/heads/later-work'] }] };
  const report = { repositories: [current] }, state = path.join(f.root, 'github-backup-status.json');
  await reconcileEncryptedArchives(report, state, false);
  assert.equal(current.refs[0].status, 'encrypted-drive-verified'); assert.equal(current.refs[0].fallback.chainBundles, 1);
  assert.equal(current.refs[1].fallback.code, 'GIT_ARCHIVE_NOT_CREATED'); assert.equal(current.status, 'attention');
  const strict = JSON.parse(JSON.stringify(report));
  deferNewSinceApply(strict, { heads: { 'public-fixture': [f.head, later] } });
  assert.equal(strict.repositories[0].status, 'attention');
  assert.equal(deferNewSinceApply(report, { heads: { 'public-fixture': [f.head] } }), 1);
  assert.equal(current.refs[1].status, 'awaiting-next-apply'); assert.equal(current.status, 'success');
  fs.appendFileSync(receipt.filePath, Buffer.from([0]));
  const damaged = { repositories: [{ ...current, refs: [{ sha: f.head, status: 'public-origin-unpublished', sourceRefs: ['refs/heads/renamed-copy'] }] }] };
  await reconcileEncryptedArchives(damaged, state, false);
  assert.equal(damaged.repositories[0].refs[0].status, 'public-origin-unpublished');
});

test('a failing git call leaves a fixed code naming the command and never its output (10-19)', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'git-bundle-code-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const sha = 'a'.repeat(40), receipt = { requiredCommits: [sha], prerequisites: [{ sha, ref: PREFIX + sha }] };
  const waits = []; t.mock.method(Atomics, 'wait', (_cell, _index, _value, ms) => { waits.push(ms); return 'timed-out'; });
  // 저장소가 아닌 폴더에서 ls-remote가 실패한다. 오류 원문(경로·주소)은 메시지에 남지 않는다.
  assert.throws(() => verifyPrerequisites({ path: dir, private: true }, receipt), error => error.message === 'GIT_LS_REMOTE_FAILED');
  assert.deepEqual(waits.slice(0, 3), [5000, 20000, 60000]);
  assert.ok(waits.reduce((sum, ms) => sum + ms, 0) <= 180000, '다시 묻는 시간은 모두 합쳐 3분까지다');
});

// 예약 회차를 통째로 돌려 보는 자리. 공개 저장소에 올리지 않은 커밋 스물다섯 개를 이미 Drive 검증까지 마친 묶음으로 보존한 PC다.
// 진짜 GitHub도 git도 부르지 않는다. world로 이 PC의 가지와 gh의 답을 바꾼다.
function scheduledRounds(t) {
  const child = require('node:child_process'), files = ['../tools/GitHub백업.cjs', '../tools/Git보관묶음.cjs'].map(name => require.resolve(name));
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'archive-retry-')), forget = () => { for (const file of files) delete require.cache[file]; };
  t.after(() => { forget(); fs.rmSync(root, { recursive: true, force: true }); });
  const base = 'a'.repeat(40), name = 'c'.repeat(64), works = Object.fromEntries(Array.from({ length: 25 }, (_, i) => ['work' + i, String(i).padStart(40, 'b')])), at = ms => new Date(Date.now() - ms).toISOString();
  const digest = data => ({ bytes: data.length, ...Object.fromEntries(['sha256', 'md5'].map(kind => [kind, crypto.createHash(kind).update(data).digest('hex')])) });
  const vault = path.join(root, 'vault'), state = path.join(vault, 'github-backup-status.json'), proof = path.join(vault, '상태', 'Git-보관');
  for (const dir of [path.join(root, 'repos', 'x', '.git'), path.join(vault, 'Git-보관', 'x'), proof]) fs.mkdirSync(dir, { recursive: true });
  const body = Buffer.from('synthetic encrypted bundle'), receipt = Buffer.from(JSON.stringify({ schemaVersion: 1, repository: 'unmet23-lab/x', selectionHash: name,
    finishedAt: at(3600000), relativePath: `x/${name}.bundle.enc`, manifestRelativePath: `x/${name}.manifest.json`, encrypted: digest(body),
    heads: Object.entries(works).map(([branch, sha]) => ({ sha, ref: 'refs/heads/' + branch })), requiredCommits: [base], prerequisites: [{ sha: base, ref: 'refs/heads/main', public: true }] }));
  const kept = [[`x/${name}.bundle.enc`, body], [`x/${name}.manifest.json`, receipt]];
  for (const [file, data] of kept) fs.writeFileSync(path.join(vault, 'Git-보관', file), data);
  const verified = (ago = 0) => fs.writeFileSync(path.join(proof, 'verify-status.json'), JSON.stringify({ status: 'success', group: 'Git-보관', account: '77yuhbs@gmail.com',
    checkedAt: at(ago), missing_or_bad: 0, historicalBad: 0,
    verifiedFiles: kept.map(([file, data]) => ({ path: file, id: 'synthetic', ownedByMe: true, trashed: false, ...digest(data), remoteMd5: digest(data).md5 })) }));
  fs.writeFileSync(path.join(vault, '암호.js'), 'module.exports = {};\n'); verified();
  const world = { calls: 0, broken: () => false, local: { main: base, ...works }, verified,
    gh: JSON.stringify({ private: false, default_branch: 'main', full_name: 'unmet23-lab/x' }) };
  let ahead = 0;
  const now = Date.now.bind(Date); t.mock.method(Date, 'now', () => now() + ahead);
  t.mock.method(console, 'log', () => {});
  // 다시 묻느라 기다리는 2분 사이, 앞서 시작한 Git 암호문 백업이 Drive 대조를 새로 마친다.
  t.mock.method(Atomics, 'wait', () => { ahead += 120000; verified(); return 'timed-out'; });
  t.mock.method(child, 'execFileSync', (tool, args, options = {}) => {
    const has = word => args.includes(word), lines = String(options.input || '').split('\n').filter(Boolean);
    const refs = (rows, gap) => Object.entries(rows).map(([branch, sha]) => `${sha}${gap}refs/heads/${branch}\n`).join('');
    if ((tool === 'gh' || has('ls-remote') || has('push')) && world.broken(++world.calls)) throw Object.assign(new Error('TLS handshake timeout'), { status: 1 });
    return Buffer.from(tool === 'gh' ? world.gh : tool === 'powershell.exe' ? JSON.stringify({ status: 'started', active: true, enabled: true })
      : has('get-url') ? 'https://github.com/unmet23-lab/x.git\n' : has('remote') ? 'origin\n'
      : has('ls-remote') ? refs({ main: base }, '\t') : has('for-each-ref') ? refs(world.local, ' ')
      : has('rev-parse') ? `${base}\n` : has('cat-file') ? lines.map(sha => sha + ' commit\n').join('')
      : has('rev-list') ? lines.filter(sha => !sha.startsWith('^') && !lines.includes('^' + sha)).map(sha => sha + '\n').join('') : '');
  });
  const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
  const round = async mode => {
    world.calls = 0; forget();                                                       // 예약 회차마다 새 프로세스다
    const code = await require(files[0]).main([mode, '--parent', path.join(root, 'repos'), '--state', state]);
    return [code, ...[state, ...(mode === '--apply' ? [path.join(vault, 'git-bundle-status.json')] : [])].map(file => read(file).status)];
  };
  return { world, round, receipt: () => read(state) };
}

test('한 회차의 어느 GitHub 부름이든 한 번 못 닿고 곧 닿으면 회차도 묶음도 성공이다 (2026-12-25)', async t => {
  const { world, round } = scheduledRounds(t);
  for (const [mode, total, good] of [['--check', 2, [0, 'success']], ['--apply', 3, [0, 'success', 'success']]]) {
    world.broken = () => false;
    assert.deepEqual([await round(mode), world.calls], [good, total]);
    for (let nth = 1; nth <= total; nth++) { world.broken = call => call === nth; assert.deepEqual(await round(mode), good, `${mode} 회차의 ${nth}번째 부름`); }
  }
});

test('실패한 까닭은 정기 회차와 확인마다 하나씩, 뒤이은 회차가 영수증을 새로 써도 남는다 (2026-12-26)', async t => {
  const { world, round, receipt } = scheduledRounds(t), fresh = 'd'.repeat(40), gh = world.gh, kept = () => { const { lastFailure, lastCheckFailure } = receipt(); return { lastFailure, lastCheckFailure }; };
  // 어디에도 없는 커밋(fresh)을 묶지 못한 정기 회차. Drive를 기다릴 뿐인 스물다섯 줄이 앞에 있어도 진짜 까닭이 맨 앞에 남는다.
  world.local.fresh = fresh; world.verified(7200000);
  assert.deepEqual((await round('--apply')).slice(0, 2), [1, 'attention']);
  const { at, issues } = kept().lastFailure;
  assert.ok(Date.parse(at)); assert.equal(issues.length, 20);
  assert.deepEqual([issues[0].repository, issues[0].code, issues[0].sha], ['x', 'GIT_ARCHIVE_NOT_CREATED', fresh]);
  // 몇 분 뒤 확인이 다른 까닭으로 실패한다. gh가 종료값 0으로 낸 엉뚱한 글은 영수증에 남지 않는다.
  world.gh = '<html>SAMPLE_LOG</html>';
  assert.deepEqual(await round('--check'), [1, 'attention']);
  const both = { lastFailure: { at, mode: 'apply', issues }, lastCheckFailure: { at: receipt().finishedAt, mode: 'check', issues: [{ repository: 'x', code: 'GITHUB_REPOSITORY_CHECK_FAILED' }] } };
  assert.deepEqual(kept(), both);
  delete world.local.fresh; world.gh = gh; world.verified();
  assert.deepEqual([await round('--check'), kept()], [[0, 'success'], both]);
});

test('훑고 나서 본선의 새 끝을 받거나 다른 창이 가지를 올려도, 훑을 때 본 것으로 묶고 확인해 회차가 성공한다 (2026-12-26)', async t => {
  const f = fixture(t, { publicOrigin: true }), child = require('node:child_process'), real = child.execFileSync;
  const files = ['../tools/GitHub백업.cjs', '../tools/Git보관묶음.cjs'].map(name => require.resolve(name)), forget = () => { for (const file of files) delete require.cache[file]; };
  t.after(forget);
  const vault = path.join(f.root, 'vault'), read = name => JSON.parse(fs.readFileSync(path.join(vault, name), 'utf8')); fs.mkdirSync(vault);
  fs.writeFileSync(path.join(vault, '암호.js'), `exports.PUB = () => __filename;
    exports.encryptStream = async (_pub, input, file) => { const parts = []; for await (const part of input) parts.push(part);
      const body = Buffer.concat(parts); require('node:fs').writeFileSync(file, body); return { bytes: body.length }; };`);
  // 이 PC의 work는 GitHub 본선에 이미 든 커밋이다. 그 뒤 본선이 더 나아갔는데 이 PC는 새 끝을 아직 받지 못했다. archive-source는 올린 적이 없다.
  f.git(['branch', 'old'], f.remote);
  const merged = importFile(f.git, f.remote, 'main', f.base, 'merged.md', Buffer.from('# merged\n'));
  f.git(['fetch', 'origin']); f.git(['branch', 'work', merged]);
  const newer = importFile(f.git, f.remote, 'main', merged, 'newer.md', Buffer.from('# newer\n'));
  let listed = 0, asked = 0;
  t.mock.method(console, 'log', () => {});
  t.mock.method(child, 'execFileSync', (tool, args, options) => {
    if (tool === 'powershell.exe') return Buffer.from(JSON.stringify({ status: 'started', active: true, enabled: true }));
    if (tool === 'gh') {
      if (++asked === 2) { f.git(['fetch', 'origin']); f.git(['push', 'origin', 'archive-source']); } // 훑기가 끝나고 묶기가 시작될 때
      return Buffer.from(JSON.stringify({ private: false, default_branch: 'main', full_name: 'unmet23-lab/source' }));
    }
    const url = 'https://github.com/unmet23-lab/source.git';
    if (args.includes('get-url')) return Buffer.from(url + '\n');
    if (args.includes('ls-remote')) listed++;
    return real(tool, args.map(word => word === url ? 'origin' : word), options);
  });
  const round = async mode => { listed = 0; forget();
    const code = await require(files[0]).main([mode, '--parent', f.root, '--state', path.join(vault, 'github-backup-status.json')]);
    return [code, read('github-backup-status.json').status, listed]; };
  assert.deepEqual(await round('--apply'), [0, 'pending', 1]);
  const [bundle, ...others] = read('git-bundle-status.json').bundles;
  assert.deepEqual([bundle.heads, others], [[{ ref: 'refs/heads/archive-source', sha: f.head }, { ref: 'refs/heads/work', sha: merged }], []]);
  // 뒤이은 확인이 돌 때 본선이 또 나아가 있어도 같다.
  await driveVerified(vault, [bundle]);
  importFile(f.git, f.remote, 'main', newer, 'newest.md', Buffer.from('# newest\n'));
  assert.deepEqual(await round('--check'), [0, 'success', 1]);
  assert.deepEqual(read('github-backup-status.json').repositories[0].refs.map(row => [row.sha, row.status]), [[merged, 'encrypted-drive-verified']]);
});

test('비공개 저장소에 선행 커밋을 고정하는 올리기는 끊겨도 다시 하지 않는다 (2026-12-25)', async t => {
  // 올리는 곳을 origin이라는 이름으로 부르므로, 다시 하려고 기다리는 사이 origin이 바뀌면 확인하지 않은 저장소에 비공개 커밋이 올라간다.
  const f = fixture(t, { publicOrigin: true }), child = require('node:child_process'), file = require.resolve('../tools/Git보관묶음.cjs');
  const repository = 'unmet23-lab/private-fixture', pub = path.join(f.root, 'public.pem'), real = child.execFileSync;
  fs.writeFileSync(pub, 'synthetic fixture');
  let pushes = 0;
  t.mock.method(Atomics, 'wait', () => 'timed-out');
  t.mock.method(child, 'execFileSync', (tool, args, options) => {
    if (args.includes('get-url')) return Buffer.from(`https://github.com/${repository}.git\n`);
    if (args.includes('push') && !pushes++) throw Object.assign(new Error('connection was reset'), { status: 1 });
    return real(tool, args, options);
  });
  delete require.cache[file]; t.after(() => { delete require.cache[file]; });
  const record = { name: 'private-fixture', path: f.source, repository, private: true,
    refs: [{ sha: f.head, status: 'blocked-by-content-policy', sourceRefs: ['refs/heads/archive-source'] }] };
  const encryptStream = async (_pub, input, to) => { const parts = []; for await (const part of input) parts.push(part);
    const body = Buffer.concat(parts); fs.writeFileSync(to, body); return { bytes: body.length }; };
  const vault = path.join(f.root, 'vault'), remote = { refs: [{ sha: f.base, ref: 'refs/heads/main' }], tips: [f.base] };
  const { preserveRecord, archiveCoverage } = require(file), preserve = () => preserveRecord(record, vault, { PUB: () => pub, encryptStream }, () => {},
    { github: { private: true, full_name: repository }, remote });
  await assert.rejects(preserve(), error => error.message === 'GIT_PUSH_FAILED');
  assert.equal(pushes, 1);
  // 다음에 고정한 ref는 이 회차의 확인이 보는 목록에도 든다. 빠지면 방금 만든 묶음이 기댈 곳 없는 것으로 보인다(12-26).
  await preserve();
  assert.deepEqual([pushes, (await archiveCoverage(record, vault, { remote })).rows.get(f.head).code], [2, 'GIT_ARCHIVE_AWAITING_DRIVE']);
});

test('a branch that moves after the scan still bundles the scanned commit without touching the original refs (10-19)',
  { skip: !crypt && 'local archive encryption module unavailable' }, async t => {
  const f = fixture(t), keys = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }), pub = path.join(f.root, 'public.pem');
  fs.writeFileSync(pub, keys.publicKey.export({ type: 'spki', format: 'pem' }));
  const remote = path.join(f.root, 'public.git');
  f.git(['init', '--bare', remote], f.root); f.git(['remote', 'add', 'origin', remote]); f.git(['push', 'origin', 'main']);
  const record = { name: 'public-fixture', path: f.source, repository: 'unmet23-lab/public-fixture', private: false,
    refs: [{ sha: f.head, status: 'public-origin-unpublished', sourceRefs: ['refs/heads/archive-source'] }] };
  // 훑은 뒤 묶기 전에 다른 세션이 같은 가지에 커밋한 경우(10-19 18:10·18:20 적용 실행이 이 경쟁으로 묶음을 못 만들었다).
  fs.writeFileSync(path.join(f.source, 'moved.md'), '# moved after the scan\n'); f.git(['add', 'moved.md']); f.git(['commit', '-m', 'moved']);
  const moved = f.git(['rev-parse', 'HEAD']).toString().trim(), beforeRefs = f.git(['show-ref']).toString();
  const dependencies = { github: { private: false, full_name: record.repository }, git(args, input) {
    if (args[0] === 'remote' && args[1] === 'get-url') return Buffer.from('git@github.com:unmet23-lab/public-fixture.git\n');
    return f.git(args, f.source, input);
  } };
  const receipt = await preserveRecord(record, f.root, { PUB: () => pub, encryptStream: crypt.encryptStream }, () => {}, dependencies);
  assert.deepEqual(receipt.heads, [{ ref: 'refs/heads/archive-source', sha: f.head }]);
  assert.equal(f.git(['rev-parse', 'archive-source']).toString().trim(), moved, 'the live branch keeps its newer commit');
  assert.equal(f.git(['show-ref']).toString(), beforeRefs);
  assert.deepEqual(fs.readdirSync(path.join(f.root, '.git-bundle-staging')), [], 'the pinned temporary repository is removed');
  const restored = path.join(f.root, 'moved-restored.bundle'), publicClone = path.join(f.root, 'public-clone.git');
  await crypt.decryptFile(keys.privateKey, receipt.filePath, restored);
  f.git(['clone', '--bare', remote, publicClone], f.root); f.git(['bundle', 'verify', restored], publicClone);
  f.git(['fetch', restored, 'refs/heads/archive-source:refs/heads/recovered'], publicClone);
  assert.equal(f.git(['rev-parse', 'recovered'], publicClone).toString().trim(), f.head);
});

test('a public origin with no refs yet still gets a self-contained bundle that restores into an empty repository (10-19)',
  { skip: !crypt && 'local archive encryption module unavailable' }, async t => {
  const f = fixture(t), keys = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }), pub = path.join(f.root, 'public.pem');
  fs.writeFileSync(pub, keys.publicKey.export({ type: 'spki', format: 'pem' }));
  const remote = path.join(f.root, 'public.git');
  f.git(['init', '--bare', remote], f.root); f.git(['remote', 'add', 'origin', remote]); // 아직 아무것도 올리지 않은 공개 저장소
  const record = { name: 'public-fixture', path: f.source, repository: 'unmet23-lab/public-fixture', private: false,
    refs: [{ sha: f.head, status: 'public-origin-unpublished', sourceRefs: ['refs/heads/archive-source'] }] };
  const dependencies = { github: { private: false, full_name: record.repository }, git(args, input) {
    if (args[0] === 'remote' && args[1] === 'get-url') return Buffer.from('git@github.com:unmet23-lab/public-fixture.git\n');
    return f.git(args, f.source, input);
  } };
  const receipt = await preserveRecord(record, f.root, { PUB: () => pub, encryptStream: crypt.encryptStream }, () => {}, dependencies);
  assert.equal(receipt.selfContained, true); assert.deepEqual(receipt.requiredCommits, []); assert.deepEqual(receipt.prerequisites, []);
  const restored = path.join(f.root, 'self-contained.bundle'), empty = path.join(f.root, 'empty.git');
  await crypt.decryptFile(keys.privateKey, receipt.filePath, restored);
  f.git(['init', '--bare', empty], f.root); f.git(['bundle', 'verify', restored], empty);
  f.git(['fetch', restored, 'refs/heads/archive-source:refs/heads/recovered'], empty);
  assert.equal(f.git(['rev-parse', 'recovered'], empty).toString().trim(), f.head);
});

// Drive 검증 기록(창고.py verify가 쓰는 꼴)을 주어진 묶음들로 만든다.
async function driveVerified(vault, receipts) {
  const verifiedFiles = [];
  for (const receipt of receipts) for (const relative of [receipt.relativePath, receipt.manifestRelativePath]) {
    const digest = await fileDigest(path.join(vault, 'Git-보관', relative));
    verifiedFiles.push({ path: relative, id: 'synthetic-' + verifiedFiles.length, ...digest, ownedByMe: true, trashed: false,
      remoteMd5: digest.md5, remoteSha256: digest.sha256 });
  }
  const file = path.join(vault, '상태', 'Git-보관', 'verify-status.json');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ status: 'success', group: 'Git-보관', account: '77yuhbs@gmail.com',
    checkedAt: new Date().toISOString(), missing_or_bad: 0, historicalBad: 0, verifiedFiles }));
}
test('a Drive-verified bundle becomes the base: the next bundle holds only new objects, names its chain, and restores after it (10-20)',
  { skip: !crypt && 'local archive encryption module unavailable' }, async t => {
  const f = fixture(t, { publicOrigin: true }), keys = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }), pub = path.join(f.root, 'public.pem');
  fs.writeFileSync(pub, keys.publicKey.export({ type: 'spki', format: 'pem' }));
  const remote = f.remote;
  const identity = 'unmet23-lab/public-fixture', cryptoTool = { PUB: () => pub, encryptStream: crypt.encryptStream };
  const dependencies = { github: { private: false, full_name: identity }, git(args, input) {
    if (args[0] === 'remote' && args[1] === 'get-url') return Buffer.from('git@github.com:unmet23-lab/public-fixture.git\n');
    return f.git(args, f.source, input);
  } };
  const record = refs => ({ name: 'public-fixture', path: f.source, repository: identity, private: false,
    refs: refs.map(([sha, ...sourceRefs]) => ({ sha, status: 'public-origin-unpublished', sourceRefs })) });
  const first = await preserveRecord(record([[f.head, 'refs/heads/archive-source']]), f.root, cryptoTool, () => {}, dependencies);
  assert.equal(first.chain, undefined, 'no verified base yet: the first bundle is self-sufficient over the public origin');
  // Drive 검증을 마치기 전에는 바탕이 아니다 — 같은 머리면 그 영수증을 다시 쓴다.
  assert.equal((await preserveRecord(record([[f.head, 'refs/heads/archive-source']]), f.root, cryptoTool, () => {}, dependencies)).reused, true);
  await driveVerified(f.root, [first]);
  const later = importFile(f.git, f.source, 'archive-source', f.head, 'later.md', Buffer.from('# later\n'));
  f.git(['branch', 'copy', f.head]);
  const current = record([[later, 'refs/heads/archive-source'], [f.head, 'refs/heads/copy']]);
  const second = await preserveRecord(current, f.root, cryptoTool, () => {}, dependencies);
  assert.deepEqual(second.heads, [{ ref: 'refs/heads/archive-source', sha: later }]);
  assert.deepEqual(second.coveredHeads, [{ ref: 'refs/heads/copy', sha: f.head }]);
  assert.deepEqual(second.chain, [first.manifestRelativePath]);
  assert.deepEqual(second.prerequisites.map(({ sha, bundle }) => ({ sha, bundle })), [{ sha: f.head, bundle: first.manifestRelativePath }]);
  assert.ok(second.pack.bytes * 20 < first.pack.bytes, `incremental pack ${second.pack.bytes} vs base ${first.pack.bytes}`);
  // 되살리기: 공개 저장소 → 앞 묶음 → 이 묶음. 앞 묶음 없이는 이 묶음을 받을 수 없다.
  const one = path.join(f.root, 'first.bundle'), two = path.join(f.root, 'second.bundle'), publicClone = path.join(f.root, 'chain-clone.git');
  await crypt.decryptFile(keys.privateKey, first.filePath, one); await crypt.decryptFile(keys.privateKey, second.filePath, two);
  f.git(['clone', '--bare', remote, publicClone], f.root);
  assert.throws(() => f.git(['bundle', 'verify', two], publicClone), 'the chain base is required first');
  f.git(['fetch', one, 'refs/heads/archive-source:refs/heads/base'], publicClone);
  f.git(['bundle', 'verify', two], publicClone);
  f.git(['fetch', two, 'refs/heads/archive-source:refs/heads/recovered'], publicClone);
  assert.equal(f.git(['rev-parse', 'recovered'], publicClone).toString().trim(), later);
  assert.deepEqual(f.git(['show', 'recovered:history.bin'], publicClone), fs.readFileSync(path.join(f.source, 'history.bin')));
  // 확인 실행: 앞 묶음에 든 머리(이름만 새 가지)는 보존됐고, 새 묶음의 머리는 Drive를 기다린다.
  const report = { repositories: [current] }, state = path.join(f.root, 'github-backup-status.json');
  await reconcileEncryptedArchives(report, state, false);
  assert.equal(current.refs[1].status, 'encrypted-drive-verified');
  // 앞 묶음의 검증 기록은 있지만 새 묶음보다 이르다 — 전송 작업을 기다리는 상태(onlyArchiveTransferPending이 받는 코드)다.
  assert.equal(current.refs[0].fallback.code, 'GIT_ARCHIVE_DRIVE_VERIFICATION_NOT_CURRENT');
  await driveVerified(f.root, [first, second]);
  // 앞 적용 실행이 남긴 묶음 상태(새 묶음은 검증 대기)가 검증을 마친 뒤의 확인 실행에서 성공으로 바뀐다.
  const bundleStatus = path.join(f.root, 'git-bundle-status.json');
  fs.writeFileSync(bundleStatus, JSON.stringify({ status: 'awaiting-drive-verification', bundles: [{ ...second, driveCoverage: { ok: false, code: 'GIT_ARCHIVE_AWAITING_DRIVE' } }] }));
  const after = record([[later, 'refs/heads/archive-source'], [f.head, 'refs/heads/copy']]);
  await reconcileEncryptedArchives({ repositories: [after] }, state, false);
  assert.deepEqual(after.refs.map(row => row.status), ['encrypted-drive-verified', 'encrypted-drive-verified']);
  assert.equal(after.status, 'success');
  assert.equal(JSON.parse(fs.readFileSync(bundleStatus, 'utf8')).status, 'success');
  // 새 객체가 없으면 묶음을 만들지 않는다.
  const before = fs.readdirSync(path.join(f.root, 'Git-보관', 'public-fixture')).sort();
  const none = await preserveRecord(record([[later, 'refs/heads/archive-source'], [f.head, 'refs/heads/copy']]), f.root, cryptoTool, () => {}, dependencies);
  assert.equal(none.coveredOnly, true); assert.equal(none.coveredHeads.length, 2); assert.deepEqual(none.chain, [first.manifestRelativePath, second.manifestRelativePath]);
  assert.deepEqual(fs.readdirSync(path.join(f.root, 'Git-보관', 'public-fixture')).sort(), before);
  // 그렇게 다 덮인 적용 실행의 상태(묶음 목록은 비고 covered만)는 확인 실행이 사슬 영수증의 검증을 적은 뒤에도 성공이다
  // (10-21 실제 회차는 「묶음이 없으면 대기」 조건에 걸려 awaiting-drive-verification으로 되돌아갔다).
  fs.writeFileSync(bundleStatus, JSON.stringify({ status: 'success', bundles: [], covered: [{ repository: none.repository, heads: 2, chainBundles: 2 }] }));
  await reconcileEncryptedArchives({ repositories: [record([[later, 'refs/heads/archive-source'], [f.head, 'refs/heads/copy']])] }, state, false);
  assert.equal(JSON.parse(fs.readFileSync(bundleStatus, 'utf8')).status, 'success');
  // 앞 묶음 영수증이 사라지면 그 사슬에 기대는 묶음도 보존 확인에서 빠진다.
  fs.renameSync(first.manifestPath, first.manifestPath + '.moved');
  const lost = record([[later, 'refs/heads/archive-source']]);
  await reconcileEncryptedArchives({ repositories: [lost] }, state, false);
  assert.notEqual(lost.refs[0].status, 'encrypted-drive-verified');
  assert.equal(lost.refs[0].fallback.code, 'BUNDLE_CHAIN_RECEIPT_MISSING');
});

test('a chain prerequisite row must name a bundle listed in the chain (10-20)', t => {
  const f = fixture(t), sha = f.base;
  assert.throws(() => verifyPrerequisites({ path: f.source, private: false },
    { requiredCommits: [sha], prerequisites: [{ sha, bundle: 'fixture/a.manifest.json' }], chain: [] }),
  error => error.message === 'BUNDLE_PREREQUISITE_RECEIPT_INVALID');
  verifyPrerequisites({ path: f.source, private: false },
    { requiredCommits: [sha], prerequisites: [{ sha, bundle: 'fixture/a.manifest.json' }], chain: ['fixture/a.manifest.json'] });
});

test('prerequisite rows are checked by their kind, whatever the origin visibility is now (10-19)', t => {
  const f = fixture(t), remote = path.join(f.root, 'public.git');
  f.git(['init', '--bare', remote], f.root); f.git(['remote', 'add', 'origin', remote]); f.git(['push', 'origin', 'main']);
  const reachable = { requiredCommits: [f.base], prerequisites: [{ sha: f.base, ref: 'refs/heads/main', public: true }] };
  // 공개일 때 만든 묶음은 저장소를 다시 비공개로 돌려도 같은 확인으로 통과한다.
  verifyPrerequisites({ path: f.source, private: false }, reachable);
  verifyPrerequisites({ path: f.source, private: true }, reachable);
  // 원격 어디에서도 닿지 않는 선행 커밋(로컬에만 있는 커밋)은 받을 수 없다.
  assert.throws(() => verifyPrerequisites({ path: f.source, private: false },
    { requiredCommits: [f.head], prerequisites: [{ sha: f.head, ref: 'refs/heads/main', public: true }] }),
  error => error.message === 'BUNDLE_PREREQUISITE_REMOTE_MISSING');
  // 고정 ref도 공개 표시도 없는 행은 영수증부터 틀렸다.
  assert.throws(() => verifyPrerequisites({ path: f.source, private: false },
    { requiredCommits: [f.base], prerequisites: [{ sha: f.base, ref: 'refs/heads/main' }] }),
  error => error.message === 'BUNDLE_PREREQUISITE_RECEIPT_INVALID');
  // 비공개일 때 고정한 행은 그 고정 ref가 원격에 있으면 공개가 된 뒤에도 통과한다.
  f.git(['push', 'origin', `${f.base}:${PREFIX}${f.base}`]);
  verifyPrerequisites({ path: f.source, private: false }, { requiredCommits: [f.base], prerequisites: [{ sha: f.base, ref: PREFIX + f.base }] });
});

test('public prerequisites take the first reaching remote ref (branches first, then ls-remote order) from one rev-list, however many remote refs (10-20)',
  { skip: !crypt && 'local archive encryption module unavailable' }, async t => {
  const f = fixture(t), remote = path.join(f.root, 'public.git');
  f.git(['init', '--bare', remote], f.root); f.git(['remote', 'add', 'origin', remote]); f.git(['push', 'origin', 'main']);
  // Build the same six named branches and file trees in one real Git import.
  const branches = [['feat-a', f.base, 'a.txt'], ['feat-b', f.base, 'b.txt'], ['pinned-only', f.base, 'p.txt'],
    ['x', ':1', 'x.txt'], ['y', ':2', 'y.txt'], ['z', ':3', 'z.txt']];
  const stream = [];
  for (const [index, [branch, parent, name]] of branches.entries()) {
    const mark = ':' + (index + 1), body = name + '\n';
    stream.push('commit refs/heads/' + branch, 'mark ' + mark, 'committer Synthetic <test@example.invalid> 1700000000 +0000',
      'data ' + name.length, name, 'from ' + parent, 'M 100644 inline ' + name, 'data ' + Buffer.byteLength(body), body, 'get-mark ' + mark);
  }
  const commits = f.git(['fast-import', '--quiet'], f.source, Buffer.from([...stream, 'done', ''].join('\n'))).toString().trim().split(/\s+/);
  assert.equal(commits.length, branches.length);
  // 공개 원격의 끝: 가지 둘, 가지·pull에서는 닿지 않고 고정 ref에서만 닿는 커밋 하나, base를 가리키는 pull 하나와 태그 여럿.
  const [a, b, pinned, x, y, z] = commits;
  f.git(['push', 'origin', 'feat-a', 'feat-b', `${pinned}:${PREFIX}${pinned}`, `${f.base}:refs/pull/1/head`,
    ...Array.from({ length: 30 }, (_, i) => `${f.base}:refs/tags/v${i}`)]);
  // 미게시 가지 셋이 각각 그 끝에서 갈라진다 — 선행 커밋은 a·b·pinned.
  const heads = {x, y, z};
  const keys = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }), pub = path.join(f.root, 'public.pem');
  fs.writeFileSync(pub, keys.publicKey.export({ type: 'spki', format: 'pem' }));
  const record = { name: 'reach-fixture', path: f.source, repository: 'unmet23-lab/reach-fixture', private: false,
    refs: Object.entries(heads).map(([name, sha]) => ({ sha, status: 'public-origin-unpublished', sourceRefs: ['refs/heads/' + name] })) };
  const calls = [], dependencies = { github: { private: false, full_name: record.repository }, git(args, input) {
    calls.push(args);
    if (args[0] === 'remote' && args[1] === 'get-url') return Buffer.from('git@github.com:unmet23-lab/reach-fixture.git\n');
    return f.git(args, f.source, input);
  } };
  const receipt = await preserveRecord(record, f.root, { PUB: () => pub, encryptStream: crypt.encryptStream }, () => {}, dependencies);
  // 예전 방법 그대로(차례대로 ref 하나씩 물어 처음 닿는 것)를 merge-base로 다시 구해 견준다.
  const ordered = f.git(['ls-remote', '--refs', 'origin']).toString().trim().split('\n').map(line => line.split('\t'))
    .map(([sha, ref]) => ({ sha, ref })).sort((x, y) => Number(y.ref.startsWith('refs/heads/')) - Number(x.ref.startsWith('refs/heads/')));
  const ancestor = (sha, tip) => { try { f.git(['merge-base', '--is-ancestor', sha, tip]); return true; } catch (_) { return false; } };
  const firstReachingRef = sha => {
    const visited = new Set();
    return ordered.find(row => {
      if (visited.has(row.sha)) return false;
      visited.add(row.sha);
      return row.sha === sha || ancestor(sha, row.sha);
    })?.ref;
  };
  const expected = [a, b, pinned].map(sha => [sha, firstReachingRef(sha)]);
  assert.deepEqual([...receipt.requiredCommits].sort(), [a, b, pinned].sort());
  assert.deepEqual(Object.fromEntries(receipt.prerequisites.map(row => [row.sha, row.ref])),
    Object.fromEntries(expected));
  assert.deepEqual(expected.map(([, ref]) => ref), ['refs/heads/feat-a', 'refs/heads/feat-b', PREFIX + pinned]);
  // 원격 ref 35개를 하나씩 묻지 않는다: 그래프를 읽는 rev-list --parents가 한 번이고, ref마다 부르던 rev-list --max-count=1은
  // 없다(10-20 19:30 회차는 1,702번). 증분 묶음이 덮이지 않은 머리를 고르는 rev-list 한 번은 ref 수와 상관없다.
  const revLists = calls.filter(args => args[0] === 'rev-list');
  assert.equal(revLists.filter(args => args.includes('--parents')).length, 1, JSON.stringify(revLists));
  assert.equal(revLists.filter(args => args.includes('--max-count=1')).length, 0, JSON.stringify(revLists));
  assert.equal(calls.some(args => args[0] === 'push'), false);
});

test('public prerequisite rows are checked together: every reachable row passes, one local-only commit among them fails (10-20)', t => {
  const f = fixture(t), remote = path.join(f.root, 'public.git');
  f.git(['init', '--bare', remote], f.root); f.git(['remote', 'add', 'origin', remote]); f.git(['push', 'origin', 'main']);
  f.git(['switch', '-c', 'other', f.base]); fs.writeFileSync(path.join(f.source, 'other.txt'), 'other\n');
  f.git(['add', 'other.txt']); f.git(['commit', '-m', 'other']); f.git(['push', 'origin', 'other']);
  const other = f.git(['rev-parse', 'HEAD']).toString().trim();
  const rows = shas => ({ requiredCommits: shas, prerequisites: shas.map(sha => ({ sha, ref: 'refs/heads/main', public: true })) });
  verifyPrerequisites({ path: f.source, private: false }, rows([f.base, other]));
  for (const shas of [[f.base, other, f.head], [f.head, f.base]])
    assert.throws(() => verifyPrerequisites({ path: f.source, private: false }, rows(shas)), error => error.message === 'BUNDLE_PREREQUISITE_REMOTE_MISSING');
});

test('chain prerequisites take the earliest reaching earlier bundle from one graph, however many receipts and prerequisites (10-20)',
  { skip: !crypt && 'local archive encryption module unavailable' }, async t => {
  const f = fixture(t, { baseOnly: true }), remote = path.join(f.root, 'public.git');
  f.git(['init', '--bare', remote], f.root); f.git(['remote', 'add', 'origin', remote]); f.git(['push', 'origin', 'main']);
  // 같은 트리 위에 작은 그래프를 한 번에 만든다. 앞 묶음 다섯에 넣을 ref도 이때 고정한다.
  const parents = { c1: 'base', c2a: 'base', c2b: 'c2a', p1: 'c1', p2: 'c2a', c3: 'c1', c4: 'c2a',
    c5a: 'base', c5b: 'c5a', n1: 'c1', n2: 'c2a', n3: 'c3', n4: 'c4', n5: 'c5a', n6: 'base' };
  const seedRefs = { c1: 'r1', c2b: 'r2', c3: 'r3', c4: 'r4', c5b: 'r5' };
  const marks = { base: f.base }, stream = [], names = Object.keys(parents);
  for (const [index, name] of names.entries()) {
    const mark = ':' + (index + 1);
    stream.push('commit refs/heads/' + (seedRefs[name] || name), 'mark ' + mark,
      'committer Synthetic <test@example.invalid> 1700000000 +0000', 'data ' + name.length, name,
      'from ' + marks[parents[name]], '', 'get-mark ' + mark);
    marks[name] = mark;
  }
  const oids = f.git(['fast-import', '--quiet'], f.source, Buffer.from([...stream, 'done', ''].join('\n'))).toString().trim().split(/\s+/);
  assert.equal(oids.length, names.length);
  const sha = Object.fromEntries(names.map((name, index) => [name, oids[index]]));
  const keys = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }), pub = path.join(f.root, 'public.pem');
  const pubPem = keys.publicKey.export({ type: 'spki', format: 'pem' });
  fs.writeFileSync(pub, pubPem);
  const identity = 'unmet23-lab/chain-fixture', cryptoTool = { PUB: () => pub, encryptStream: crypt.encryptStream };
  const calls = [], dependencies = { github: { private: false, full_name: identity }, git(args, input) {
    calls.push(args);
    if (args[0] === 'remote' && args[1] === 'get-url') return Buffer.from('git@github.com:unmet23-lab/chain-fixture.git\n');
    return f.git(args, f.source, input);
  } };
  const record = heads => ({ name: 'chain-fixture', path: f.source, repository: identity, private: false,
    refs: Object.entries(heads).map(([name, sha]) => ({ sha, status: 'public-origin-unpublished', sourceRefs: ['refs/heads/' + name] })) });
  const archive = async heads => {
    calls.length = 0;
    return { receipt: await preserveRecord(record(heads), f.root, cryptoTool, () => {}, dependencies), calls: [...calls] };
  };
  // 이미 존재하는 입력도 실제 암호화 묶음이다. 알려진 경계를 헤더에서 확인한다.
  // 비교할 small과 large만 preserveRecord 전체를 실행하므로 입력 다섯을 만드는 동안 같은 원격 검사를 되풀이하지 않는다.
  const made = [];
  const seedBundle = async (ref, head, parent, dependency) => {
    const selected = selection(record({ [ref]: head }), f.root);
    fs.mkdirSync(path.dirname(selected.file), { recursive: true });
    const detail = await createBundle({ repo: f.source, heads: selected.heads, exclusions: [parent], staging: selected.file,
      pubPem, encryptStream: crypt.encryptStream,
      onHeader(inspector) { assert.deepEqual(inspector.prerequisites, [parent]); } });
    const receipt = { ...detail, repository: identity, relativePath: selected.relative,
      manifestRelativePath: path.relative(path.join(f.root, 'Git-보관'), selected.manifestFile).replaceAll('\\', '/'),
      encrypted: await fileDigest(selected.file), finishedAt: new Date().toISOString(),
      chain: dependency ? [dependency.manifestRelativePath] : [],
      prerequisites: [dependency ? { sha: parent, bundle: dependency.manifestRelativePath } : { sha: parent, ref: 'refs/heads/main', public: true }] };
    fs.writeFileSync(selected.manifestFile, JSON.stringify(receipt), { flag: 'wx' });
    made.push(receipt);
    return receipt;
  };
  // 앞 묶음 둘(R1 머리 c1, R2 머리 c2b·중간 c2a) 위에서 선행 커밋 둘을 묶어 git 호출을 잰다. 이 묶음은 Drive 검증 전이라 바탕이 아니다.
  const { c1, c2a, c2b, c3, c4, c5a, c5b } = sha;
  const R1 = await seedBundle('r1', c1, f.base), R2 = await seedBundle('r2', c2b, f.base);
  const smallChain = [...made];
  await driveVerified(f.root, smallChain);
  const small = await archive({ p1: sha.p1, p2: sha.p2 });
  // 앞 묶음 다섯. R3·R4는 R1·R2의 커밋에서 이어져, c1·c2a에 닿는 묶음이 둘씩이다 — 만든 차례의 첫 것을 고른다.
  const R3 = await seedBundle('r3', c3, c1, R1), R4 = await seedBundle('r4', c4, c2a, R2), R5 = await seedBundle('r5', c5b, f.base);
  await driveVerified(f.root, made);
  const large = await archive({ n1: sha.n1, n2: sha.n2, n3: sha.n3, n4: sha.n4, n5: sha.n5, n6: sha.n6 });
  const chosen = receipt => Object.fromEntries(receipt.prerequisites.map(row => [row.sha, row.bundle || row.ref]));
  const [m1, m2, m3, m4, m5] = [R1, R2, R3, R4, R5].map(receipt => receipt.manifestRelativePath);
  assert.deepEqual(chosen(small.receipt), { [c1]: m1, [c2a]: m2 });
  assert.deepEqual(chosen(large.receipt), { [c1]: m1, [c2a]: m2, [c3]: m3, [c4]: m4, [c5a]: m5, [f.base]: 'refs/heads/main' });
  assert.deepEqual(large.receipt.chain, [m1, m2, m3, m4, m5]);
  // 예전 방법 그대로(만든 차례로 영수증 하나씩, 그 머리들에서 닿는 첫 영수증)를 rev-list로 다시 구해 견준다.
  const ancestors = new Map(), inOrder = list => [...list].sort((a, b) => String(a.finishedAt).localeCompare(String(b.finishedAt)));
  const reaches = (receipt, sha) => {
    if (!ancestors.has(receipt)) ancestors.set(receipt, new Set(f.git(['rev-list', ...receipt.heads.map(head => head.sha)]).toString().split(/\s+/).filter(Boolean)));
    return ancestors.get(receipt).has(sha);
  };
  for (const [{ receipt }, chain] of [[small, smallChain], [large, made]])
    for (const row of receipt.prerequisites.filter(row => row.bundle))
      assert.equal(row.bundle, inOrder(chain).find(earlier => reaches(earlier, row.sha))?.manifestRelativePath, row.sha);
  // 영수증 둘·선행 커밋 둘과 영수증 다섯·선행 커밋 여섯의 rev-list·cat-file 수가 같다. 예전에는 영수증마다 cat-file 한 번,
  // 선행 커밋마다 원격 확인 rev-list 한 번과 영수증 차례 rev-list를 불러, 영수증 25개 실제 저장소에서 선행 커밋 둘에 75번이었다.
  const tally = list => ({ revList: list.filter(args => args[0] === 'rev-list').length,
    batchCheck: list.filter(args => args[0] === 'cat-file' && String(args[1]).startsWith('--batch-check')).length });
  assert.deepEqual(tally(large.calls), tally(small.calls), JSON.stringify(large.calls.filter(args => args[0] !== 'remote')));
  assert.equal(large.calls.filter(args => args[0] === 'rev-list' && args.includes('--parents')).length, 2);
  assert.equal(large.calls.filter(args => args.includes('--max-count=1')).length, 0);
});
