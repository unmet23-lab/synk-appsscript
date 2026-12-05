'use strict';
// 마스터 복구 코드 · 키 유도 · USB 비상 키트 (RECOVERY_VAULT_AND_CONTINUITY_DESIGN.md 2.1 · 2.2 · 2.3).
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs/promises'), path = require('node:path'), os = require('node:os'), crypto = require('node:crypto');
const rc = require('../src/recovery-code.cjs');

const REPO = 'b'.repeat(64);
// The v3 envelope as recovery-vault.cjs parseEnvelopeV3 takes it.
const envelope = (generation = 1, repositoryId = REPO) => ({ format: 'synk-workbackup-recovery', version: 3, generationId: crypto.randomUUID(), generation, createdAt: '2026-12-04T00:00:00.000Z',
  subject: 'sub-1', repository: { endpoint: 'https://s3.us-west-004.backblazeb2.com', bucket: 'synk-backup', prefix: 'c/abcdefgh12345678/r' }, repositoryId, password: 'p'.repeat(43), readKey: { keyId: 'key0000001', applicationKey: 'appkey0000001' }, bucketId: 'abcdef12', resticVersion: '0.19.1' });
/** The spec's code for 32 bytes (2.1: Crockford Base32 + 4 zero bits, then the first 20 bits of SHA-256("SYNK-RK1:" || raw)), written here apart from the module. */
function codeOf(raw) {
  const A = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  let out = '', bits = 0, value = 0;
  for (const byte of raw) { value = (value << 8) | byte; bits += 8; while (bits >= 5) { out += A[(value >>> (bits - 5)) & 31]; bits -= 5; } value &= (1 << bits) - 1; }
  if (bits > 0) out += A[(value << (5 - bits)) & 31];
  const d = crypto.createHash('sha256').update('SYNK-RK1:').update(raw).digest();
  const n = (d[0] << 12) | (d[1] << 4) | (d[2] >>> 4);
  let check = ''; for (let i = 3; i >= 0; i--) check += A[(n >>> (i * 5)) & 31];
  return 'SYNK-RK1-' + (out + check).match(/.{1,4}/g).join('-');
}
// 0x08 then zeros: a body of 1 and 0 only — every confusable reading is exercised (r4 GE4).
const ONE_ZERO = (() => { const b = Buffer.alloc(32); b[0] = 0x08; return b; })();
const FIXED_CODE = 'SYNK-RK1-1000-0000-0000-0000-0000-0000-0000-0000-0000-0000-0000-0000-0000-WGX2';
const flip = (code, at) => { const body = code.slice(rc.PREFIX.length); let i = -1, n = 0; for (const ch of body) { i++; if (ch === '-') continue; if (n++ === at) break; } const c = body[i]; const next = rc.ALPHABET[(rc.ALPHABET.indexOf(c) + 1) % 32]; return rc.PREFIX + body.slice(0, i) + next + body.slice(i + 1); };

test('a code is SYNK-RK1- and 14 groups of 4 Crockford characters, different each time', () => {
  const a = rc.generateRecoveryCode(), b = rc.generateRecoveryCode();
  assert.match(a, /^SYNK-RK1-(?:[0-9A-HJKMNP-TV-Z]{4}-){13}[0-9A-HJKMNP-TV-Z]{4}$/);
  assert.notEqual(a, b);
  const { code, raw } = rc.parseRecoveryCode(a);
  assert.equal(code, a); assert.equal(raw.length, 32);
  // The 52nd data character carries 1 data bit and 4 zero padding bits.
  assert.equal(rc.ALPHABET.indexOf(a.replace(/^SYNK-RK1-/, '').replace(/-/g, '')[51]) & 0b1111, 0);
});

test('typing: case, spaces and hyphens do not matter; I/L read as 1, O as 0; U and other letters are refused', () => {
  const code = rc.generateRecoveryCode();
  const body = code.slice(rc.PREFIX.length).replace(/-/g, '');
  assert.equal(rc.normalizeRecoveryCode(code.toLowerCase().replace(/-/g, ' ')), code);
  assert.equal(rc.normalizeRecoveryCode(body), code, 'without the prefix');
  const typed = code.replace(/1/g, 'l').replace(/0/g, 'o');
  assert.equal(rc.parseRecoveryCode(typed).code, code);
  assert.equal(rc.parseRecoveryCode(code.replace(/1/g, 'I')).code, code);
  // r4 GE4: a fixed code whose body has both 1 and 0, so each confusable reading is really used in the body.
  assert.equal(codeOf(ONE_ZERO), FIXED_CODE);
  const fixedBody = FIXED_CODE.slice(rc.PREFIX.length);
  assert.ok(fixedBody.includes('1') && fixedBody.includes('0'));
  for (const typedFixed of [FIXED_CODE.replace(/0/g, 'O'), FIXED_CODE.replace(/0/g, 'o'), rc.PREFIX + fixedBody.replace(/1/g, 'l'), rc.PREFIX + fixedBody.replace(/1/g, 'I'), rc.PREFIX + fixedBody.replace(/1/g, 'L').replace(/0/g, 'o').toLowerCase()]) {
    const parsed = rc.parseRecoveryCode(typedFixed);
    assert.equal(parsed.code, FIXED_CODE, typedFixed);
    assert.ok(parsed.raw.equals(ONE_ZERO));
  }
  for (const bad of [code.slice(0, -1), code + 'A', rc.PREFIX + 'U' + body.slice(1), code.replace(/[A-Z0-9]$/, '!'), '', 42, null]) {
    assert.throws(() => rc.parseRecoveryCode(bad), e => e.code === 'BAD_CODE', String(bad));
  }
});

test('a mistyped character: the 20-bit checksum stops nearly every one before decryption, the key id the rare rest (r4 GE5 · GA6)', () => {
  // Fixed inputs (no random code: a checksum collision would make the result depend on luck).
  const KEY_OR_CHECK = new Set(['BAD_CHECKSUM', 'BAD_CODE', 'KEY_MISMATCH']);
  const env = envelope(1);
  for (const seed of ['r4-a', 'r4-b', 'r4-c', 'synk-review-E-checksum-test:45683']) {
    const raw = crypto.createHash('sha256').update(seed === 'synk-review-E-checksum-test:45683' ? seed : 'synk-r4-GE5:' + seed).digest();
    const good = codeOf(raw), w = rc.wrapEnvelope(env, good);
    for (let at = 0; at < 56; at++) {
      const typo = flip(good, at);
      let code = null;
      try { rc.parseRecoveryCode(typo); } catch (e) { code = e.code; }
      // A typo the checksum lets through (2^-20) is a valid code of other bytes: its key id differs, so nothing opens.
      if (code === null) assert.throws(() => rc.unwrapEnvelope(w, typo), e => e.code === 'KEY_MISMATCH', `${seed} position ${at}`);
      else assert.ok(KEY_OR_CHECK.has(code), `${seed} position ${at}: ${code}`);
    }
  }
  // The reviewers' collision, kept as a fixed case: position 17 passes the checksum and is refused by the key id.
  const collided = codeOf(crypto.createHash('sha256').update('synk-review-E-checksum-test:45683').digest());
  assert.equal(rc.parseRecoveryCode(flip(collided, 17)).code, flip(collided, 17), 'a checksum collision exists, as the design says');
  assert.notEqual(rc.deriveKeys(flip(collided, 17), REPO).keyId, rc.deriveKeys(collided, REPO).keyId);
  const code = rc.generateRecoveryCode();
  // Non-zero padding bits are refused even with a matching checksum position.
  const body = code.slice(rc.PREFIX.length).replace(/-/g, '');
  const last = body[51], padded = rc.ALPHABET[rc.ALPHABET.indexOf(last) | 1];
  if (padded !== last) assert.throws(() => rc.parseRecoveryCode(body.slice(0, 51) + padded + body.slice(52)), e => e.code === 'BAD_CODE');
});

test('keys: HKDF separates the backup key from the vault key, per repository; keyId is 16 hex', () => {
  const code = rc.generateRecoveryCode();
  const a = rc.deriveKeys(code, REPO), again = rc.deriveKeys(code.toLowerCase(), REPO), other = rc.deriveKeys(code, 'c'.repeat(64)), otherCode = rc.deriveKeys(rc.generateRecoveryCode(), REPO);
  assert.equal(a.backupWrapKey.length, 32); assert.equal(a.secretVaultKey.length, 32);
  assert.ok(!a.backupWrapKey.equals(a.secretVaultKey));
  assert.ok(a.backupWrapKey.equals(again.backupWrapKey) && a.secretVaultKey.equals(again.secretVaultKey));
  assert.equal(a.keyId, again.keyId); assert.match(a.keyId, /^[a-f0-9]{16}$/);
  assert.ok(!a.secretVaultKey.equals(other.secretVaultKey)); assert.notEqual(a.keyId, other.keyId);
  assert.notEqual(a.keyId, otherCode.keyId);
  // The spec's formula.
  const raw = rc.parseRecoveryCode(code).raw, salt = crypto.createHash('sha256').update('synk-rk1-salt:' + REPO).digest();
  assert.ok(Buffer.from(crypto.hkdfSync('sha256', raw, salt, 'synk-workbackup-v1-secret-vault', 32)).equals(a.secretVaultKey));
  assert.equal(crypto.createHash('sha256').update('synk-rk1-keyid:').update(a.secretVaultKey).digest('hex').slice(0, 16), a.keyId);
  // r4 GE6: the backup key too, by the formula written out here.
  assert.ok(Buffer.from(crypto.hkdfSync('sha256', raw, salt, 'synk-workbackup-v1-backup-envelope', 32)).equals(a.backupWrapKey));
  assert.throws(() => rc.deriveKeys(code, 'a|b'), e => e.code === 'INVALID');
});

test('r4 GE6: frozen v1 vectors — the keys of a fixed code, and an envelope wrapped by v1 still opens', () => {
  const k = rc.deriveKeys(FIXED_CODE, REPO);
  assert.equal(k.backupWrapKey.toString('hex'), '9bf3c89a2d3a280230b3ed094ac0d3c5701f2a8a791b5d27e6726d50e92bc0e7');
  assert.equal(k.secretVaultKey.toString('hex'), 'd20f1f932a15df61b691d22ee03dae68ebe3fd266d674aa475061d0514294462');
  assert.equal(k.keyId, '717fcfe0c6c9d085');
  const wrapped = {"format":"synk-wrapped-envelope-v1","version":1,"repositoryId":REPO,"keyId":"717fcfe0c6c9d085","envelopeGeneration":1,"createdAt":"2026-12-04T01:02:03.000Z","nonce":"TFz9iZHaCSJA0PvR","tag":"jeKiWqp6o+LcZ5D9om/ZDA==","ciphertext":"FKFN2ehLVbGUQKZigHpZqMIB8sI8RSnQQwK4AQqx+FeQtsfm7pFTyZ9SVyENrsIUz60syr2NppXoI8FGQ70LOIMpTVoTbRNP8wEtsvyHc7EfH9bGPTrH6daSSt+rSDWXND6iQ0XbEX7G2LcXkEyIFHwN8f7c1sFwDsU249n2rQYAFN6beECitrK5fMOcdvuF3PEHiq7BauuIW83veOTIAkJZ3/8QdcJbjCdw7MGgGjOFiewk/nm0USlYdFBt9V2OuPF5fInogGGRtDMkdD9LElkLe5jThzIaB/2IccK3Zlpe4nJZGblwH6N9bApOn4MxtIbbMzoD2HPKiPNDVqAwFfWnNCd6DLuh1j+MdkCSp496QfJY7TPYZ7Ajnas6hZn7FJSg1rc3/BLZmEaAr/2HkIs2NdfIu09NeJp8Sn7ZT3Ghv2oIpjitMPq6fchWyicbD2GcCNP+s3WTggI9O2dfMOLeYR+HXqz+QLC6R8XMYB9aFuPBiVVEPJLLf6YbCr+WE3esnrHjCqH5gqOo4tj0ZxOSB/joZ9xmHlmK2ZoHxYrQ6EvT7qQIFKl7C1y5OE3yno8SEYmyBv3sYZi09NjhtpzypBHHuiQ2UrxN5C+1XF2nnTpVZQ53xW2PIsfjz/SV0ivvCSq1OI9Lq5dUjSABJYawDJl8UA5MrmTZO0PiPwIMVHqZ/rMVYN9O+sUlMumMEVmx5LrFW3Va4Z17cgYkSJTCqPHM"};
  const opened = rc.unwrapEnvelope(wrapped, FIXED_CODE, { repositoryId: REPO });
  assert.deepEqual([opened.generationId, opened.generation, opened.password, opened.readKey], ['0f8fad5b-d9cb-469f-a165-70867728950e', 1, 'p'.repeat(43), { keyId: 'key0000001', applicationKey: 'appkey0000001' }]);
});

test('wrapped envelope: opens with its code; another code, a changed header or body, and another repository are told apart', () => {
  const code = rc.generateRecoveryCode(), env = envelope(3);
  const w = rc.wrapEnvelope(env, code, { createdAt: '2026-12-04T01:02:03.000Z' });
  assert.equal(w.format, 'synk-wrapped-envelope-v1'); assert.equal(w.envelopeGeneration, 3); assert.equal(w.repositoryId, REPO);
  assert.ok(!JSON.stringify(w).includes(env.password), 'the envelope is not in the clear');
  assert.deepEqual(rc.unwrapEnvelope(w, code), env);
  assert.throws(() => rc.unwrapEnvelope(w, rc.generateRecoveryCode()), e => e.code === 'KEY_MISMATCH');
  // Every header field is bound: a changed generation or time fails authentication.
  assert.throws(() => rc.unwrapEnvelope({ ...w, envelopeGeneration: 4 }, code), e => e.code === 'AUTH_FAILED');
  assert.throws(() => rc.unwrapEnvelope({ ...w, createdAt: '2026-12-05T01:02:03.000Z' }, code), e => e.code === 'AUTH_FAILED');
  const ct = Buffer.from(w.ciphertext, 'base64'); ct[0] ^= 1;
  assert.throws(() => rc.unwrapEnvelope({ ...w, ciphertext: ct.toString('base64') }, code), e => e.code === 'AUTH_FAILED');
  assert.throws(() => rc.unwrapEnvelope(w, code, { repositoryId: 'c'.repeat(64) }), e => e.code === 'REPO_MISMATCH');
  // A header claiming another repository derives other keys: it cannot pass as this code's.
  assert.throws(() => rc.unwrapEnvelope({ ...w, repositoryId: 'c'.repeat(64) }, code), e => e.code === 'KEY_MISMATCH');
  assert.throws(() => rc.unwrapEnvelope({ ...w, extra: 1 }, code), e => e.code === 'INVALID');
});

test('kit: split holds no code; all-in-one holds it with the warning; both open; stale by generation', () => {
  const code = rc.generateRecoveryCode(), env = envelope(2);
  const split = rc.buildRecoveryKit({ envelopeV3: env, recoveryCode: code, createdAt: '2026-12-04T00:00:00.000Z' });
  assert.equal(split.kit.mode, 'split');
  assert.ok(!split.json.includes(code) && !split.json.includes(code.replace(/-/g, '')), 'no code in the split kit');
  assert.ok(!('recoveryCode' in split.kit) && !('warning' in split.kit));
  assert.deepEqual(Object.keys(split.kit), ['format', 'version', 'mode', 'createdAt', 'repositoryId', 'keyId', 'envelopeGeneration', 'wrappedEnvelope']);
  assert.deepEqual(split.paper, { recoveryCode: code, repository: REPO.slice(0, 8), keyId: split.kit.keyId, createdAt: '2026-12-04T00:00:00.000Z' });
  const locked = rc.parseRecoveryKit(split.json);
  assert.equal(locked.needsCode, true); assert.equal(locked.envelope, null);
  assert.deepEqual(rc.parseRecoveryKit(split.json, { recoveryCode: code.toLowerCase() }).envelope, env);
  assert.throws(() => rc.parseRecoveryKit(split.json, { recoveryCode: rc.generateRecoveryCode() }), e => e.code === 'KEY_MISMATCH');
  // A split kit someone added the code to is refused.
  assert.throws(() => rc.parseRecoveryKit(JSON.stringify({ ...split.kit, recoveryCode: code })), e => e.code === 'INVALID');

  const one = rc.buildRecoveryKit({ envelopeV3: env, recoveryCode: code, mode: 'all-in-one' });
  assert.equal(one.kit.warning, 'USB_ALONE_UNLOCKS_ALL'); assert.equal(one.kit.recoveryCode, code);
  const opened = rc.parseRecoveryKit(one.json);
  assert.deepEqual(opened.envelope, env); assert.equal(opened.kit.warning, 'USB_ALONE_UNLOCKS_ALL');
  assert.throws(() => rc.parseRecoveryKit(JSON.stringify({ ...one.kit, warning: undefined })), e => e.code === 'INVALID');
  assert.throws(() => rc.buildRecoveryKit({ envelopeV3: env, recoveryCode: code, mode: 'usb' }), e => e.code === 'INVALID');

  assert.equal(rc.isKitStale(split.kit, env), false);
  assert.equal(rc.isKitStale(split.kit, { ...env, generation: 3 }), true);
  assert.equal(rc.isKitStale(split.kit, { ...env, repositoryId: 'c'.repeat(64) }), true);
  assert.equal(rc.isKitStale(split.kit, env, { keyId: rc.deriveKeys(rc.generateRecoveryCode(), REPO).keyId }), true);
  assert.equal(rc.isKitStale(locked, env), false, 'a parsed kit is judged the same');
});

test('kit place: never in a sync or backed-up folder, nor through a link', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'recovery-kit-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const usb = path.join(root, 'usb'), sync = path.join(root, 'OneDrive'), work = path.join(root, 'work');
  for (const d of [usb, sync, work]) await fs.mkdir(d);
  const opts = { syncRoots: [sync], backupSources: [work], includeSystemSyncRoots: false };
  assert.equal(await rc.assertSafeKitPath(path.join(usb, rc.KIT_NAME), opts), path.join(usb, rc.KIT_NAME));
  await assert.rejects(rc.assertSafeKitPath(path.join(sync, 'kit', rc.KIT_NAME), opts), e => e.code === 'UNSAFE_KIT_PATH');
  await assert.rejects(rc.assertSafeKitPath(path.join(work, rc.KIT_NAME), opts), e => e.code === 'UNSAFE_KIT_PATH');
  if (process.platform === 'win32') await assert.rejects(rc.assertSafeKitPath(path.join(sync.toUpperCase(), rc.KIT_NAME), opts), e => e.code === 'UNSAFE_KIT_PATH', 'case does not hide a sync folder');
  await assert.rejects(rc.assertSafeKitPath('relative/kit.json', opts), e => e.code === 'UNSAFE_KIT_PATH');
  await assert.rejects(rc.assertSafeKitPath(path.join(usb, 'kit.json:hidden'), opts), e => e.code === 'UNSAFE_KIT_PATH');
  // A junction (Windows) or symbolic link to a folder is refused.
  const linked = path.join(root, 'linked');
  await fs.symlink(usb, linked, 'junction');
  await assert.rejects(rc.assertSafeKitPath(path.join(linked, rc.KIT_NAME), opts), e => e.code === 'UNSAFE_KIT_PATH');
  // The OneDrive this PC names in its environment is a sync folder too.
  assert.ok(rc.systemSyncRoots({ env: { OneDrive: sync }, homeDir: root }).includes(sync));
});

test('GA10: a shell without the credentials that open the repository is no envelope, wrapped or unwrapped', () => {
  const code = rc.generateRecoveryCode(), good = envelope(1);
  assert.throws(() => rc.wrapEnvelope({ repositoryId: REPO, generation: 1 }, code), e => e.code === 'INVALID', 'the bare shell');
  const breaks = [
    { format: 'synk-workbackup-recovery-v3' }, { version: 2 }, { generationId: 'not-a-uuid' }, { generationId: '00000000-0000-1000-8000-000000000000' },
    { generation: 0 }, { createdAt: '2026-12-04' }, { subject: '' }, { repositoryId: 'b'.repeat(63) }, { repositoryId: 'B'.repeat(64) },
    { password: 'p'.repeat(42) }, { readKey: { keyId: 'key0000001' } }, { readKey: { keyId: 'k', applicationKey: 'a' } }, { bucketId: 'xyz' }, { resticVersion: '0.18.0' },
    { repository: 's3:https://example/bucket/prefix' }, { repository: { ...good.repository, prefix: 'work-backup/x' } }, { repository: { ...good.repository, endpoint: 'https://evil.example' } },
  ];
  for (const b of breaks) assert.throws(() => rc.wrapEnvelope({ ...good, ...b }, code), e => e.code === 'INVALID', JSON.stringify(b));
  const { password, ...noPassword } = good;
  assert.throws(() => rc.wrapEnvelope(noPassword, code), e => e.code === 'INVALID');
  assert.throws(() => rc.wrapEnvelope({ ...good, extra: 1 }, code), e => e.code === 'INVALID');
  // A wrapped shell (sealed by hand with the right key) is refused when opened too.
  const { backupWrapKey, keyId } = rc.deriveKeys(code, REPO);
  const head = { format: rc.WRAP_FORMAT, version: 1, repositoryId: REPO, keyId, envelopeGeneration: 1, createdAt: '2026-12-04T00:00:00.000Z' };
  const nonce = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', backupWrapKey, nonce);
  c.setAAD(Buffer.from([head.format, 1, head.repositoryId, head.keyId, head.envelopeGeneration, head.createdAt].join('|')));
  const ct = Buffer.concat([c.update(JSON.stringify({ repositoryId: REPO, generation: 1 })), c.final()]);
  const shell = { ...head, nonce: nonce.toString('base64'), tag: c.getAuthTag().toString('base64'), ciphertext: ct.toString('base64') };
  assert.throws(() => rc.unwrapEnvelope(shell, code), e => e.code === 'INVALID');
  assert.throws(() => rc.parseRecoveryKit(JSON.stringify({ format: rc.KIT_FORMAT, version: 1, mode: 'split', createdAt: head.createdAt, repositoryId: REPO, keyId, envelopeGeneration: 1, wrappedEnvelope: shell }), { recoveryCode: code }), e => e.code === 'INVALID');
});

test('GA8: a folder inside a sync root whose name starts with two dots is inside', async t => {
  const sync = path.resolve(os.tmpdir(), 'OneDrive-ga8');
  assert.equal(rc.within(path.join(sync, '..팀', 'kit.json'), sync), true);
  assert.equal(rc.within(path.join(sync, '..', 'kit.json'), sync), false);
  assert.equal(rc.within(path.dirname(sync), sync), false);
  assert.equal(rc.within(sync, sync), true);
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'recovery-ga8-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const od = path.join(root, 'OneDrive'); await fs.mkdir(path.join(od, '..팀'), { recursive: true });
  await assert.rejects(rc.assertSafeKitPath(path.join(od, '..팀', rc.KIT_NAME), { syncRoots: [od], includeSystemSyncRoots: false }), e => e.code === 'UNSAFE_KIT_PATH');
});

test('GA7: defaultSyncRoots reads the OneDrive folders the environment names', () => {
  const a = path.resolve(os.tmpdir(), 'OD-personal'), b = path.resolve(os.tmpdir(), 'OD-work');
  assert.deepEqual(rc.defaultSyncRoots({ OneDrive: a, OneDriveCommercial: b, OneDriveConsumer: a, Other: 'x' }), [a, b]);
  assert.deepEqual(rc.defaultSyncRoots({ OneDrive: 'relative\\path', OneDriveCommercial: '' }), [], 'r4 GE7: a relative Windows path with its backslash');
  assert.deepEqual(rc.defaultSyncRoots({ OneDrive: 'relative/sub/path' }), []);
  assert.deepEqual(rc.defaultSyncRoots({}), []);
});

// ---- r3 (Fable 5.2 설계 검토 · GPT r3 지적표) 회귀 시험.

const REG_TEXT = [
  '',
  'HKEY_LOCAL_MACHINE\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Explorer\\SyncRootManager\\OneDrive!S-1-5-21-1!Business1',
  '    DisplayNameResource    REG_SZ    OneDrive - Company',
  '',
  'HKEY_LOCAL_MACHINE\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Explorer\\SyncRootManager\\OneDrive!S-1-5-21-1!Business1\\UserSyncRoots',
  '    S-1-5-21-1    REG_SZ    D:\\Company Sync\\OneDrive - Company',
  '',
  'HKEY_LOCAL_MACHINE\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Explorer\\SyncRootManager\\Box!S-1-5-21-1\\UserSyncRoots',
  '    S-1-5-21-1    REG_EXPAND_SZ    %SYNK_TEST_BOX%\\Box',
  '    S-1-5-21-2    REG_SZ    relative\\not-a-root',
  '',
  'HKEY_LOCAL_MACHINE\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Explorer\\SyncRootManager\\Other!x',
  '    Path    REG_SZ    E:\\Not\\A\\UserSyncRoot',
].join('\r\n');

test('r3 GA11: sync folders from SyncRootManager and Dropbox info.json (both handed in), with the environment\'s OneDrive', async () => {
  const W = path.win32;
  assert.deepEqual(rc.parseSyncRootManager(REG_TEXT, { SYNK_TEST_BOX: 'C:\\Users\\me' }).map(p => p.toLowerCase()),
    process.platform === 'win32' ? ['d:\\company sync\\onedrive - company', 'c:\\users\\me\\box'] : []);
  assert.deepEqual(rc.parseDropboxInfo(JSON.stringify({ personal: { path: W.resolve('C:\\Users\\me\\Dropbox'), host: 1 }, business: { path: W.resolve('D:\\Dropbox (Team)') }, junk: 1 })).length, process.platform === 'win32' ? 2 : 0);
  assert.deepEqual(rc.parseDropboxInfo('not json'), []);
  if (process.platform !== 'win32') return;
  const files = { 'C:\\Users\\me\\AppData\\Local\\Dropbox\\info.json': JSON.stringify({ personal: { path: 'C:\\Users\\me\\Dropbox' } }), 'C:\\Users\\me\\.dropbox\\info.json': '\uFEFF' + JSON.stringify({ business: { path: 'E:\\Work Dropbox' } }) };
  const readFile = async f => { if (f in files) return files[f]; throw Object.assign(new Error('no'), { code: 'ENOENT' }); };
  const queried = [];
  const roots = await rc.discoverSyncRoots({ env: { OneDrive: 'C:\\Users\\me\\OneDrive', LOCALAPPDATA: 'C:\\Users\\me\\AppData\\Local', APPDATA: 'C:\\Users\\me\\AppData\\Roaming', SYNK_TEST_BOX: 'C:\\Users\\me' }, homeDir: 'C:\\Users\\me', platform: 'win32', readFile, regQuery: async () => { queried.push(1); return REG_TEXT; } });
  assert.deepEqual(roots, ['C:\\Users\\me\\OneDrive', 'C:\\Users\\me\\Dropbox', 'E:\\Work Dropbox', 'D:\\Company Sync\\OneDrive - Company', 'C:\\Users\\me\\Box']);
  assert.equal(queried.length, 1);
  // Not Windows: no registry asked.
  let asked = 0;
  assert.deepEqual(await rc.discoverSyncRoots({ env: {}, platform: 'linux', readFile, regQuery: async () => { asked++; return REG_TEXT; } }), []);
  assert.equal(asked, 0, 'r4 GE8: not asked at all off Windows');
  // A registry that cannot be read is no sync root, not a failure.
  assert.deepEqual(await rc.discoverSyncRoots({ env: {}, platform: 'win32', readFile, regQuery: async () => { throw new Error('denied'); } }), []);
  // The default query (r4 GD1): Windows PowerShell's .NET registry API on the documented key, values unexpanded and sent as
  // UTF-8, with a short time limit — no reg.exe text through a console code page.
  assert.equal(rc.SYNC_ROOT_KEY, 'HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Explorer\\SyncRootManager');
  const src = require('node:fs').readFileSync(require.resolve('../src/recovery-code.cjs'), 'utf8');
  assert.match(src, /'WindowsPowerShell', 'v1\.0', 'powershell\.exe'[\s\S]{0,250}'-NoProfile', '-NonInteractive', '-Command'[\s\S]{0,200}timeout:\s*(?:5000|limit)/);
  assert.match(src, /timeoutMs\)\s*\?\s*timeoutMs\s*:\s*5000/);
  assert.doesNotMatch(src, /'reg\.exe'/);
  for (const part of ['[Console]::OutputEncoding = [System.Text.Encoding]::UTF8', "OpenSubKey('SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Explorer\\SyncRootManager')", 'DoNotExpandEnvironmentNames', 'UserSyncRoots']) assert.ok(rc.SYNC_ROOT_SCRIPT.includes(part), part);
});

test('r4 GD1 · GD2: registry values as Unicode JSON; a plain string keeps its %, an expandable one is expanded or passed over', async t => {
  const W = process.platform === 'win32';
  const json = JSON.stringify([
    { kind: 'String', value: 'D:\\한글 동기화\\팀' }, { kind: 'String', value: 'D:\\Projects 100%\\Sync' }, { kind: 'String', value: 'D:\\%NOT_A_VAR%\\x' },
    { kind: 'ExpandString', value: '%UserProfile%\\Box' }, { kind: 'ExpandString', value: '%SYNK_NO_SUCH%\\Box' }, { kind: 'MultiString', value: 'E:\\no' }, { kind: 'String', value: 'relative\\x' },
  ]);
  assert.deepEqual(rc.parseSyncRootOutput(json, { USERPROFILE: 'C:\\Users\\me' }), W ? ['D:\\한글 동기화\\팀', 'D:\\Projects 100%\\Sync', 'D:\\%NOT_A_VAR%\\x', 'C:\\Users\\me\\Box'] : []);
  // reg.exe's text keeps the same rules: REG_SZ with a % is a folder name, REG_EXPAND_SZ without its variable is passed over.
  const text = 'HKEY_LOCAL_MACHINE\\X\\SyncRootManager\\P!S\\UserSyncRoots\r\n    a    REG_SZ    D:\\Projects 100%\\Sync\r\n    b    REG_EXPAND_SZ    %SYNK_NO_SUCH%\\x\r\n';
  assert.deepEqual(rc.parseSyncRootOutput(text, {}), W ? ['D:\\Projects 100%\\Sync'] : []);
  assert.equal(rc.parseSyncRootManager, rc.parseSyncRootOutput);
  if (!W) return;
  // discoverSyncRoots takes the JSON a query hands back.
  const roots = await rc.discoverSyncRoots({ env: {}, platform: 'win32', readFile: async () => { throw new Error('none'); }, regQuery: async () => json });
  assert.ok(roots.includes('D:\\한글 동기화\\팀') && roots.includes('D:\\Projects 100%\\Sync'));
  // The real query on this PC answers JSON (an empty list when no provider registered a folder), never a failure.
  const real = await rc.defaultRegQuery();
  assert.ok(real === '' || Array.isArray(JSON.parse(real)), real);
});

test('r3 GA11: a kit place inside a folder only SyncRootManager or Dropbox names is refused', { skip: process.platform !== 'win32' }, async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'recovery-ga11-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const mirror = path.join(root, 'Box Sync'), drop = path.join(root, 'My Dropbox'), usb = path.join(root, 'usb');
  for (const d of [mirror, drop, usb]) await fs.mkdir(d);
  const reg = `HKEY_LOCAL_MACHINE\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Explorer\\SyncRootManager\\Box!S\\UserSyncRoots\r\n    S-1    REG_SZ    ${mirror}\r\n`;
  const info = path.join(root, 'appdata', 'Dropbox', 'info.json');
  await fs.mkdir(path.dirname(info), { recursive: true }); await fs.writeFile(info, JSON.stringify({ personal: { path: drop } }));
  const opts = { env: { APPDATA: path.join(root, 'appdata') }, includeSystemSyncRoots: false, regQuery: async () => reg };
  await assert.rejects(rc.assertSafeKitPath(path.join(mirror, rc.KIT_NAME), opts), e => e.code === 'UNSAFE_KIT_PATH');
  await assert.rejects(rc.assertSafeKitPath(path.join(drop, 'sub', rc.KIT_NAME), opts), e => e.code === 'UNSAFE_KIT_PATH');
  assert.equal(await rc.assertSafeKitPath(path.join(usb, rc.KIT_NAME), opts), path.join(usb, rc.KIT_NAME));
  // The vault's restore uses the same discovery.
  const sv = require('../src/secret-vault.cjs');
  const CODE = rc.generateRecoveryCode(), REPO2 = 'b'.repeat(64);
  const v = sv.encryptSecretVault({ recoveryCode: CODE, repositoryId: REPO2, deviceId: 'dev123abc456', entries: [{ kind: 'env_file', base: 'mapped', relPath: 'C/x/.env', originalPath: 'C:\\x\\.env', data: Buffer.from('A=1\n') }] });
  const home = path.join(root, 'home'); await fs.mkdir(home);
  const r = await sv.restoreSecretVault(v, { recoveryCode: CODE, repositoryId: REPO2, homeDir: home, mapPath: () => path.join(mirror, '.env'), ...opts });
  assert.equal(r.results[0].status, 'skipped_unsafe_target');
  assert.deepEqual(await fs.readdir(mirror), []);
});

test('r3 GB3: canonicalPath resolves what exists (junction, 8.3 short name) and keeps what does not as written', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'recovery-canon-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const real = path.join(root, 'real'); await fs.mkdir(real);
  const link = path.join(root, 'link'); await fs.symlink(real, link, 'junction');
  const realReal = await rc.realpathNative(real);
  assert.equal(await rc.canonicalPath(path.join(link, 'a', 'b.txt')), path.join(realReal, 'a', 'b.txt'));
  assert.equal(await rc.canonicalPath(path.join(root, 'nothing', 'here')), path.join(await rc.realpathNative(root), 'nothing', 'here'));
  // A sync root named through the junction still holds a kit place named by its real path (and the other way round).
  await assert.rejects(rc.assertSafeKitPath(path.join(real, rc.KIT_NAME), { syncRoots: [link], useDefaultSyncRoots: false, includeSystemSyncRoots: false }), e => e.code === 'UNSAFE_KIT_PATH');
  if (process.platform === 'win32') {
    // r4 GE9: the 8.3 name this PC really gave a long-named test folder (not a guessed DOCUME~1, which may be another folder).
    const docs = path.join(root, 'Long Folder Name For Short'); await fs.mkdir(docs);
    const r = require('node:child_process').spawnSync(path.join(process.env.SystemRoot, 'System32', 'cmd.exe'), ['/d', '/s', '/c', `"for %I in ("${docs}") do @echo %~sI"`], { encoding: 'utf8', windowsVerbatimArguments: true });
    const short = (r.stdout || '').trim();
    if (!short || path.basename(short).toLowerCase() === path.basename(docs).toLowerCase()) return t.diagnostic('8.3 names are off on this drive: the short-name case is not run (skipped)');
    assert.equal((await rc.realpathNative(short)).toLowerCase(), (await rc.realpathNative(docs)).toLowerCase(), 'the short name is the real folder');
    // Letters alone call them different; the real names do not.
    assert.equal(rc.within(path.join(short, 'x'), docs), false, 'compared by letters, a short name passes');
    await assert.rejects(rc.assertSafeKitPath(path.join(short, 'synk-none', rc.KIT_NAME), { backupSources: [docs], useDefaultSyncRoots: false, includeSystemSyncRoots: false }), e => e.code === 'UNSAFE_KIT_PATH');
    await assert.rejects(rc.assertSafeKitPath(path.join(docs, 'synk-none', rc.KIT_NAME), { backupSources: [short], useDefaultSyncRoots: false, includeSystemSyncRoots: false }), e => e.code === 'UNSAFE_KIT_PATH');
  }
});

// ---- r5 (GPT 5차 지적표) 회귀 시험.

test('r5 GD1: REG_EXPAND_SZ is expanded in one pass as Windows does — any name, a % inside a value kept', { skip: process.platform !== 'win32' }, () => {
  const json = JSON.stringify([
    { kind: 'ExpandString', value: '%MY-ROOT%\\Sync' }, { kind: 'ExpandString', value: '%BASE%\\Sync' },
    { kind: 'ExpandString', value: '%SYNK_NO_SUCH%\\x' }, { kind: 'ExpandString', value: 'D:\\%SYNK_NO_SUCH%\\y' },
  ]);
  assert.deepEqual(rc.parseSyncRootOutput(json, { 'MY-ROOT': 'D:\\Root', BASE: 'E:\\A %Team% B' }), ['D:\\Root\\Sync', 'E:\\A %Team% B\\Sync', 'D:\\%SYNK_NO_SUCH%\\y']);
});

test('r6 GA1 · GA15: a literal % before a %VAR% keeps only itself and the variable after it still expands', { skip: process.platform !== 'win32' }, () => {
  const json = JSON.stringify([{ kind: 'ExpandString', value: 'C:\\100% done\\%SYNK_AUDIT_LEAF%\\Sync' }]);
  assert.deepEqual(rc.parseSyncRootOutput(json, { SYNK_AUDIT_LEAF: 'Team' }), ['C:\\100% done\\Team\\Sync']);
  const text = 'HKEY_LOCAL_MACHINE\\X\\SyncRootManager\\P!S\\UserSyncRoots\r\n    a    REG_EXPAND_SZ    C:\\100% done\\%SYNK_AUDIT_LEAF%\\Sync\r\n';
  assert.deepEqual(rc.parseSyncRootOutput(text, { SYNK_AUDIT_LEAF: 'Team' }), ['C:\\100% done\\Team\\Sync']);
});

test('r5 GD2: the registry is read anew at each check (no minute-long cache)', () => {
  const src = require('node:fs').readFileSync(require.resolve('../src/recovery-code.cjs'), 'utf8');
  assert.doesNotMatch(src, /regCache/);
});

test('r5 GD4: a split kit with a nonce, tag or ciphertext of the wrong size is INVALID when read, before any code', () => {
  const code = rc.generateRecoveryCode();
  const { kit } = rc.buildRecoveryKit({ envelopeV3: envelope(), recoveryCode: code });
  assert.equal(rc.parseRecoveryKit(JSON.stringify(kit)).needsCode, true);
  for (const [k, v] of [['nonce', ''], ['nonce', Buffer.alloc(11).toString('base64')], ['tag', Buffer.alloc(15).toString('base64')], ['ciphertext', '']]) {
    const bad = JSON.parse(JSON.stringify(kit)); bad.wrappedEnvelope[k] = v;
    assert.throws(() => rc.parseRecoveryKit(JSON.stringify(bad)), e => e.code === 'INVALID', `${k}=${v}`);
  }
});

test('r5 GD3: an old kit\'s Google.Antigravity (an older IDE once had that ID) is listed but not picked by the ID alone', () => {
  const apps = require('../src/move-apps.cjs');
  const pick = winget => apps.reinstallList({ programs: { winget, installed: [] } }).table.find(p => p.id === 'Google.Antigravity');
  assert.equal(pick([{ id: 'Google.Antigravity' }]).chosen, false, 'no version: not picked');
  assert.equal(pick([{ id: 'Google.Antigravity', version: '1.21.9' }]).chosen, false);
  assert.equal(pick([{ id: 'Google.Antigravity', version: '2.0.1' }]).chosen, true);
  assert.equal(apps.reinstallList({ programs: { winget: [], installed: [{ name: 'Google Antigravity 2.0.0' }] } }).table.find(p => p.id === 'Google.Antigravity').chosen, true, 'by its name with a 2.x version');
  assert.equal(apps.reinstallList({ programs: { winget: [{ id: 'Git.Git' }], installed: [] } }).table.find(p => p.id === 'Git.Git').chosen, true, 'others as before');
});

test('r6 GA3 · GA16: Antigravity 2.x is picked by the version in its installed name; the 1.x IDE or a name without a version is not', () => {
  const apps = require('../src/move-apps.cjs');
  const list = installed => apps.reinstallList({ programs: { winget: [{ id: 'Google.Antigravity' }], installed: installed.map(name => ({ name })) } });
  const pick = installed => list(installed).table.find(p => p.id === 'Google.Antigravity');
  assert.equal(pick(['Antigravity 2.38.0']).chosen, true);
  assert.equal(pick(['Google Antigravity 2.0.0']).chosen, true);
  assert.equal(pick(['Antigravity (User)']).chosen, false);
  assert.equal(pick(['Antigravity 1.22.2']).chosen, false);
  assert.equal(pick(['Antigravity 1.21.9']).chosen, false);
  assert.equal(pick(['Google Antigravity']).chosen, false);
  assert.equal(pick(['Antigravity CLI 2.5.0']).chosen, false, 'the CLI is its own program');
  // 2.x is not left in the list of what winget does not have as well; the 1.x IDE is.
  assert.ok(!list(['Antigravity 2.38.0']).manual.some(m => /antigravity/i.test(m.name)));
  assert.ok(list(['Antigravity 1.22.2']).manual.some(m => m.name === 'Antigravity 1.22.2'));
});
