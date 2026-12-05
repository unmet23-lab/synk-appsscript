'use strict';
// 비밀 열쇠 금고 (RECOVERY_VAULT_AND_CONTINUITY_DESIGN.md 1장 2~5 · 2.4). 모든 파일은 임시 폴더 안에서만 만든다.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs/promises'), path = require('node:path'), os = require('node:os'), crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const sv = require('../src/secret-vault.cjs');
const rc = require('../src/recovery-code.cjs');
const { BackupEngine, AI_LOGIN_EXCLUDES, aiLoginExcludes, knownTags, APP, VERIFIED, secretVaultExcludes, secretVaultSealed, assertSecretVaultReady, secretVaultPriorPlainWarning, secretPathPattern, excludeFileLine, buildSecretExcludeLines, isAiLoginTarget } = require('../src/engine.cjs');

const REPO = 'b'.repeat(64), DEVICE = 'dev123abc456', WIN = process.platform === 'win32';
const CODE = rc.generateRecoveryCode();

function sshPair() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const raw = Buffer.from(publicKey.export({ format: 'jwk' }).x, 'base64url');
  const str = b => { const n = Buffer.alloc(4); n.writeUInt32BE(b.length); return Buffer.concat([n, b]); };
  const blob = Buffer.concat([str(Buffer.from('ssh-ed25519')), str(raw)]);
  return { priv: privateKey.export({ format: 'pem', type: 'pkcs8' }), pub: `ssh-ed25519 ${blob.toString('base64')} me@old-pc\n`, fingerprint: 'SHA256:' + crypto.createHash('sha256').update(blob).digest('base64').replace(/=+$/, '') };
}

/** An old PC's profile and a project folder outside it, in a temp folder. */
async function oldPc(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'secret-vault-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const home = path.join(root, 'old-home'), proj = path.join(root, 'D', 'Projects', 'app');
  await fs.mkdir(path.join(home, '.ssh'), { recursive: true }); await fs.mkdir(proj, { recursive: true });
  const pair = sshPair(), other = sshPair();
  await fs.writeFile(path.join(home, '.ssh', 'id_ed25519'), pair.priv);
  await fs.writeFile(path.join(home, '.ssh', 'id_ed25519.pub'), pair.pub);
  await fs.writeFile(path.join(home, '.ssh', 'deploy_key'), other.priv);
  await fs.writeFile(path.join(home, '.ssh', 'config'), 'Host github.com\n  IdentityFile ~/.ssh/id_ed25519\nHost prod-*  build.example.com # ci\nHost *\n  ServerAliveInterval 30\n');
  // A real known_hosts entry (r3 GB5: every line is checked, its blob must be the type it names).
  await fs.writeFile(path.join(home, '.ssh', 'known_hosts'), `github.com ${other.pub.split(' ').slice(0, 2).join(' ')}\n# a comment\n`);
  await fs.writeFile(path.join(proj, '.env'), 'API_KEY=sk-test-value\nDB_URL="postgres://u:p@h/db"\n');
  const items = [
    { kind: 'ssh_private_key', path: '.ssh/id_ed25519' }, { kind: 'ssh_public_key', path: path.join(home, '.ssh', 'id_ed25519.pub') },
    { kind: 'ssh_private_key', path: '.ssh/deploy_key' }, { kind: 'ssh_config', path: '.ssh/config' }, { kind: 'ssh_known_hosts', path: '.ssh/known_hosts' },
    { kind: 'env_file', path: path.join(proj, '.env') },
  ];
  return { root, home, proj, pair, other, items };
}
const sealed = async (f, extra = {}) => {
  const { entries } = await sv.collectSecretEntries({ items: f.items, homeDir: f.home });
  return sv.encryptSecretVault({ entries, recoveryCode: CODE, repositoryId: REPO, deviceId: DEVICE, createdAt: '2026-12-04T03:00:00.000Z', ...extra });
};
/**
 * A restic backup's arguments as the fake restic saw them (r4 GC4): the --exclude-file's lines, read while restic would
 * read them (the engine removes the file afterwards), follow as `--exclude-line <line>`.
 */
const seenArgs = args => {
  const i = args.indexOf('--exclude-file');
  if (i < 0) return args;
  const lines = require('node:fs').readFileSync(args[i + 1], 'utf8').split('\n').filter(Boolean);
  return [...args, ...lines.flatMap(l => ['--exclude-line', l])];
};
/**
 * Lets a subst drive go (r4 GF1): once, and only while `subst` still says it is this test's folder — a letter another test
 * took since is left alone.
 */
function unsubst(letter, target) {
  const substExe = path.join(process.env.SystemRoot, 'System32', 'subst.exe');
  const list = spawnSync(substExe, [], { encoding: 'utf8' }).stdout || '';
  const line = list.split(/\r?\n/).find(l => l.toUpperCase().startsWith(`${letter.toUpperCase()}:\\:`));
  if (line && line.slice(line.indexOf('=>') + 2).trim().toLowerCase() === path.resolve(target).toLowerCase()) spawnSync(substExe, [`${letter}:`, '/D']);
}
/** A free drive letter made a subst of `target` for this test, or null; let go once when the test ends (r4 GF1). */
function substFor(t, target) {
  if (!WIN) return null;
  const substExe = path.join(process.env.SystemRoot, 'System32', 'subst.exe');
  const letter = 'ZYXWVUTSRQ'.split('').find(l => !require('node:fs').existsSync(`${l}:\\`));
  if (!letter || spawnSync(substExe, [`${letter}:`, target]).status !== 0) return null;
  t.after(() => unsubst(letter, target));
  return letter;
}
async function filesUnder(dir) { const out = []; for (const d of await fs.readdir(dir, { withFileTypes: true, recursive: true }).catch(() => [])) if (d.isFile()) out.push(path.join(d.parentPath ?? d.path, d.name)); return out; }

test('collect: kinds, pairs, fingerprints and hosts; AI sign-in files, links, escapes and streams are refused', async t => {
  const f = await oldPc(t);
  for (const p of ['.claude/.credentials.json', '.codex/auth.json', '.gemini/oauth_creds.json', '.claude.json']) { await fs.mkdir(path.dirname(path.join(f.home, p)), { recursive: true }); await fs.writeFile(path.join(f.home, p), '{"token":"x"}'); }
  const outside = path.join(f.root, 'outside.txt'); await fs.writeFile(outside, 'x');
  await fs.mkdir(path.join(f.root, 'real-keys')); await fs.writeFile(path.join(f.root, 'real-keys', 'k'), 'x');
  await fs.symlink(path.join(f.root, 'real-keys'), path.join(f.home, 'linked'), 'junction');
  await fs.writeFile(path.join(f.home, 'big.key'), Buffer.alloc(2048, 1));
  const { entries, rejected } = await sv.collectSecretEntries({ items: [...f.items,
    { kind: 'api_key_file', path: '.claude/.credentials.json' }, { kind: 'api_key_file', path: path.join(f.home, '.codex', 'auth.json') },
    { kind: 'api_key_file', path: '.GEMINI/oauth_creds.json' }, { kind: 'api_key_file', path: '.claude.json' },
    { kind: 'api_key_file', path: '../outside.txt' }, { kind: 'api_key_file', path: 'linked/k' },
    { kind: 'api_key_file', path: path.join(f.home, '.ssh', 'config') + ':hidden' }, { kind: 'browser_cookie', path: '.ssh/config' },
    { kind: 'api_key_file', path: 'big.key' }, { kind: 'ssh_public_key', path: '.ssh/known_hosts' }, { kind: 'ssh_private_key', path: '.ssh/config' },
  ], homeDir: f.home, maxFileBytes: 1024 });
  assert.deepEqual(entries.map(e => [e.kind, e.base, e.relPath]), [
    ['ssh_private_key', 'profile', '.ssh/id_ed25519'], ['ssh_public_key', 'profile', '.ssh/id_ed25519.pub'], ['ssh_private_key', 'profile', '.ssh/deploy_key'],
    ['ssh_config', 'profile', '.ssh/config'], ['ssh_known_hosts', 'profile', '.ssh/known_hosts'], ['env_file', 'mapped', entries[5].relPath]]);
  assert.equal(entries[5].originalPath, path.join(f.proj, '.env'));
  assert.ok(entries[0].pairId && entries[0].pairId === entries[1].pairId, 'id_ed25519 and its .pub are one pair');
  assert.equal(entries[2].pairId, undefined, 'a key without its .pub has no pair');
  assert.equal(entries[1].sshFingerprint, f.pair.fingerprint);
  assert.deepEqual(entries[3].sshHosts, ['github.com', 'prod-*', 'build.example.com']);
  assert.deepEqual(rejected.map(r => r.reason), ['ai_login_token', 'ai_login_token', 'ai_login_token', 'ai_login_token', 'path_escape', 'link', 'alternate_stream', 'unknown_kind', 'too_large', 'bad_public_key', 'bad_private_key']);
  // Limits by count and total.
  const few = await sv.collectSecretEntries({ items: f.items, homeDir: f.home, maxFiles: 2 });
  assert.equal(few.entries.length, 2); assert.ok(few.rejected.every(r => r.reason === 'too_many'));
  const small = await sv.collectSecretEntries({ items: f.items, homeDir: f.home, maxTotalBytes: 200 });
  assert.ok(small.rejected.some(r => r.reason === 'total_limit'));
});

test('seal and open: the header is bound; a typo, another code, a changed vault and another repository each say so', async t => {
  const f = await oldPc(t);
  const v = await sealed(f);
  assert.deepEqual(Object.keys(v), ['format', 'version', 'repositoryId', 'deviceId', 'keyId', 'createdAt', 'itemCount', 'totalBytes', 'nonce', 'tag', 'ciphertext']);
  assert.equal(v.keyId, rc.deriveKeys(CODE, REPO).keyId); assert.equal(v.itemCount, 6);
  const text = JSON.stringify(v);
  assert.ok(!text.includes('sk-test-value') && !text.includes('PRIVATE KEY') && !text.includes(CODE), 'nothing in the clear');
  const opened = sv.decryptSecretVault(text, { recoveryCode: CODE, repositoryId: REPO });
  assert.equal(opened.entries.length, 6);
  assert.equal(opened.entries[0].data.toString(), f.pair.priv);
  assert.equal(opened.entries[5].data.toString(), 'API_KEY=sk-test-value\nDB_URL="postgres://u:p@h/db"\n');
  // A valid but different code (an old one, another device's): KEY_MISMATCH — before any decryption.
  assert.throws(() => sv.decryptSecretVault(v, { recoveryCode: rc.generateRecoveryCode(), repositoryId: REPO }), e => e.code === 'KEY_MISMATCH');
  // The right code, a changed vault: AUTH_FAILED (body, or any header field).
  const ct = Buffer.from(v.ciphertext, 'base64'); ct[5] ^= 0x40;
  assert.throws(() => sv.decryptSecretVault({ ...v, ciphertext: ct.toString('base64') }, { recoveryCode: CODE }), e => e.code === 'AUTH_FAILED');
  for (const change of [{ itemCount: 5 }, { totalBytes: v.totalBytes + 1 }, { deviceId: 'other0device' }, { createdAt: '2026-12-04T03:00:01.000Z' }]) {
    assert.throws(() => sv.decryptSecretVault({ ...v, ...change }, { recoveryCode: CODE }), e => e.code === 'AUTH_FAILED', JSON.stringify(change));
  }
  assert.throws(() => sv.decryptSecretVault(v, { recoveryCode: CODE, repositoryId: 'c'.repeat(64) }), e => e.code === 'REPO_MISMATCH');
  const typo = CODE.slice(0, -1) + rc.ALPHABET[(rc.ALPHABET.indexOf(CODE.at(-1)) + 1) % 32];
  assert.throws(() => sv.decryptSecretVault(v, { recoveryCode: typo }), e => e.code === 'BAD_CHECKSUM');
  assert.throws(() => sv.decryptSecretVault({ ...v, extra: 1 }, { recoveryCode: CODE }), e => e.code === 'INVALID');
  assert.throws(() => sv.encryptSecretVault({ entries: [], recoveryCode: CODE, repositoryId: REPO, deviceId: 'Bad Device' }), e => e.code === 'INVALID');
});

test('lost or stolen: nothing is written; the revoke list is read in memory only', async t => {
  const f = await oldPc(t);
  const v = await sealed(f);
  const newHome = path.join(f.root, 'new-home'); await fs.mkdir(newHome);
  let placed = 0;
  const r = await sv.restoreSecretVault(v, { recoveryCode: CODE, repositoryId: REPO, reason: 'lost_or_stolen', homeDir: newHome, mapPath: () => path.join(newHome, '.env'), placeOwnerOnlyFile: async () => { placed++; } });
  assert.equal(r.blocked, true); assert.equal(r.reason, 'lost_or_stolen');
  assert.equal(placed, 0); assert.deepEqual(await filesUnder(newHome), [], '0 bytes on disk');
  assert.deepEqual(r.inspect.sshPublicKeys, [{ relPath: '.ssh/id_ed25519.pub', fingerprint: f.pair.fingerprint, pairId: r.inspect.sshPublicKeys[0].pairId }]);
  assert.deepEqual(r.inspect.sshPrivateKeys.map(k => k.relPath), ['.ssh/id_ed25519', '.ssh/deploy_key']);
  assert.deepEqual(r.inspect.sshHosts, ['github.com', 'prod-*', 'build.example.com']);
  assert.deepEqual(r.inspect.envFiles, [path.join(f.proj, '.env')]);
  assert.deepEqual(r.inspect.otherFiles.map(x => x.kind), ['ssh_config', 'ssh_known_hosts']);
  assert.ok(!JSON.stringify(r).includes('sk-test-value') && !JSON.stringify(r).includes('PRIVATE KEY'), 'the list holds no secret');
  assert.deepEqual(sv.inspectSecretVault(v, { recoveryCode: CODE, repositoryId: REPO }).sshHosts, r.inspect.sshHosts);
  // With the person's explicit yes, it does write.
  const yes = await sv.restoreSecretVault(v, { recoveryCode: CODE, repositoryId: REPO, reason: 'lost_or_stolen', allowOnLost: true, homeDir: newHome, mapPath: () => null });
  assert.equal(yes.blocked, false); assert.equal(yes.restored, 5);
});

/** The access entries icacls lists for a file: [ace lines]. */
function aces(file) {
  const r = spawnSync(path.join(process.env.SystemRoot, 'System32', 'icacls.exe'), [file], { encoding: 'latin1' });
  assert.equal(r.status, 0);
  return r.stdout.split(/\r?\n/).map(l => l.replace(file, '').trim()).filter(l => /:\(.*\)$/.test(l));
}

test('restore: every file in place, secrets owner-only (real icacls on Windows), nothing replaced, no temp files left', async t => {
  const f = await oldPc(t);
  const v = await sealed(f);
  const newHome = path.join(f.root, 'new-home'), newProj = path.join(f.root, 'new-D', 'app');
  await fs.mkdir(newHome); await fs.mkdir(newProj, { recursive: true });
  const r = await sv.restoreSecretVault(JSON.stringify(v), { recoveryCode: CODE, repositoryId: REPO, reason: 'replaced', homeDir: newHome, mapPath: p => p === path.join(f.proj, '.env') ? path.join(newProj, '.env') : null });
  assert.equal(r.blocked, false);
  assert.deepEqual(r.results.map(x => [x.relPath.split('/').at(-1), x.status]), [['id_ed25519', 'restored'], ['id_ed25519.pub', 'restored'], ['deploy_key', 'restored'], ['config', 'restored'], ['known_hosts', 'restored'], ['.env', 'restored']]);
  assert.equal(await fs.readFile(path.join(newHome, '.ssh', 'id_ed25519'), 'utf8'), f.pair.priv);
  assert.equal(await fs.readFile(path.join(newProj, '.env'), 'utf8'), 'API_KEY=sk-test-value\nDB_URL="postgres://u:p@h/db"\n');
  assert.deepEqual((await filesUnder(f.root)).filter(p => p.includes('~synk-sv-')), [], 'no staged file left');
  assert.deepEqual((await fs.readdir(path.join(newHome, '.ssh'))).filter(n => n.startsWith('~synk-sv-')), [], 'no staging folder left');
  if (WIN) {
    const sid = await sv.currentSid();
    assert.match(sid, /^S-1-5-/);
    for (const secret of [path.join(newHome, '.ssh', 'id_ed25519'), path.join(newHome, '.ssh', 'config'), path.join(newHome, '.ssh', 'deploy_key'), path.join(newProj, '.env')]) {
      const list = aces(secret);
      assert.equal(list.length, 1, `${secret}: ${list.join(' | ')}`);
      assert.match(list[0], /:\(R,W\)$/, 'only the owner, read and write, nothing inherited');
      assert.doesNotMatch(list[0], /\(I\)/);
    }
    // Public files too (r3 GB5 · GB9): every vault file is owner-only, nothing inherited.
    for (const pub of [path.join(newHome, '.ssh', 'id_ed25519.pub'), path.join(newHome, '.ssh', 'known_hosts')]) {
      const list = aces(pub);
      assert.equal(list.length, 1, `${pub}: ${list.join(' | ')}`); assert.match(list[0], /:\(R,W\)$/); assert.doesNotMatch(list[0], /\(I\)/);
    }
  } else {
    assert.equal((await fs.stat(path.join(newHome, '.ssh', 'id_ed25519'))).mode & 0o777, 0o600);
  }
  // A second restore replaces nothing.
  await fs.writeFile(path.join(newProj, '.env'), 'MINE=1\n', { flag: 'w' });
  const again = await sv.restoreSecretVault(v, { recoveryCode: CODE, repositoryId: REPO, homeDir: newHome, mapPath: () => path.join(newProj, '.env') });
  assert.ok(again.results.every(x => x.status === 'skipped_exists'));
  assert.equal(await fs.readFile(path.join(newProj, '.env'), 'utf8'), 'MINE=1\n');
});

test('a key pair goes whole: one side already there keeps both back; a public key that fails keeps the private key back', async t => {
  const f = await oldPc(t);
  const v = await sealed(f);
  const newHome = path.join(f.root, 'new-home'); await fs.mkdir(path.join(newHome, '.ssh'), { recursive: true });
  await fs.writeFile(path.join(newHome, '.ssh', 'id_ed25519.pub'), 'ssh-ed25519 AAAA new-pc-key\n');
  const r = await sv.restoreSecretVault(v, { recoveryCode: CODE, repositoryId: REPO, homeDir: newHome, mapPath: () => null });
  const by = Object.fromEntries(r.results.map(x => [x.relPath.split('/').at(-1), x.status]));
  assert.equal(by['id_ed25519'], 'skipped_pair', 'the private key is not put beside another public key');
  assert.equal(r.results.find(x => x.relPath.endsWith('/id_ed25519')).reason, 'skipped_exists', 'held back for the real reason: another public key is there');
  assert.equal(by['id_ed25519.pub'], 'skipped_exists');
  assert.equal(by['deploy_key'], 'restored');
  assert.equal(await fs.stat(path.join(newHome, '.ssh', 'id_ed25519')).then(() => true, () => false), false);
  assert.equal(await fs.readFile(path.join(newHome, '.ssh', 'id_ed25519.pub'), 'utf8'), 'ssh-ed25519 AAAA new-pc-key\n');
  // The public key goes first; when it fails the private key is never placed at all (GA10).
  const other = path.join(f.root, 'other-home'); await fs.mkdir(other);
  const real = sv.makePlaceOwnerOnlyFile();
  const flaky = async (target, data, o) => { if (target.endsWith('.pub')) throw Object.assign(new Error('disk'), { code: 'EIO' }); return real(target, data, o); };
  const half = await sv.restoreSecretVault(v, { recoveryCode: CODE, repositoryId: REPO, homeDir: other, mapPath: () => null, placeOwnerOnlyFile: flaky });
  const hb = Object.fromEntries(half.results.map(x => [x.relPath.split('/').at(-1), [x.status, x.error]]));
  assert.deepEqual(hb['id_ed25519'], ['skipped_pair', 'PAIR_HELD_BACK']); assert.deepEqual(hb['id_ed25519.pub'], ['failed', 'EIO']);
  assert.deepEqual(half.pairs.find(o => o.placed.length === 0 && o.failed.length === 2)?.code, 'PAIR_NOT_PLACED');
  assert.equal(half.status, 'done');
  assert.equal(await fs.stat(path.join(other, '.ssh', 'id_ed25519')).then(() => true, () => false), false);
});

test('.env goes only where mapPath says: never into a sync or backed-up folder, a missing folder or through a link', async t => {
  const f = await oldPc(t);
  const v = await sealed(f);
  const newHome = path.join(f.root, 'new-home'), sync = path.join(f.root, 'OneDrive'), work = path.join(f.root, 'work'), real = path.join(f.root, 'real');
  for (const d of [newHome, path.join(sync, 'app'), path.join(work, 'app'), real]) await fs.mkdir(d, { recursive: true });
  await fs.symlink(real, path.join(f.root, 'via-link'), 'junction');
  const envStatus = async mapPath => (await sv.restoreSecretVault(v, { recoveryCode: CODE, repositoryId: REPO, homeDir: newHome, mapPath, syncRoots: [sync], backupSources: [work] })).results.find(x => x.kind === 'env_file');
  assert.equal((await envStatus(() => path.join(sync, 'app', '.env'))).status, 'skipped_unsafe_target');
  assert.equal((await envStatus(() => path.join(work, 'app', '.env'))).status, 'skipped_unsafe_target');
  assert.equal((await envStatus(() => path.join(f.root, 'no-such', 'app', '.env'))).status, 'skipped_missing_parent');
  assert.equal((await envStatus(() => path.join(f.root, 'via-link', '.env'))).status, 'skipped_unsafe_target');
  assert.equal((await envStatus(() => 'relative/.env')).status, 'skipped_unsafe_target');
  assert.equal((await envStatus(() => null)).status, 'skipped_unmapped');
  for (const d of [sync, work, real, path.join(f.root, 'no-such')]) assert.deepEqual((await filesUnder(d)).filter(p => p.endsWith('.env')), [], d);
  // The profile itself inside a sync folder: profile files are refused there too.
  const syncedHome = path.join(sync, 'home'); await fs.mkdir(syncedHome);
  const r = await sv.restoreSecretVault(v, { recoveryCode: CODE, repositoryId: REPO, homeDir: syncedHome, mapPath: () => null, syncRoots: [sync] });
  assert.ok(r.results.filter(x => x.kind !== 'env_file').every(x => x.status === 'skipped_unsafe_target'));
  assert.deepEqual(await filesUnder(syncedHome), []);
});

test('owner-only placing: a failed ACL removes the staging folder and places nothing; an existing file is never replaced', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'secret-place-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const calls = [];
  const runner = async (file, args) => { calls.push([path.basename(file), ...args]); return path.basename(file) === 'whoami.exe' ? { code: 0, stdout: '"pc\\사용자","S-1-5-21-1-2-3-1001"\r\n' } : { code: 5, stdout: '' }; };
  const place = sv.makePlaceOwnerOnlyFile({ platform: 'win32', runner });
  await assert.rejects(place(path.join(root, 'id_x'), Buffer.from('secret')), e => e.code === 'ACL_FAILED');
  assert.deepEqual(await fs.readdir(root), [], 'the staging folder went and nothing was placed');
  assert.deepEqual(calls[0], ['whoami.exe', '/user', '/fo', 'csv', '/nh']);
  // The first icacls is on the empty staging folder: inheritance cut, the owner's inheritable full access (GA8).
  assert.equal(calls[1][0], 'icacls.exe'); assert.match(path.basename(calls[1][1]), /^~synk-sv-stage-[a-f0-9]{16}$/);
  assert.equal(path.dirname(calls[1][1]), root);
  assert.deepEqual(calls[1].slice(2), ['/inheritance:r', '/grant:r', '*S-1-5-21-1-2-3-1001:(OI)(CI)(F)']);
  assert.equal(calls.length, 2, 'nothing more once the folder could not be protected');
  assert.ok(calls.every(c => c[0] === 'whoami.exe' || c[0] === 'icacls.exe'));
  // whoami without a SID: refused too.
  const noSid = sv.makePlaceOwnerOnlyFile({ platform: 'win32', runner: async () => ({ code: 0, stdout: 'nothing' }) });
  await assert.rejects(noSid(path.join(root, 'id_y'), Buffer.from('s')), e => e.code === 'ACL_FAILED');
  assert.deepEqual(await fs.readdir(root), []);
  // An existing file stays as it was.
  await fs.writeFile(path.join(root, 'config'), 'mine');
  await assert.rejects(sv.defaultPlaceOwnerOnlyFile(path.join(root, 'config'), Buffer.from('theirs')), e => e.code === 'EXISTS');
  assert.equal(await fs.readFile(path.join(root, 'config'), 'utf8'), 'mine');
  assert.deepEqual(await fs.readdir(root), ['config']);
  // A folder reached through a link is refused.
  await fs.mkdir(path.join(root, 'real'));
  await fs.symlink(path.join(root, 'real'), path.join(root, 'link'), 'junction');
  await assert.rejects(sv.defaultPlaceOwnerOnlyFile(path.join(root, 'link', 'id_z'), Buffer.from('s')), e => e.code === 'LINKED_PATH');
  assert.deepEqual(await fs.readdir(path.join(root, 'real')), []);
});

/** A stand-in for the engine storeSecretVault needs: a restic that answers a stdin backup with a snapshot number (or not). */
function storeStub({ summary = true } = {}) {
  const runs = [], snapId = 'a'.repeat(64);
  const engine = { hostName: DEVICE, saved: 0, config: { vaultId: crypto.randomUUID(), repositoryId: REPO }, save: async () => { engine.saved++; },
    run: async (args, opts) => { runs.push([args, opts]); return summary ? `{"message_type":"status"}\n{"message_type":"summary","snapshot_id":"${snapId}"}\n` : '{"message_type":"status"}\n'; } };
  return { engine, runs, snapId };
}

test('stored as its own restic snapshot: per-device name and tags the engine knows, the marked paths read from the vault itself', async t => {
  assert.equal(sv.snapshotFilename(DEVICE), `synk-secret-vault-${DEVICE}.enc`);
  assert.deepEqual(sv.snapshotTags(DEVICE), ['secret-vault', `device:${DEVICE}`]);
  const keyId = rc.deriveKeys(CODE, REPO).keyId;
  // GA20: the code a vault opens with is on the snapshot itself.
  assert.deepEqual(sv.snapshotTags(DEVICE, keyId), ['secret-vault', `device:${DEVICE}`, `key:${keyId}`]);
  assert.throws(() => sv.snapshotTags(DEVICE, 'XYZ'), e => e.code === 'INVALID');
  assert.throws(() => sv.snapshotFilename('../x'), e => e.code === 'INVALID');
  const f = await oldPc(t);
  const keyFile = path.join(f.proj, 'keys.json'); await fs.writeFile(keyFile, '{"k":"v"}');
  const { entries } = await sv.collectSecretEntries({ items: [{ kind: 'api_key_file', path: keyFile }, { kind: 'ssh_private_key', path: '.ssh/deploy_key' }], homeDir: f.home });
  const { engine, runs, snapId } = storeStub();
  // A `paths` a caller adds is not how anything gets marked: only what the vault holds (GA2 · GA6).
  const stray = path.join(f.proj, 'not-in-vault.json');
  const last = await sv.storeSecretVault(engine, { entries, recoveryCode: CODE, deviceId: DEVICE, paths: [stray] });
  const [args, opts] = runs[0];
  assert.deepEqual(args.slice(0, 6), ['backup', '--stdin', '--stdin-filename', `synk-secret-vault-${DEVICE}.enc`, '--host', DEVICE]);
  const tags = args[args.indexOf('--tag') + 1].split(',');
  assert.deepEqual(tags, [APP, `vault:${engine.config.vaultId}`, 'secret-vault', `device:${DEVICE}`, `key:${keyId}`]);
  assert.equal(knownTags({ tags }), true, 'the engine lists it (key tag included)');
  assert.equal(knownTags({ tags: [...tags, 'key:XYZ'] }), false);
  const sealedPaths = [keyFile, path.join(f.home, '.ssh', 'deploy_key')];
  assert.equal(engine.config.secretVaultSaved, true);
  assert.deepEqual(engine.config.secretVaultPaths, sealedPaths);
  const sealedFiles = await Promise.all(sealedPaths.map(async p => { const b = await fs.readFile(p); return { path: p, sha256: crypto.createHash('sha256').update(b).digest('hex'), size: b.length }; }));
  assert.deepEqual(engine.config.lastSecretVault, { id: snapId, at: engine.config.lastSecretVault.at, deviceId: DEVICE, keyId, itemCount: 2, sealedPaths, sealedFiles });
  assert.deepEqual([engine.config.secretVaultStale, engine.config.secretVaultMissing], [null, null]);
  assert.deepEqual(last, engine.config.lastSecretVault);
  assert.equal(engine.saved, 1);
  // What went to restic is the sealed vault, and it opens to exactly those files.
  const stored = JSON.parse(opts.stdinText);
  assert.deepEqual(sv.decryptSecretVault(stored, { recoveryCode: CODE, repositoryId: REPO }).entries.map(e => e.originalPath), sealedPaths);
  assert.ok(!opts.stdinText.includes('PRIVATE KEY') && !opts.stdinText.includes('"k"'));
  await assert.rejects(sv.storeSecretVault(engine, { entries, recoveryCode: CODE, deviceId: 'Bad Device' }), e => e.code === 'INVALID');
});

test('GA2 · GA5: an empty vault, or one restic did not confirm, marks nothing', async t => {
  for (const entries of [[], undefined, null]) {
    const { engine, runs } = storeStub();
    await assert.rejects(sv.storeSecretVault(engine, { entries, recoveryCode: CODE, deviceId: DEVICE, paths: [path.join(os.tmpdir(), 'app', 'keys.json')] }), e => e.code === 'EMPTY_VAULT');
    assert.equal(runs.length, 0, 'nothing stored');
    assert.deepEqual([engine.config.secretVaultSaved, engine.config.secretVaultPaths, engine.config.lastSecretVault], [undefined, undefined, undefined]);
  }
  const f = await oldPc(t);
  const { entries } = await sv.collectSecretEntries({ items: f.items, homeDir: f.home });
  const { engine } = storeStub({ summary: false });
  await assert.rejects(sv.storeSecretVault(engine, { entries, recoveryCode: CODE, deviceId: DEVICE }), e => e.code === 'VAULT_NOT_STORED');
  assert.deepEqual([engine.config.secretVaultSaved, engine.config.secretVaultPaths], [undefined, undefined]);
  assert.equal(secretVaultSealed({ secretVaultEnabled: true, ...engine.config }), false);
});

/** A BackupEngine on a fake restic in a temp folder, ready to back up `source`. */
async function engineFixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'secret-engine-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const source = path.join(root, 'source'), target = path.join(root, 'target'), keys = path.join(root, 'keys');
  await Promise.all([source, target, keys].map(p => fs.mkdir(p)));
  await fs.writeFile(path.join(source, 'work.txt'), 'hello');
  const backups = [], snapshots = [];
  const engine = new BackupEngine({ stateDir: path.join(root, 'state'), resticPath: 'fixture', secretStore: { encrypt: x => Buffer.from(x), decrypt: b => b.toString() }, runner: async (args, opts = {}) => {
    if (args[0] === 'cat') return JSON.stringify({ id: 'd'.repeat(64) });
    if (args[0] === 'ls') { await opts.consumeStdout?.(require('node:stream').Readable.from([Buffer.from('')])); return ''; }
    if (args[0] === 'diff') { await opts.consumeStdout?.(require('node:stream').Readable.from([Buffer.from('{"message_type":"statistics","removed":{"files":0,"others":0}}\n')])); return ''; }
    if (args[0] === 'backup' && args.includes('--stdin')) return `{"message_type":"summary","snapshot_id":"${'e'.repeat(64)}"}\n`;
    if (args[0] === 'backup') { backups.push(seenArgs(args)); snapshots.push({ id: crypto.randomBytes(32).toString('hex'), time: new Date().toISOString(), hostname: engine.config.vaultId, paths: args.slice(args.indexOf('--') + 1), tags: args[args.indexOf('--tag') + 1].split(','), summary: { total_files_processed: 1, total_bytes_processed: 5 } }); return ''; }
    if (args[0] === 'snapshots') { const tags = args[args.indexOf('--tag') + 1].split(','); return JSON.stringify(snapshots.filter(s => tags.every(x => s.tags.includes(x)))); }
    if (args[0] === 'tag') { const s = snapshots.find(x => x.id === args.at(-1)); for (let i = 1; i < args.length - 1; i++) { if (args[i] === '--add') s.tags.push(args[++i]); else if (args[i] === '--remove') { const x = args[++i]; s.tags = s.tags.filter(y => y !== x); } } s.id = crypto.randomBytes(32).toString('hex'); }
    return '';
  } });
  await engine.open();
  await engine.setup({ sources: [source], parent: target });
  await engine.saveRecoveryKit(path.join(keys, 'kit.json'));
  return { root, source, engine, backups };
}
/** What a backup left out for the vault: the exclude-file lines, and any --iexclude that is not a sign-in file's. */
const secretExcludes = args => { const login = aiLoginExcludes(); const out = []; for (let i = 0; i < args.length; i++) if ((args[i] === '--iexclude' && !login.includes(args[i + 1])) || args[i] === '--exclude-line') out.push(args[i + 1]); return out; };

test('GA1: with the vault on and no verified vault yet, the plain backup stops instead of carrying .env and SSH keys', async t => {
  const { engine, backups, source } = await engineFixture(t);
  await engine.backupNow();
  assert.deepEqual(secretExcludes(backups.at(-1)), [], 'a setting without the vault keeps its range');
  assert.equal(backups.length, 1);
  await engine.enableSecretVault();
  assert.ok(engine.config.secretVaultEnabledAt);
  await assert.rejects(engine.backupNow(), e => e.code === 'SECRET_VAULT_NOT_SEALED');
  assert.equal(backups.length, 1, 'no plain snapshot was made before the first vault');
  // A fresh profile is held back the same way (no older backup, so no warning — but no new plain one either).
  const fresh = await engineFixture(t);
  await fresh.engine.enableSecretVault();
  await assert.rejects(fresh.engine.backupNow(), e => e.code === 'SECRET_VAULT_NOT_SEALED');
  assert.equal(fresh.backups.length, 0);
  assert.equal(fresh.engine.getState().secretVaultPriorPlain, null);
  // The flag set by hand (no enableSecretVault) is held back too; a stored flag with no paths is not a sealed vault.
  for (const c of [{ secretVaultEnabled: true }, { secretVaultEnabled: true, secretVaultSaved: true, secretVaultPaths: [] }, { secretVaultEnabled: true, lastSecretVault: { id: 'a'.repeat(64) } }, { secretVaultEnabled: true, secretVaultSaved: true, secretVaultPaths: ['relative/x', ''] }]) {
    assert.throws(() => assertSecretVaultReady(c), e => e.code === 'SECRET_VAULT_NOT_SEALED', JSON.stringify(c));
    assert.deepEqual(secretVaultExcludes(c), []);
  }
  assert.doesNotThrow(() => assertSecretVaultReady({ secretVaultEnabled: 'yes' }));
  assert.doesNotThrow(() => assertSecretVaultReady({ secretVaultEnabled: true, lastSecretVault: { id: 'a'.repeat(64) }, secretVaultPaths: [path.join(source, '.env')] }));
});

test('GA2 · GA5 · GA6: once a vault is stored, exactly its files leave the plain backup — a file not in it stays', async t => {
  const { engine, backups, source } = await engineFixture(t);
  await engine.backupNow();
  await engine.enableSecretVault();
  const keyFile = path.join(source, 'app', 'keys.json'), envFile = path.join(source, '.env');
  await fs.mkdir(path.dirname(keyFile)); await fs.writeFile(keyFile, '{"k":"v"}'); await fs.writeFile(envFile, 'A=1\n');
  // Only the API key file goes into the vault; the .env does not.
  const { entries } = await sv.collectSecretEntries({ items: [{ kind: 'api_key_file', path: keyFile }], homeDir: path.dirname(source) });
  await sv.storeSecretVault(engine, { entries, recoveryCode: CODE, deviceId: DEVICE });
  assert.deepEqual(engine.config.secretVaultPaths, [keyFile]);
  await engine.backupNow();
  const args = backups.at(-1);
  const ex = secretExcludes(args);
  assert.ok(ex.includes(keyFile), 'the vaulted key file leaves, by its full path (r4 GF3: not a bare name that would leave other folders\' keys.json too)');
  assert.ok(ex.every(l => path.isAbsolute(l) && path.basename(l) === 'keys.json'), JSON.stringify(ex));
  assert.ok(args.includes('--exclude-file'), 'the sealed files go in the exclude file');
  assert.deepEqual(args.flatMap((a, i) => (a === '--iexclude' && !AI_LOGIN_EXCLUDES.includes(args[i + 1]) ? [args[i + 1]] : [])), [], 'not on the command line');
  assert.deepEqual((await fs.readdir(engine.stateDir)).filter(n => n.startsWith('vault-exclude-')), [], 'the exclude file is gone after the run');
  assert.ok(!args.includes('.env') && !args.includes('.env.*') && !args.includes('.ssh/*'), 'no blanket pattern: the .env not in the vault is still backed up');
  assert.ok(args.join('\0').includes(AI_LOGIN_EXCLUDES.join('\0')));
  // Turned off again: nothing leaves, and the switch is forgotten so a later switch is noted anew.
  engine.config.secretVaultEnabled = 'yes';
  await engine.backupNow();
  assert.deepEqual(secretExcludes(backups.at(-1)), []);
  assert.equal(engine.config.secretVaultExcludedSince, undefined);
});

test('GA7: keys replaced says so, but the older plain snapshots stay warned about until they can have expired', async t => {
  const { engine, source } = await engineFixture(t);
  await engine.backupNow();
  const plainAt = engine.config.lastBackup.at;
  await engine.enableSecretVault();
  // Before the first vault: the older snapshot is still the latest one kept, so no end is promised.
  let w = engine.getState().secretVaultPriorPlain;
  assert.deepEqual([w.code, w.lastPlainBackupAt, w.priorPlainExpiresAt, w.priorSnapshotsRemain, w.keysRotated, w.actionRequired], ['SECRET_VAULT_PRIOR_PLAIN', plainAt, null, true, false, true]);
  assert.match(w.message, /새로 발급/);
  const keyFile = path.join(source, 'k.json'); await fs.writeFile(keyFile, '{}');
  const { entries } = await sv.collectSecretEntries({ items: [{ kind: 'api_key_file', path: keyFile }], homeDir: path.dirname(source) });
  await sv.storeSecretVault(engine, { entries, recoveryCode: CODE, deviceId: DEVICE });
  await engine.backupNow();
  // r3 GA4 · GB7: the switch is the confirmed excluding snapshot's own number and restic time.
  assert.deepEqual(engine.config.secretVaultExcludedSnapshot, { id: engine.config.lastBackup.id, at: engine.config.lastBackup.at });
  assert.equal(engine.config.secretVaultExcludedSince, engine.config.lastBackup.at);
  const DAY = 86400000;
  assert.equal(engine.config.lastPlainBeforeVaultAt, plainAt);
  w = engine.getState().secretVaultPriorPlain;
  assert.equal(w.lastPlainBackupAt, plainAt, 'the newer backup (secrets left out) is not taken for a plain one');
  assert.deepEqual([w.priorPlainExpiresAt, w.priorSnapshotsRemain, w.packResiduePossible], [null, true, true], 'no end is promised by the clock: only cleanup tells when the older ones are gone (and a local prune may keep pieces, r4 GC11)');
  // Keys replaced: 「키 교체 완료」, the warning about what remains stays — however much time goes by (GPT r3 B: a late cleanup).
  await engine.markSecretVaultKeysRotated();
  w = engine.getState().secretVaultPriorPlain;
  assert.deepEqual([w.keysRotated, w.actionRequired, w.priorSnapshotsRemain], [true, false, true]);
  assert.match(w.message, /바꾸셨습니다/);
  assert.notEqual(secretVaultPriorPlainWarning(engine.config, Date.now() + 365 * DAY, { isCloud: false }), null, 'a year on, nothing seen gone: still there');
  // Cleanup saw them gone (local: prune done) — with the keys replaced there is nothing left to say.
  const goneAt = Date.now();
  const gone = { ...engine.config, secretVaultPriorPlainGoneAt: new Date(goneAt).toISOString() };
  assert.equal(secretVaultPriorPlainWarning(gone, goneAt, { isCloud: false }), null);
  // Not replaced: it still asks for the keys to be replaced.
  const late = secretVaultPriorPlainWarning({ ...gone, secretVaultKeysRotatedAt: undefined }, goneAt + 1000 * DAY, { isCloud: false });
  assert.deepEqual([late.priorSnapshotsRemain, late.actionRequired, late.priorPlainExpiresAt, late.packResiduePossible], [false, true, new Date(goneAt).toISOString(), true]);
  assert.match(late.message, /목록에서 빠졌지만 백업 저장소 조각에는 더 남을 수 있습니다/);
  assert.doesNotMatch(late.message, /지워졌/, 'r4 GC11: a local prune is never told as erased');
  // A rotation noted before the last plain backup does not count.
  assert.equal(secretVaultPriorPlainWarning({ ...engine.config, secretVaultKeysRotatedAt: new Date(Date.parse(plainAt) - 1000).toISOString() }, goneAt).keysRotated, false);
  assert.equal(secretVaultPriorPlainWarning({ secretVaultEnabled: true, lastBackup: null }), null, 'a new profile has nothing older');
  assert.equal(secretVaultPriorPlainWarning({ secretVaultEnabled: false, lastBackup: { at: plainAt } }), null);
});

test('r3 GA4 · Fable 축 2: a cloud repository never says the older backups were erased; only replaced keys end the warning, 30 days after', () => {
  const plainAt = '2026-11-01T00:00:00.000Z', goneAt = Date.parse('2026-12-01T00:00:00.000Z'), DAY = 86400000;
  const c = { secretVaultEnabled: true, provider: { type: 'b2' }, secretVaultEnabledAt: '2026-11-02T00:00:00.000Z', lastPlainBeforeVaultAt: plainAt, secretVaultExcludedSince: '2026-11-03T00:00:00.000Z' };
  // Out of the list: never 「지워졌습니다」, keys replaced is the sure step — however long after (prune --max-repack-size 0 keeps pack residue).
  for (const at of [goneAt, goneAt + 31 * DAY, goneAt + 3650 * DAY]) {
    const w = secretVaultPriorPlainWarning({ ...c, secretVaultPriorPlainGoneAt: new Date(goneAt).toISOString() }, at);
    assert.ok(w, `still told at +${(at - goneAt) / DAY} days`);
    assert.deepEqual([w.priorSnapshotsRemain, w.packResiduePossible, w.actionRequired], [false, true, true]);
    assert.equal(w.priorPlainExpiresAt, new Date(goneAt + 30 * DAY).toISOString(), 'only the earliest it could be gone');
    assert.match(w.message, /목록에서 빠졌지만 클라우드 저장소 조각에는 더 남을 수 있습니다/);
    assert.doesNotMatch(w.message, /지워졌/);
  }
  // Keys replaced: told until 30 days after cleanup saw them gone, then nothing.
  const rotated = { ...c, secretVaultPriorPlainGoneAt: new Date(goneAt).toISOString(), secretVaultKeysRotatedAt: '2026-11-20T00:00:00.000Z' };
  const soon = secretVaultPriorPlainWarning(rotated, goneAt + 29 * DAY);
  assert.deepEqual([soon.keysRotated, soon.actionRequired, soon.packResiduePossible], [true, false, true]);
  assert.equal(secretVaultPriorPlainWarning(rotated, goneAt + 30 * DAY), null);
  // Nothing seen gone yet: still listed, never an end.
  const listed = secretVaultPriorPlainWarning({ ...c, secretVaultKeysRotatedAt: '2026-11-20T00:00:00.000Z' }, goneAt + 3650 * DAY);
  assert.deepEqual([listed.priorSnapshotsRemain, listed.priorPlainExpiresAt], [true, null]);
  // The engine's own answer for a cloud profile says the same (isCloud from the engine wins over the provider).
  assert.equal(secretVaultPriorPlainWarning({ ...rotated, provider: null }, goneAt + 29 * DAY, { isCloud: true }).packResiduePossible, true);
  assert.equal(secretVaultPriorPlainWarning({ ...rotated }, goneAt + 29 * DAY, { isCloud: false }), null, 'local: out of the list and keys replaced');
});

test('GA21: cleanup keeps this device\'s newest vault snapshot and lets the older ones go (the real retain)', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'secret-retain-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const source = path.join(root, 'source'), target = path.join(root, 'target');
  await Promise.all([source, target].map(p => fs.mkdir(p)));
  const forgot = [];
  const engine = new BackupEngine({ stateDir: path.join(root, 'state'), resticPath: 'fixture', secretStore: { encrypt: x => Buffer.from(x), decrypt: b => b.toString() }, runner: async (args, opts = {}) => {
    if (args[0] === 'cat') return JSON.stringify({ id: 'd'.repeat(64) });
    if (args[0] === 'ls') { await opts.consumeStdout?.(require('node:stream').Readable.from([Buffer.from('')])); return ''; }
    if (args[0] === 'diff') { await opts.consumeStdout?.(require('node:stream').Readable.from([Buffer.from('{"message_type":"statistics","removed":{"files":0,"others":0}}\n')])); return ''; }
    if (args[0] === 'forget') forgot.push(...args.slice(1));
    return '';
  } });
  await engine.open();
  await engine.setup({ sources: [source], parent: target });
  const now = Date.now(), day = 86400000, host = engine.hostName, vault = `vault:${engine.config.vaultId}`;
  const keyId = rc.deriveKeys(CODE, REPO).keyId;
  const snap = (c, ago, tags, hostname = host, paths = [source]) => ({ id: c.repeat(64), time: new Date(now - ago).toISOString(), hostname, tags: [APP, vault, ...tags], paths });
  const sv1 = ['secret-vault', `device:${DEVICE}`, `key:${keyId}`], vp = [`/synk-secret-vault-${DEVICE}.enc`];
  engine.config.health = { status: 'ok', checkedAt: new Date(now - 1000).toISOString() };
  engine.config.lastBackup = { id: 'd'.repeat(64), at: new Date(now).toISOString() };
  engine.snapshots = async () => [snap('d', 0, [VERIFIED]), snap('7', 2 * day, sv1, host, vp), snap('9', 3 * day, [VERIFIED]), snap('6', 4 * day, sv1, host, vp), snap('5', 5 * day, sv1, 'otherhost123', vp)];
  await engine.retain();
  assert.deepEqual(forgot.sort(), ['6'.repeat(64), '9'.repeat(64)], 'the newest vault (7) stays, the older one (6) goes, another device\'s (5) is not this one\'s');
});

test('GA8: the staging folder is owner-only before any file exists in it; the file is made inside, then linked into place', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'secret-ga8-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const seen = [];
  const runner = async (file, args) => {
    if (path.basename(file) === 'whoami.exe') return { code: 0, stdout: '"pc\\me","S-1-5-21-1-2-3-1001"\r\n' };
    if (args.length === 1) return { code: 0, stdout: '' }; // r5 GE2: the listing read back after each grant
    const st = await fs.lstat(args[0]);
    seen.push({ name: path.basename(args[0]), dir: st.isDirectory(), size: st.isDirectory() ? (await fs.readdir(args[0])).length : st.size, grant: args.at(-1) });
    return { code: 0, stdout: '' };
  };
  const linked = [];
  const place = sv.makePlaceOwnerOnlyFile({ platform: 'win32', runner, link: async (a, b) => { linked.push([a, b]); return fs.link(a, b); } });
  const r = await place(path.join(root, 'id_x'), Buffer.from('-----BEGIN OPENSSH PRIVATE KEY-----secret'));
  // 1) the empty folder, inheritable owner access; 2) the empty file inside it, its own explicit owner access.
  assert.equal(seen.length, 2);
  assert.match(seen[0].name, /^~synk-sv-stage-[a-f0-9]{16}$/); assert.deepEqual([seen[0].dir, seen[0].size, seen[0].grant], [true, 0, '*S-1-5-21-1-2-3-1001:(OI)(CI)(F)']);
  assert.deepEqual([seen[1].name, seen[1].dir, seen[1].size, seen[1].grant], ['f', false, 0, '*S-1-5-21-1-2-3-1001:(R,W)']);
  assert.equal(path.dirname(linked[0][0]), path.join(root, seen[0].name), 'the file placed is the one made inside the protected folder');
  assert.equal(linked[0][1], path.join(root, 'id_x'));
  assert.equal(await fs.readFile(path.join(root, 'id_x'), 'utf8'), '-----BEGIN OPENSSH PRIVATE KEY-----secret');
  assert.equal(r.placed, path.join(root, 'id_x')); assert.equal(typeof r.ino, 'bigint');
  assert.deepEqual(await fs.readdir(root), ['id_x'], 'the staging folder is gone');
  // The source protects the folder before the file is made, and the file before its bytes go in.
  const src = require('node:fs').readFileSync(require.resolve('../src/secret-vault.cjs'), 'utf8');
  const body = src.slice(src.indexOf('return async function placeOwnerOnlyFile'));
  assert.ok(body.indexOf('await protectStage(stage)') < body.indexOf('await writeNew(staged'));
  const wn = src.slice(src.indexOf('const writeNew'));
  assert.ok(wn.indexOf('await before(fh)') < wn.indexOf('await fh.writeFile(data)'));
  if (WIN) {
    // The real thing: the placed secret has the owner alone, explicitly, nothing inherited.
    await sv.defaultPlaceOwnerOnlyFile(path.join(root, 'real_key'), Buffer.from('s'));
    const list = aces(path.join(root, 'real_key'));
    assert.equal(list.length, 1, list.join(' | ')); assert.match(list[0], /:\(R,W\)$/); assert.doesNotMatch(list[0], /\(I\)/);
  }
});

test('GA4 · GA9 · r3 GB5 · GB9: without hard links every vault file is refused (public ones too), never made empty at its final name', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'secret-ga9-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  for (const code of ['EXDEV', 'ENOSYS', 'EPERM']) {
    const place = sv.makePlaceOwnerOnlyFile({ link: async () => { throw Object.assign(new Error('no links'), { code }); } });
    await assert.rejects(place(path.join(root, 'id_k'), Buffer.from('key')), e => e.code === 'UNSUPPORTED_VOLUME_NO_ACL', code);
    assert.deepEqual(await fs.readdir(root), [], `${code}: no empty file left at the target, no staging folder`);
  }
  // A public file asked for as a plain one (the old `ownerOnly: false`) is owner-only all the same: no direct `wx` write (GB9).
  const noLink = sv.makePlaceOwnerOnlyFile({ link: async () => { throw Object.assign(new Error('no links'), { code: 'EXDEV' }); } });
  await assert.rejects(noLink(path.join(root, 'known_hosts'), Buffer.from('github.com ssh-ed25519 AAAA\n'), { ownerOnly: false }), e => e.code === 'UNSUPPORTED_VOLUME_NO_ACL');
  assert.deepEqual(await fs.readdir(root), [], 'nothing written at the public file\'s name either');
  // Someone else's file appears at the target between the check and the placing: never replaced, never removed.
  const racer = async (tmp, target) => { await fs.writeFile(target, 'theirs'); throw Object.assign(new Error('taken'), { code: 'EEXIST' }); };
  await assert.rejects(sv.makePlaceOwnerOnlyFile({ link: racer })(path.join(root, 'config.pub'), Buffer.from('mine'), { ownerOnly: false }), e => e.code === 'EXISTS');
  assert.equal(await fs.readFile(path.join(root, 'config.pub'), 'utf8'), 'theirs');
  await assert.rejects(sv.makePlaceOwnerOnlyFile({ link: async (tmp, target) => { await fs.writeFile(target, 'theirs2'); throw Object.assign(new Error('x'), { code: 'EXDEV' }); } })(path.join(root, 'cfg'), Buffer.from('mine')), e => e.code === 'UNSUPPORTED_VOLUME_NO_ACL');
  assert.equal(await fs.readFile(path.join(root, 'cfg'), 'utf8'), 'theirs2', 'their file is untouched');
  assert.deepEqual((await fs.readdir(root)).sort(), ['cfg', 'config.pub']);
  assert.doesNotMatch(require('node:fs').readFileSync(require.resolve('../src/secret-vault.cjs'), 'utf8'), /writeNew\(target/, 'no write on the final name anywhere');
  const src = require('node:fs').readFileSync(require.resolve('../src/secret-vault.cjs'), 'utf8');
  assert.doesNotMatch(src, /fs\.rename\(/, 'no rename anywhere');
  assert.doesNotMatch(src, /fs\.rm\(\s*(?:target|p\.result\.target|d\.result\.target)/, 'nothing removed by its final name');
});

test('GA10: a pair goes public key first; a private key whose place is taken meanwhile is told, and nothing is deleted by name', async t => {
  const f = await oldPc(t);
  const v = await sealed(f);
  const real = sv.makePlaceOwnerOnlyFile();
  // Another program saves its own id_ed25519 after the public key went and before the private key's placing.
  const home = path.join(f.root, 'race-home'); await fs.mkdir(home);
  const order = [];
  const racing = async (target, data, o) => {
    order.push(path.basename(target));
    if (!target.endsWith('.pub') && path.basename(target) === 'id_ed25519') await fs.writeFile(target, 'SOMEONE ELSES KEY');
    return real(target, data, o);
  };
  const r = await sv.restoreSecretVault(v, { recoveryCode: CODE, repositoryId: REPO, homeDir: home, mapPath: () => null, placeOwnerOnlyFile: racing, useDefaultSyncRoots: false });
  assert.deepEqual(order.slice(0, 2), ['id_ed25519.pub', 'id_ed25519'], 'public first');
  const pair = r.pairs.find(o => o.status !== 'restored');
  assert.deepEqual(pair, { pairId: pair.pairId, status: 'partial_concurrent', code: 'PAIR_CONCURRENT_CONFLICT', placed: ['.ssh/id_ed25519.pub'], failed: ['.ssh/id_ed25519'] });
  assert.deepEqual([r.status, r.code], ['partial_concurrent', 'PAIR_CONCURRENT_CONFLICT']);
  const by = Object.fromEntries(r.results.map(x => [x.relPath, x]));
  assert.deepEqual([by['.ssh/id_ed25519'].status, by['.ssh/id_ed25519'].error], ['skipped_exists', 'EXISTS']);
  assert.deepEqual([by['.ssh/id_ed25519.pub'].status, by['.ssh/id_ed25519.pub'].pairPartial], ['restored', 'PAIR_CONCURRENT_CONFLICT']);
  assert.equal(await fs.readFile(path.join(home, '.ssh', 'id_ed25519'), 'utf8'), 'SOMEONE ELSES KEY', 'their key is never deleted');
  assert.equal(await fs.readFile(path.join(home, '.ssh', 'id_ed25519.pub'), 'utf8'), f.pair.pub, 'the public key placed stays, said so');
  // Any other failure of the private key: partial, still nothing removed.
  const home2 = path.join(f.root, 'eio-home'); await fs.mkdir(home2);
  const eio = async (target, data, o) => { if (path.basename(target) === 'id_ed25519') throw Object.assign(new Error('disk'), { code: 'EIO' }); return real(target, data, o); };
  const r2 = await sv.restoreSecretVault(v, { recoveryCode: CODE, repositoryId: REPO, homeDir: home2, mapPath: () => null, placeOwnerOnlyFile: eio, useDefaultSyncRoots: false });
  assert.deepEqual([r2.status, r2.code], ['partial', 'PAIR_PARTIAL_PLACED']);
  assert.equal(await fs.readFile(path.join(home2, '.ssh', 'id_ed25519.pub'), 'utf8'), f.pair.pub);
  // The public key fails: the private key is never attempted.
  const home3 = path.join(f.root, 'pub-fail'); await fs.mkdir(home3);
  const tried = [];
  const pubFails = async (target, data, o) => { tried.push(path.basename(target)); if (target.endsWith('.pub')) throw Object.assign(new Error('disk'), { code: 'EIO' }); return real(target, data, o); };
  const r3 = await sv.restoreSecretVault(v, { recoveryCode: CODE, repositoryId: REPO, homeDir: home3, mapPath: () => null, placeOwnerOnlyFile: pubFails, useDefaultSyncRoots: false });
  assert.ok(!tried.includes('id_ed25519'), tried.join());
  assert.equal(await fs.stat(path.join(home3, '.ssh', 'id_ed25519')).then(() => true, () => false), false);
  assert.equal(r3.status, 'done');
});

test('GA11: this PC\'s OneDrive is refused whatever sync roots are named; only a test can turn that off', async t => {
  const f = await oldPc(t);
  const v = await sealed(f);
  const od = path.join(f.root, 'OneDrive - Company'), other = path.join(f.root, 'Dropbox'), home = path.join(f.root, 'new-home');
  await fs.mkdir(path.join(od, 'app'), { recursive: true }); await fs.mkdir(other); await fs.mkdir(home);
  const env = { OneDriveCommercial: od };
  const envStatus = async opts => (await sv.restoreSecretVault(v, { recoveryCode: CODE, repositoryId: REPO, homeDir: home, mapPath: () => path.join(od, 'app', '.env'), env, ...opts })).results.find(x => x.kind === 'env_file').status;
  assert.equal(await envStatus({}), 'skipped_unsafe_target', 'not named');
  assert.equal(await envStatus({ syncRoots: [] }), 'skipped_unsafe_target', 'an empty list does not drop it');
  assert.equal(await envStatus({ syncRoots: [other] }), 'skipped_unsafe_target', 'another sync folder named does not drop it');
  // A folder in it whose name starts with two dots is in it too (GA8 of the first review).
  await fs.mkdir(path.join(od, '..팀'));
  const r2 = await sv.restoreSecretVault(v, { recoveryCode: CODE, repositoryId: REPO, homeDir: home, mapPath: () => path.join(od, '..팀', '.env'), env, syncRoots: [] });
  assert.equal(r2.results.find(x => x.kind === 'env_file').status, 'skipped_unsafe_target');
  assert.deepEqual((await filesUnder(od)).filter(p => p.endsWith('.env')), []);
  // The kit's place: the same rule.
  await assert.rejects(rc.assertSafeKitPath(path.join(od, rc.KIT_NAME), { syncRoots: [other], includeSystemSyncRoots: false, env }), e => e.code === 'UNSAFE_KIT_PATH');
  await assert.rejects(rc.assertSafeKitPath(path.join(od, rc.KIT_NAME), { syncRoots: [], includeSystemSyncRoots: false, env }), e => e.code === 'UNSAFE_KIT_PATH');
  assert.equal(await rc.assertSafeKitPath(path.join(od, rc.KIT_NAME), { includeSystemSyncRoots: false, useDefaultSyncRoots: false, env }), path.join(od, rc.KIT_NAME));
  // Turned off on purpose (tests only): the place is allowed.
  const h3 = path.join(f.root, 'h3'); await fs.mkdir(h3);
  const r3 = await sv.restoreSecretVault(v, { recoveryCode: CODE, repositoryId: REPO, homeDir: h3, mapPath: () => path.join(od, 'app', '.env'), env, useDefaultSyncRoots: false });
  assert.equal(r3.results.find(x => x.kind === 'env_file').status, 'restored');
});

test('GA9: a profile .env or key file whose project folder is not there is skipped, never given a new folder', async t => {
  const f = await oldPc(t);
  await fs.mkdir(path.join(f.home, 'Documents', 'project'), { recursive: true });
  await fs.writeFile(path.join(f.home, 'Documents', 'project', '.env'), 'TOKEN=abc\n');
  await fs.writeFile(path.join(f.home, 'Documents', 'project', 'keys.json'), '{"k":"v"}');
  const items = [...f.items, { kind: 'env_file', path: 'Documents/project/.env' }, { kind: 'api_key_file', path: 'Documents/project/keys.json' }];
  const { entries } = await sv.collectSecretEntries({ items, homeDir: f.home });
  const v = sv.encryptSecretVault({ entries, recoveryCode: CODE, repositoryId: REPO, deviceId: DEVICE });
  const home = path.join(f.root, 'fresh-home'); await fs.mkdir(home);
  const r = await sv.restoreSecretVault(v, { recoveryCode: CODE, repositoryId: REPO, homeDir: home, mapPath: () => null, syncRoots: [] });
  const by = Object.fromEntries(r.results.map(x => [x.relPath, x.status]));
  assert.equal(by['Documents/project/.env'], 'skipped_missing_parent');
  assert.equal(by['Documents/project/keys.json'], 'skipped_missing_parent');
  assert.equal(by['.ssh/id_ed25519'], 'restored', '~/.ssh itself may be made for the SSH files');
  assert.equal(await fs.stat(path.join(home, 'Documents')).then(() => true, () => false), false, 'no project folder made');
  // With the project there, they go.
  await fs.mkdir(path.join(home, 'Documents', 'project'), { recursive: true });
  const again = await sv.restoreSecretVault(v, { recoveryCode: CODE, repositoryId: REPO, homeDir: home, mapPath: () => null, syncRoots: [] });
  assert.equal(again.results.find(x => x.relPath === 'Documents/project/.env').status, 'restored');
});

test('GA22: one unreadable file is that item\'s refusal; the rest are still collected', async t => {
  const f = await oldPc(t);
  const locked = path.join(f.home, '.ssh', 'deploy_key');
  let unlock;
  if (WIN) {
    const sid = await sv.currentSid();
    const icacls = path.join(process.env.SystemRoot, 'System32', 'icacls.exe');
    assert.equal(spawnSync(icacls, [locked, '/deny', `*${sid}:(R)`]).status, 0);
    unlock = async () => { spawnSync(icacls, [locked, '/remove:d', `*${sid}`]); };
  } else {
    if (process.getuid?.() === 0) return; // root reads anything
    await fs.chmod(locked, 0);
    unlock = () => fs.chmod(locked, 0o600);
  }
  const items = [{ kind: 'ssh_private_key', path: '.ssh/deploy_key' }, ...f.items.filter(i => i.path !== '.ssh/deploy_key')];
  let entries, rejected;
  try { ({ entries, rejected } = await sv.collectSecretEntries({ items, homeDir: f.home })); } finally { await unlock(); }
  assert.equal(entries.length, 5, 'the files after the locked one are read');
  assert.deepEqual(rejected.map(r => [r.path, r.reason]), [['.ssh/deploy_key', 'unreadable']]);
  assert.match(rejected[0].error, /^E[A-Z]+$/);
  // A file gone between choosing and reading (readItem's own failure) is caught the same way.
  const gone = await sv.collectSecretEntries({ items: [{ kind: 'api_key_file', path: 'missing.json' }, f.items[3]], homeDir: f.home });
  assert.deepEqual([gone.entries.length, gone.rejected[0].reason], [1, 'missing']);
});

// ---- r3 (Fable 5.2 설계 검토 · GPT r3 지적표) 회귀 시험.

/**
 * A BackupEngine on a fake restic that keeps every snapshot (stdin ones too, so a vault and a list are listed back), with
 * `ctl` to make the next plain backup fail and to see the job each restic call ran in.
 */
async function richFixture(t, { cloud = false } = {}) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'secret-rich-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const source = path.join(root, 'source'), target = path.join(root, 'target'), keys = path.join(root, 'keys');
  await Promise.all([source, target, keys].map(p => fs.mkdir(p)));
  await fs.writeFile(path.join(source, 'work.txt'), 'hello');
  const ctl = { failBackup: false, jobs: [], backups: [], snapshots: [], forgot: [], lists: [], retagged: [] };
  let clock = Date.now();
  const push = (args, paths) => { const s = { id: crypto.randomBytes(32).toString('hex'), time: new Date(clock += 1000).toISOString(), hostname: args[args.indexOf('--host') + 1], paths, tags: args[args.indexOf('--tag') + 1].split(','), summary: { total_files_processed: 1, total_bytes_processed: 5 } }; ctl.snapshots.push(s); return s; };
  const engine = new BackupEngine({ stateDir: path.join(root, 'state'), resticPath: 'fixture', secretStore: { encrypt: x => Buffer.from(x), decrypt: b => b.toString() }, runner: async (args, opts = {}) => {
    ctl.jobs.push([args[0], engine.job?.kind || null]);
    if (args[0] === 'cat') return JSON.stringify({ id: 'd'.repeat(64) });
    if (args[0] === 'ls') { await opts.consumeStdout?.(require('node:stream').Readable.from([Buffer.from('')])); return ''; }
    if (args[0] === 'diff') { await opts.consumeStdout?.(require('node:stream').Readable.from([Buffer.from('{"message_type":"statistics","removed":{"files":0,"others":0}}\n')])); return ''; }
    if (args[0] === 'backup' && args.includes('--stdin')) { const s = push(args, [`/${args[args.indexOf('--stdin-filename') + 1]}`]); return `{"message_type":"summary","snapshot_id":"${s.id}"}\n`; }
    if (args[0] === 'backup') {
      ctl.backups.push(seenArgs(args));
      if (args.includes('--files-from-raw')) ctl.lists.push(await fs.readFile(args[args.indexOf('--files-from-raw') + 1], 'utf8'));
      if (ctl.failBackup) throw Object.assign(new Error('restic failed'), { exitCode: 1 });
      push(args, args.includes('--') ? args.slice(args.indexOf('--') + 1) : []); return '';
    }
    if (args[0] === 'snapshots') { const tags = args[args.indexOf('--tag') + 1].split(','); return JSON.stringify(ctl.snapshots.filter(s => tags.every(x => s.tags.includes(x)))); }
    // r4 GF4: restic stores a tag change as a new snapshot with a new ID and drops the old one.
    if (args[0] === 'tag') { const s = ctl.snapshots.find(x => x.id === args.at(-1)); for (let i = 1; i < args.length - 1; i++) { if (args[i] === '--add') s.tags.push(args[++i]); else if (args[i] === '--remove') { const x = args[++i]; s.tags = s.tags.filter(y => y !== x); } } ctl.retagged.push([s.id, s.id = crypto.randomBytes(32).toString('hex')]); }
    if (args[0] === 'forget') { ctl.forgot.push(...args.slice(1)); ctl.snapshots = ctl.snapshots.filter(s => !args.includes(s.id)); }
    return '';
  } });
  await engine.open();
  await engine.setup({ sources: [source], parent: target });
  await engine.saveRecoveryKit(path.join(keys, 'kit.json'));
  return { root, source, engine, ctl };
}
/** Collects and stores a vault of `files` (api_key_file each) for the fixture's engine. */
async function sealFiles(f, files) {
  const { entries } = await sv.collectSecretEntries({ items: files.map(p => ({ kind: 'api_key_file', path: p })), homeDir: path.dirname(f.source) });
  return sv.storeSecretVault(f.engine, { entries, recoveryCode: CODE, deviceId: DEVICE });
}

test('r3 GB4: sign-in files are refused by renamed folders, CODEX_HOME and their content — when collected and when restored', async t => {
  const f = await oldPc(t);
  const custom = path.join(f.root, 'codex-profiles', 'work');
  const files = {
    '.codex-work/auth.json': '{"OPENAI_API_KEY":null}',
    'claude-alt/.credentials.json': '{}',
    '.gemini2/google_accounts.json': '{}',
    'gemini-old/oauth_creds.json': '{}',
    'keys/claude-copy.json': JSON.stringify({ claudeAiOauth: { accessToken: 'a', refreshToken: 'r' } }),
    'keys/codex-copy.json': JSON.stringify({ auth_mode: 'chatgpt', OPENAI_API_KEY: null }),
    'keys/codex-tokens.json': JSON.stringify({ tokens: { id_token: 'x', refresh_token: 'y' } }),
    'keys/google.json': JSON.stringify({ refresh_token: 'r', access_token: 'a', client_id: 'c', token_uri: 'https://oauth2.googleapis.com/token' }),
    'keys/accounts.json': JSON.stringify({ active: 'me@example.com', old: [] }),
    'keys/plain-api.json': JSON.stringify({ apiKey: 'not a sign-in', refresh_token: 'only-one-field' }),
  };
  for (const [rel, text] of Object.entries(files)) { await fs.mkdir(path.dirname(path.join(f.home, rel)), { recursive: true }); await fs.writeFile(path.join(f.home, rel), text); }
  await fs.mkdir(custom, { recursive: true }); await fs.writeFile(path.join(custom, 'auth.json'), '{"OPENAI_API_KEY":null}');
  const items = [...Object.keys(files).map(p => ({ kind: 'api_key_file', path: p })), { kind: 'api_key_file', path: path.join(custom, 'auth.json') }];
  const { entries, rejected } = await sv.collectSecretEntries({ items, homeDir: f.home, env: { CODEX_HOME: custom } });
  assert.deepEqual(entries.map(e => e.relPath), ['keys/plain-api.json'], 'only the file that is not a sign-in');
  assert.ok(rejected.every(r => r.reason === 'ai_login_token'), JSON.stringify(rejected));
  assert.equal(rejected.length, 10);
  // Without CODEX_HOME that profile's auth.json is not known by name (it is an ordinary-looking file): the env is what tells.
  assert.equal((await sv.collectSecretEntries({ items: [{ kind: 'api_key_file', path: path.join(custom, 'auth.json') }], homeDir: f.home, env: {} })).entries.length, 1);
  // The plain backup leaves CODEX_HOME's auth.json out too, by its exact path.
  const ex = aiLoginExcludes({ CODEX_HOME: custom });
  assert.deepEqual(ex.slice(0, AI_LOGIN_EXCLUDES.length), [...AI_LOGIN_EXCLUDES]);
  assert.deepEqual(ex.slice(AI_LOGIN_EXCLUDES.length), ['--iexclude', secretPathPattern(path.join(custom, 'auth.json'))]);
  assert.deepEqual(aiLoginExcludes({}), [...AI_LOGIN_EXCLUDES]);
  // An older vault that holds one (sealed by hand here): restore never puts it back, by path or by content.
  const data = s => Buffer.from(s);
  const sealedOld = sv.encryptSecretVault({ recoveryCode: CODE, repositoryId: REPO, deviceId: DEVICE, entries: [
    { kind: 'api_key_file', base: 'profile', relPath: '.codex/auth.json', originalPath: path.join(f.home, '.codex', 'auth.json'), data: data('{"x":1}') },
    { kind: 'api_key_file', base: 'profile', relPath: 'keys/renamed.json', originalPath: path.join(f.home, 'keys', 'renamed.json'), data: data(files['keys/claude-copy.json']) },
    { kind: 'api_key_file', base: 'profile', relPath: 'keys/fine.json', originalPath: path.join(f.home, 'keys', 'fine.json'), data: data('{"apiKey":"k"}') },
  ] });
  const home = path.join(f.root, 'restore-home'); await fs.mkdir(path.join(home, 'keys'), { recursive: true }); await fs.mkdir(path.join(home, '.codex'));
  const r = await sv.restoreSecretVault(sealedOld, { recoveryCode: CODE, repositoryId: REPO, homeDir: home, mapPath: () => null, useDefaultSyncRoots: false });
  assert.deepEqual(r.results.map(x => [x.relPath, x.status]), [['.codex/auth.json', 'skipped_unsafe_target'], ['keys/renamed.json', 'skipped_unsafe_target'], ['keys/fine.json', 'restored']]);
  assert.deepEqual((await filesUnder(home)).map(p => path.relative(home, p)), [path.join('keys', 'fine.json')]);
});

test('r3 GB5: a public key or known_hosts file must be one on every line — a key or token filed as one is refused', async t => {
  const f = await oldPc(t);
  const third = sshPair();
  const put = async (name, text) => { await fs.writeFile(path.join(f.home, '.ssh', name), text); return name; };
  const cases = [
    ['ssh_public_key', await put('two.pub', f.pair.pub + third.pub), null],
    ['ssh_public_key', await put('mixed.pub', f.pair.pub + f.pair.priv), 'bad_public_key'],
    ['ssh_public_key', await put('junk.pub', f.pair.pub + 'API_KEY=sk-abcdefghijklmnop1234\n'), 'bad_public_key'],
    ['ssh_public_key', await put('comment.pub', f.pair.pub.trim() + ' ghp_abcdefghijklmnopqrstuvwxyz0123\n'), 'bad_public_key'],
    ['ssh_public_key', await put('empty.pub', '# nothing here\n\n'), 'bad_public_key'],
    ['ssh_known_hosts', await put('kh_ok', `@cert-authority *.example.com ${third.pub.split(' ').slice(0, 2).join(' ')}\n|1|abc=|def= ${f.pair.pub.split(' ').slice(0, 2).join(' ')}\n`), null],
    ['ssh_known_hosts', await put('kh_badblob', 'github.com ssh-ed25519 AAAA\n'), 'bad_known_hosts'],
    ['ssh_known_hosts', await put('kh_secret', f.pair.priv), 'bad_known_hosts'],
    ['ssh_known_hosts', await put('kh_token', `github.com ${f.pair.pub.split(' ').slice(0, 2).join(' ')}\nsk-abcdefghijklmnopqrstuvwxyz\n`), 'bad_known_hosts'],
    ['ssh_known_hosts', await put('kh_typemismatch', `github.com ssh-rsa ${f.pair.pub.split(' ')[1]}\n`), 'bad_known_hosts'],
  ];
  const { entries, rejected } = await sv.collectSecretEntries({ items: cases.map(([kind, p]) => ({ kind, path: `.ssh/${p}` })), homeDir: f.home });
  assert.deepEqual(entries.map(e => path.basename(e.relPath)), cases.filter(c => !c[2]).map(c => c[1]));
  assert.deepEqual(rejected.map(r => [path.basename(r.path), r.reason]), cases.filter(c => c[2]).map(c => [c[1], c[2]]));
  assert.equal(entries[0].sshFingerprint, f.pair.fingerprint, 'the first key\'s fingerprint');
  assert.equal(sv.publicFileFingerprint('sk-ecdsa-sha2-nistp256@openssh.com AAAA'), null, 'a security-key type with a bad blob is no key');
});

test('r3 GB8: a sync error other than EINVAL · ENOTSUP fails the placing and leaves nothing at the target', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'secret-gb8-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const probe = await fs.open(path.join(root, 'probe'), 'w'); const proto = Object.getPrototypeOf(probe); await probe.close(); await fs.rm(path.join(root, 'probe'));
  const real = proto.sync;
  t.after(() => { proto.sync = real; });
  for (const [code, ok] of [['EIO', false], ['ENOSPC', false], ['EINVAL', true], ['ENOTSUP', true]]) {
    proto.sync = async function () { throw Object.assign(new Error(code), { code }); };
    const target = path.join(root, `key-${code}`);
    try {
      if (ok) await sv.defaultPlaceOwnerOnlyFile(target, Buffer.from('k'));
      else await assert.rejects(sv.defaultPlaceOwnerOnlyFile(target, Buffer.from('k')), e => e.code === code, code);
    } finally { proto.sync = real; }
    assert.equal(await fs.stat(target).then(() => true, () => false), ok, `${code}: placed ${ok}`);
  }
  assert.deepEqual((await fs.readdir(root)).filter(n => n.startsWith('~synk-sv-')), [], 'no staging folder left');
});

test('r3 GB3: places are compared as the file system names them — 8.3 short names, subst and junctions are seen through; PLACED_ELSEWHERE is told, never deleted', async t => {
  const f = await oldPc(t);
  const v = await sealed(f);
  const home = path.join(f.root, 'gb3-home'); await fs.mkdir(home);
  const envStatus = async (mapTo, opts) => (await sv.restoreSecretVault(v, { recoveryCode: CODE, repositoryId: REPO, homeDir: home, mapPath: () => mapTo, useDefaultSyncRoots: false, ...opts })).results.find(x => x.kind === 'env_file').status;
  // A junction into a sync folder, named by its own path: the real folder is inside.
  const sync = path.join(f.root, 'SyncedDrive'); await fs.mkdir(path.join(sync, 'app'), { recursive: true });
  const via = path.join(f.root, 'looks-local'); await fs.symlink(sync, via, 'junction');
  assert.equal(await rc.canonicalPath(path.join(via, 'app', 'not-yet', '.env')), path.join(await rc.realpathNative(sync), 'app', 'not-yet', '.env'));
  assert.equal(await envStatus(path.join(via, 'app', '.env'), { syncRoots: [sync] }), 'skipped_unsafe_target');
  // The placing itself checks the real folder too, before anything is written.
  await assert.rejects(sv.defaultPlaceOwnerOnlyFile(path.join(sync, 'app', 'x.env'), Buffer.from('s'), { syncRoots: [via] }), e => e.code === 'UNSAFE_TARGET');
  assert.deepEqual(await fs.readdir(path.join(sync, 'app')), []);
  if (WIN) {
    // An 8.3 short name of a real folder of this PC (nothing is written there: the folder below it does not exist).
    const docs = path.join(os.homedir(), 'Documents'), short = path.join(os.homedir(), 'DOCUME~1');
    const real = await rc.realpathNative(short).catch(() => null);
    if (real && real.toLowerCase() === (await rc.realpathNative(docs).catch(() => '')).toLowerCase()) {
      assert.equal(await envStatus(path.join(short, 'synk-no-such-folder', '.env'), { syncRoots: [docs] }), 'skipped_unsafe_target', 'DOCUME~1 is Documents');
      assert.equal(await envStatus(path.join(docs, 'synk-no-such-folder', '.env'), { syncRoots: [short] }), 'skipped_unsafe_target', 'and the other way round');
      await assert.rejects(rc.assertSafeKitPath(path.join(short, 'synk-no-such-folder', rc.KIT_NAME), { syncRoots: [docs], useDefaultSyncRoots: false, includeSystemSyncRoots: false }), e => e.code === 'UNSAFE_KIT_PATH');
    } else t.diagnostic('no 8.3 short name for Documents on this PC: that part is not run');
    // A subst drive onto the sync folder's parent.
    const substExe = path.join(process.env.SystemRoot, 'System32', 'subst.exe');
    const letter = 'ZYXWVUTSRQ'.split('').find(l => !require('node:fs').existsSync(`${l}:\\`));
    if (letter && spawnSync(substExe, [`${letter}:`, f.root]).status === 0) {
      t.after(() => unsubst(letter, f.root));
      const viaDrive = `${letter}:\\SyncedDrive\\app\\.env`;
      assert.equal(await envStatus(viaDrive, { syncRoots: [sync] }), 'skipped_unsafe_target', 'subst drive');
      assert.equal(await envStatus(path.join(sync, 'app', '.env'), { syncRoots: [`${letter}:\\SyncedDrive`] }), 'skipped_unsafe_target', 'root given by the subst drive');
      await assert.rejects(rc.assertSafeKitPath(`${letter}:\\SyncedDrive\\${rc.KIT_NAME}`, { syncRoots: [sync], useDefaultSyncRoots: false, includeSystemSyncRoots: false }), e => e.code === 'UNSAFE_KIT_PATH');
    } else t.diagnostic('no free drive letter for subst: that part is not run');
  }
  // The file ends up somewhere else than checked (here: the name became a junction to another folder as it was linked).
  const place = path.join(f.root, 'place'), elsewhere = path.join(f.root, 'elsewhere');
  await fs.mkdir(place); await fs.mkdir(elsewhere);
  const swapped = sv.makePlaceOwnerOnlyFile({ link: async () => { await fs.symlink(elsewhere, path.join(place, 'id_x'), 'junction'); } });
  await assert.rejects(swapped(path.join(place, 'id_x'), Buffer.from('secret')), e => e.code === 'PLACED_ELSEWHERE');
  assert.equal((await fs.lstat(path.join(place, 'id_x'))).isSymbolicLink(), true, 'what stands there is not removed by name');
  assert.deepEqual((await fs.readdir(place)).filter(n => n.startsWith('~synk-sv-')), [], 'the staging folder went');
});

test('r3 GB1: a file changed, gone or made a link after it was collected is not sealed by its old bytes', async t => {
  const f = await oldPc(t);
  const keyFile = path.join(f.proj, 'keys.json'); await fs.writeFile(keyFile, '{"k":"old"}');
  const collect = async () => (await sv.collectSecretEntries({ items: [{ kind: 'api_key_file', path: keyFile }, { kind: 'ssh_private_key', path: '.ssh/deploy_key' }], homeDir: f.home })).entries;
  // r4 GF7: one made a link — to a copy holding the very same old bytes — is changed too, never followed.
  const sameOld = path.join(f.root, 'same-old.json'); await fs.writeFile(sameOld, '{"k":"old"}');
  const sameOldDir = path.join(f.root, 'same-old-dir'); await fs.mkdir(sameOldDir, { recursive: true });
  const toLink = async () => { await fs.rm(keyFile); try { await fs.symlink(sameOld, keyFile, 'file'); } catch { await fs.symlink(sameOldDir, keyFile, 'junction'); } };
  for (const change of [async () => fs.writeFile(keyFile, '{"k":"new key"}'), async () => fs.rm(keyFile), async () => { await fs.rm(keyFile); await fs.mkdir(keyFile); }, toLink]) {
    await fs.rm(keyFile, { recursive: true, force: true }); await fs.writeFile(keyFile, '{"k":"old"}');
    const entries = await collect();
    await change();
    const { engine, runs } = storeStub();
    await assert.rejects(sv.storeSecretVault(engine, { entries, recoveryCode: CODE, deviceId: DEVICE }), e => e.code === 'VAULT_SOURCE_CHANGED');
    assert.equal(runs.length, 0, 'nothing uploaded');
    assert.deepEqual([engine.config.secretVaultSaved, engine.config.secretVaultPaths, engine.config.lastSecretVault, engine.saved], [undefined, undefined, undefined, 0]);
  }
});

test('r3 GB2 · Fable 축 1-5: another repository number is refused before anything; the vault is stored as an engine job, never on a read-only connection', async t => {
  const f = await oldPc(t);
  const { entries } = await sv.collectSecretEntries({ items: [{ kind: 'ssh_private_key', path: '.ssh/deploy_key' }], homeDir: f.home });
  const { engine, runs } = storeStub();
  await assert.rejects(sv.storeSecretVault(engine, { entries, recoveryCode: CODE, deviceId: DEVICE, repositoryId: 'c'.repeat(64) }), e => e.code === 'REPO_MISMATCH');
  assert.deepEqual([runs.length, engine.saved, engine.config.lastSecretVault], [0, 0, undefined]);
  // The same number is fine; what is sealed is for the engine's repository.
  await sv.storeSecretVault(engine, { entries, recoveryCode: CODE, deviceId: DEVICE, repositoryId: REPO });
  assert.equal(JSON.parse(runs[0][1].stdinText).repositoryId, REPO);
  // A stand-in that says it is a restore connection is refused.
  const ro = storeStub(); ro.engine.config.mode = 'restore';
  await assert.rejects(sv.storeSecretVault(ro.engine, { entries, recoveryCode: CODE, deviceId: DEVICE }), e => e.code === 'NOT_BACKUP');
  // A real engine: the upload runs inside its `vault` job; read-only and restore connections are refused.
  const rich = await richFixture(t);
  const keyFile = path.join(rich.source, 'k.json'); await fs.writeFile(keyFile, '{}');
  await sealFiles(rich, [keyFile]);
  assert.deepEqual(rich.ctl.jobs.filter(([verb]) => verb === 'backup'), [['backup', 'vault']]);
  assert.equal(rich.engine.getState().lastSecretVault.sealedFiles[0].path, keyFile);
  rich.engine.config.readOnly = true;
  await assert.rejects(sealFiles(rich, [keyFile]), e => e.code === 'NOT_BACKUP');
  rich.engine.config.readOnly = false;
  // A repository mismatch through the engine is its job's failure, told as the vault's own, not the backups'.
  const { entries: e2 } = await sv.collectSecretEntries({ items: [{ kind: 'api_key_file', path: keyFile }], homeDir: rich.source });
  await assert.rejects(sv.storeSecretVault(rich.engine, { entries: e2, recoveryCode: CODE, deviceId: DEVICE, repositoryId: 'c'.repeat(64) }), e => e.code === 'REPO_MISMATCH');
  assert.equal(rich.engine.getState().lastSecretVaultError.code, 'REPO_MISMATCH');
  assert.equal(rich.engine.getState().lastError, null, 'the backups are not marked failed');
});

test('r3 GA2 · Fable 축 1: a sealed file changed since the vault never stops the backup — it stays left out, and the state and warning say so', async t => {
  const f = await richFixture(t);
  await f.engine.backupNow();
  await f.engine.enableSecretVault();
  const keyFile = path.join(f.source, 'k.json'), envFile = path.join(f.source, '.env');
  await fs.writeFile(keyFile, '{"k":1}'); await fs.writeFile(envFile, 'A=1\n');
  await sealFiles(f, [keyFile, envFile]);
  await f.engine.backupNow();
  assert.equal(f.engine.getState().secretVaultStale, null, 'unchanged: nothing to say');
  // The person replaces the key in .env: the backup goes on, the file stays left out, the state names it.
  await fs.writeFile(envFile, 'A=2\n');
  await f.engine.backupNow();
  const stale = f.engine.getState().secretVaultStale;
  assert.deepEqual([stale.paths, stale.unreadable], [[envFile], []]);
  assert.ok(Date.parse(stale.since));
  assert.ok(secretExcludes(f.ctl.backups.at(-1)).includes(envFile), 'still left out of the plain backup');
  assert.match(f.engine.getState().warning, /금고에 담은 비밀 파일 1개가 봉인한 뒤 바뀌었습니다/);
  const since = stale.since;
  await f.engine.backupNow();
  assert.equal(f.engine.getState().secretVaultStale.since, since, 'first seen time kept');
  // A file deleted is fine: the vault holds it.
  await fs.writeFile(envFile, 'A=1\n'); await fs.rm(keyFile);
  await f.engine.backupNow();
  assert.equal(f.engine.getState().secretVaultStale, null);
  // A file made a folder (or a link) is changed, never followed.
  await fs.mkdir(keyFile);
  await f.engine.backupNow();
  assert.deepEqual(f.engine.getState().secretVaultStale.paths, [keyFile]);
  await fs.rm(keyFile, { recursive: true });
  // A vault stored before sealedFiles (r1 ~ r3): every sealed path counts as changed until it is sealed again.
  delete f.engine.config.lastSecretVault.sealedFiles;
  await f.engine.backupNow();
  assert.deepEqual(f.engine.getState().secretVaultStale.paths.sort(), [envFile, keyFile].sort());
  // Sealed again: cleared.
  await fs.writeFile(keyFile, '{"k":2}');
  await sealFiles(f, [keyFile, envFile]);
  assert.equal(f.engine.getState().secretVaultStale, null);
  if (WIN) {
    // One that cannot be read is 「not confirmed」, kept apart from 「changed」.
    const sid = await sv.currentSid(), icacls = path.join(process.env.SystemRoot, 'System32', 'icacls.exe');
    assert.equal(spawnSync(icacls, [envFile, '/deny', `*${sid}:(R)`]).status, 0);
    try { await f.engine.backupNow(); } finally { spawnSync(icacls, [envFile, '/remove:d', `*${sid}`]); }
    assert.deepEqual([f.engine.getState().secretVaultStale.paths, f.engine.getState().secretVaultStale.unreadable], [[], [envFile]]);
    assert.match(f.engine.getState().warning, /확인하지 못했습니다/);
  }
});

test('r3 GA5: with the vault on and not sealed yet, a sample restore, pause and resume still work; only new backups wait', async t => {
  const f = await richFixture(t);
  await f.engine.backupNow();
  f.engine.config.automatic = true;
  await f.engine.enableSecretVault();
  await assert.doesNotReject(f.engine.probeRestore());
  await assert.doesNotReject(f.engine.pauseAutomatic(60));
  await assert.doesNotReject(f.engine.resumeAutomatic());
  await assert.rejects(f.engine.backupNow(), e => e.code === 'SECRET_VAULT_NOT_SEALED');
  await assert.rejects(f.engine.protectNow({ registerStartup: async () => true }), e => e.code === 'SECRET_VAULT_NOT_SEALED');
  await assert.rejects(f.engine.backupBody(), e => e.code === 'SECRET_VAULT_NOT_SEALED');
  // A fill makes a backup too: refused before anything is read (r5 GC5: told as waiting for the seal, not as a failed fill).
  const vol = f.source.slice(0, 2).toUpperCase(), shadow = vol + '\\synk-shadow-test';
  f.engine.config.lastPartial = { id: 'f'.repeat(64), volumes: [vol] };
  f.engine.cachedList = async () => ({ v: 1, unreadable: [path.join(f.source, 'work.txt')], cut: false });
  const before = [f.ctl.backups.length, f.ctl.lists.length];
  // r4 GF8: the reason is the unsealed vault itself, with a real link handed in, and no backup or list is made.
  await assert.rejects(f.engine.fillBody([{ volume: vol, root: shadow }]), e => e.code === 'SECRET_VAULT_NOT_SEALED');
  const lastFill = f.engine.config.lastFill;
  assert.deepEqual(await f.engine.fillNow({ links: [{ volume: vol, root: shadow }] }), { outcome: 'skipped', reason: 'vault-not-sealed' });
  assert.equal(f.engine.config.lastFill, lastFill, 'no attempt noted: the partial snapshot is still filled once the vault is sealed');
  assert.equal(f.engine.fillDue(), null, 'no fill asked while the first seal waits');
  assert.deepEqual([f.ctl.backups.length, f.ctl.lists.length], before, 'nothing read, nothing backed up');
});

test('r3 GA4 · GB7: secretVaultArgs writes nothing; a failed first excluding backup notes no switch; a confirmed one notes its own snapshot', async t => {
  const f = await richFixture(t);
  await f.engine.backupNow();
  const plainAt = f.engine.config.lastBackup.at;
  await f.engine.enableSecretVault();
  const keyFile = path.join(f.source, 'k.json'); await fs.writeFile(keyFile, '{}');
  await sealFiles(f, [keyFile]);
  const before = JSON.stringify(f.engine.config);
  assert.deepEqual(f.engine.secretVaultArgs(), ['--iexclude', secretPathPattern(keyFile)]);
  assert.equal(JSON.stringify(f.engine.config), before, 'no setting written by asking for the excludes');
  f.ctl.failBackup = true;
  await assert.rejects(f.engine.backupNow());
  assert.deepEqual([f.engine.config.secretVaultExcludedSince, f.engine.config.secretVaultExcludedSnapshot], [undefined, undefined], 'a run that failed notes nothing');
  assert.notEqual(f.engine.getState().secretVaultPriorPlain, null);
  assert.equal(f.engine.getState().secretVaultPriorPlain.priorPlainExpiresAt, null, 'no end promised while the old one is still the latest');
  f.ctl.failBackup = false;
  await f.engine.backupNow();
  const s = f.ctl.snapshots.find(x => x.id === f.engine.config.lastBackup.id);
  assert.ok(s, 'the backup noted is one still listed (its ID after the tag change)');
  assert.ok(f.ctl.retagged.some(([, now]) => now === s.id) && !f.ctl.retagged.some(([was]) => was === f.engine.config.secretVaultExcludedSnapshot.id), 'r4 GF4: the switch names the ID after the tag change, not the one restic dropped');
  assert.deepEqual(f.engine.config.secretVaultExcludedSnapshot, { id: s.id, at: s.time });
  assert.equal(f.engine.config.secretVaultExcludedSince, s.time);
  assert.equal(f.engine.config.lastPlainBeforeVaultAt, plainAt);
  // A later run does not move it.
  await f.engine.backupNow();
  assert.equal(f.engine.config.secretVaultExcludedSince, s.time);
});

/** A real retain() over a list handed in, with this engine as the host: what it forgets, and the vault notes it writes. */
async function retainFixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'secret-retain3-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const source = path.join(root, 'source'), target = path.join(root, 'target');
  await Promise.all([source, target].map(p => fs.mkdir(p)));
  const ran = [], ctl = { failPrune: false };
  const engine = new BackupEngine({ stateDir: path.join(root, 'state'), resticPath: 'fixture', secretStore: { encrypt: x => Buffer.from(x), decrypt: b => b.toString() }, runner: async (args, opts = {}) => {
    if (args[0] === 'cat') return JSON.stringify({ id: 'd'.repeat(64) });
    if (args[0] === 'ls') { await opts.consumeStdout?.(require('node:stream').Readable.from([Buffer.from('')])); return ''; }
    if (args[0] === 'diff') { await opts.consumeStdout?.(require('node:stream').Readable.from([Buffer.from('{"message_type":"statistics","removed":{"files":0,"others":0}}\n')])); return ''; }
    ran.push(args);
    if (args[0] === 'prune' && ctl.failPrune) throw Object.assign(new Error('prune stopped'), { exitCode: 1 });
    return '';
  } });
  await engine.open();
  await engine.setup({ sources: [source], parent: target });
  const now = Date.now(), day = 86400000, host = engine.hostName, vault = `vault:${engine.config.vaultId}`;
  const keyId = rc.deriveKeys(CODE, REPO).keyId;
  const snap = (ch, ago, tags, paths = [source]) => ({ id: ch.repeat(64), time: new Date(now - ago).toISOString(), hostname: host, tags: [APP, vault, ...tags], paths });
  const vaultTags = ['secret-vault', `device:${DEVICE}`, `key:${keyId}`];
  engine.config.health = { status: 'ok', checkedAt: new Date(now - 1000).toISOString() };
  engine.config.lastBackup = { id: 'd'.repeat(64), at: new Date(now).toISOString() };
  Object.assign(engine.config, { secretVaultEnabled: true, secretVaultSaved: true, secretVaultPaths: [path.join(source, '.env')] });
  return { engine, ran, ctl, now, day, snap, vaultTags, forgot: () => ran.filter(a => a[0] === 'forget').flatMap(a => a.slice(1)), pruned: () => ran.some(a => a[0] === 'prune') };
}

test('r3 GA3: cleanup keeps the vault the settings point to besides the newest one, and says when it is gone', async t => {
  const r = await retainFixture(t);
  const vp = [`/synk-secret-vault-${DEVICE}.enc`];
  r.engine.config.lastSecretVault = { id: '6'.repeat(64) };
  r.engine.snapshots = async () => [r.snap('d', 0, [VERIFIED]), r.snap('7', 2 * r.day, r.vaultTags, vp), r.snap('9', 3 * r.day, [VERIFIED]), r.snap('6', 4 * r.day, r.vaultTags, vp), r.snap('5', 5 * r.day, r.vaultTags, vp)];
  await r.engine.retain();
  assert.deepEqual(r.forgot().sort(), ['5'.repeat(64), '9'.repeat(64)], 'the newest (7) and the pointed-to (6) stay; an older one (5) goes');
  assert.ok(!r.engine.config.secretVaultMissing, 'listed: nothing missing');
  assert.equal(r.engine.getState().secretVaultMissing, null);
  // The pointed-to vault is no longer listed: told (and the window warns, like a changed seal).
  r.engine.config.lastSecretVault = { id: '4'.repeat(64) };
  await r.engine.retain();
  assert.deepEqual(r.engine.getState().secretVaultMissing, { id: '4'.repeat(64), detectedAt: r.engine.config.secretVaultMissing.detectedAt });
  // Listed again: cleared. Also noted while a mass hold waits (before any early return).
  r.engine.config.lastSecretVault = { id: '7'.repeat(64) };
  r.engine.config.massHold = { since: new Date().toISOString() };
  await r.engine.retain();
  assert.equal(r.engine.config.secretVaultMissing, null);
  r.engine.config.lastSecretVault = { id: '3'.repeat(64) };
  await r.engine.retain();
  assert.equal(r.engine.config.secretVaultMissing.id, '3'.repeat(64), 'seen during a hold too');
});

test('r3 GA4 · GB7: the older plain snapshots are seen gone only by cleanup — none older than the switch, or every one forgotten and pruned', async t => {
  // None older than the first excluding snapshot: noted at once, even with nothing to forget.
  let r = await retainFixture(t);
  r.engine.config.secretVaultExcludedSince = new Date(r.now - 10 * r.day).toISOString();
  r.engine.snapshots = async () => [r.snap('d', 0, [VERIFIED]), r.snap('8', 10 * r.day, [VERIFIED])];
  await r.engine.retain();
  assert.ok(r.engine.config.secretVaultPriorPlainGoneAt, 'nothing older than the switch is listed');
  // Older ones forgotten and pruned: noted after prune.
  r = await retainFixture(t);
  r.engine.config.secretVaultExcludedSince = new Date(r.now - 2 * r.day).toISOString();
  r.engine.config.lastPlainBeforeVaultAt = new Date(r.now - 3 * r.day).toISOString();
  r.engine.snapshots = async () => [r.snap('d', 0, [VERIFIED]), r.snap('8', 2 * r.day, [VERIFIED]), r.snap('9', 3 * r.day, [VERIFIED])];
  assert.equal(secretVaultPriorPlainWarning(r.engine.config, r.now, { isCloud: false }).priorSnapshotsRemain, true);
  await r.engine.retain();
  assert.deepEqual(r.forgot().sort(), ['8'.repeat(64), '9'.repeat(64)]);
  assert.equal(r.pruned(), true);
  assert.ok(r.engine.config.secretVaultPriorPlainGoneAt);
  assert.equal(secretVaultPriorPlainWarning(r.engine.config, r.now, { isCloud: false }).priorSnapshotsRemain, false);
  // One older plain snapshot kept (its folder's only backup): not noted.
  r = await retainFixture(t);
  r.engine.config.secretVaultExcludedSince = new Date(r.now - 2 * r.day).toISOString();
  const other = path.join(path.dirname(r.engine.config.sources[0]), 'removed');
  r.engine.config.removedSources = [{ path: other, at: new Date(r.now - r.day).toISOString() }];
  r.engine.snapshots = async () => [r.snap('d', 0, [VERIFIED]), r.snap('9', 3 * r.day, [VERIFIED], [other])];
  await r.engine.retain();
  assert.deepEqual(r.forgot(), []);
  assert.equal(r.engine.config.secretVaultPriorPlainGoneAt, undefined, 'still listed: still warned about');
  // The vault turned off: a confirmed backup forgets every note of the switch.
  const f = await richFixture(t);
  Object.assign(f.engine.config, { secretVaultExcludedSince: 'x', secretVaultExcludedSnapshot: {}, secretVaultEnabledAt: 'x', secretVaultPriorPlainGoneAt: 'x', secretVaultStale: {}, secretVaultMissing: {} });
  await f.engine.backupNow();
  for (const k of ['secretVaultExcludedSince', 'secretVaultExcludedSnapshot', 'secretVaultEnabledAt', 'secretVaultPriorPlainGoneAt', 'secretVaultStale', 'secretVaultMissing']) assert.equal(f.engine.config[k], undefined, k);
});

test('r3 GA1: a fill passes sealed files by, leaves them out through the shadow-copy links too, and does not count them as left', { skip: !WIN }, async t => {
  const f = await richFixture(t);
  await f.engine.backupNow();
  await f.engine.enableSecretVault();
  const envFile = path.join(f.source, 'app', '.env'), locked = path.join(f.source, 'app', 'db.lock'), folder = path.join(f.source, 'cfg');
  await fs.mkdir(path.dirname(envFile)); await fs.mkdir(folder);
  await fs.writeFile(envFile, 'A=1\n'); await fs.writeFile(locked, 'x'); await fs.writeFile(path.join(folder, '.env'), 'B=1\n');
  await sealFiles(f, [envFile, path.join(folder, '.env')]);
  // The partial snapshot could not read: the sealed .env, a locked file, and a folder holding a sealed .env.
  const runTag = `run:${crypto.randomUUID()}`, vault = `vault:${f.engine.config.vaultId}`, host = f.engine.hostName;
  const partial = { id: '1'.repeat(64), time: new Date().toISOString(), hostname: host, paths: [f.source], tags: [APP, vault, runTag, 'partial'], summary: {} };
  const meta = { id: '2'.repeat(64), time: new Date().toISOString(), hostname: host, paths: ['/workbackup-unreadable.json'], tags: [APP, vault, runTag, 'meta'], summary: {} };
  f.ctl.snapshots.push(partial, meta);
  // r4 GG1: the drive the test folder is on (a temp folder on D: is filled through D:'s link).
  const vol = f.source.slice(0, 2).toUpperCase();
  f.engine.config.lastPartial = { id: partial.id, volumes: [vol] };
  // r4 GC1: a Claude sign-in file and CODEX_HOME's auth.json the partial snapshot could not read are never asked again.
  const codexHome = path.join(f.source, 'codex-profile'), claudeLogin = path.join(f.source, '.claude', '.credentials.json');
  await fs.mkdir(codexHome); await fs.writeFile(path.join(codexHome, 'auth.json'), '{"auth_mode":"chatgpt"}');
  await fs.mkdir(path.dirname(claudeLogin)); await fs.writeFile(claudeLogin, '{"claudeAiOauth":{}}');
  const keepCodex = process.env.CODEX_HOME; process.env.CODEX_HOME = codexHome;
  t.after(() => { if (keepCodex === undefined) delete process.env.CODEX_HOME; else process.env.CODEX_HOME = keepCodex; });
  f.engine.cachedList = async () => ({ v: 1, unreadable: [envFile, locked, folder, claudeLogin, path.join(codexHome, 'auth.json')], cut: false });
  // The helper's shadow-copy link for that drive, holding the same paths.
  const shadow = path.join(f.root, `shadow-${vol[0]}`);
  for (const p of [envFile, locked, path.join(folder, '.env'), claudeLogin, path.join(codexHome, 'auth.json')]) { const m = shadow + p.slice(2); await fs.mkdir(path.dirname(m), { recursive: true }); await fs.copyFile(p, m); }
  const out = await f.engine.fillNow({ links: [{ volume: vol, root: shadow }] });
  assert.equal(out.outcome, 'fill');
  const asked = f.ctl.lists.at(-1).split('\0').filter(Boolean);
  assert.deepEqual(asked, [shadow + locked.slice(2), shadow + folder.slice(2)], 'the sealed .env and the sign-in files are not asked');
  assert.ok(f.ctl.backups.at(-1).includes(secretPathPattern(shadow + path.join(codexHome, 'auth.json').slice(2))), 'CODEX_HOME\'s auth.json is left out through the link too');
  const ex = secretExcludes(f.ctl.backups.at(-1));
  for (const p of [envFile, path.join(folder, '.env')]) {
    assert.ok(ex.includes(p), `as written: ${p}`);
    assert.ok(ex.includes(shadow + p.slice(2)), `through the link: ${p}`);
  }
  assert.equal(out.left, 0, 'the sealed file passed by is not one left out');
  assert.doesNotMatch(f.engine.getState().warning || '', /담지 못했습니다/);
});

test('r3 GA12: the USB recovery kit opens a restore-only connection with the paper code; nothing of the code is kept', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'secret-kit-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const repositoryId = 'e'.repeat(64), prefix = 'c/abcdefgh12345678/r';
  const envelope = { format: 'synk-workbackup-recovery', version: 3, generationId: crypto.randomUUID(), generation: 2, createdAt: '2026-12-04T00:00:00.000Z', subject: 'sub-1',
    repository: { endpoint: 'https://s3.us-west-004.backblazeb2.com', bucket: 'synk-backup', prefix }, repositoryId, password: 'P'.repeat(43), readKey: { keyId: 'readkey00001', applicationKey: 'readappkey000001' }, bucketId: 'abcdef12', resticVersion: '0.19.1' };
  const code = rc.generateRecoveryCode();
  const split = rc.buildRecoveryKit({ envelopeV3: envelope, recoveryCode: code }).json;
  const allInOne = rc.buildRecoveryKit({ envelopeV3: envelope, recoveryCode: code, mode: 'all-in-one' }).json;
  const { customerVault } = require('../src/engine.cjs');
  const calls = [];
  let refuse = null;
  const make = async (name, providerType = 'b2') => {
    const e = new BackupEngine({ stateDir: path.join(root, name), resticPath: 'fixture', providerType, secretStore: { encrypt: x => Buffer.from(x), decrypt: b => b.toString() }, runner: async (args, opts) => {
      calls.push({ args, credentials: opts.credentials, providerArgs: opts.providerArgs });
      if (refuse) throw new Error(refuse);
      if (args[0] === 'cat') return JSON.stringify({ id: repositoryId });
      if (args[0] === 'snapshots') return JSON.stringify([{ id: 'c'.repeat(64), time: '2026-12-03T00:00:00.000Z', hostname: 'dev123abc456', tags: [APP, `vault:${customerVault(prefix)}`, VERIFIED], paths: ['C:\\work'] }]);
      return '';
    } });
    await e.open();
    return e;
  };
  // No code for a split kit: told by its own word, nothing written.
  let e = await make('a');
  await assert.rejects(e.importRecoveryKit({ text: split }), err => err.code === 'RECOVERY_CODE_REQUIRED');
  assert.equal(e.config, null);
  await assert.rejects(e.importRecoveryKit({ text: split, recoveryCode: rc.generateRecoveryCode() }), err => err.code === 'KEY_MISMATCH');
  assert.equal(calls.length, 0, 'no repository touched before the envelope opens');
  // The right code (typed loosely): restore-only, the kit's read key — whatever readOnly or credentials were handed in.
  await e.importRecoveryKit({ text: split, recoveryCode: code.toLowerCase().replace(/-/g, ' '), readOnly: false, credentials: { keyId: 'not-used', applicationKey: 'x' } });
  assert.deepEqual([e.config.mode, e.config.readOnly, e.config.repositoryId], ['restore', true, repositoryId]);
  // r4 GG3: the repository was really asked, each time with the kit's key id and application key.
  assert.ok(calls.length > 0);
  assert.ok(calls.every(c => c.credentials.keyId === 'readkey00001' && c.credentials.applicationKey === 'readappkey000001' && c.providerArgs.includes('--no-lock')));
  const settings = await fs.readFile(path.join(root, 'a', 'settings.json'), 'utf8');
  const typed = code.toLowerCase().replace(/-/g, ' ');
  for (const secret of [code, code.replace(/-/g, ''), typed, typed.replace(/ /g, ''), code.toLowerCase(), envelope.password, envelope.readKey.applicationKey]) assert.ok(!settings.toLowerCase().includes(secret.toLowerCase()), 'the code as typed, its normal form and the envelope secrets are in no setting (r4 GG2)');
  // A profile that is already set up is refused before anything is opened.
  calls.length = 0;
  await assert.rejects(e.importRecoveryKit({ text: split, recoveryCode: 'not a code' }), /덮어쓸/);
  assert.equal(calls.length, 0);
  // An all-in-one kit carries its code.
  e = await make('b');
  await e.importRecoveryKit({ text: allInOne });
  assert.equal(e.config.readOnly, true);
  // B2 refuses the kit's read key (an older generation): told as a stale kit, with no secret in the message.
  e = await make('c');
  refuse = `s3: 401 Unauthorized for key readkey00001 password ${envelope.password} code ${code}`;
  await assert.rejects(e.importRecoveryKit({ text: split, recoveryCode: code }), err => err.code === 'STALE_RECOVERY_KIT' && !err.message.includes(envelope.password) && !err.message.includes(code));
  assert.equal(e.config, null);
  // Another error keeps its own message, cleaned of the code and the envelope's secrets.
  refuse = `network down ${code} ${envelope.password} ${envelope.readKey.applicationKey}`;
  await assert.rejects(e.importRecoveryKit({ text: split, recoveryCode: code }), err => !err.message.includes(code) && !err.message.includes(envelope.password) && !err.message.includes(envelope.readKey.applicationKey)
    && /network down/.test(err.message) && err.code !== 'STALE_RECOVERY_KIT', 'r4 GG5: the cause stays, as its own error');
  refuse = null;
  // A local profile: the kit is a cloud one.
  e = await make('d', 'local');
  await assert.rejects(e.importRecoveryKit({ text: split, recoveryCode: code }), /클라우드 프로필/);
});

// ---- r4 (GPT 4차 검수 지적표) 회귀 시험.

test('r4 GC1: sign-in targets by name, renamed profile and CODEX_HOME; CODEX_HOME through the fill link', () => {
  const custom = path.resolve(os.tmpdir(), 'codex-custom');
  const env = { CODEX_HOME: custom };
  for (const p of [path.resolve(os.tmpdir(), 'w', '.claude', '.credentials.json'), path.resolve(os.tmpdir(), 'w', '.Codex', 'AUTH.json'), path.resolve(os.tmpdir(), 'w', '.gemini', 'oauth_creds.json'), path.join(custom, 'auth.json'), path.resolve(os.tmpdir(), 'w', '.codex-work', 'auth.json')]) assert.equal(isAiLoginTarget(p, env), true, p);
  for (const p of [path.resolve(os.tmpdir(), 'w', 'auth.json'), path.resolve(os.tmpdir(), 'w', 'app', '.env'), path.resolve(os.tmpdir(), 'w', 'credentials.md')]) assert.equal(isAiLoginTarget(p, env), false, p);
  if (WIN) {
    const ex = aiLoginExcludes({ CODEX_HOME: 'C:\\Users\\me\\codex' }, [{ from: 'C:\\shadow', to: 'C:' }]);
    assert.ok(ex.includes(secretPathPattern('C:\\Users\\me\\codex\\auth.json')) && ex.includes(secretPathPattern('C:\\shadow\\Users\\me\\codex\\auth.json')));
  }
});

test('r4 GC2: a file sealed by a subst drive leaves the backup of the real folder too; the drive is let go once (GF1)', { skip: !WIN }, async t => {
  const f = await richFixture(t);
  await f.engine.backupNow();
  await f.engine.enableSecretVault();
  await fs.mkdir(path.join(f.source, 'app')); await fs.writeFile(path.join(f.source, 'app', '.env'), 'A=1\n');
  const letter = substFor(t, f.source);
  if (!letter) return t.diagnostic('no free drive letter for subst: not run');
  const viaDrive = `${letter}:\\app\\.env`;
  await sealFiles(f, [viaDrive]);
  assert.deepEqual(f.engine.config.secretVaultPaths, [viaDrive]);
  await f.engine.backupNow();
  const ex = secretExcludes(f.ctl.backups.at(-1));
  assert.ok(ex.includes(path.join(f.source, 'app', '.env')), `the path restic reads under the backed-up folder: ${JSON.stringify(ex)}`);
  assert.ok(ex.includes(viaDrive));
  const lines = await buildSecretExcludeLines(f.engine.config, { sources: [f.source] });
  assert.ok(lines.includes(excludeFileLine(path.join(f.source, 'app', '.env'))));
});

test('r4 GC3: in a case-sensitive folder only the sealed .env leaves; .ENV beside it stays, in the backup and the fill', { skip: !WIN }, async t => {
  const f = await richFixture(t);
  await f.engine.backupNow();
  await f.engine.enableSecretVault();
  const dir = path.join(f.source, 'cs'); await fs.mkdir(dir);
  if (spawnSync(path.join(process.env.SystemRoot, 'System32', 'fsutil.exe'), ['file', 'setCaseSensitiveInfo', dir, 'enable']).status !== 0) return t.diagnostic('case-sensitive folders unavailable here: not run');
  const lower = path.join(dir, '.env'), upper = path.join(dir, '.ENV');
  await fs.writeFile(lower, 'A=1\n'); await fs.writeFile(upper, 'B=2\n');
  assert.equal(await fs.readFile(upper, 'utf8'), 'B=2\n', 'two files');
  await sealFiles(f, [lower]);
  await f.engine.backupNow();
  const args = f.ctl.backups.at(-1), ex = secretExcludes(args);
  assert.ok(ex.includes(lower));
  assert.ok(!ex.includes(upper) && !ex.some(l => l.endsWith('.ENV')), 'the unsealed .ENV is not left out');
  assert.ok(!args.includes('--iexclude') || args.filter((a, i) => a === '--iexclude' && args[i + 1].toLowerCase().endsWith('.env')).length === 0, 'no case-blind exclude');
  const isSealed = await f.engine.vaultSealedMatcher();
  assert.deepEqual([await isSealed(lower), await isSealed(upper)], [true, false]);
});

test('r4 GC4: 200 sealed files of 181 characters go in the exclude file, the command line stays short', async t => {
  const f = await richFixture(t);
  await f.engine.backupNow();
  const pad = n => path.join(f.source, 'k'.repeat(Math.max(1, 181 - f.source.length - 1 - String(n).length - 5)) + n + '.json');
  const paths = Array.from({ length: 200 }, (_, i) => pad(i));
  assert.ok(paths.every(p => p.length === 181), String(paths[0].length));
  Object.assign(f.engine.config, { secretVaultEnabled: true, secretVaultEnabledAt: new Date().toISOString(), secretVaultSaved: true, secretVaultPaths: paths, lastSecretVault: { id: 'e'.repeat(64), sealedFiles: paths.map(p => ({ path: p, sha256: 'x', size: 1 })) } });
  assert.ok(secretVaultExcludes(f.engine.config).join(' ').length > 32767, 'as arguments they would pass the Windows limit');
  await f.engine.backupNow();
  const seen = f.ctl.backups.at(-1);
  const command = seen.slice(0, seen.indexOf('--exclude-line'));
  assert.ok(command.join(' ').length < 4096, `command line ${command.join(' ').length}`);
  assert.ok(secretExcludes(seen).length >= 200);
  for (const p of paths) assert.ok(secretExcludes(seen).includes(p));
});

test('r4 GC5: storing a vault waits like a backup — a server restore, a move, an account hold', async t => {
  const f = await richFixture(t);
  const keyFile = path.join(f.source, 'k.json'); await fs.writeFile(keyFile, '{}');
  const stored = () => f.ctl.jobs.filter(([verb]) => verb === 'backup').length;
  f.engine.config.serverRestore = { since: new Date().toISOString() };
  await assert.rejects(sealFiles(f, [keyFile]), e => e.code === 'RESTORE_PENDING');
  delete f.engine.config.serverRestore;
  f.engine.accountHold = 'over-quota';
  await assert.rejects(sealFiles(f, [keyFile]), e => e.code === 'OVER_QUOTA');
  f.engine.accountHold = 'restore';
  await assert.rejects(sealFiles(f, [keyFile]), e => e.code === 'RESTORE_PENDING');
  f.engine.accountHold = null;
  f.engine.config.movedTo = { device: 'other', at: new Date().toISOString() };
  await assert.rejects(sealFiles(f, [keyFile]), e => e.code === 'MOVED');
  delete f.engine.config.movedTo;
  assert.equal(stored(), 0, 'nothing written to the repository');
  await sealFiles(f, [keyFile]);
  assert.equal(stored(), 1);
});

test('r4 GC6 · GC7: the window\'s first look lets a USB kit through; a vault alone is enough to connect; the old key file path stays strict', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'secret-kit4-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const { parseKit, customerVault } = require('../src/engine.cjs');
  const repositoryId = 'e'.repeat(64), prefix = 'c/abcdefgh12345678/r';
  const envelope = { format: 'synk-workbackup-recovery', version: 3, generationId: crypto.randomUUID(), generation: 2, createdAt: '2026-12-04T00:00:00.000Z', subject: 'sub-1',
    repository: { endpoint: 'https://s3.us-west-004.backblazeb2.com', bucket: 'synk-backup', prefix }, repositoryId, password: 'P'.repeat(43), readKey: { keyId: 'readkey00001', applicationKey: 'readappkey000001' }, bucketId: 'abcdef12', resticVersion: '0.19.1' };
  const code = rc.generateRecoveryCode();
  const split = rc.buildRecoveryKit({ envelopeV3: envelope, recoveryCode: code }).json;
  const allInOne = rc.buildRecoveryKit({ envelopeV3: envelope, recoveryCode: code, mode: 'all-in-one' }).json;
  // GC6: worker/handlers.cjs and main.cjs call parseKit(text).type first — both kinds pass as cloud kits.
  const ps = parseKit(split), pa = parseKit(allInOne);
  assert.deepEqual([ps.format, ps.type, ps.mode, ps.needsCode, ps.repositoryId], [rc.KIT_FORMAT, 'b2', 'split', true, repositoryId]);
  assert.deepEqual([pa.type, pa.mode, pa.needsCode], ['b2', 'all-in-one', false]);
  assert.ok(!JSON.stringify(ps).includes(envelope.password) && !JSON.stringify(pa).includes(envelope.password) && !JSON.stringify(pa).includes(code), 'no secret handed back');
  assert.throws(() => parseKit(JSON.stringify({ ...JSON.parse(split), recoveryCode: code })), /솔리오 복구 키트/);
  // The credential of a configured connection is never a USB kit's.
  const local = await richFixture(t);
  await assert.rejects(local.engine.recoverCredential(split), /현재 설정에 맞는 복구 키가 아닙니다/);
  // GC7: only a vault stored yet (no complete backup): the USB kit still connects, restore-only, with no last backup.
  const vaultSnap = { id: 'a'.repeat(64), time: '2026-12-03T00:00:00.000Z', hostname: 'dev123abc456', tags: [APP, `vault:${customerVault(prefix)}`, 'secret-vault', 'device:dev123abc456', `key:${rc.deriveKeys(code, repositoryId).keyId}`], paths: ['/synk-secret-vault-dev123abc456.enc'] };
  const asked = [];
  const make = async name => {
    const e = new BackupEngine({ stateDir: path.join(root, name), resticPath: 'fixture', providerType: 'b2', secretStore: { encrypt: x => Buffer.from(x), decrypt: b => b.toString() }, runner: async (args) => {
      if (args[0] === 'cat') return JSON.stringify({ id: repositoryId });
      if (args[0] === 'snapshots') { const tag = args[args.indexOf('--tag') + 1]; asked.push(tag); return JSON.stringify(tag.includes('secret-vault') ? [vaultSnap] : []); }
      return '';
    } });
    await e.open(); return e;
  };
  // The paper code handed in with the window's other fields (credentials.recoveryCode).
  const e = await make('vault-only');
  await e.importRecoveryKit({ text: split, credentials: { recoveryCode: code } });
  assert.deepEqual([e.config.mode, e.config.readOnly, e.config.lastBackup, e.config.host], ['restore', true, null, 'dev123abc456']);
  assert.ok(asked.some(t => t.includes('secret-vault')));
  // The account's own way in (importRepository) still needs a complete backup.
  const strict = await make('strict');
  await assert.rejects(strict.importRepository({ repository: envelope.repository, repositoryId, password: envelope.password, credentials: envelope.readKey }), /완료된 백업이 없습니다/);
});

test('r4 GC8 · GA1: a file added to the vault later restarts the switch, so the snapshots still holding it are warned about', async t => {
  const f = await oldPc(t);
  const a = path.join(f.proj, 'a.json'), b = path.join(f.proj, 'b.json');
  await fs.writeFile(a, '{"a":1}'); await fs.writeFile(b, '{"b":1}');
  const collect = async files => (await sv.collectSecretEntries({ items: files.map(p => ({ kind: 'api_key_file', path: p })), homeDir: f.home })).entries;
  const { engine } = storeStub();
  Object.assign(engine.config, { lastBackup: { at: '2026-12-02T00:00:00.000Z' }, secretVaultPaths: [a], secretVaultExcludedSince: '2026-12-01T00:00:00.000Z', secretVaultExcludedSnapshot: { id: 'x', at: '2026-12-01T00:00:00.000Z' }, secretVaultPriorPlainGoneAt: '2026-12-03T00:00:00.000Z', lastPlainBeforeVaultAt: '2026-11-01T00:00:00.000Z' });
  await sv.storeSecretVault(engine, { entries: await collect([a, b]), recoveryCode: CODE, deviceId: DEVICE });
  assert.equal(engine.config.lastPlainBeforeVaultAt, '2026-12-02T00:00:00.000Z', 'the latest backup still held b');
  for (const k of ['secretVaultExcludedSince', 'secretVaultExcludedSnapshot', 'secretVaultPriorPlainGoneAt']) assert.equal(engine.config[k], undefined, k);
  // The same files again (case aside on Windows): nothing restarts.
  engine.config.secretVaultExcludedSince = '2026-12-05T00:00:00.000Z';
  await sv.storeSecretVault(engine, { entries: await collect([WIN ? a.toUpperCase() : a, b]), recoveryCode: CODE, deviceId: DEVICE });
  assert.equal(engine.config.secretVaultExcludedSince, '2026-12-05T00:00:00.000Z');
  const w = secretVaultPriorPlainWarning({ ...engine.config, secretVaultEnabled: true, secretVaultExcludedSince: undefined }, Date.parse('2026-12-06T00:00:00.000Z'), { isCloud: false });
  assert.equal(w.lastPlainBackupAt, '2026-12-02T00:00:00.000Z');
});

test('r4 GC9 · GC10: an unfinished plain snapshot sets the last plain time; one listed again clears 「gone」', async t => {
  let r = await retainFixture(t);
  r.engine.config.secretVaultExcludedSince = new Date(r.now - 2 * r.day).toISOString();
  delete r.engine.config.lastPlainBeforeVaultAt;
  const pending = r.snap('p', 3 * r.day, ['pending', `run:${crypto.randomUUID()}`]);
  r.engine.snapshots = async () => [r.snap('d', 0, [VERIFIED]), pending];
  r.engine.config.massHold = { since: new Date().toISOString() };
  await r.engine.retain();
  assert.equal(r.engine.config.lastPlainBeforeVaultAt, pending.time, 'GC9: the pending one is the last plain snapshot');
  assert.ok(secretVaultPriorPlainWarning(r.engine.config, r.now, { isCloud: false }), 'and it is warned about');
  // GC10: seen gone, then listed again (a B2 undo): no longer gone.
  r.engine.config.secretVaultPriorPlainGoneAt = new Date(r.now - r.day).toISOString();
  await r.engine.retain();
  assert.equal(r.engine.config.secretVaultPriorPlainGoneAt, undefined);
  assert.equal(secretVaultPriorPlainWarning(r.engine.config, r.now, { isCloud: false }).priorSnapshotsRemain, true);
});

test('r4 GC11 · GA2 · GG4: a prune that fails after the forget keeps the warning; only a finished prune notes them gone', async t => {
  const r = await retainFixture(t);
  r.engine.config.secretVaultExcludedSince = new Date(r.now - 2 * r.day).toISOString();
  r.engine.config.lastPlainBeforeVaultAt = new Date(r.now - 3 * r.day).toISOString();
  let list = [r.snap('d', 0, [VERIFIED]), r.snap('8', 2 * r.day + 1000, [VERIFIED]), r.snap('9', 3 * r.day, [VERIFIED])];
  r.engine.snapshots = async () => list;
  r.ctl.failPrune = true;
  await assert.rejects(r.engine.retain(), /prune stopped/);
  assert.deepEqual(r.forgot().sort(), ['8'.repeat(64), '9'.repeat(64)]);
  assert.equal(r.engine.config.secretVaultPrunePending, true, 'the prune is owed');
  assert.equal(r.engine.config.secretVaultPriorPlainGoneAt, undefined);
  let w = secretVaultPriorPlainWarning(r.engine.config, r.now, { isCloud: false });
  assert.deepEqual([w.priorSnapshotsRemain, w.packResiduePossible], [true, true]);
  // The next cleanup: nothing older listed any more, but the prune still owed runs first.
  list = [r.snap('d', 0, [VERIFIED])];
  r.ran.length = 0;
  r.ctl.failPrune = true;
  await assert.rejects(r.engine.retain(), /prune stopped/, 'out of the list is not gone while the prune fails');
  assert.equal(r.engine.config.secretVaultPriorPlainGoneAt, undefined);
  r.ctl.failPrune = false; r.ran.length = 0;
  await r.engine.retain();
  assert.equal(r.pruned(), true);
  assert.equal(r.engine.config.secretVaultPrunePending, undefined);
  assert.ok(r.engine.config.secretVaultPriorPlainGoneAt);
  w = secretVaultPriorPlainWarning(r.engine.config, r.now, { isCloud: false });
  assert.deepEqual([w.priorSnapshotsRemain, w.packResiduePossible, w.actionRequired], [false, true, true], 'local: pieces may stay, replace the keys');
  assert.doesNotMatch(w.message, /지워졌/);
  // A settings file read back holds the owed prune too (it was saved before the forget).
  const saved = JSON.parse(await fs.readFile(path.join(r.engine.stateDir, 'settings.json'), 'utf8'));
  assert.equal(saved.secretVaultPrunePending, undefined);
});

test('r4 GD3: entries handed in without collecting are checked too — a sign-in file by path or by content is never stored', async t => {
  const f = await oldPc(t);
  const { engine, runs } = storeStub();
  const byPath = [{ kind: 'api_key_file', base: 'profile', relPath: '.codex/auth.json', originalPath: path.join(f.home, '.codex', 'auth.json'), data: Buffer.from('{"x":1}') }];
  const byContent = [{ kind: 'api_key_file', base: 'profile', relPath: 'keys/x.json', originalPath: path.join(f.home, 'keys', 'x.json'), data: Buffer.from(JSON.stringify({ claudeAiOauth: { accessToken: 'a' } })) }];
  const asB64 = [{ kind: 'api_key_file', base: 'profile', relPath: 'keys/y.json', originalPath: path.join(f.home, 'keys', 'y.json'), dataBase64: Buffer.from(JSON.stringify({ active: null, old: ['me@example.com'] })).toString('base64') }];
  for (const entries of [byPath, byContent, asB64]) await assert.rejects(sv.storeSecretVault(engine, { entries, recoveryCode: CODE, deviceId: DEVICE }), e => e.code === 'AI_LOGIN_FORBIDDEN');
  assert.deepEqual([runs.length, engine.saved, engine.config.secretVaultSaved], [0, 0, undefined]);
});

test('r4 GD4 · GD8: a signed-out Gemini account cache is a sign-in file; an indented known_hosts entry is a host entry', async t => {
  assert.equal(sv.isAiLoginContent(JSON.stringify({ active: null, old: ['me@example.com'] })), true);
  assert.equal(sv.isAiLoginContent(JSON.stringify({ active: 'me@example.com', old: [] })), true);
  assert.equal(sv.isAiLoginContent(JSON.stringify({ active: null, old: [] })), false, 'no account in it');
  assert.equal(sv.isAiLoginContent(JSON.stringify({ active: null, old: ['not an address'] })), false);
  const f = await oldPc(t);
  const blob = f.pair.pub.split(' ').slice(0, 2).join(' ');
  await fs.writeFile(path.join(f.home, '.ssh', 'kh_indent'), `  github.com ${blob}\n\t@cert-authority *.example.com ${blob}\n`);
  const { entries, rejected } = await sv.collectSecretEntries({ items: [{ kind: 'ssh_known_hosts', path: '.ssh/kh_indent' }], homeDir: f.home });
  assert.deepEqual([entries.length, rejected], [1, []]);
});

test('r4 GD5 · GD9: a read-only stand-in is refused whatever its mode; a settings write that fails leaves nothing noted', async t => {
  const f = await oldPc(t);
  const { entries } = await sv.collectSecretEntries({ items: [{ kind: 'ssh_private_key', path: '.ssh/deploy_key' }], homeDir: f.home });
  const ro = storeStub(); ro.engine.config.readOnly = true;
  await assert.rejects(sv.storeSecretVault(ro.engine, { entries, recoveryCode: CODE, deviceId: DEVICE }), e => e.code === 'NOT_BACKUP');
  assert.equal(ro.runs.length, 0);
  const broken = storeStub();
  Object.assign(broken.engine.config, { secretVaultPaths: ['/old/path'], lastSecretVault: { id: 'old' }, lastBackup: { at: '2026-12-01T00:00:00.000Z' }, secretVaultExcludedSince: '2026-12-02T00:00:00.000Z' });
  const before = JSON.stringify(broken.engine.config);
  broken.engine.save = async () => { throw Object.assign(new Error('disk full'), { code: 'ENOSPC' }); };
  await assert.rejects(sv.storeSecretVault(broken.engine, { entries, recoveryCode: CODE, deviceId: DEVICE }), e => e.code === 'ENOSPC');
  assert.equal(JSON.stringify(broken.engine.config), before, 'the settings in memory are the ones on disk');
});

test('r4 GD6: a public key already placed with the vault\'s own bytes lets the private key alone be restored', async t => {
  const f = await oldPc(t);
  const v = await sealed(f);
  const home = path.join(f.root, 'retry-home'); await fs.mkdir(path.join(home, '.ssh'), { recursive: true });
  await fs.writeFile(path.join(home, '.ssh', 'id_ed25519.pub'), f.pair.pub);
  const r = await sv.restoreSecretVault(v, { recoveryCode: CODE, repositoryId: REPO, homeDir: home, mapPath: () => null, useDefaultSyncRoots: false });
  const by = Object.fromEntries(r.results.map(x => [x.relPath.split('/').at(-1), x.status]));
  assert.deepEqual([by['id_ed25519.pub'], by['id_ed25519']], ['skipped_exists', 'restored']);
  assert.equal(await fs.readFile(path.join(home, '.ssh', 'id_ed25519'), 'utf8'), f.pair.priv);
  const pair = r.pairs.find(o => o.kept);
  assert.deepEqual([pair.status, pair.placed, pair.kept], ['restored', ['.ssh/id_ed25519'], ['.ssh/id_ed25519.pub']]);
  // A public key that is a link to the same bytes is not trusted: the pair waits, with its real reason.
  const home2 = path.join(f.root, 'link-home'); await fs.mkdir(path.join(home2, '.ssh'), { recursive: true });
  const copy = path.join(f.root, 'pub-copy'); await fs.mkdir(copy); await fs.writeFile(path.join(copy, 'id_ed25519.pub'), f.pair.pub);
  let linkedPub = true;
  try { await fs.symlink(path.join(copy, 'id_ed25519.pub'), path.join(home2, '.ssh', 'id_ed25519.pub'), 'file'); } catch { linkedPub = false; }
  if (linkedPub) {
    const r2 = await sv.restoreSecretVault(v, { recoveryCode: CODE, repositoryId: REPO, homeDir: home2, mapPath: () => null, useDefaultSyncRoots: false });
    const priv = r2.results.find(x => x.relPath === '.ssh/id_ed25519');
    assert.deepEqual([priv.status, priv.reason], ['skipped_pair', 'skipped_exists']);
  } else t.diagnostic('no file symbolic link here: the link case is not run');
});

test('r4 GD7: keys collected from .SSH on Windows make the .ssh folder on the new PC', { skip: !WIN }, async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'secret-gd7-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const home = path.join(root, 'old'), pair = sshPair();
  await fs.mkdir(path.join(home, '.SSH'), { recursive: true });
  await fs.writeFile(path.join(home, '.SSH', 'id_ed25519'), pair.priv); await fs.writeFile(path.join(home, '.SSH', 'id_ed25519.pub'), pair.pub);
  const { entries } = await sv.collectSecretEntries({ items: [{ kind: 'ssh_private_key', path: '.SSH/id_ed25519' }, { kind: 'ssh_public_key', path: '.SSH/id_ed25519.pub' }], homeDir: home });
  assert.deepEqual(entries.map(e => e.relPath), ['.SSH/id_ed25519', '.SSH/id_ed25519.pub']);
  const v = sv.encryptSecretVault({ entries, recoveryCode: CODE, repositoryId: REPO, deviceId: DEVICE });
  const fresh = path.join(root, 'new'); await fs.mkdir(fresh);
  const r = await sv.restoreSecretVault(v, { recoveryCode: CODE, repositoryId: REPO, homeDir: fresh, mapPath: () => null, useDefaultSyncRoots: false });
  assert.deepEqual(r.results.map(x => x.status), ['restored', 'restored']);
  assert.equal(await fs.readFile(path.join(fresh, '.ssh', 'id_ed25519'), 'utf8'), pair.priv);
});

// ---- r5 (GPT 5차 지적표) 회귀 시험.

test('r5 GE4 · r6 GA2: an access token alone in a subscription sign-in\'s shape is a sign-in file, whatever it is called', () => {
  assert.equal(sv.isAiLoginContent(JSON.stringify({ access_token: 'ya29.x', token_type: 'Bearer', expiry_date: 1 })), true);
  assert.equal(sv.isAiLoginContent(JSON.stringify({ access_token: 'ya29.x', scope: 'https://www.googleapis.com/auth/cloud-platform' })), true);
  assert.equal(sv.isAiLoginContent(JSON.stringify({ access_token: 'ya29.x', scope: 'openid userinfo.email' })), true);
  assert.equal(sv.isAiLoginContent(JSON.stringify({ access_token: 'ya29.x', id_token: 'eyJ.x.y' })), true);
  // r6 GA2: an ordinary OAuth API token is not a subscription sign-in.
  assert.equal(sv.isAiLoginContent(JSON.stringify({ access_token: 'ya29.x', expires_in: 3599 })), false);
  assert.equal(sv.isAiLoginContent(JSON.stringify({ access_token: 'sample', token_type: 'bearer', scope: 'repo' })), false);
  assert.equal(sv.isAiLoginContent(JSON.stringify({ access_token: 'sample', token_type: 'bearer', expiry_date: '2030-01-01' })), false, 'a date that is not Gemini\'s number');
  assert.equal(sv.isAiLoginContent(JSON.stringify({ api_key: 'sk-test' })), false);
});

test('r5 GE6: an OpenSSH certificate is fingerprinted by its inner key, as ssh-keygen -lf prints it', async t => {
  const pair = sshPair();
  const str = b => { const n = Buffer.alloc(4); n.writeUInt32BE(b.length); return Buffer.concat([n, b]); };
  const inner = Buffer.from(pair.pub.split(' ')[1], 'base64');
  const pk = inner.subarray(4 + 11 + 4);
  const cert = Buffer.concat([str(Buffer.from('ssh-ed25519-cert-v01@openssh.com')), str(crypto.randomBytes(32)), str(pk), Buffer.alloc(8), Buffer.alloc(4), str(Buffer.from('me')), str(Buffer.alloc(0)), Buffer.alloc(16), str(Buffer.alloc(0)), str(Buffer.alloc(0)), str(Buffer.alloc(0)), str(Buffer.from('ca')), str(Buffer.from('sig'))]);
  const line = `ssh-ed25519-cert-v01@openssh.com ${cert.toString('base64')} me@old-pc\n`;
  assert.equal(sv.sshFingerprint(line), pair.fingerprint);
  assert.equal(sv.publicFileFingerprint(line), pair.fingerprint);
  // The summary recomputes from the bytes: a vault stored with the old whole-certificate fingerprint tells the right one.
  const e = { kind: 'ssh_public_key', base: 'profile', relPath: '.ssh/id-cert.pub', sshFingerprint: 'SHA256:old', data: Buffer.from(line) };
  const opened = sv.encryptSecretVault({ entries: [e], recoveryCode: CODE, repositoryId: REPO, deviceId: DEVICE });
  assert.equal(sv.inspectSecretVault(opened, { recoveryCode: CODE }).sshPublicKeys[0].fingerprint, pair.fingerprint);
  // A real certificate signed by ssh-keygen, when it is there.
  const keygen = WIN ? path.join(process.env.SystemRoot, 'System32', 'OpenSSH', 'ssh-keygen.exe') : '/usr/bin/ssh-keygen';
  if (!(await fs.stat(keygen).catch(() => null))) return t.diagnostic('ssh-keygen not found: the real certificate check is skipped');
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'secret-cert-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  for (const n of ['ca', 'user']) assert.equal(spawnSync(keygen, ['-q', '-t', 'ed25519', '-N', '', '-C', n, '-f', path.join(dir, n)]).status, 0);
  assert.equal(spawnSync(keygen, ['-q', '-s', path.join(dir, 'ca'), '-I', 'test', '-n', 'me', path.join(dir, 'user.pub')]).status, 0);
  const printed = /SHA256:[A-Za-z0-9+/]+/.exec(spawnSync(keygen, ['-lf', path.join(dir, 'user-cert.pub')], { encoding: 'utf8' }).stdout)[0];
  assert.equal(sv.sshFingerprint(await fs.readFile(path.join(dir, 'user-cert.pub'), 'utf8')), printed);
  assert.equal(sv.sshFingerprint(await fs.readFile(path.join(dir, 'user.pub'), 'utf8')), printed, 'the same as the key itself');
});

test('r5 GE1: a staging folder swapped while its access was set is told CHANGED and never removed', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'secret-ge1-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  let swapped = null;
  const runner = async (file, args) => {
    if (path.basename(file) === 'whoami.exe') return { code: 0, stdout: '"pc\\me","S-1-5-21-1-2-3-1001"\r\n' };
    if (!swapped && args.length > 1) { swapped = args[0]; await fs.rm(swapped, { recursive: true }); await fs.mkdir(swapped); await fs.writeFile(path.join(swapped, 'keep.txt'), 'someone else'); }
    return { code: 0, stdout: '' };
  };
  const place = sv.makePlaceOwnerOnlyFile({ platform: 'win32', runner });
  await assert.rejects(place(path.join(root, 'id_x'), Buffer.from('secret')), e => e.code === 'CHANGED');
  assert.equal(await fs.readFile(path.join(swapped, 'keep.txt'), 'utf8'), 'someone else', 'what stands there now is not removed');
});

test('r5 GE2: another account left on the folder or the file after icacls is ACL_FAILED; the owner alone (SID or name) passes', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'secret-ge2-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const make = listing => sv.makePlaceOwnerOnlyFile({ platform: 'win32', runner: async (file, args) => {
    if (path.basename(file) === 'whoami.exe') return { code: 0, stdout: '"pc\\me","S-1-5-21-1-2-3-1001"\r\n' };
    return { code: 0, stdout: args.length === 1 ? listing(args[0]) : '' };
  } });
  const other = p => `${p} PC\\me:(OI)(CI)(F)\r\n${' '.repeat(p.length)} PC\\guest:(OI)(CI)(RX)\r\n\r\nSuccessfully processed 1 files; Failed processing 0 files\r\n`;
  await assert.rejects(make(other)(path.join(root, 'a'), Buffer.from('secret')), e => e.code === 'ACL_FAILED');
  assert.equal(await fs.stat(path.join(root, 'a')).catch(() => null), null, 'nothing placed');
  const mine = p => `${p} PC\\me:(OI)(CI)(F)\r\n${' '.repeat(p.length)} S-1-5-21-1-2-3-1001:(R,W)\r\n\r\nSuccessfully processed 1 files; Failed processing 0 files\r\n`;
  await make(mine)(path.join(root, 'b'), Buffer.from('secret'));
  assert.equal(await fs.readFile(path.join(root, 'b'), 'utf8'), 'secret');
});

test('r5 GA1 · GA2 · GE3: a file the vault held is not dropped by a reseal unless asked; a new file clears the keys-replaced note', async t => {
  const f = await richFixture(t);
  const a = path.join(f.source, 'a.key'), b = path.join(f.source, 'b.key'), c = path.join(f.source, 'c.key');
  for (const p of [a, b, c]) await fs.writeFile(p, `KEY=${path.basename(p)}`);
  await f.engine.backupNow();
  await f.engine.enableSecretVault();
  await sealFiles(f, [a, b]);
  const uploads = f.ctl.snapshots.length;
  // b locked or forgotten: only a is sealed — refused, nothing stored, nothing noted.
  await assert.rejects(sealFiles(f, [a]), e => e.code === 'VAULT_REMOVAL_NOT_ALLOWED');
  assert.equal(f.ctl.snapshots.length, uploads, 'nothing uploaded');
  assert.deepEqual(f.engine.config.secretVaultPaths.map(p => path.basename(p)).sort(), ['a.key', 'b.key']);
  // Asked for: b leaves the vault.
  const { entries } = await sv.collectSecretEntries({ items: [{ kind: 'api_key_file', path: a }], homeDir: path.dirname(f.source) });
  await sv.storeSecretVault(f.engine, { entries, recoveryCode: CODE, deviceId: DEVICE, allowRemoval: true });
  assert.deepEqual(f.engine.config.secretVaultPaths.map(p => path.basename(p)), ['a.key']);
  // Keys replaced, then a file not sealed before (c) is sealed: the replacement did not cover it.
  await f.engine.markSecretVaultKeysRotated();
  f.engine.config.secretVaultExcludedIds = ['x'];
  const save = f.engine.save.bind(f.engine);
  f.engine.save = async () => { throw Object.assign(new Error('disk full'), { code: 'ENOSPC' }); };
  const rotated = f.engine.config.secretVaultKeysRotatedAt;
  await assert.rejects(sealFiles(f, [a, c]), e => e.code === 'ENOSPC');
  assert.equal(f.engine.config.secretVaultKeysRotatedAt, rotated, 'put back when the settings could not be written');
  assert.deepEqual(f.engine.config.secretVaultExcludedIds, ['x']);
  f.engine.save = save;
  await sealFiles(f, [a, c]);
  assert.equal(f.engine.config.secretVaultKeysRotatedAt, undefined);
  assert.equal(f.engine.config.secretVaultExcludedIds, undefined);
  assert.equal(secretVaultPriorPlainWarning(f.engine.config, Date.now(), { isCloud: false }).keysRotated, false);
});

test('r5 GE5: the same file named in another case is one entry (the name the disk gives it)', { skip: !WIN }, async t => {
  const f = await oldPc(t);
  const env = path.join(f.proj, '.env');
  const { entries, rejected } = await sv.collectSecretEntries({ items: [{ kind: 'env_file', path: env }, { kind: 'env_file', path: env.toUpperCase() }], homeDir: f.home });
  assert.equal(entries.length, 1); assert.deepEqual(rejected, []);
});

test('r5 GE7: a parent folder turned into a junction after collecting is VAULT_SOURCE_CHANGED', { skip: !WIN }, async t => {
  const f = await richFixture(t);
  const proj = path.join(f.source, 'proj'), file = path.join(proj, 'api.key');
  await fs.mkdir(proj); await fs.writeFile(file, 'KEY=1');
  const { entries } = await sv.collectSecretEntries({ items: [{ kind: 'api_key_file', path: file }], homeDir: path.dirname(f.source) });
  await fs.rename(proj, proj + '-moved');
  await fs.symlink(proj + '-moved', proj, 'junction');
  await assert.rejects(sv.storeSecretVault(f.engine, { entries, recoveryCode: CODE, deviceId: DEVICE }), e => e.code === 'VAULT_SOURCE_CHANGED');
  assert.equal(f.engine.config.lastSecretVault, undefined);
});

test('r5 GC1 · GC2: CODEX_HOME through a link is left out as the backed-up folder reads it; a folder differing only in case is another folder', { skip: !WIN }, async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'secret-gc1-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const work = path.join(root, 'Work');
  await fs.mkdir(path.join(work, 'CodexProfile'), { recursive: true });
  await fs.writeFile(path.join(work, 'CodexProfile', 'auth.json'), '{}');
  await fs.symlink(work, path.join(root, 'X'), 'junction');
  const { codexAuthForms } = require('../src/engine.cjs');
  const r = await codexAuthForms({ CODEX_HOME: path.join(root, 'X', 'CodexProfile') }, { sources: [work] });
  assert.ok(r.exact.has(path.join(work, 'CodexProfile', 'auth.json')), [...r.exact].join(' | '));
  assert.ok(r.lines.includes(excludeFileLine(path.join(work, 'CodexProfile', 'auth.json'))));
  assert.deepEqual((await codexAuthForms({}, { sources: [work] })).lines, []);
  // GC2: `…\App\.env` sealed (not there yet, so names as written) is not under a source `…\app`.
  const c = { secretVaultEnabled: true, secretVaultSaved: true, secretVaultPaths: [path.join(root, 'nx', 'App', '.env')] };
  const { secretVaultPathForms } = require('../src/engine.cjs');
  const forms = await secretVaultPathForms(c, { sources: [path.join(root, 'nx', 'app')] });
  assert.ok(!forms.exact.has(path.join(root, 'nx', 'app', '.env')), 'exact case: another folder');
  assert.ok((await secretVaultPathForms(c, { sources: [path.join(root, 'nx', 'App')] })).exact.has(path.join(root, 'nx', 'App', '.env')));
});

test('r5 GC3: turning the vault on when the settings cannot be written leaves it off, and turning it on again writes them', async t => {
  const f = await richFixture(t);
  await f.engine.backupNow();
  const save = f.engine.save.bind(f.engine);
  f.engine.save = async () => { throw Object.assign(new Error('disk full'), { code: 'ENOSPC' }); };
  await assert.rejects(f.engine.enableSecretVault(), e => e.code === 'ENOSPC');
  assert.equal(f.engine.config.secretVaultEnabled, undefined);
  assert.equal(f.engine.config.secretVaultEnabledAt, undefined);
  let saved = 0;
  f.engine.save = async () => { saved++; return save(); };
  await f.engine.enableSecretVault();
  assert.equal(saved, 1); assert.equal(f.engine.config.secretVaultEnabled, true);
});

test('r5 GC4: the older plain snapshots are told by the excluding snapshots\' numbers, whatever their clock times', () => {
  const engine = Object.create(BackupEngine.prototype);
  const t0 = Date.parse('2026-12-04T10:01:00.000Z');
  engine.config = { secretVaultEnabled: true, secretVaultExcludedSince: new Date(t0).toISOString(), secretVaultExcludedIds: ['b', 'gone'] };
  const own = [{ id: 'a', time: new Date(t0 + 60000).toISOString(), tags: [APP] }, { id: 'b', time: new Date(t0).toISOString(), tags: [APP, VERIFIED] }, { id: 'v', time: new Date(t0).toISOString(), tags: [APP, 'secret-vault'] }];
  const r = engine.noteSecretVaultSnapshots(own, t0 + 120000);
  assert.deepEqual(r.preVault.map(s => s.id), ['a'], 'the plain one stamped after the switch is still older');
  assert.deepEqual(engine.config.secretVaultExcludedIds, ['b'], 'a number no longer listed is dropped');
  assert.equal(engine.config.secretVaultPriorPlainGoneAt, undefined);
  // Noted by confirmed snapshots.
  engine.config = { secretVaultEnabled: true, secretVaultEnabledAt: new Date(t0).toISOString() };
  engine.noteSecretVaultExcluded({ id: 'c', time: new Date(t0).toISOString() }, { applied: true });
  engine.noteSecretVaultExcluded({ id: 'd', time: new Date(t0 + 1).toISOString() }, { applied: true });
  assert.deepEqual(engine.config.secretVaultExcludedIds, ['c', 'd']);
});

test('r5 GC7: a local repository\'s older snapshots are told as opened with that repository and its recovery key', () => {
  const c = { secretVaultEnabled: true, secretVaultEnabledAt: '2026-12-04T00:00:00.000Z', lastPlainBeforeVaultAt: '2026-12-03T00:00:00.000Z' };
  assert.match(secretVaultPriorPlainWarning(c, Date.now(), { isCloud: false }).message, /로컬 저장소와 기존 복구 키로/);
  assert.match(secretVaultPriorPlainWarning(c, Date.now(), { isCloud: true }).message, /Google 계정 복구만으로도/);
});

// ---- r6 (GPT 6차 지적표) 회귀 시험.

test('r6 GA2: a GitHub OAuth API token is collected, stored and restored; Gemini CLI\'s oauth_creds shape is still refused', async t => {
  const github = JSON.stringify({ access_token: 'sample', token_type: 'bearer', scope: 'repo' });
  const gemini = JSON.stringify({ access_token: 'ya29.x', token_type: 'Bearer', expiry_date: 1800000000000 });
  const f = await richFixture(t);
  const gh = path.join(f.source, 'gh-token.json'), gm = path.join(f.source, 'creds-copy.json');
  await fs.writeFile(gh, github); await fs.writeFile(gm, gemini);
  const { entries, rejected } = await sv.collectSecretEntries({ items: [gh, gm].map(p => ({ kind: 'api_key_file', path: p })), homeDir: path.dirname(f.source) });
  assert.deepEqual(entries.map(e => path.basename(e.originalPath)), ['gh-token.json']);
  assert.deepEqual(rejected.map(r => r.reason), ['ai_login_token']);
  // Stored: the GitHub token is in the vault and leaves the plain backup.
  await f.engine.backupNow();
  await f.engine.enableSecretVault();
  const stored = await sv.storeSecretVault(f.engine, { entries, recoveryCode: CODE, deviceId: DEVICE });
  assert.deepEqual(stored.sealedPaths.map(p => path.basename(p)), ['gh-token.json']);
  // Restored: the GitHub token goes back, a Gemini sign-in an older vault held does not.
  const sealed = sv.encryptSecretVault({ recoveryCode: CODE, repositoryId: REPO, deviceId: DEVICE, entries: [
    { kind: 'api_key_file', base: 'profile', relPath: 'keys/gh-token.json', originalPath: path.join(f.root, 'old', 'keys', 'gh-token.json'), data: Buffer.from(github) },
    { kind: 'api_key_file', base: 'profile', relPath: 'keys/creds-copy.json', originalPath: path.join(f.root, 'old', 'keys', 'creds-copy.json'), data: Buffer.from(gemini) },
  ] });
  const home = path.join(f.root, 'restore-home'); await fs.mkdir(path.join(home, 'keys'), { recursive: true });
  const r = await sv.restoreSecretVault(sealed, { recoveryCode: CODE, repositoryId: REPO, homeDir: home, mapPath: () => null, useDefaultSyncRoots: false });
  assert.deepEqual(r.results.map(x => [x.relPath, x.status]), [['keys/gh-token.json', 'restored'], ['keys/creds-copy.json', 'skipped_unsafe_target']]);
  assert.equal(await fs.readFile(path.join(home, 'keys', 'gh-token.json'), 'utf8'), github);
});

test('r6 GA9 · GA19: a new file sealed before any backup still clears an earlier keys-replaced note (put back if not saved)', async t => {
  const f = await richFixture(t);
  const a = path.join(f.source, 'a.key'), b = path.join(f.source, 'b.key');
  for (const p of [a, b]) await fs.writeFile(p, `KEY=${path.basename(p)}`);
  await f.engine.enableSecretVault();
  await sealFiles(f, [a]);
  assert.equal(f.engine.config.lastBackup ?? null, null, 'no backup yet, only the first pending vault');
  assert.equal(f.engine.config.secretVaultExcludedSince, undefined);
  await f.engine.markSecretVaultKeysRotated();
  const rotated = f.engine.config.secretVaultKeysRotatedAt;
  assert.ok(rotated);
  const save = f.engine.save.bind(f.engine);
  f.engine.save = async () => { throw Object.assign(new Error('disk full'), { code: 'ENOSPC' }); };
  await assert.rejects(sealFiles(f, [a, b]), e => e.code === 'ENOSPC');
  assert.equal(f.engine.config.secretVaultKeysRotatedAt, rotated, 'put back when the settings could not be written');
  f.engine.save = save;
  await sealFiles(f, [a, b]);
  assert.equal(f.engine.config.secretVaultKeysRotatedAt, undefined);
  // A reseal that adds nothing keeps a later note.
  await f.engine.markSecretVaultKeysRotated();
  await sealFiles(f, [a, b]);
  assert.ok(f.engine.config.secretVaultKeysRotatedAt);
});

test('r6 GA4: a fill that succeeds before the first excluding backup is never counted as an older plain snapshot', { skip: !WIN }, async t => {
  const f = await richFixture(t);
  await f.engine.backupNow();
  const plain = f.ctl.snapshots.at(-1);
  await f.engine.enableSecretVault();
  const envFile = path.join(f.source, 'app', '.env'), locked = path.join(f.source, 'app', 'db.lock');
  await fs.mkdir(path.dirname(envFile));
  await fs.writeFile(envFile, 'A=1\n'); await fs.writeFile(locked, 'x');
  await sealFiles(f, [envFile]);
  // Keys replaced right after the plain backup (its clock time), before the fill and the first excluding backup.
  const now = f.engine.now;
  f.engine.now = () => Date.parse(plain.time) + 500;
  await f.engine.markSecretVaultKeysRotated();
  f.engine.now = now;
  assert.equal(f.engine.config.secretVaultExcludedIds, undefined);
  // The fill comes first.
  const runTag = `run:${crypto.randomUUID()}`, vault = `vault:${f.engine.config.vaultId}`, host = f.engine.hostName;
  f.ctl.snapshots.push({ id: '1'.repeat(64), time: plain.time, hostname: host, paths: [f.source], tags: [APP, vault, runTag, 'partial'], summary: {} },
    { id: '2'.repeat(64), time: plain.time, hostname: host, paths: ['/workbackup-unreadable.json'], tags: [APP, vault, runTag, 'meta'], summary: {} });
  const vol = f.source.slice(0, 2).toUpperCase();
  f.engine.config.lastPartial = { id: '1'.repeat(64), volumes: [vol] };
  f.engine.cachedList = async () => ({ v: 1, unreadable: [envFile, locked], cut: false });
  const shadow = path.join(f.root, `shadow-${vol[0]}`);
  for (const p of [envFile, locked]) { const m = shadow + p.slice(2); await fs.mkdir(path.dirname(m), { recursive: true }); await fs.copyFile(p, m); }
  assert.equal((await f.engine.fillNow({ links: [{ volume: vol, root: shadow }] })).outcome, 'fill');
  const fill = f.ctl.snapshots.find(s => s.tags.includes('fill'));
  assert.ok(fill);
  assert.deepEqual(f.engine.config.secretVaultExcludedIds, [fill.id], 'the fill noted at once');
  // Then the first excluding backup: its number is added after the fill's, never written over it.
  await f.engine.backupNow();
  const first = f.engine.config.secretVaultExcludedSnapshot.id;
  assert.deepEqual(f.engine.config.secretVaultExcludedIds, [fill.id, first]);
  // Cleanup: the fill is not an older plain one, so the last plain backup stays the one before the keys were replaced.
  f.engine.config.health = { status: 'ok', checkedAt: new Date().toISOString() };
  const list = f.engine.snapshots.bind(f.engine);
  f.engine.snapshots = async (...args) => (args.length && args[0]?.length ? list(...args) : f.ctl.snapshots.slice().sort((x, y) => Date.parse(y.time) - Date.parse(x.time)));
  await f.engine.retain();
  assert.ok(f.engine.config.secretVaultExcludedIds.includes(fill.id));
  assert.equal(Date.parse(f.engine.config.lastPlainBeforeVaultAt) <= Date.parse(plain.time), true, 'the fill did not become the last plain backup');
  assert.equal(secretVaultPriorPlainWarning(f.engine.config, Date.now(), { isCloud: false }).keysRotated, true);
});
