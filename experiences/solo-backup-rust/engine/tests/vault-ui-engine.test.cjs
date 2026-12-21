'use strict';
// 금고 화면을 위한 엔진 쪽 (Wave 3A, RECOVERY_VAULT_AND_CONTINUITY_DESIGN.md · 설계 v2.1): 금고 꺼내기의 따로 적는 실패 기록,
// 금고 판 목록과 64 KiB를 넘는 금고 읽기, 동기화 폴더 목록을 못 읽을 때 막기, 이어 하기의 그만두기, 워커가 받는 환경 변수로
// git 찾기, 백업용 연결 확인, 봉투 세대. 모든 파일은 임시 폴더 안에서만 만든다. 시험 값만 쓴다.
const test = require('node:test');
const assert = require('node:assert/strict');
const { 큰견줌 } = require('../../../../tests/lib/큰견줌.cjs');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { Readable } = require('node:stream');
const { BackupEngine, APP } = require('../src/engine.cjs');
const rc = require('../src/recovery-code.cjs');
const sv = require('../src/secret-vault.cjs');
const continuity = require('../src/continuity.cjs');
const { EnvelopeV3 } = require('../src/recovery-service.cjs');
const { Account } = require('../src/account.cjs');

const WIN = process.platform === 'win32';
const PREFIX = 'c/abcdefghijklmnop/r', ME = 'dev000000001', ID = 'a'.repeat(64);
const REPO = { endpoint: 'https://s3.us-east-005.backblazeb2.com', bucket: 'backup-fixture', prefix: PREFIX };
const WK = { keyId: 'write-key-id-0001', applicationKey: 'TEST-only+write/key=1' };
const plain = { encrypt: x => Buffer.from(x), decrypt: b => b.toString() };
const exit = code => Object.assign(new Error(`restic exit ${code}`), { exitCode: code });

async function tmp(t, name) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), `vault-ui-${name}-`));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  return root;
}
/** A protected cloud backup (this device ME) over a stand-in restic: `vaults` are the secret-vault snapshots and their text. */
async function cloudEngine(t, { vaults = [], dumpChunk = 4096 } = {}) {
  const root = await tmp(t, 'engine');
  const source = path.join(root, 'source'); await fs.mkdir(source);
  const r = { password: null, calls: [], vaults };
  const engine = new BackupEngine({ stateDir: path.join(root, 'state'), resticPath: 'fixture', providerType: 'b2', secretStore: plain, probe: async () => ({ serverTime: Date.now() }), runner: async (args, opts = {}) => {
    r.calls.push({ args, consumeStdout: typeof opts.consumeStdout === 'function' });
    if (args[0] === 'cat') { if (r.password === null) throw exit(10); if (opts.password !== r.password) throw exit(12); return JSON.stringify({ id: ID }); }
    if (args[0] === 'init') { r.password = opts.password; return ''; }
    if (args[0] === 'snapshots') return JSON.stringify(r.vaults.map(v => v.snapshot));
    if (args[0] === 'dump') {
      const v = r.vaults.find(x => x.snapshot.id === args[1]);
      if (!v || args[2] !== `/synk-secret-vault-${v.deviceId}.enc`) throw exit(1);
      // Without a stream consumer the text capture would keep only 64 KiB (process-output.cjs): told as such here.
      if (!opts.consumeStdout) return v.text.slice(0, 64 * 1024);
      const buf = Buffer.isBuffer(v.text) ? v.text : Buffer.from(v.text), parts = [];
      for (let i = 0; i < buf.length; i += dumpChunk) parts.push(buf.subarray(i, i + dumpChunk));
      await opts.consumeStdout(Readable.from(parts));
      return '';
    }
    return '';
  } });
  await engine.open();
  await engine.setupCloud({ sources: [source], repository: { ...REPO }, credentials: WK, host: ME });
  engine.config.recoverySaved = true; await engine.save();
  return { root, engine, r, source };
}
const vaultSnap = (id, deviceId, keyId, time, vaultId) => ({ id, time, hostname: deviceId, tags: [APP, `vault:${vaultId}`, ...sv.snapshotTags(deviceId, keyId)], paths: [`/${sv.snapshotFilename(deviceId)}`] });

test('OWN_ERROR vault-restore: a failed restore notes { code, at } apart and leaves lastError; a success clears only its own record', async t => {
  const { engine } = await cloudEngine(t);
  engine.config.lastError = '지난 백업이 실패했습니다.'; await engine.save();
  await assert.rejects(engine.operation('vault-restore', async () => { throw Object.assign(new Error('이 키트를 만든 복구 코드가 아닙니다. C:\\Users\\me\\secret'), { code: 'KEY_MISMATCH' }); }), e => e.code === 'KEY_MISMATCH');
  assert.equal(engine.config.lastError, '지난 백업이 실패했습니다.');
  assert.deepEqual(Object.keys(engine.config.lastSecretVaultRestoreError).sort(), ['at', 'code']);
  assert.equal(engine.config.lastSecretVaultRestoreError.code, 'KEY_MISMATCH');
  assert.equal(engine.config.lastSecretVaultError ?? null, null, 'never mixed with the vault\'s storing record');
  assert.equal(engine.getState().lastSecretVaultRestoreError.code, 'KEY_MISMATCH');
  // A failure with no word code is VAULT_RESTORE_FAILED, the message itself never kept.
  await assert.rejects(engine.operation('vault-restore', async () => { throw new Error('C:\\path\\that\\must-not-stay'); }));
  assert.equal(engine.config.lastSecretVaultRestoreError.code, 'VAULT_RESTORE_FAILED');
  assert.ok(!JSON.stringify(engine.config.lastSecretVaultRestoreError).includes('must-not-stay'));
  const settings = JSON.parse(await fs.readFile(path.join(engine.stateDir, 'settings.json'), 'utf8'));
  assert.equal(settings.lastSecretVaultRestoreError.code, 'VAULT_RESTORE_FAILED');
  // Success: its own record goes, the backups' failure stays.
  assert.equal(await engine.operation('vault-restore', async () => 'ok'), 'ok');
  assert.equal(engine.config.lastSecretVaultRestoreError, null);
  assert.equal(engine.config.lastError, '지난 백업이 실패했습니다.');
});

test('listSecretVaultSnapshots: newest first, device and key from the tags; readSecretVaultSnapshot reads a 100 KiB vault whole through its stream', async t => {
  const code = rc.generateRecoveryCode(), keyId = rc.deriveKeys(code, ID).keyId;
  const vaults = [];
  const f = await cloudEngine(t, { vaults });
  const vaultId = f.engine.config.vaultId;
  // A real sealed vault grown past 64 KiB by a large .env (the restic text capture's limit), and an older one.
  const big = path.join(f.source, '.env'); await fs.writeFile(big, `BIG=${crypto.randomBytes(75 * 1024).toString('base64')}\n`);
  const { entries } = await sv.collectSecretEntries({ items: [{ kind: 'env_file', path: big }], homeDir: f.root });
  const sealed = JSON.stringify(sv.encryptSecretVault({ entries, recoveryCode: code, repositoryId: ID, deviceId: ME, createdAt: '2026-12-05T00:00:00.000Z' }));
  assert.ok(Buffer.byteLength(sealed) > 100 * 1024);
  const newer = 'b'.repeat(64), older = 'c'.repeat(64);
  vaults.push({ snapshot: vaultSnap(older, 'dev000000000', keyId, '2026-12-01T00:00:00.000Z', vaultId), deviceId: 'dev000000000', text: 'old' });
  vaults.push({ snapshot: vaultSnap(newer, ME, keyId, '2026-12-05T00:00:00.000Z', vaultId), deviceId: ME, text: sealed });
  vaults.push({ snapshot: { id: 'd'.repeat(64), time: '2026-12-06T00:00:00.000Z', hostname: ME, tags: [APP, `vault:${vaultId}`, 'secret-vault'] }, text: 'no device tag' });
  const list = await f.engine.listSecretVaultSnapshots();
  assert.deepEqual(list.map(s => [s.id, s.deviceId, s.keyId]), [[newer, ME, keyId], [older, 'dev000000000', keyId]]);
  assert.deepEqual(f.r.calls.at(-1).args, ['snapshots', '--json', '--tag', `${APP},vault:${vaultId},secret-vault`]);

  const got = await f.engine.readSecretVaultSnapshot(newer);
  assert.deepEqual([got.id, got.deviceId, got.keyId, got.at], [newer, ME, keyId, '2026-12-05T00:00:00.000Z']);
  assert.equal(got.text.length, sealed.length, 'nothing cut at 64 KiB');
  assert.equal(got.text, sealed);
  const dump = f.r.calls.find(c => c.args[0] === 'dump');
  assert.deepEqual(dump.args, ['dump', newer, `/synk-secret-vault-${ME}.enc`]);
  assert.equal(dump.consumeStdout, true);
  // And it opens: the .env comes back whole.
  const opened = sv.decryptSecretVault(got.text, { recoveryCode: code, repositoryId: ID });
  assert.equal(opened.entries[0].data.length, 100 * 1024 + 5);
  큰견줌(opened.entries[0].data, await fs.readFile(big));

  await assert.rejects(f.engine.readSecretVaultSnapshot('XYZ'), e => e.code === 'BAD_INPUT');
  await assert.rejects(f.engine.readSecretVaultSnapshot('e'.repeat(64)), e => e.code === 'NOT_FOUND');
  // Past 32 MiB the read stops.
  vaults.push({ snapshot: vaultSnap('f'.repeat(64), ME, keyId, '2026-12-07T00:00:00.000Z', vaultId), deviceId: ME, text: Buffer.alloc(32 * 1024 * 1024 + 10, 0x61) });
  await assert.rejects(f.engine.readSecretVaultSnapshot('f'.repeat(64)), e => e.code === 'VAULT_TOO_LARGE');
  // Without a connected backup there is nothing to list.
  const none = new BackupEngine({ stateDir: path.join(f.root, 'none'), resticPath: 'fixture', providerType: 'b2', secretStore: plain, runner: async () => '' });
  await none.open();
  await assert.rejects(none.listSecretVaultSnapshots(), e => e.code === 'NOT_CONFIGURED');
});

if (!WIN) test('readSecretVaultSnapshot through a real child process: 100 KiB on stdout arrives whole (never the 64 KiB text capture)', async t => {
  const f = await cloudEngine(t);
  const vaultId = f.engine.config.vaultId, id = 'b'.repeat(64);
  const script = path.join(f.root, 'fake-restic.cjs');
  const snapshots = JSON.stringify([vaultSnap(id, ME, '0123456789abcdef', '2026-12-05T00:00:00.000Z', vaultId)]);
  await fs.writeFile(script, `#!${process.execPath}\nconst a = process.argv.slice(2);\nif (a.includes('snapshots')) process.stdout.write(${JSON.stringify(snapshots)});\nelse if (a.includes('dump')) { for (let i = 0; i < 100; i++) process.stdout.write('y'.repeat(1023) + '\\n'); }\n`, { mode: 0o755 });
  f.engine.runner = null; f.engine.resticPath = script;
  const got = await f.engine.readSecretVaultSnapshot(id, { timeoutMs: 20000 });
  assert.equal(got.text.length, 100 * 1024);
});

test('strictSyncRoots: the registry list not read is retried once, then SYNC_ROOTS_UNAVAILABLE — never taken for 「no sync folder」', async t => {
  // defaultRegQuery itself.
  // GA10: the fake only notes what it was given; the checks are made here, where a failure fails the test.
  let calls = 0;
  const timeouts = [];
  const failing = (_file, _args, opts, cb) => { calls++; timeouts.push(opts.timeout); setImmediate(() => cb(Object.assign(new Error('timed out'), { killed: true }), '')); };
  await assert.rejects(rc.defaultRegQuery({ strict: true, execFile: failing }), e => e.code === 'SYNC_ROOTS_UNAVAILABLE');
  assert.equal(calls, 2, 'one try and one retry');
  assert.deepEqual(timeouts, [10000, 10000]);
  calls = 0;
  const second = (_f, _a, _o, cb) => { calls++; setImmediate(() => (calls === 1 ? cb(new Error('busy'), '') : cb(null, '[{"kind":"String","value":"D:\\\\Sync"}]'))); };
  assert.equal(await rc.defaultRegQuery({ strict: true, execFile: second }), '[{"kind":"String","value":"D:\\\\Sync"}]');
  assert.equal(calls, 2);
  // Not strict: as before — one try, '' on failure.
  calls = 0; timeouts.length = 0;
  const loose = (_f, _a, opts, cb) => { calls++; timeouts.push(opts.timeout); setImmediate(() => cb(new Error('x'), '')); };
  assert.equal(await rc.defaultRegQuery({ execFile: loose }), '');
  assert.equal(calls, 1);
  assert.deepEqual(timeouts, [5000]);
  // Through discoverSyncRoots too: the strict run asks with 10 seconds each time, checked after it ended.
  timeouts.length = 0;
  await assert.rejects(rc.discoverSyncRoots({ env: {}, platform: 'win32', strict: true, regQuery: o => rc.defaultRegQuery({ ...o, execFile: failing }) }), e => e.code === 'SYNC_ROOTS_UNAVAILABLE');
  assert.deepEqual(timeouts, [10000, 10000]);

  // discoverSyncRoots and the two places that write: a kit and a restored secret.
  const root = await tmp(t, 'strict');
  const env = {}, homeDir = path.join(root, 'home');
  const broken = async () => { throw new Error('powershell gone'); };
  await assert.rejects(rc.discoverSyncRoots({ env, homeDir, platform: 'win32', strict: true, regQuery: broken }), e => e.code === 'SYNC_ROOTS_UNAVAILABLE');
  assert.deepEqual(await rc.discoverSyncRoots({ env, homeDir, platform: 'win32', regQuery: broken }), [], 'not strict: swallowed as before');
  const target = path.join(root, 'usb', 'kit.json');
  await assert.rejects(rc.assertSafeKitPath(target, { env, homeDir, platform: 'win32', regQuery: broken, strictSyncRoots: true }), e => e.code === 'SYNC_ROOTS_UNAVAILABLE');
  assert.equal(await rc.assertSafeKitPath(target, { env, homeDir, platform: 'win32', regQuery: broken }), path.resolve(target));
  // No regQuery handed in on Windows: the default one, strict — here (no PowerShell) both tries fail.
  if (!WIN) await assert.rejects(rc.discoverSyncRoots({ env, homeDir, platform: 'win32', strict: true }), e => e.code === 'SYNC_ROOTS_UNAVAILABLE');

  const code = rc.generateRecoveryCode();
  await fs.mkdir(path.join(homeDir, '.ssh'), { recursive: true });
  await fs.writeFile(path.join(homeDir, '.ssh', 'config'), 'Host x\n');
  const { entries } = await sv.collectSecretEntries({ items: [{ kind: 'ssh_config', path: '.ssh/config' }], homeDir });
  const vault = sv.encryptSecretVault({ entries, recoveryCode: code, repositoryId: ID, deviceId: ME });
  const out = path.join(root, 'restored');
  await assert.rejects(sv.restoreSecretVault(vault, { recoveryCode: code, repositoryId: ID, reason: 'broken_or_replaced', homeDir: out, env, platform: 'win32', regQuery: broken, strictSyncRoots: true }), e => e.code === 'SYNC_ROOTS_UNAVAILABLE');
  await assert.rejects(fs.lstat(out), e => e.code === 'ENOENT', 'nothing written');
  // A safe folder handed in as homeDir gets the profile's SSH files under <it>/.ssh, owner-only.
  const placed = await sv.restoreSecretVault(vault, { recoveryCode: code, repositoryId: ID, reason: 'broken_or_replaced', homeDir: out, env, platform: 'linux', strictSyncRoots: true });
  assert.equal(placed.restored, 1);
  assert.equal(await fs.readFile(path.join(out, '.ssh', 'config'), 'utf8'), 'Host x\n');
  if (!WIN) assert.equal((await fs.stat(path.join(out, '.ssh', 'config'))).mode & 0o077, 0);
});

test('continuity signal: an aborted scan ends at once with CANCELED; git children are ended; without a signal nothing changes', async t => {
  const root = await tmp(t, 'continuity');
  const home = path.join(root, 'home'), work = path.join(root, 'work');
  await fs.mkdir(path.join(home, '.claude', 'skills', 'a'), { recursive: true });
  await fs.writeFile(path.join(home, '.claude', 'skills', 'a', 'SKILL.md'), '# skill\n');
  for (let i = 0; i < 30; i++) { await fs.mkdir(path.join(work, `p${i}`), { recursive: true }); await fs.writeFile(path.join(work, `p${i}`, '.env'), `K${i}=v\n`); }
  const isCanceled = e => e?.code === 'CANCELED' && e.message === '작업이 취소되었습니다.';
  const gone = new AbortController(); gone.abort();
  await assert.rejects(continuity.collectEnvChecklist([work], { signal: gone.signal }), isCanceled);
  await assert.rejects(continuity.collectAiKnowledge({ homeDir: home, signal: gone.signal }), isCanceled);
  await assert.rejects(continuity.planRecentAiSessions({ homeDir: home, signal: gone.signal }), isCanceled);
  await assert.rejects(continuity.collectGitContinuity([work], { signal: gone.signal }), isCanceled);
  await assert.rejects(continuity.walk(work, { onFile: () => true, signal: gone.signal }), isCanceled);
  // Aborted part-way: the walk stops at the next file.
  const mid = new AbortController(); let seen = 0;
  await assert.rejects(continuity.walk(work, { signal: mid.signal, onFile: () => { if (++seen === 3) mid.abort(); return true; } }), isCanceled);
  assert.equal(seen, 3);
  // Aborted while a git run goes on (a runner handed in): the scan stops right after it.
  await fs.mkdir(path.join(work, 'p0', '.git'));
  const gitAbort = new AbortController(); const ran = [];
  const runGit = async (dir, args, opts) => { ran.push(opts?.signal === gitAbort.signal); gitAbort.abort(); return { code: 0, stdout: Buffer.alloc(0) }; };
  await assert.rejects(continuity.collectGitContinuity([work], { runGit, signal: gitAbort.signal }), isCanceled);
  assert.deepEqual(ran, [true], 'the runner got the signal and nothing ran after the abort');
  // Without a signal: the same answers as before.
  const env = await continuity.collectEnvChecklist([work]);
  assert.equal(env.files.length, 30);
  const noSignal = []; await continuity.collectGitContinuity([work], { runGit: async (d, a, o) => { noSignal.push(o); return { code: 1, stdout: Buffer.alloc(0) }; } });
  assert.deepEqual(noSignal, [undefined], 'the runner is called exactly as before');
  // A git child still running is ended by the abort (the default runner), told as CANCELED.
  if (!WIN) {
    const slow = path.join(root, 'slow-git'); await fs.writeFile(slow, '#!/bin/sh\nsleep 20\n', { mode: 0o755 });
    const run = continuity.makeRunGit({ gitBinary: slow }), ac = new AbortController(), started = Date.now();
    setTimeout(() => ac.abort(), 100);
    await assert.rejects(run(work, ['status'], { signal: ac.signal }), isCanceled);
    assert.ok(Date.now() - started < 5000, 'ended at once');
    assert.equal((await continuity.makeRunGit({ gitBinary: path.join(root, 'none') })(work, ['status'])).code, -1);
  }
});

test('WORKER_ENV_ALLOWLIST: the worker\'s environment has no PATH, and git is still found under ProgramFiles', async () => {
  const rs = await fs.readFile(path.join(__dirname, '..', '..', 'src-tauri', 'src', 'worker.rs'), 'utf8');
  const m = /pub const WORKER_ENV_ALLOWLIST: &\[&str\] = &\[([\s\S]*?)\];/.exec(rs);
  assert.ok(m, 'the list is one constant');
  const names = [...m[1].matchAll(/"([^"]+)"/g)].map(x => x[1]);
  assert.equal(names.length, 16);
  for (const n of ['CODEX_HOME', 'OneDrive', 'OneDriveCommercial', 'OneDriveConsumer', 'ProgramFiles', 'ProgramW6432', 'ProgramFiles(x86)', 'LOCALAPPDATA']) assert.ok(names.includes(n), n);
  for (const n of ['PATH', 'Path', 'ANTHROPIC_API_KEY', 'OPENAI_API_KEY']) assert.ok(!names.some(x => x.toLowerCase() === n.toLowerCase()), n);
  assert.match(rs, /for name in WORKER_ENV_ALLOWLIST\.iter\(\)\.copied\(\)/, 'the worker is started with exactly this list');
  // The worker's environment as Windows would hand it: only the listed names.
  const full = { PATH: 'C:\\evil', SYSTEMROOT: 'C:\\Windows', ProgramFiles: 'C:\\Program Files', 'ProgramFiles(x86)': 'C:\\Program Files (x86)', ANTHROPIC_API_KEY: 'sk-test' };
  const env = Object.fromEntries(Object.entries(full).filter(([k]) => names.includes(k)));
  assert.equal(env.PATH, undefined);
  const want = path.win32.join('C:\\Program Files', 'Git', 'cmd', 'git.exe');
  const statSync = p => { if (p === want) return { isFile: () => true }; throw Object.assign(new Error('no'), { code: 'ENOENT' }); };
  assert.equal(continuity.resolveGitBinary({ env, platform: 'win32', statSync }), want);
  // ProgramW6432 alone too; and none of them: no git (never a work folder's own).
  assert.equal(continuity.resolveGitBinary({ env: { ProgramW6432: 'C:\\Program Files' }, platform: 'win32', statSync }), want);
  assert.equal(continuity.resolveGitBinary({ env: {}, platform: 'win32', statSync }), null);
});

test('the vault settings change only on a backing-up connection; the USB kit note takes its five fields and is put back if not saved', async t => {
  const { engine } = await cloudEngine(t);
  const s0 = engine.getState();
  assert.deepEqual([s0.secretVaultEnabled, s0.usbRecoveryKit, s0.lastSecretVaultRestoreError], [false, null, null]);
  const meta = { mode: 'split', createdAt: '2026-12-05T01:02:03.000Z', repositoryId: ID, keyId: '0123456789abcdef', envelopeGeneration: 3 };
  for (const bad of [{ ...meta, mode: 'paper' }, { ...meta, createdAt: 'yesterday' }, { ...meta, keyId: 'X' }, { ...meta, envelopeGeneration: 0 }, { ...meta, recoveryCode: rc.generateRecoveryCode() }, { ...meta, path: 'E:\\kit.json' }, null, []]) {
    await assert.rejects(engine.recordUsbRecoveryKit(bad), e => e.code === 'BAD_INPUT', JSON.stringify(bad));
  }
  assert.deepEqual(await engine.recordUsbRecoveryKit(meta), meta);
  assert.deepEqual(engine.getState().usbRecoveryKit, meta);
  assert.deepEqual(JSON.parse(await fs.readFile(path.join(engine.stateDir, 'settings.json'), 'utf8')).usbRecoveryKit, meta);
  // Not saved: the earlier note stays.
  const save = engine.save; engine.save = async () => { throw new Error('disk full'); };
  await assert.rejects(engine.recordUsbRecoveryKit({ ...meta, envelopeGeneration: 4 }), /disk full/);
  engine.save = save;
  assert.deepEqual(engine.config.usbRecoveryKit, meta);
  await engine.enableSecretVault();
  assert.equal(engine.getState().secretVaultEnabled, true);
  // A restore-only connection (and none at all) changes none of them.
  engine.config.mode = 'restore'; engine.config.readOnly = true;
  await assert.rejects(engine.enableSecretVault(), e => e.code === 'NOT_BACKUP');
  await assert.rejects(engine.markSecretVaultKeysRotated(), e => e.code === 'NOT_BACKUP');
  await assert.rejects(engine.recordUsbRecoveryKit(meta), e => e.code === 'NOT_BACKUP');
  engine.config.mode = 'backup'; engine.config.readOnly = false;
  const empty = new BackupEngine({ stateDir: path.join(path.dirname(engine.stateDir), 'empty'), resticPath: 'fixture', providerType: 'b2', secretStore: plain, runner: async () => '' });
  await empty.open();
  await assert.rejects(empty.enableSecretVault(), e => e.code === 'NOT_BACKUP');
  await assert.rejects(empty.markSecretVaultKeysRotated(), e => e.code === 'NOT_BACKUP');
});

test('the envelope\'s generation: in EnvelopeV3 state, kept by the daily recheck; readCurrentEnvelope holds back for the Google step and a missing read key', async t => {
  const root = await tmp(t, 'envelope');
  const verified = { verifiedAt: '2026-12-01T00:00:00.000Z', repositoryId: ID, fileId: 'f1', digest: 'd1', generationId: '11111111-1111-4111-8111-111111111111' };
  const e = { generationId: verified.generationId, generation: 7, repositoryId: ID, password: 'P'.repeat(43), readKey: { keyId: 'rk1' }, repository: { ...REPO }, bucketId: 'abcdef01' };
  const ev = new EnvelopeV3({ root, secretStore: plain, auth: { getState: () => ({ connected: true }), tokens: { sub: 'sub1' } }, now: () => Date.parse('2026-12-05T00:00:00.000Z'),
    vault: { list: async () => [{ id: 'f1', appProperties: { status: 'committed', digest: 'd1' } }], read: async () => e }, validateKey: async () => ({ bucketId: 'abcdef01' }) });
  await ev.open();
  ev.record = { subject: 'sub1', verified, readKeyId: 'rk1' };
  assert.equal(ev.getState().verified.generation, null, 'not known yet');
  await ev.recheck({ repositoryId: ID, password: e.password });
  assert.equal(ev.getState().verified.generation, 7);
  assert.equal(ev.record.generation, 7);
  ev.record = { ...ev.record, generation: 5 };
  assert.equal(ev.getState().verified.generation, 5);

  const env3 = { repositoryId: ID };
  const fake = (info, prov = {}) => ({ need: () => ({ connected: true }), info: { googleStepRequired: false, readKey: 'ready', needs: [], ...info }, provision: { state: () => prov }, envelopeOf: async () => env3 });
  const read = self => Account.prototype.readCurrentEnvelope.call(self);
  assert.equal(await read(fake({})), env3);
  await assert.rejects(read(fake({ googleStepRequired: true })), x => x.code === 'GOOGLE_STEP');
  await assert.rejects(read(fake({}, { googleStepRequired: true })), x => x.code === 'GOOGLE_STEP');
  await assert.rejects(read(fake({ readKey: 'missing' })), x => x.code === 'READ_KEY');
  await assert.rejects(read(fake({ needs: ['read-key'] })), x => x.code === 'READ_KEY');
  await assert.rejects(read({ ...fake({}), need: () => { throw Object.assign(new Error('x'), { code: 'NOT_SIGNED_IN' }); } }), x => x.code === 'NOT_SIGNED_IN');
});

test('strict discoverSyncRoots: a Dropbox record that cannot be read (EACCES · EPERM · EBUSY) is SYNC_ROOTS_UNAVAILABLE; only a missing one is passed over', async t => {
  const root = await tmp(t, 'dropbox');
  const env = { LOCALAPPDATA: path.join(root, 'local'), APPDATA: path.join(root, 'roaming') }, homeDir = path.join(root, 'home');
  const failWith = code => async f => { if (f === path.join(env.LOCALAPPDATA, 'Dropbox', 'info.json')) throw Object.assign(new Error(code), { code }); throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' }); };
  for (const code of ['EACCES', 'EPERM', 'EBUSY', 'EIO']) {
    await assert.rejects(rc.discoverSyncRoots({ env, homeDir, platform: 'linux', strict: true, readFile: failWith(code) }), e => e.code === 'SYNC_ROOTS_UNAVAILABLE', code);
    assert.deepEqual(await rc.discoverSyncRoots({ env, homeDir, platform: 'linux', readFile: failWith(code) }), [], `${code}: not strict, passed over as before`);
  }
  for (const code of ['ENOENT', 'ENOTDIR']) assert.deepEqual(await rc.discoverSyncRoots({ env, homeDir, platform: 'linux', strict: true, readFile: failWith(code) }), [], code);
  // A record read: its folders are named.
  const dbx = path.join(root, 'Dropbox');
  const readFile = async f => { if (f === path.join(env.APPDATA, 'Dropbox', 'info.json')) return JSON.stringify({ personal: { path: dbx } }); throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' }); };
  assert.deepEqual(await rc.discoverSyncRoots({ env, homeDir, platform: 'linux', strict: true, readFile }), [path.resolve(dbx)]);
  // And a kit place is refused while the record cannot be read.
  await assert.rejects(rc.assertSafeKitPath(path.join(root, 'usb', 'kit.json'), { env, homeDir, platform: 'linux', readFile: failWith('EACCES'), strictSyncRoots: true }), e => e.code === 'SYNC_ROOTS_UNAVAILABLE');
});

if (!WIN) test('listSecretVaultSnapshots through a real child process: a list past 80 KiB on stdout is read whole', async t => {
  const f = await cloudEngine(t);
  const vaultId = f.engine.config.vaultId;
  const many = [];
  for (let i = 0; i < 400; i++) many.push(vaultSnap(crypto.createHash('sha256').update(String(i)).digest('hex'), ME, '0123456789abcdef', new Date(Date.parse('2026-12-01T00:00:00.000Z') + i * 1000).toISOString(), vaultId));
  const text = JSON.stringify(many);
  assert.ok(Buffer.byteLength(text) > 80 * 1024, `${Buffer.byteLength(text)} bytes`);
  const data = path.join(f.root, 'snapshots.out'); await fs.writeFile(data, text);
  const script = path.join(f.root, 'fake-restic-list.cjs');
  await fs.writeFile(script, `#!${process.execPath}\nconst a = process.argv.slice(2);\nif (a.includes('snapshots')) { const b = require('fs').readFileSync(${JSON.stringify(data)}); for (let i = 0; i < b.length; i += 1000) process.stdout.write(b.subarray(i, i + 1000)); }\n`, { mode: 0o755 });
  f.engine.runner = null; f.engine.resticPath = script;
  const list = await f.engine.listSecretVaultSnapshots({ timeoutMs: 20000 });
  assert.equal(list.length, 400, 'nothing cut');
  assert.equal(list[0].at, many[399].time);
});

test('listSecretVaultSnapshots: the stream is gathered whole and stops past 16 MiB', async t => {
  const f = await cloudEngine(t);
  const vaultId = f.engine.config.vaultId;
  const snaps = [vaultSnap('b'.repeat(64), ME, '0123456789abcdef', '2026-12-05T00:00:00.000Z', vaultId)];
  let body = Buffer.from(JSON.stringify(snaps));
  f.engine.runner = async (args, opts) => {
    assert.equal(typeof opts.consumeStdout, 'function', 'a stream consumer, never the text capture');
    const parts = []; for (let i = 0; i < body.length; i += 7) parts.push(body.subarray(i, i + 7));
    await opts.consumeStdout(Readable.from(parts));
    return '';
  };
  assert.deepEqual((await f.engine.listSecretVaultSnapshots()).map(s => s.id), ['b'.repeat(64)]);
  body = Buffer.alloc(16 * 1024 * 1024 + 1, 0x20);
  f.engine.runner = async (args, opts) => { await opts.consumeStdout(Readable.from([body.subarray(0, 8 * 1024 * 1024), body.subarray(8 * 1024 * 1024)])); return ''; };
  await assert.rejects(f.engine.listSecretVaultSnapshots(), e => e.code === 'SNAPSHOT_LIST_TOO_LARGE');
});

test('markSecretVaultKeysRotated and enableSecretVault: settings that could not be saved are put back as they were', async t => {
  const { engine } = await cloudEngine(t);
  const save = engine.save;
  engine.save = async () => { throw new Error('disk full'); };
  await assert.rejects(engine.markSecretVaultKeysRotated(), /disk full/);
  assert.equal(Object.prototype.hasOwnProperty.call(engine.config, 'secretVaultKeysRotatedAt'), false, 'the field is gone again');
  await assert.rejects(engine.enableSecretVault(), /disk full/);
  assert.equal(engine.config.secretVaultEnabled, undefined);
  assert.equal(Object.prototype.hasOwnProperty.call(engine.config, 'secretVaultEnabledAt'), false);
  engine.save = save;
  await engine.markSecretVaultKeysRotated();
  const first = engine.config.secretVaultKeysRotatedAt;
  assert.ok(first);
  engine.save = async () => { throw new Error('disk full'); };
  await assert.rejects(engine.markSecretVaultKeysRotated(), /disk full/);
  assert.equal(engine.config.secretVaultKeysRotatedAt, first, 'the earlier time stays');
  engine.save = save;
});

test('readCurrentEnvelope on a real Account: the Google step, a missing read key and a read key asked again (kept view or device) each hold it back', async t => {
  const root = await tmp(t, 'account');
  const env3 = { repositoryId: ID, repository: { ...REPO } };
  const prov = { connected: true, customerId: 'cust1', repository: { ...REPO }, needs: [] };
  const account = new Account({ root, secretStore: plain, engine: { config: null }, appVersion: '0.0.0-test', make: {
    auth: () => ({ getState: () => ({ connected: true, email: null }), open: async () => {} }),
    provision: () => ({ state: () => ({ ...prov }), open: async () => {} }),
    envelope: () => ({ getState: () => ({ verified: null }), open: async () => {}, discover: async () => [{ customer: 'cust1', fileId: 'f1' }], read: async () => env3 }),
  } });
  const base = { ...account.info };
  assert.equal(await account.readCurrentEnvelope(), env3);
  account.info = { ...base, googleStepRequired: true };
  await assert.rejects(account.readCurrentEnvelope(), e => e.code === 'GOOGLE_STEP');
  assert.equal(account.state().googleStepRequired, true, 'the same word the screen gets');
  account.info = { ...base, readKey: 'missing' };
  await assert.rejects(account.readCurrentEnvelope(), e => e.code === 'READ_KEY');
  assert.equal(account.state().readKey, 'missing');
  account.info = { ...base, needs: ['read-key'] };
  await assert.rejects(account.readCurrentEnvelope(), e => e.code === 'READ_KEY');
  assert.ok(account.state().needs.includes('read-key'));
  // Asked again by the server (the device's needs), the kept view saying nothing: held back too.
  account.info = { ...base };
  prov.needs = ['read-key'];
  assert.ok(account.state().needs.includes('read-key'));
  await assert.rejects(account.readCurrentEnvelope(), e => e.code === 'READ_KEY');
  prov.needs = [];
  assert.equal(await account.readCurrentEnvelope(), env3);
  // Not connected: never read.
  prov.connected = false;
  await assert.rejects(account.readCurrentEnvelope(), e => e.code === 'NOT_SIGNED_IN');
});

test('continuity cancel regressions: the last session file\'s chunk loop, the last empty folder, an onFile that stops, and an already-aborted signal with no roots', async t => {
  const isCanceled = e => e?.code === 'CANCELED';
  const root = await tmp(t, 'cancel');
  const fsp = require('node:fs/promises');
  // (1) The only (last) recent session file, aborted while its chunks are read: CANCELED, not a finished plan.
  const home = path.join(root, 'home'), proj = path.join(home, '.claude', 'projects', 'p1');
  await fs.mkdir(proj, { recursive: true });
  const session = path.join(proj, 's.jsonl');
  await fs.writeFile(session, 'x'.repeat(3 * continuity.SCAN_CHUNK + 10));
  const ac1 = new AbortController();
  const realOpen = fsp.open;
  fsp.open = async (...a) => {
    const fh = await realOpen.apply(fsp, a);
    if (a[0] === session) { const read = fh.read.bind(fh); let n = 0; fh.read = async (...x) => { const out = await read(...x); if (++n === 1) ac1.abort(); return out; }; }
    return fh;
  };
  try { await assert.rejects(continuity.planRecentAiSessions({ homeDir: home, signal: ac1.signal }), isCanceled); }
  finally { fsp.open = realOpen; }
  // scanSessionFile alone too.
  const ac1b = new AbortController(); ac1b.abort();
  await assert.rejects(continuity.scanSessionFile(session, { signal: ac1b.signal }), isCanceled);
  assert.equal((await continuity.scanSessionFile(session)).secret, false, 'without a signal as before');

  // (2) The last folder walked is empty; aborted while it is read: CANCELED.
  const work = path.join(root, 'work'), empty = path.join(work, 'zz-empty');
  await fs.mkdir(empty, { recursive: true });
  await fs.writeFile(path.join(work, 'a.txt'), 'a');
  const ac2 = new AbortController();
  const realReaddir = fsp.readdir;
  fsp.readdir = async (...a) => { const out = await realReaddir.apply(fsp, a); if (a[0] === empty) ac2.abort(); return out; };
  try { await assert.rejects(continuity.walk(work, { onFile: () => true, signal: ac2.signal }), isCanceled); }
  finally { fsp.readdir = realReaddir; }
  // An onFile that aborts and stops the walk: CANCELED, never a quiet 「cut」.
  const ac3 = new AbortController();
  await assert.rejects(continuity.walk(work, { signal: ac3.signal, onFile: () => { ac3.abort(); return false; } }), isCanceled);
  // (3) Aborted already, no roots at all: every collection still ends CANCELED.
  const gone = new AbortController(); gone.abort();
  await assert.rejects(continuity.collectEnvChecklist([], { signal: gone.signal }), isCanceled);
  await assert.rejects(continuity.collectGitContinuity([], { signal: gone.signal }), isCanceled);
  // The exported SKIP_DIRS is a copy: changing it changes no walk.
  continuity.SKIP_DIRS.add('zz-empty');
  try {
    const seenDirs = [];
    await continuity.walk(work, { onFile: () => true, onDir: d => { seenDirs.push(path.basename(d)); return true; } });
    assert.ok(seenDirs.includes('zz-empty'));
  } finally { continuity.SKIP_DIRS.delete('zz-empty'); }
  // A runner given something that is not an AbortSignal runs as if none was given.
  if (!WIN) {
    const fake = path.join(root, 'fake-git'); await fs.writeFile(fake, '#!/bin/sh\nexit 0\n', { mode: 0o755 });
    assert.equal((await continuity.makeRunGit({ gitBinary: fake })(work, ['status'], { signal: { aborted: false } })).code, 0);
  }
});

test('continuity cancel round 2: a missing session file or walk root with the signal aborted is CANCELED, the maxEntries stop too, and a git child holding its output open never delays the cancel', async t => {
  const isCanceled = e => e?.code === 'CANCELED';
  const root = await tmp(t, 'cancel2');
  const fsp = require('node:fs/promises');
  // scanSessionFile: aborted already, a file that is not there — CANCELED, never null.
  const gone = new AbortController(); gone.abort();
  await assert.rejects(continuity.scanSessionFile(path.join(root, 'none.jsonl'), { signal: gone.signal }), isCanceled);
  assert.equal(await continuity.scanSessionFile(path.join(root, 'none.jsonl')), null, 'without a signal as before');
  // walk: aborted while the missing root is looked at.
  const missing = path.join(root, 'not-here');
  const ac1 = new AbortController();
  const realLstat = fsp.lstat;
  fsp.lstat = async (...a) => { if (a[0] === missing) ac1.abort(); return realLstat.apply(fsp, a); };
  try { await assert.rejects(continuity.walk(missing, { onFile: () => true, signal: ac1.signal }), isCanceled); }
  finally { fsp.lstat = realLstat; }
  assert.deepEqual(await continuity.walk(missing, { onFile: () => true }), { truncated: false });
  // walk: aborted right before the maxEntries stop.
  const work = path.join(root, 'work'); await fs.mkdir(work, { recursive: true });
  await fs.writeFile(path.join(work, 'a.txt'), 'a');
  const ac2 = new AbortController();
  await assert.rejects(continuity.walk(work, { maxEntries: 0, signal: ac2.signal, onDir: () => { ac2.abort(); return true; }, onFile: () => true }), isCanceled);
  assert.deepEqual(await continuity.walk(work, { maxEntries: 0, onFile: () => true }), { truncated: true });
  // A git run whose own child keeps the output open: cancelled, the call ends at once and the git child is ended.
  if (!WIN) {
    const pids = path.join(root, 'pids');
    const slow = path.join(root, 'holding-git');
    await fs.writeFile(slow, `#!/bin/sh\nsleep 30 &\necho "$$ $!" > '${pids}'\nsleep 30\n`, { mode: 0o755 });
    const run = continuity.makeRunGit({ gitBinary: slow }), ac = new AbortController();
    const p = run(work, ['status'], { signal: ac.signal });
    for (let i = 0; i < 200 && !require('node:fs').existsSync(pids); i++) await new Promise(r => setTimeout(r, 10));
    const [shPid, kidPid] = (await fs.readFile(pids, 'utf8')).trim().split(' ').map(Number);
    t.after(() => { try { process.kill(kidPid, 'SIGKILL'); } catch { /* gone */ } });
    const started = Date.now();
    ac.abort();
    await assert.rejects(p, isCanceled);
    assert.ok(Date.now() - started < 500, `ended at once (${Date.now() - started} ms)`);
    let alive = true;
    for (let i = 0; i < 100 && alive; i++) { try { process.kill(shPid, 0); await new Promise(r => setTimeout(r, 10)); } catch { alive = false; } }
    assert.equal(alive, false, 'the git child is ended');
  } else {
    // Windows worker strips PATH (worker.rs): taskkill.exe must still run from SystemRoot and kill the whole tree.
    const pids = path.join(root, 'pids.txt');
    const holder = path.join(root, 'holder.cjs');
    await fs.writeFile(holder, `const { spawn } = require('node:child_process'); const fs = require('node:fs');
      const leaf = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 30000)'], { stdio: 'inherit', windowsHide: true });
      fs.writeFileSync(${JSON.stringify(pids)}, process.pid + ' ' + leaf.pid);
      setTimeout(() => {}, 30000);`);
    const savedPathKey = Object.keys(process.env).find(k => k.toLowerCase() === 'path');
    const savedVal = savedPathKey ? process.env[savedPathKey] : undefined;
    if (savedPathKey) delete process.env[savedPathKey];
    let leafPid = 0;
    t.after(() => { if (leafPid) try { process.kill(leafPid); } catch { /* gone */ } });
    try {
      const run = continuity.makeRunGit({ gitBinary: process.execPath }), ac = new AbortController();
      const p = run(work, ['-C', 'node', holder], { signal: ac.signal });
      for (let i = 0; i < 200 && !require('node:fs').existsSync(pids); i++) await new Promise(r => setTimeout(r, 15));
      const [parentPid, kidPid] = (await fs.readFile(pids, 'utf8')).trim().split(' ').map(Number);
      leafPid = kidPid;
      const started = Date.now();
      ac.abort();
      await assert.rejects(p, isCanceled);
      assert.ok(Date.now() - started < 500, `ended at once (${Date.now() - started} ms)`);
      const gone = async pid => {
        for (let i = 0; i < 150; i++) {
          try { process.kill(pid, 0); await new Promise(r => setTimeout(r, 20)); } catch { return true; }
        }
        return false;
      };
      assert.equal(await gone(parentPid), true, 'parent process ended');
      assert.equal(await gone(kidPid), true, 'leaf child process ended by SystemRoot taskkill.exe without PATH');
    } finally { if (savedPathKey && savedVal !== undefined) process.env[savedPathKey] = savedVal; }
  }
});
