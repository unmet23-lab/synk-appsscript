'use strict';
// 마스터 복구 코드 · USB 키트 · 비밀 열쇠 금고 · 토큰 제외 이어 하기의 워커 요청(worker/handlers.cjs, Wave 3A) — the window worker
// in this process (test mode), over a stand-in restic and host, through `call` as the dispatcher sends requests. The
// account's server and Google envelope are stand-ins too. Every folder is a new temporary one, the profile included.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { Readable } = require('node:stream');

// The profile this process sees (os.homedir()) is a temporary one, set before anything reads it.
const base = require('node:fs').mkdtempSync(path.join(os.tmpdir(), 'swb-vault-rpc-'));
const HOME = path.join(base, 'home');
process.env.HOME = HOME; process.env.USERPROFILE = HOME;
for (const k of ['OneDrive', 'OneDriveCommercial', 'OneDriveConsumer', 'CODEX_HOME']) delete process.env[k];
test.after(() => fs.rm(base, { recursive: true, force: true }));

const { createApplication, vaultInput } = require('../worker/handlers.cjs');
const rc = require('../engine/src/recovery-code.cjs');
const { APP } = require('../engine/src/engine.cjs');

const PREFIX = 'c/abcdefghijklmnop/r', ME = 'dev000000001', ID = 'a'.repeat(64);
const REPO = { endpoint: 'https://s3.us-east-005.backblazeb2.com', bucket: 'backup-fixture', prefix: PREFIX };
const WK = { keyId: 'write-key-id-0001', applicationKey: 'TEST-only+write/key=1' };
const RK = { keyId: 'read-key-id-00001', applicationKey: 'TEST-only+read/key=01' };
const exit = code => Object.assign(new Error(`restic exit ${code}`), { exitCode: code });

function sshPair() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const raw = Buffer.from(publicKey.export({ format: 'jwk' }).x, 'base64url');
  const str = b => { const n = Buffer.alloc(4); n.writeUInt32BE(b.length); return Buffer.concat([n, b]); };
  const blob = Buffer.concat([str(Buffer.from('ssh-ed25519')), str(raw)]);
  return { priv: privateKey.export({ format: 'pem', type: 'pkcs8' }), pub: `ssh-ed25519 ${blob.toString('base64')} me@old-pc\n` };
}

/** restic as the engine sees it: one repository, its snapshots, and the vault snapshots' sealed text (dump streams it). */
function restic() {
  const r = { password: null, snapshots: [], blobs: new Map(), calls: [] };
  r.run = async (args, opts = {}) => {
    r.calls.push(args);
    if (args[0] === 'cat') { if (r.password === null) throw exit(10); if (opts.password !== r.password) throw exit(12); return JSON.stringify({ id: ID }); }
    if (args[0] === 'init') { r.password = opts.password; return ''; }
    if (args[0] === 'snapshots') { const i = args.indexOf('--tag'); const tags = i < 0 ? [] : args[i + 1].split(','); return JSON.stringify(r.snapshots.filter(s => tags.every(t => s.tags.includes(t)))); }
    if (args[0] === 'backup' && args.includes('--stdin')) {
      const id = crypto.randomBytes(32).toString('hex'), name = args[args.indexOf('--stdin-filename') + 1];
      r.snapshots.push({ id, time: new Date(Date.now() + r.snapshots.length).toISOString(), hostname: args[args.indexOf('--host') + 1], tags: args[args.indexOf('--tag') + 1].split(','), paths: ['/' + name] });
      r.blobs.set(`${id}:/${name}`, opts.stdinText);
      return `{"message_type":"summary","snapshot_id":"${id}"}\n`;
    }
    if (args[0] === 'dump') {
      const text = r.blobs.get(`${args[1]}:${args[2]}`);
      if (text === undefined) throw exit(1);
      // In small pieces, as a pipe gives them.
      const buf = Buffer.from(text), parts = [];
      for (let i = 0; i < buf.length; i += 4096) parts.push(buf.subarray(i, i + 4096));
      await opts.consumeStdout(Readable.from(parts));
      return '';
    }
    return '';
  };
  return r;
}

/** A v3 envelope as the account's Google copy holds it (test values only). */
function envelopeV3(generation) {
  return { format: 'synk-workbackup-recovery', version: 3, generationId: crypto.randomUUID(), generation, createdAt: '2026-12-01T00:00:00.000Z', subject: 'google-sub-1',
    repository: { ...REPO }, repositoryId: ID, password: 'P'.repeat(43), readKey: { ...RK }, bucketId: 'abcdef0123456789', resticVersion: '0.19.1' };
}

/**
 * A window worker with a protected cloud backup of `source` (this device ME): `answers` are what the host's dialogs
 * return, in order; `acct` is what the account stand-in says (connected, the envelope's generation).
 */
async function boot(t, name) {
  const dir = path.join(base, name);
  const state = path.join(dir, 'state'), source = path.join(dir, 'D', 'Projects', 'app'), usb = path.join(dir, 'usb'), safe = path.join(dir, 'safe');
  for (const p of [state, source, usb, safe, path.join(HOME, '.ssh')]) await fs.mkdir(p, { recursive: true });
  const answers = [], asked = [];
  const host = async (method, args) => {
    if (method === 'secret.encrypt') return Buffer.from(String(args[0])).toString('base64');
    if (method === 'secret.decrypt') return Buffer.from(String(args[0]), 'base64').toString();
    if (method.startsWith('dialog.')) { asked.push([method, args[0]?.title]); const a = answers.shift(); if (!a) throw new Error('NO_ANSWER'); return a; }
    const known = { 'startup.read': false, 'engine.lock': true, 'engine.unlock': true, 'run.progress': null };
    if (method in known) return known[method];
    throw new Error('TEST_HOST');
  };
  const repo = restic(), published = [];
  const app = await createApplication({ host, root: state, resticPath: 'fixture', publish: s => published.push(s), testMode: true, runner: repo.run });
  t.after(() => app.stop());
  const { profiles, account } = app.internals;
  const engine = profiles.engines.b2;
  engine.probe = async () => ({ serverTime: Date.now() });
  await engine.setupCloud({ sources: [source], repository: { ...REPO }, credentials: WK, host: ME });
  engine.config.recoverySaved = true; await engine.save();
  profiles.select('b2');
  const acct = { connected: true, googleStepRequired: false, readKey: 'ready', needs: [], generation: 3 };
  account.state = () => ({ available: true, signedIn: true, connected: acct.connected, role: 'write', deviceId: ME, googleStepRequired: acct.googleStepRequired, needs: [...acct.needs], readKey: acct.readKey,
    envelope: acct.generation === null ? { verifiedAt: '2026-12-01T00:00:00.000Z' } : { verifiedAt: '2026-12-01T00:00:00.000Z', generation: acct.generation }, damaged: [] });
  account.readCurrentEnvelope = async () => envelopeV3(acct.generation ?? 3);
  const call = async (method, ...args) => app.call(method, args);
  const ok = async (method, ...args) => { const r = await call(method, ...args); assert.equal(r.ok, true, `${method}: ${JSON.stringify(r)}`); return r.value; };
  // Secret files: an SSH key pair, its config, and a project's .env.
  const pair = sshPair();
  await fs.writeFile(path.join(HOME, '.ssh', 'id_ed25519'), pair.priv);
  await fs.writeFile(path.join(HOME, '.ssh', 'id_ed25519.pub'), pair.pub);
  await fs.writeFile(path.join(HOME, '.ssh', 'config'), 'Host github.com\n  IdentityFile ~/.ssh/id_ed25519\n');
  await fs.writeFile(path.join(source, '.env'), 'API_KEY=sk-test-value\n');
  return { app, engine, account, acct, answers, asked, repo, call, ok, source, usb, safe, state, published, pair };
}

/** Turns the vault on and seals every candidate a scan finds with `code`. */
async function sealAll(w, code) {
  await w.ok('secretVaultEnable');
  const scan = await w.ok('secretVaultScan');
  const ids = scan.candidates.map(c => c.id);
  return w.ok('secretVaultSeal', { candidateIds: ids, recoveryCode: code });
}

test('USB kit with a new code while the vault holds the old one: needsVaultReseal, then the vault resealed with the draft; the kit status none → vault_key_mismatch → fresh → envelope_stale', async t => {
  const w = await boot(t, 'kit-flow');
  assert.equal((await w.ok('getState')).recoveryKitStatus.status, 'none');
  const oldCode = rc.generateRecoveryCode();
  const sealed = await sealAll(w, oldCode);
  const oldKey = rc.deriveKeys(oldCode, ID).keyId;
  assert.equal(sealed.lastSecretVault.keyId, oldKey);
  // The scan's words for kinds are the screen's own (Fable P2-5), and no path but the folder goes out.
  const scan = await w.ok('secretVaultScan');
  assert.deepEqual([...new Set(scan.candidates.map(c => c.kind))].sort(), ['env-file', 'ssh-config', 'ssh-private-key', 'ssh-public-key']);
  assert.ok(scan.candidates.every(c => c.inVault && !('path' in c)));

  // A new code: shown once, never in the state.
  const draft = await w.ok('recoveryCodeDraft');
  assert.equal(draft.prefix, 'SYNK-RK1'); assert.equal(draft.groups.length, 14); assert.equal(draft.needsVaultReseal, true); assert.equal(draft.repositoryShort, ID.slice(0, 8));
  const code = `SYNK-RK1-${draft.groups.join('-')}`;
  assert.equal(rc.deriveKeys(code, ID).keyId, draft.keyId);
  assert.ok(!JSON.stringify(await w.ok('getState')).includes(draft.groups.join('-')));
  assert.ok(!JSON.stringify(w.published).includes(draft.groups.join('-')));

  // An existing code that is not the vault's is refused before any dialog.
  assert.equal((await w.call('saveUsbRecoveryKit', { existingCode: code })).code, 'KEY_MISMATCH');
  assert.equal((await w.call('saveUsbRecoveryKit', { draftId: 'nope' })).code, 'DRAFT_EXPIRED');
  assert.equal((await w.call('saveUsbRecoveryKit', { draftId: draft.draftId, mode: 'all-in-one' })).code, 'BAD_INPUT', 'all-in-one only when confirmed');
  assert.equal(w.asked.length, 0);
  // The Google step after a loss holds the kit back.
  w.acct.googleStepRequired = true;
  assert.equal((await w.call('saveUsbRecoveryKit', { draftId: draft.draftId })).code, 'GOOGLE_STEP');
  w.acct.googleStepRequired = false;

  const file = path.join(w.usb, 'synk-recovery-kit.json');
  w.answers.push({ canceled: false, filePath: file });
  const saved = await w.ok('saveUsbRecoveryKit', { draftId: draft.draftId });
  assert.equal(saved.needsVaultReseal, true); assert.equal(saved.draftId, draft.draftId);
  const text = await fs.readFile(file, 'utf8');
  assert.ok(!text.includes(draft.groups.join('-')) && !text.includes(code), 'a split kit holds no code');
  const kit = rc.parseRecoveryKit(text, { recoveryCode: code });
  assert.equal(kit.envelope.generation, 3);
  let status = saved.state.recoveryKitStatus;
  assert.deepEqual([status.status, status.awaitingVaultReseal, status.currentGeneration, status.vaultKeyId], ['vault_key_mismatch', true, 3, oldKey]);
  assert.deepEqual(w.engine.config.usbRecoveryKit, { mode: 'split', createdAt: kit.kit.createdAt, repositoryId: ID, keyId: draft.keyId, envelopeGeneration: 3 });

  // 「금고 다시 잠그기」 with the same draft: the files the vault holds, read again.
  const resealed = await w.ok('secretVaultSeal', { draftId: draft.draftId, useSealedFiles: true });
  assert.equal(resealed.lastSecretVault.keyId, draft.keyId);
  status = resealed.state.recoveryKitStatus;
  assert.deepEqual([status.status, status.awaitingVaultReseal], ['fresh', false]);
  // The draft is spent.
  assert.equal((await w.call('secretVaultSeal', { draftId: draft.draftId, useSealedFiles: true })).code, 'DRAFT_EXPIRED');
  // A new envelope generation makes the kit old; a generation not known here says so.
  w.acct.generation = 4;
  assert.equal((await w.ok('getState')).recoveryKitStatus.status, 'envelope_stale');
  w.acct.generation = null;
  assert.equal((await w.ok('getState')).recoveryKitStatus.status, 'unverified');
  // The general backup failure record is untouched by all of it.
  assert.equal(w.engine.config.lastError, null);
});

test('the kit status by itself (computeRecoveryKitStatus) and the screen kinds', () => {
  const { computeRecoveryKitStatus: s, toUiVaultKind } = vaultInput;
  const kit = { mode: 'split', createdAt: '2026-12-05T00:00:00.000Z', repositoryId: ID, keyId: '0123456789abcdef', envelopeGeneration: 2 };
  assert.equal(s({ repositoryId: ID }, { envelope: { generation: 2 } }).status, 'none');
  assert.equal(s({ repositoryId: ID, usbRecoveryKit: kit }, { envelope: { generation: 2 } }).status, 'fresh');
  assert.equal(s({ repositoryId: ID, usbRecoveryKit: kit }, { envelope: { generation: 3 } }).status, 'envelope_stale');
  assert.equal(s({ repositoryId: 'b'.repeat(64), usbRecoveryKit: kit }, { envelope: { generation: 2 } }).status, 'envelope_stale');
  assert.equal(s({ repositoryId: ID, usbRecoveryKit: kit }, { envelope: null }).status, 'unverified');
  assert.equal(s({ repositoryId: ID, usbRecoveryKit: kit, lastSecretVault: { keyId: 'fedcba9876543210' } }, { envelope: { generation: 2 } }).status, 'vault_key_mismatch');
  // GA5: the envelope is judged first; the vault key's mismatch is told beside it either way.
  const mismatch = { repositoryId: ID, usbRecoveryKit: kit, lastSecretVault: { keyId: 'fedcba9876543210' } };
  assert.equal(s(mismatch, { envelope: { generation: 2 } }).vaultKeyMismatch, true);
  assert.equal(s({ repositoryId: ID, usbRecoveryKit: kit }, { envelope: { generation: 2 } }).vaultKeyMismatch, false);
  assert.equal(s({ repositoryId: ID }, { envelope: { generation: 2 } }).vaultKeyMismatch, false);
  for (const acct of [{ envelope: { generation: 2 }, envelopeInvalid: true }, { envelope: { generation: 2 }, readKey: 'missing' }, { envelope: { generation: 2 }, needs: ['read-key'] }, { envelope: null, envelopeInvalid: true }]) {
    assert.equal(s({ repositoryId: ID, usbRecoveryKit: kit }, acct).status, 'envelope_stale', JSON.stringify(acct));
  }
  const both = s(mismatch, { envelope: { generation: 3 } });
  assert.deepEqual([both.status, both.vaultKeyMismatch], ['envelope_stale', true]);
  const bothInvalid = s(mismatch, { envelope: { generation: 2 }, envelopeInvalid: true });
  assert.deepEqual([bothInvalid.status, bothInvalid.vaultKeyMismatch], ['envelope_stale', true]);
  assert.deepEqual([s(mismatch, { envelope: null }).status, s(mismatch, { envelope: null }).vaultKeyMismatch], ['unverified', true]);
  assert.equal(s({ repositoryId: ID, usbRecoveryKit: kit }, { envelope: { generation: 2 }, readKey: 'ready', needs: ['write-key'] }).status, 'fresh');
  assert.deepEqual(['ssh_private_key', 'ssh_public_key', 'ssh_config', 'ssh_known_hosts', 'env_file', 'api_key_file', 'other'].map(toUiVaultKind), ['ssh-private-key', 'ssh-public-key', 'ssh-config', 'ssh-known-hosts', 'env-file', 'secret-key-file', null]);
});

test('secretVaultRestore: a mistyped reason is refused, lost_or_stolen writes nothing by default, allowOnLost and broken_or_replaced bring .env (mapped/…) and SSH (.ssh/…) into the safe folder', async t => {
  const w = await boot(t, 'restore');
  const code = rc.generateRecoveryCode();
  await sealAll(w, code);
  const [snap] = await w.ok('secretVaultList');
  assert.match(snap.id, /^[a-f0-9]{64}$/); assert.equal(snap.deviceId, ME); assert.equal(snap.keyId, rc.deriveKeys(code, ID).keyId);
  w.engine.config.lastError = '이전 백업 실패'; await w.engine.save();

  for (const bad of [{ reason: 'lost' }, { reason: 'broken_or_replaced', targetMode: 'desktop' }, { reason: 'broken_or_replaced', allowOnLost: 'yes' }, { reason: 'broken_or_replaced', extra: 1 }]) {
    assert.equal((await w.call('secretVaultRestore', { snapshotId: snap.id, recoveryCode: code, ...bad })).code, 'BAD_INPUT', JSON.stringify(bad));
  }
  assert.equal((await w.call('secretVaultRestore', { snapshotId: snap.id, recoveryCode: code.replace(/.$/, c => (c === '0' ? '1' : '0')), reason: 'broken_or_replaced' })).code, 'BAD_CHECKSUM');
  assert.equal(w.asked.length, 0, 'no dialog for a refused request');

  // Lost or stolen, not allowed: what the vault holds, and not one byte written — no folder even asked for.
  const blocked = await w.ok('secretVaultRestore', { snapshotId: snap.id, recoveryCode: code, reason: 'lost_or_stolen' });
  assert.equal(blocked.blocked, true); assert.equal(blocked.inspect.sshPrivateKeys.length, 1);
  assert.equal(w.asked.length, 0);
  assert.deepEqual(await fs.readdir(w.safe), []);

  // Allowed on purpose: into the picked safe folder.
  const lostDir = path.join(w.safe, 'lost'); await fs.mkdir(lostDir);
  w.answers.push({ canceled: false, filePaths: [lostDir] });
  const lost = await w.ok('secretVaultRestore', { snapshotId: snap.id, recoveryCode: code, reason: 'lost_or_stolen', allowOnLost: true });
  assert.equal(lost.blocked, false);
  assert.ok(lost.results.every(r => r.status === 'restored'), JSON.stringify(lost.results));
  assert.deepEqual([...new Set(lost.results.map(r => r.kind))].sort(), ['env-file', 'ssh-config', 'ssh-private-key', 'ssh-public-key']);
  assert.equal(await fs.readFile(path.join(lostDir, '.ssh', 'id_ed25519'), 'utf8'), w.pair.priv);
  const envRel = path.join(w.source, '.env').split(path.sep).filter(Boolean).map(x => x.replace(/:$/, ''));
  assert.equal(await fs.readFile(path.join(lostDir, 'mapped', ...envRel), 'utf8'), 'API_KEY=sk-test-value\n');

  const brokenDir = path.join(w.safe, 'broken'); await fs.mkdir(brokenDir);
  w.answers.push({ canceled: false, filePaths: [brokenDir] });
  const broken = await w.ok('secretVaultRestore', { snapshotId: snap.id, recoveryCode: code, reason: 'broken_or_replaced', targetMode: 'safe_folder' });
  assert.equal(broken.restored, 4);
  assert.ok(require('node:fs').existsSync(path.join(brokenDir, '.ssh', 'config')));
  // A folder inside a backed-up one is refused before anything is read.
  w.answers.push({ canceled: false, filePaths: [w.source] });
  assert.equal((await w.call('secretVaultRestore', { snapshotId: snap.id, recoveryCode: code, reason: 'broken_or_replaced' })).code, 'UNSAFE_KIT_PATH');
  // Canceled dialog.
  w.answers.push({ canceled: true, filePaths: [] });
  assert.equal((await w.call('secretVaultRestore', { snapshotId: snap.id, recoveryCode: code, reason: 'broken_or_replaced' })).code, 'CANCELED');
  // The backups' failure record stays as it was; the restore's own record is clear after a success.
  assert.equal(w.engine.config.lastError, '이전 백업 실패');
  assert.equal(w.engine.config.lastSecretVaultRestoreError, null);

  // A wrong (well-formed) code fails inside the restore job: its own record only, { code, at }.
  const other = rc.generateRecoveryCode();
  w.answers.push({ canceled: false, filePaths: [path.join(w.safe)] });
  const wrong = await w.call('secretVaultRestore', { snapshotId: snap.id, recoveryCode: other, reason: 'broken_or_replaced' });
  assert.equal(wrong.code, 'KEY_MISMATCH');
  assert.deepEqual(Object.keys(w.engine.config.lastSecretVaultRestoreError).sort(), ['at', 'code']);
  assert.equal(w.engine.config.lastSecretVaultRestoreError.code, 'KEY_MISMATCH');
  assert.equal(w.engine.config.lastError, '이전 백업 실패');
  const shown = await w.ok('getState');
  assert.deepEqual([shown.profile, shown.lastSecretVaultRestoreError.code, shown.secretVaultEnabled, shown.lastError], ['b2', 'KEY_MISMATCH', true, '이전 백업 실패']);
});

test('secretVaultRestore mapped_projects: each .env goes where the last move put its folder (original → destination, newFolder → newFolder), a folder never moved is skipped_unmapped, and the move result is read once', async t => {
  const w = await boot(t, 'mapped');
  const dir = path.dirname(path.dirname(path.dirname(w.source)));
  const projA = path.join(w.source, 'A'), projB = path.join(w.source, 'B'), projC = path.join(w.source, 'C');
  const movedA = path.join(dir, 'newpc', 'A'), wrongOneDriveB = path.join(dir, 'newpc', 'OneDrive', 'B'), movedNewB = path.join(dir, 'newpc', 'new', 'B');
  for (const p of [projA, projB, projC, movedA, wrongOneDriveB, movedNewB]) await fs.mkdir(p, { recursive: true });
  await fs.writeFile(path.join(projA, '.env'), 'PORT=1\n');
  await fs.writeFile(path.join(projB, '.env'), 'PORT=2\n');
  await fs.writeFile(path.join(projC, '.env'), 'PORT=3\n');
  const code = rc.generateRecoveryCode();
  await sealAll(w, code);
  const [snap] = await w.ok('secretVaultList');
  // The last move: A to its original place, B into a new folder (its destination is the 「원래 자리」 one, not used), C not at all.
  // (Given through the move service's state: its own file path is a Windows one.)
  const move = w.app.internals.move;
  move.state = async () => ({ result: { folders: [
    { original: projA, mode: 'original', destination: movedA, newFolder: path.join(dir, 'newpc', 'unused-A'), roots: [] },
    { original: projB, mode: 'newFolder', destination: wrongOneDriveB, newFolder: movedNewB, roots: [] },
  ] } });
  const real = move.result.bind(move);
  let reads = 0;
  move.result = async () => { reads++; return real(); };
  // The SSH files go back to the profile.
  for (const n of ['id_ed25519', 'id_ed25519.pub', 'config']) await fs.rm(path.join(HOME, '.ssh', n));

  const out = await w.ok('secretVaultRestore', { snapshotId: snap.id, recoveryCode: code, reason: 'broken_or_replaced', targetMode: 'mapped_projects' });
  assert.equal(reads, 1, 'the move result is read once for the whole restore');
  assert.equal(w.asked.length, 0, 'no folder is asked for');
  const byTarget = p => out.results.find(r => r.target === p);
  assert.equal(byTarget(path.join(movedA, '.env'))?.status, 'restored', JSON.stringify(out.results));
  assert.equal(byTarget(path.join(movedNewB, '.env'))?.status, 'restored', JSON.stringify(out.results));
  assert.equal(await fs.readFile(path.join(movedA, '.env'), 'utf8'), 'PORT=1\n');
  assert.equal(await fs.readFile(path.join(movedNewB, '.env'), 'utf8'), 'PORT=2\n');
  assert.deepEqual(await fs.readdir(wrongOneDriveB), [], 'nothing is written to the 「원래 자리」 place of a folder moved into a new one');
  const envs = out.results.filter(r => r.kind === 'env-file');
  assert.equal(envs.length, 4);
  // C and the backed-up folder's own .env: no move put them anywhere.
  assert.equal(envs.filter(r => r.status === 'skipped_unmapped').length, 2, JSON.stringify(envs));
  assert.ok(envs.filter(r => r.status === 'skipped_unmapped').every(r => r.target === null));
  assert.ok(!require('node:fs').existsSync(path.join(projC, 'restored')));
  assert.equal(await fs.readFile(path.join(HOME, '.ssh', 'id_ed25519'), 'utf8'), w.pair.priv);
  assert.ok(out.results.filter(r => r.kind === 'ssh-private-key').every(r => r.status === 'restored'));
});

test('secretVaultList and secretVaultInspect are refused with JOB_BUSY while a job runs; inspect opens with the code and names no secret', async t => {
  const w = await boot(t, 'busy');
  const code = rc.generateRecoveryCode();
  await sealAll(w, code);
  const [snap] = await w.ok('secretVaultList');
  const info = await w.ok('secretVaultInspect', { snapshotId: snap.id, recoveryCode: code });
  assert.equal(info.snapshotId, snap.id); assert.equal(info.sshPrivateKeys.length, 1); assert.equal(info.envFiles.length, 1);
  assert.ok(!JSON.stringify(info).includes('sk-test-value') && !JSON.stringify(info).includes('PRIVATE KEY'));
  assert.ok(info.otherFiles.every(f => f.kind === 'ssh-config'));
  assert.equal((await w.call('secretVaultInspect', { snapshotId: snap.id, recoveryCode: 'SYNK-RK1-0000' })).code, 'BAD_CODE');
  for (const busy of ['b2', 'local']) {
    w.app.internals.profiles.engines[busy].job = { kind: 'backup', stage: '백업 중', percent: null };
    try {
      assert.equal((await w.call('secretVaultList')).code, 'JOB_BUSY', busy);
      assert.equal((await w.call('secretVaultInspect', { snapshotId: snap.id, recoveryCode: code })).code, 'JOB_BUSY', busy);
    } finally { w.app.internals.profiles.engines[busy].job = null; }
  }
});

test('the USB kit picked on a new PC: the header only, never its text or a code; opening it needs the person\'s word', async t => {
  const w = await boot(t, 'pick');
  const code = rc.generateRecoveryCode();
  const built = rc.buildRecoveryKit({ envelopeV3: envelopeV3(3), recoveryCode: code, mode: 'all-in-one' });
  const file = path.join(w.usb, 'kit.json'); await fs.writeFile(file, built.json);
  w.answers.push({ canceled: false, filePaths: [file] });
  const picked = await w.ok('pickUsbRecoveryKit');
  assert.deepEqual([picked.mode, picked.needsCode, picked.hasWarning, picked.envelopeGeneration, picked.repositoryShort], ['all-in-one', false, true, 3, ID.slice(0, 8)]);
  assert.ok(!JSON.stringify(picked).includes(rc.normalizeRecoveryCode(code)) && !JSON.stringify(picked).includes('wrappedEnvelope'));
  assert.equal((await w.call('openUsbRecoveryKit', { kitToken: picked.kitToken })).code, 'BAD_INPUT');
  assert.equal((await w.call('openUsbRecoveryKit', { kitToken: 'other', confirmedExternal: true })).code, 'DRAFT_EXPIRED');
  // Forgotten when cleared.
  w.answers.push({ canceled: false, filePaths: [file] });
  const again = await w.ok('pickUsbRecoveryKit');
  await w.ok('recoveryCodeClear');
  assert.equal((await w.call('openUsbRecoveryKit', { kitToken: again.kitToken, confirmedExternal: true })).code, 'DRAFT_EXPIRED');
  // A file too big is not read.
  const big = path.join(w.usb, 'big.json'); await fs.writeFile(big, Buffer.alloc(1024 * 1024 + 1, 0x20));
  w.answers.push({ canceled: false, filePaths: [big] });
  assert.equal((await w.call('pickUsbRecoveryKit')).code, 'INVALID');
});

test('vault requests on a connection that does not back up are refused; picked files are checked, sign-in files never taken', async t => {
  const w = await boot(t, 'refuse');
  const loginDir = path.join(HOME, '.codex'); await fs.mkdir(loginDir, { recursive: true });
  const login = path.join(loginDir, 'auth.json'); await fs.writeFile(login, '{"token":"x"}');
  const key = path.join(w.source, 'service-key.json'); await fs.writeFile(key, '{"k":"v"}');
  w.answers.push({ canceled: false, filePaths: [login, key, path.join(w.source, 'missing.json')] });
  const picked = await w.ok('secretVaultPickFiles');
  assert.deepEqual(picked.accepted.map(c => [c.name, c.kind]), [['service-key.json', 'secret-key-file']]);
  assert.deepEqual(picked.rejected.map(r => r.reason).sort(), ['ai_login_token', 'missing']);
  // Unknown candidate ids are refused before any job.
  assert.equal((await w.call('secretVaultSeal', { candidateIds: ['cand-999'], recoveryCode: rc.generateRecoveryCode() })).code, 'BAD_INPUT');
  w.engine.config.readOnly = true; w.engine.config.mode = 'restore';
  try {
    for (const m of ['recoveryCodeDraft', 'secretVaultScan', 'secretVaultEnable', 'secretVaultMarkRotated']) assert.equal((await w.call(m)).code, 'READ_ONLY', m);
  } finally { w.engine.config.readOnly = false; w.engine.config.mode = 'backup'; }
});

test('continuity: started once, runs beside the window, says only counts in the state, and stops at once when cancelled', async t => {
  const w = await boot(t, 'continuity');
  await fs.writeFile(path.join(w.source, '.env.local'), 'SECRET_TOKEN=abc\n');
  const first = await w.ok('continuityStart');
  assert.equal(first.status, 'running');
  assert.equal((await w.ok('continuityStart')).status, 'running', 'one at a time');
  const until = async check => { for (let i = 0; i < 200 && !check(); i++) await new Promise(r => setTimeout(r, 25)); };
  await until(() => (w.app.state().continuity.status !== 'running'));
  const done = await w.ok('continuityState');
  assert.equal(done.status, 'done', JSON.stringify(done.error));
  assert.equal(done.result.counts.envFiles, 2);
  assert.ok(done.result.env.some(f => f.keys.includes('SECRET_TOKEN')));
  const shown = (await w.ok('getState')).continuity;
  assert.deepEqual(Object.keys(shown).sort(), ['at', 'counts', 'error', 'stage', 'status']);
  assert.ok(!JSON.stringify(shown).includes('SECRET_TOKEN') && !JSON.stringify(shown).includes('abc'));
  // Cancelled right after it starts.
  await w.ok('continuityStart');
  const cancel = await w.ok('continuityCancel');
  assert.ok(['running', 'canceled'].includes(cancel.status));
  await until(() => (w.app.state().continuity.status !== 'running'));
  const after = await w.ok('continuityState');
  assert.deepEqual([after.status, after.error, after.result], ['canceled', 'CANCELED', null]);
});

test('the window\'s end forgets the code shown and stops the continuity scan', async t => {
  const w = await boot(t, 'ending');
  const draft = await w.ok('recoveryCodeDraft');
  await w.ok('continuityStart');
  await w.app.ending();
  const file = path.join(w.usb, 'kit.json');
  w.answers.push({ canceled: false, filePath: file });
  assert.equal((await w.call('saveUsbRecoveryKit', { draftId: draft.draftId })).code, 'DRAFT_EXPIRED');
  for (let i = 0; i < 200 && w.app.state().continuity.status === 'running'; i++) await new Promise(r => setTimeout(r, 25));
  assert.equal(w.app.state().continuity.status, 'canceled');
});

/** A window worker with no backup connected (a new PC), on the restic stand-in `repo` another worker filled. */
async function bare(t, name, repo) {
  const dir = path.join(base, name);
  const state = path.join(dir, 'state'), usb = path.join(dir, 'usb'), safe = path.join(dir, 'safe');
  for (const p of [state, usb, safe]) await fs.mkdir(p, { recursive: true });
  const answers = [], asked = [];
  const host = async (method, args) => {
    if (method === 'secret.encrypt') return Buffer.from(String(args[0])).toString('base64');
    if (method === 'secret.decrypt') return Buffer.from(String(args[0]), 'base64').toString();
    if (method.startsWith('dialog.')) { asked.push([method, args[0]?.title]); const a = answers.shift(); if (!a) throw new Error('NO_ANSWER'); return a; }
    const known = { 'startup.read': false, 'engine.lock': true, 'engine.unlock': true, 'run.progress': null };
    if (method in known) return known[method];
    throw new Error('TEST_HOST');
  };
  const app = await createApplication({ host, root: state, resticPath: 'fixture', publish: () => {}, testMode: true, runner: repo.run });
  t.after(() => app.stop());
  const call = async (method, ...args) => app.call(method, args);
  const ok = async (method, ...args) => { const r = await call(method, ...args); assert.equal(r.ok, true, `${method}: ${JSON.stringify(r)}`); return r.value; };
  return { app, engine: app.internals.profiles.engines.b2, answers, asked, call, ok, usb, safe };
}

test('safe_folder: a `mapped` link out of the picked folder is refused and not one folder is made through it (GA2)', async t => {
  const w = await boot(t, 'safe-link');
  const code = rc.generateRecoveryCode();
  await sealAll(w, code);
  const [snap] = await w.ok('secretVaultList');
  const picked = path.join(w.safe, 'picked'), outside = path.join(path.dirname(w.safe), 'FakeOneDrive');
  await fs.mkdir(picked, { recursive: true }); await fs.mkdir(outside, { recursive: true });
  await fs.symlink(outside, path.join(picked, 'mapped'), process.platform === 'win32' ? 'junction' : 'dir');
  w.answers.push({ canceled: false, filePaths: [picked] });
  const r = await w.call('secretVaultRestore', { snapshotId: snap.id, recoveryCode: code, reason: 'broken_or_replaced' });
  assert.equal(r.code, 'UNSAFE_KIT_PATH', JSON.stringify(r));
  assert.deepEqual(await fs.readdir(outside), [], 'nothing made in the folder the link points to');
  assert.equal(require('node:fs').existsSync(path.join(picked, '.ssh')), false, 'nothing placed at all');
  // A real `mapped` folder: the same restore goes through.
  await fs.rm(path.join(picked, 'mapped'));
  w.answers.push({ canceled: false, filePaths: [picked] });
  assert.equal((await w.ok('secretVaultRestore', { snapshotId: snap.id, recoveryCode: code, reason: 'broken_or_replaced' })).restored, 4);
  assert.deepEqual(await fs.readdir(outside), []);
});

test('saveUsbRecoveryKit: the file saved but this PC\'s note not — fileSaved and recordError, the new code kept (10 more minutes) and the note put back (GA3 · GA9)', async t => {
  const w = await boot(t, 'kit-record');
  const draft = await w.ok('recoveryCodeDraft');
  const before = w.app.internals.vaultMemory().draft.expiresAt;
  const file = path.join(w.usb, 'synk-recovery-kit.json');
  w.answers.push({ canceled: false, filePath: file });
  const save = w.engine.save;
  w.engine.save = async () => { throw Object.assign(new Error('disk full'), { code: 'ENOSPC' }); };
  let r;
  await new Promise(res => setTimeout(res, 5));
  try { r = await w.ok('saveUsbRecoveryKit', { draftId: draft.draftId }); } finally { w.engine.save = save; }
  assert.equal(r.fileSaved, true);
  assert.equal(r.recordError, 'ENOSPC');
  assert.equal(r.draftId, draft.draftId);
  assert.equal(r.needsVaultReseal, false);
  assert.deepEqual(Object.keys(r.kit).sort(), ['createdAt', 'envelopeGeneration', 'keyId', 'mode', 'repositoryId']);
  assert.equal(r.kit.keyId, draft.keyId);
  assert.ok(require('node:fs').existsSync(file), 'the USB file is there');
  assert.equal(Object.prototype.hasOwnProperty.call(w.engine.config, 'usbRecoveryKit'), false, 'the note is put back (none)');
  assert.equal(r.state.recoveryKitStatus.status, 'none');
  const mem = w.app.internals.vaultMemory();
  assert.equal(mem.draft?.draftId, draft.draftId, 'the code is kept');
  assert.ok(mem.draft.expiresAt > before, 'for 10 more minutes from now');
  assert.equal(mem.draftTimer, true);
  // The same code saved again, this time noted.
  w.answers.push({ canceled: false, filePath: file });
  const again = await w.ok('saveUsbRecoveryKit', { draftId: draft.draftId });
  assert.equal(again.recordError, undefined);
  assert.equal(w.engine.config.usbRecoveryKit.keyId, draft.keyId);
  assert.equal(w.app.internals.vaultMemory().draft, null, 'spent once noted');
});

test('the draft and the picked kit leave memory when they expire, by their own timers (GA8 · CA4)', async t => {
  const w = await boot(t, 'timers');
  const draft = await w.ok('recoveryCodeDraft');
  assert.equal(w.app.internals.vaultMemory().draftTimer, true);
  const built = rc.buildRecoveryKit({ envelopeV3: envelopeV3(3), recoveryCode: rc.generateRecoveryCode(), mode: 'split' });
  const file = path.join(w.usb, 'kit.json'); await fs.writeFile(file, built.json);
  w.answers.push({ canceled: false, filePaths: [file] });
  await w.ok('pickUsbRecoveryKit');
  assert.equal(w.app.internals.vaultMemory().kitTimer, true);
  // Cleared: both timers go with them.
  await w.ok('recoveryCodeClear');
  assert.deepEqual(w.app.internals.vaultMemory(), { draft: null, kit: null, draftTimer: false, kitTimer: false });
  assert.equal((await w.call('saveUsbRecoveryKit', { draftId: draft.draftId })).code, 'DRAFT_EXPIRED');
  // A draft whose time has come is dropped by its timer, nobody asking.
  t.mock.timers.enable({ apis: ['setTimeout'] });
  try {
    await w.ok('recoveryCodeDraft');
    assert.ok(w.app.internals.vaultMemory().draft);
    t.mock.timers.tick(10 * 60 * 1000 + 1);
    assert.deepEqual([w.app.internals.vaultMemory().draft, w.app.internals.vaultMemory().draftTimer], [null, false]);
  } finally { t.mock.timers.reset(); }
});

test('openUsbRecoveryKit: refused while a job runs and on a PC that already has a backup connected, before the profile is switched (CA5)', async t => {
  const w = await boot(t, 'kit-guard');
  const built = rc.buildRecoveryKit({ envelopeV3: envelopeV3(3), recoveryCode: rc.generateRecoveryCode(), mode: 'all-in-one' });
  const file = path.join(w.usb, 'kit.json'); await fs.writeFile(file, built.json);
  w.answers.push({ canceled: false, filePaths: [file] });
  const picked = await w.ok('pickUsbRecoveryKit');
  const profiles = w.app.internals.profiles;
  profiles.select('local');
  const selected = profiles.selected;
  profiles.engines.local.job = { kind: 'backup', stage: '백업 중', percent: null };
  try { assert.equal((await w.call('openUsbRecoveryKit', { kitToken: picked.kitToken, confirmedExternal: true })).code, 'JOB_BUSY'); }
  finally { profiles.engines.local.job = null; }
  assert.equal(profiles.selected, selected, 'the profile stays');
  const r = await w.call('openUsbRecoveryKit', { kitToken: picked.kitToken, confirmedExternal: true });
  assert.equal(r.code, 'ALREADY_CONFIGURED');
  assert.equal(profiles.selected, selected, 'the profile stays');
});

test('secretVaultPickFiles: ~/.ssh/id_ed25519 picked again stays an SSH private key; what the vault holds is the latest word (GA6 · GA7)', async t => {
  const w = await boot(t, 'pick-ssh');
  await w.ok('secretVaultEnable');
  const scan = await w.ok('secretVaultScan');
  const idOf = name => scan.candidates.find(c => c.name === name).id;
  assert.equal(scan.candidates.find(c => c.name === 'id_ed25519').kind, 'ssh-private-key');
  w.answers.push({ canceled: false, filePaths: [path.join(HOME, '.ssh', 'id_ed25519'), path.join(HOME, '.ssh', 'id_ed25519.pub'), path.join(HOME, '.ssh', 'config')] });
  const picked = await w.ok('secretVaultPickFiles');
  assert.deepEqual(picked.accepted.map(c => [c.name, c.kind]), [['id_ed25519', 'ssh-private-key'], ['id_ed25519.pub', 'ssh-public-key'], ['config', 'ssh-config']]);
  assert.equal(picked.accepted[0].id, idOf('id_ed25519'), 'the same candidate');
  const rescan = await w.ok('secretVaultScan');
  assert.equal(rescan.candidates.find(c => c.name === 'id_ed25519').kind, 'ssh-private-key');
  // GA2: the scan's own .env picked by hand, sealed, then taken out with allowRemoval: scanned again it is always shown, and
  // not in the vault; picked again, the same.
  const key = path.join(w.source, '.env');
  w.answers.push({ canceled: false, filePaths: [key] });
  const [cand] = (await w.ok('secretVaultPickFiles')).accepted;
  assert.deepEqual([cand.inVault, cand.stale], [false, false]);
  const code = rc.generateRecoveryCode();
  const all = (await w.ok('secretVaultScan')).candidates.map(c => c.id);
  await w.ok('secretVaultSeal', { candidateIds: [...all, cand.id], recoveryCode: code });
  const sealedScan = await w.ok('secretVaultScan');
  assert.equal(sealedScan.candidates.find(c => c.id === cand.id)?.inVault, true);
  // Every other file kept (ids as this latest look gave them), the picked one taken out.
  const rest = sealedScan.candidates.filter(c => c.id !== cand.id).map(c => c.id);
  await w.ok('secretVaultSeal', { candidateIds: rest, recoveryCode: code, allowRemoval: true });
  const after = await w.ok('secretVaultScan');
  const shown = after.candidates.find(c => c.id === cand.id);
  assert.ok(shown, 'the scanned .env is listed again');
  assert.deepEqual([shown.inVault, shown.stale], [false, false]);
  w.answers.push({ canceled: false, filePaths: [key] });
  const [again] = (await w.ok('secretVaultPickFiles')).accepted;
  assert.equal(again.id, cand.id);
  assert.deepEqual([again.inVault, again.stale], [false, false], 'never kept from an earlier look');
});

test('secretVaultRestore onlyRelPaths: only the skipped .env is put into the new safe folder, the SSH files not written again (GB1 · GB8)', async t => {
  const w = await boot(t, 'only');
  const code = rc.generateRecoveryCode();
  await sealAll(w, code);
  const [snap] = await w.ok('secretVaultList');
  // First restore: the .env's place is taken already, so it is skipped.
  const first = path.join(w.safe, 'first');
  const envRel = path.join(w.source, '.env').split(path.sep).filter(Boolean).map(x => x.replace(/:$/, ''));
  await fs.mkdir(path.join(first, 'mapped', ...envRel.slice(0, -1)), { recursive: true });
  await fs.writeFile(path.join(first, 'mapped', ...envRel), 'TAKEN=1\n');
  w.answers.push({ canceled: false, filePaths: [first] });
  const one = await w.ok('secretVaultRestore', { snapshotId: snap.id, recoveryCode: code, reason: 'broken_or_replaced' });
  const skipped = one.results.filter(r => r.status !== 'restored');
  assert.deepEqual(skipped.map(r => [r.kind, r.status]), [['env-file', 'skipped_exists']]);
  // Bad lists are refused before any dialog.
  for (const bad of [[], 'x', [''], [1], Array(501).fill('a'), ['a'.repeat(1025)]]) {
    assert.equal((await w.call('secretVaultRestore', { snapshotId: snap.id, recoveryCode: code, reason: 'broken_or_replaced', onlyRelPaths: bad })).code, 'BAD_INPUT', JSON.stringify(bad).slice(0, 40));
  }
  const second = path.join(w.safe, 'second'); await fs.mkdir(second);
  w.answers.push({ canceled: false, filePaths: [second] });
  const two = await w.ok('secretVaultRestore', { snapshotId: snap.id, recoveryCode: code, reason: 'broken_or_replaced', onlyRelPaths: skipped.map(r => r.relPath) });
  assert.equal(two.results.length, 1);
  assert.deepEqual([two.results[0].kind, two.results[0].status, two.restored], ['env-file', 'restored', 1]);
  assert.equal(await fs.readFile(path.join(second, 'mapped', ...envRel), 'utf8'), 'API_KEY=sk-test-value\n');
  assert.equal(require('node:fs').existsSync(path.join(second, '.ssh')), false, 'no SSH file written again');
});

test('a new PC: the USB kit opened (restore only), then the vault listed, inspected and restored end to end (CA3)', async t => {
  const w = await boot(t, 'newpc-old');
  const code = rc.generateRecoveryCode();
  await sealAll(w, code);
  const fresh = await bare(t, 'newpc-new', w.repo);
  assert.equal(fresh.engine.config, null);
  const env = { ...envelopeV3(3), password: w.repo.password };
  const built = rc.buildRecoveryKit({ envelopeV3: env, recoveryCode: code, mode: 'split' });
  const file = path.join(fresh.usb, 'synk-recovery-kit.json'); await fs.writeFile(file, built.json);
  fresh.answers.push({ canceled: false, filePaths: [file] });
  const picked = await fresh.ok('pickUsbRecoveryKit');
  assert.equal(picked.needsCode, true);
  const opened = await fresh.ok('openUsbRecoveryKit', { kitToken: picked.kitToken, recoveryCode: code, confirmedExternal: true });
  assert.deepEqual([opened.profile, opened.mode, opened.readOnly], ['b2', 'restore', true]);
  const list = await fresh.ok('secretVaultList');
  assert.equal(list.length, 1);
  assert.equal(list[0].deviceId, ME);
  const info = await fresh.ok('secretVaultInspect', { snapshotId: list[0].id, recoveryCode: code });
  assert.equal(info.sshPrivateKeys.length, 1);
  fresh.answers.push({ canceled: false, filePaths: [fresh.safe] });
  const out = await fresh.ok('secretVaultRestore', { snapshotId: list[0].id, recoveryCode: code, reason: 'broken_or_replaced' });
  assert.equal(out.restored, 4, JSON.stringify(out.results));
  assert.equal(await fs.readFile(path.join(fresh.safe, '.ssh', 'id_ed25519'), 'utf8'), w.pair.priv);
});

test('saveUsbRecoveryKit: a note that ends past the draft\'s expiry still answers needsVaultReseal with a live draftId, and the vault is resealed with it (GA1)', async t => {
  const w = await boot(t, 'kit-expiry');
  const oldCode = rc.generateRecoveryCode();
  await sealAll(w, oldCode);
  const draft = await w.ok('recoveryCodeDraft');
  // The draft stays live through Windows reg.exe sync-root checks (~400ms, several seconds on a busy PC), then this PC's note finishes past its old expiry.
  const oldExpiry = Date.now() + 6000;
  w.app.internals.expireDraftIn(6000);
  const file = path.join(w.usb, 'synk-recovery-kit.json');
  w.answers.push({ canceled: false, filePath: file });
  const save = w.engine.save;
  w.engine.save = async function (...a) { await new Promise(r => setTimeout(r, Math.max(150, oldExpiry - Date.now() + 150))); return save.apply(this, a); };
  let saved;
  try { saved = await w.ok('saveUsbRecoveryKit', { draftId: draft.draftId }); } finally { w.engine.save = save; }
  assert.deepEqual([saved.needsVaultReseal, saved.draftId], [true, draft.draftId]);
  const mem = w.app.internals.vaultMemory();
  assert.equal(mem.draft?.draftId, draft.draftId, 'the draft outlived its old expiry');
  assert.ok(mem.draft.expiresAt > Date.now() + 9 * 60 * 1000, '10 more minutes from the note');
  assert.equal(mem.draftTimer, true);
  await new Promise(r => setTimeout(r, 50));
  const resealed = await w.ok('secretVaultSeal', { draftId: saved.draftId, useSealedFiles: true });
  assert.equal(resealed.lastSecretVault.keyId, draft.keyId);
  assert.equal(resealed.state.recoveryKitStatus.status, 'fresh');
});

test('saveUsbRecoveryKit recordOnly: after the USB file was saved and the note failed, only the note is tried again — no dialog, the file untouched (GA3 · Q3)', async t => {
  const w = await boot(t, 'kit-record-only');
  const oldCode = rc.generateRecoveryCode();
  await sealAll(w, oldCode);
  // Nothing waiting: refused, no dialog.
  assert.equal((await w.call('saveUsbRecoveryKit', { recordOnly: true })).code, 'DRAFT_EXPIRED');
  assert.equal(w.asked.length, 0);
  const draft = await w.ok('recoveryCodeDraft');
  assert.equal((await w.call('saveUsbRecoveryKit', { recordOnly: true, draftId: draft.draftId })).code, 'BAD_INPUT');
  assert.equal((await w.call('saveUsbRecoveryKit', { recordOnly: 'yes' })).code, 'BAD_INPUT');
  const file = path.join(w.usb, 'synk-recovery-kit.json');
  w.answers.push({ canceled: false, filePath: file });
  const save = w.engine.save;
  w.engine.save = async () => { throw Object.assign(new Error('disk full'), { code: 'ENOSPC' }); };
  let r;
  try { r = await w.ok('saveUsbRecoveryKit', { draftId: draft.draftId }); } finally { w.engine.save = save; }
  assert.deepEqual([r.fileSaved, r.recordError, r.needsVaultReseal, r.draftId], [true, 'ENOSPC', true, draft.draftId]);
  assert.equal(w.app.internals.pendingKit().timer, true, 'the note waits, with its own timer');
  const asked = w.asked.length;
  const before = await fs.stat(file), text = await fs.readFile(file, 'utf8');
  await new Promise(res => setTimeout(res, 30));
  const again = await w.ok('saveUsbRecoveryKit', { recordOnly: true });
  assert.equal(w.asked.length, asked, 'no file dialog');
  const after = await fs.stat(file);
  assert.equal(after.mtimeMs, before.mtimeMs, 'the USB file not written again');
  assert.equal(await fs.readFile(file, 'utf8'), text);
  assert.deepEqual([again.fileSaved, again.recordRetried, again.needsVaultReseal, again.draftId], [true, true, true, draft.draftId]);
  assert.equal(again.kit.keyId, draft.keyId);
  assert.deepEqual(w.engine.config.usbRecoveryKit, r.kit);
  assert.equal(again.state.recoveryKitStatus.status, 'vault_key_mismatch');
  assert.deepEqual(w.app.internals.pendingKit(), { record: null, timer: false }, 'spent');
  assert.equal((await w.call('saveUsbRecoveryKit', { recordOnly: true })).code, 'DRAFT_EXPIRED', 'once only');
  // The kept draft reseals the vault.
  const resealed = await w.ok('secretVaultSeal', { draftId: again.draftId, useSealedFiles: true });
  assert.equal(resealed.state.recoveryKitStatus.status, 'fresh');
  // The window's end forgets a waiting note too.
  const d2 = await w.ok('recoveryCodeDraft');
  w.answers.push({ canceled: false, filePath: file });
  w.engine.save = async () => { throw Object.assign(new Error('disk full'), { code: 'ENOSPC' }); };
  try { await w.ok('saveUsbRecoveryKit', { draftId: d2.draftId }); } finally { w.engine.save = save; }
  await w.ok('recoveryCodeClear');
  assert.deepEqual(w.app.internals.pendingKit(), { record: null, timer: false });
});

test('continuity: a Git folder with a filter configured carries trackedScanSkipped and stagedError through the worker (F2)', async t => {
  const { execFileSync } = require('node:child_process');
  try { execFileSync('git', ['--version'], { stdio: 'ignore' }); } catch { t.skip('git not installed'); return; }
  const w = await boot(t, 'continuity-git');
  execFileSync('git', ['init', '-q', w.source]);
  execFileSync('git', ['-C', w.source, 'config', 'filter.fake.clean', 'cat']);
  await fs.writeFile(path.join(w.source, 'new.txt'), 'x\n');
  await w.ok('continuityStart');
  for (let i = 0; i < 400 && w.app.state().continuity.status === 'running'; i++) await new Promise(r => setTimeout(r, 25));
  const done = await w.ok('continuityState');
  assert.equal(done.status, 'done', JSON.stringify(done.error));
  const repo = done.result.git.find(g => path.resolve(g.path) === path.resolve(w.source));
  assert.ok(repo, JSON.stringify(done.result.git));
  assert.equal(repo.trackedScanSkipped, 'filters_configured');
  assert.ok('stagedError' in repo);
  assert.ok(repo.dirty >= 1);
});
