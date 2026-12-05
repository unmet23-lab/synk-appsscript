'use strict';
// 마스터 복구 코드 · 키 유도 · USB 비상 키트 (RECOVERY_VAULT_AND_CONTINUITY_DESIGN.md 2.1 · 2.2 · 2.3).
// 종이나 USB에 적어 두는 코드 하나에서 백업 봉투를 감싸는 열쇠와 비밀 열쇠 금고의 열쇠를 따로 유도한다. 코드 평문과 유도한
// 열쇠는 이 모듈 밖으로 기록하지 않는다(로그 · Google 봉투 · 서버에 넣지 않는다).
const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const fsCb = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');
const b2 = require('./b2.cjs');

const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const PREFIX = 'SYNK-RK1-';
const RAW_BYTES = 32;
const DATA_CHARS = 52; // 256 bits + 4 zero bits
const CHECK_CHARS = 4; // 20 bits
const WRAP_FORMAT = 'synk-wrapped-envelope-v1';
const KIT_FORMAT = 'synk-recovery-kit';
const KIT_NAME = 'synk-recovery-kit.json';
const ALL_IN_ONE_WARNING = 'USB_ALONE_UNLOCKS_ALL';
const REPO = /^[A-Za-z0-9._-]{1,128}$/;
const KEY_ID = /^[a-f0-9]{16}$/;
const B64 = /^[A-Za-z0-9+/]*={0,2}$/;

function failure(code, message = code) { const e = new Error(message); e.code = code; return e; }

/** Crockford Base32 of whole bytes, the last group padded with zero bits. */
function encodeBase32(buf) {
  let out = '', bits = 0, value = 0;
  for (const byte of buf) {
    value = (value << 8) | byte; bits += 8;
    while (bits >= 5) { out += ALPHABET[(value >>> (bits - 5)) & 31]; bits -= 5; }
    value &= (1 << bits) - 1;
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out;
}
/** Decodes `chars` into `byteLength` bytes; returns { bytes, padding } where padding is the left-over bits' value. */
function decodeBase32(chars, byteLength) {
  const bytes = Buffer.alloc(byteLength);
  let bits = 0, value = 0, at = 0;
  for (const ch of chars) {
    const v = ALPHABET.indexOf(ch);
    if (v < 0) throw failure('BAD_CODE', '복구 코드에 쓸 수 없는 글자가 있습니다.');
    value = (value << 5) | v; bits += 5;
    if (bits >= 8) { if (at < byteLength) bytes[at++] = (value >>> (bits - 8)) & 0xff; bits -= 8; value &= (1 << bits) - 1; }
  }
  return { bytes, padding: value, paddingBits: bits };
}
function checksumChars(raw) {
  const d = crypto.createHash('sha256').update('SYNK-RK1:').update(raw).digest();
  // First 20 bits → 4 chars.
  const n = (d[0] << 12) | (d[1] << 4) | (d[2] >>> 4);
  let out = '';
  for (let i = 3; i >= 0; i--) out += ALPHABET[(n >>> (i * 5)) & 31];
  return out;
}
const group = s => s.match(/.{1,4}/g).join('-');
const format = (data, check) => PREFIX + group(data + check);

/** A fresh code from 256 bits of the system's random source. */
function generateRecoveryCode() {
  const raw = crypto.randomBytes(RAW_BYTES);
  try { return format(encodeBase32(raw), checksumChars(raw)); } finally { raw.fill(0); }
}

/** The code's 56 characters as typed: case, spaces and hyphens do not matter, I/L read as 1 and O as 0 (Crockford). */
function normalizeRecoveryCode(input) {
  if (typeof input !== 'string' || input.length > 256) throw failure('BAD_CODE', '복구 코드 형식이 아닙니다.');
  // The prefix's own letters (S Y N K R) are not touched by the I/L/O reading, so 「SYNK-RKl」 is the prefix too.
  let s = input.toUpperCase().replace(/[\s\-‐-―]/g, '').replace(/[IL]/g, '1').replace(/O/g, '0');
  if (s.length === 7 + DATA_CHARS + CHECK_CHARS && s.startsWith('SYNKRK1')) s = s.slice(7);
  if (s.length !== DATA_CHARS + CHECK_CHARS) throw failure('BAD_CODE', '복구 코드의 길이가 맞지 않습니다.');
  for (const ch of s) if (!ALPHABET.includes(ch)) throw failure('BAD_CODE', '복구 코드에 쓸 수 없는 글자가 있습니다.');
  return format(s.slice(0, DATA_CHARS), s.slice(DATA_CHARS));
}

/** Checks form, padding and checksum (constant time) before any decryption is tried. Returns { code, raw }. */
function parseRecoveryCode(input) {
  const code = normalizeRecoveryCode(input);
  const body = code.slice(PREFIX.length).replace(/-/g, '');
  const { bytes, padding, paddingBits } = decodeBase32(body.slice(0, DATA_CHARS), RAW_BYTES);
  if (paddingBits !== 4 || padding !== 0) { bytes.fill(0); throw failure('BAD_CODE', '복구 코드가 올바르지 않습니다.'); }
  const want = Buffer.from(checksumChars(bytes)), got = Buffer.from(body.slice(DATA_CHARS));
  if (!crypto.timingSafeEqual(want, got)) { bytes.fill(0); throw failure('BAD_CHECKSUM', '복구 코드에 틀린 글자가 있습니다.'); }
  return { code, raw: bytes };
}

function checkRepositoryId(repositoryId) {
  if (typeof repositoryId !== 'string' || !REPO.test(repositoryId)) throw failure('INVALID', '저장소 번호가 올바르지 않습니다.');
}

/** HKDF-SHA256 with the repository's salt: one key per use, so the backup envelope key never opens the secret vault. */
function deriveKeys(recoveryCode, repositoryId) {
  checkRepositoryId(repositoryId);
  const { raw } = parseRecoveryCode(recoveryCode);
  try {
    const salt = crypto.createHash('sha256').update('synk-rk1-salt:' + repositoryId).digest();
    const backupWrapKey = Buffer.from(crypto.hkdfSync('sha256', raw, salt, 'synk-workbackup-v1-backup-envelope', 32));
    const secretVaultKey = Buffer.from(crypto.hkdfSync('sha256', raw, salt, 'synk-workbackup-v1-secret-vault', 32));
    return { backupWrapKey, secretVaultKey, keyId: keyIdForVaultKey(secretVaultKey) };
  } finally { raw.fill(0); }
}
/** The vault key's public number (`key:<keyId>` on a vault snapshot): the first 16 hex of SHA-256("synk-rk1-keyid:" || key). */
function keyIdForVaultKey(secretVaultKey) {
  return crypto.createHash('sha256').update('synk-rk1-keyid:').update(secretVaultKey).digest('hex').slice(0, 16);
}

function isoTime(value, fallback) {
  const t = value === undefined ? fallback : value;
  if (typeof t !== 'string' || !Number.isFinite(Date.parse(t)) || new Date(t).toISOString() !== t) throw failure('INVALID', '만든 시각이 올바르지 않습니다.');
  return t;
}
// The v3 recovery envelope as recovery-vault.cjs parseEnvelopeV3 reads it: a shell without the credentials that open the
// repository is refused both when wrapping and when unwrapping (GPT workbackup-vault-continuity GA10).
const ENVELOPE_FORMAT = 'synk-workbackup-recovery';
const ENVELOPE_KEYS = ['format', 'version', 'generationId', 'generation', 'createdAt', 'subject', 'repository', 'repositoryId', 'password', 'readKey', 'bucketId', 'resticVersion'];
const UUID4 = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const sameKeys = (o, keys) => !!o && typeof o === 'object' && !Array.isArray(o) && Object.keys(o).sort().join(',') === [...keys].sort().join(',');
function checkEnvelope(e) {
  const bad = () => failure('INVALID', '복구 봉투가 올바르지 않습니다.');
  if (!sameKeys(e, ENVELOPE_KEYS) || e.format !== ENVELOPE_FORMAT || e.version !== 3 || typeof e.generationId !== 'string' || !UUID4.test(e.generationId)
    || !Number.isSafeInteger(e.generation) || e.generation < 1 || typeof e.subject !== 'string' || !/^[A-Za-z0-9_-]{1,255}$/.test(e.subject)
    || typeof e.repositoryId !== 'string' || !/^[a-f0-9]{64}$/.test(e.repositoryId) || typeof e.password !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(e.password)
    || typeof e.bucketId !== 'string' || !/^[a-f0-9]{8,64}$/.test(e.bucketId) || e.resticVersion !== '0.19.1') throw bad();
  try { isoTime(e.createdAt); } catch { throw bad(); }
  const r = e.repository;
  if (!sameKeys(r, ['endpoint', 'bucket', 'prefix']) || typeof r.bucket !== 'string' || !/^[a-z0-9][a-z0-9-]{4,61}[a-z0-9]$/.test(r.bucket) || typeof r.prefix !== 'string' || !/^c\/[a-z0-9]{16}\/r$/.test(r.prefix)) throw bad();
  try { if (b2.endpoint(r.endpoint) !== r.endpoint) throw bad(); } catch { throw bad(); }
  if (!sameKeys(e.readKey, ['keyId', 'applicationKey'])) throw bad();
  try { b2.credentials(e.readKey); } catch { throw bad(); }
}
const wrapAad = w => Buffer.from([WRAP_FORMAT, 1, w.repositoryId, w.keyId, w.envelopeGeneration, w.createdAt].join('|'));

/** Seals a v3 recovery envelope with the code's backup key (AES-256-GCM, every header field in the AAD). */
function wrapEnvelope(envelopeV3, recoveryCode, { createdAt } = {}) {
  checkEnvelope(envelopeV3);
  const { backupWrapKey, secretVaultKey, keyId } = deriveKeys(recoveryCode, envelopeV3.repositoryId);
  secretVaultKey.fill(0);
  try {
    const head = { format: WRAP_FORMAT, version: 1, repositoryId: envelopeV3.repositoryId, keyId, envelopeGeneration: envelopeV3.generation, createdAt: isoTime(createdAt, new Date().toISOString()) };
    const nonce = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', backupWrapKey, nonce);
    cipher.setAAD(wrapAad(head));
    const ciphertext = Buffer.concat([cipher.update(JSON.stringify(envelopeV3), 'utf8'), cipher.final()]);
    return { ...head, nonce: nonce.toString('base64'), tag: cipher.getAuthTag().toString('base64'), ciphertext: ciphertext.toString('base64') };
  } finally { backupWrapKey.fill(0); }
}

function checkWrapped(w) {
  const keys = ['format', 'version', 'repositoryId', 'keyId', 'envelopeGeneration', 'createdAt', 'nonce', 'tag', 'ciphertext'];
  if (!w || typeof w !== 'object' || Object.keys(w).length !== keys.length || !keys.every(k => k in w) || w.format !== WRAP_FORMAT || w.version !== 1
    || typeof w.repositoryId !== 'string' || !REPO.test(w.repositoryId) || typeof w.keyId !== 'string' || !KEY_ID.test(w.keyId)
    || !Number.isSafeInteger(w.envelopeGeneration) || w.envelopeGeneration < 1
    || [w.nonce, w.tag, w.ciphertext].some(x => typeof x !== 'string' || !B64.test(x))) throw failure('INVALID', '감싼 복구 봉투가 올바르지 않습니다.');
  // r5 GD4: a nonce, tag or ciphertext of the wrong size is told when the file is read, not after the code is typed.
  if (Buffer.from(w.nonce, 'base64').length !== 12 || Buffer.from(w.tag, 'base64').length !== 16 || Buffer.from(w.ciphertext, 'base64').length === 0) throw failure('INVALID', '감싼 복구 봉투가 올바르지 않습니다.');
  isoTime(w.createdAt);
}

/** Opens a wrapped envelope. Codes: KEY_MISMATCH (another code), AUTH_FAILED (changed), REPO_MISMATCH, INVALID. */
function unwrapEnvelope(wrapped, recoveryCode, { repositoryId } = {}) {
  checkWrapped(wrapped);
  if (repositoryId !== undefined && repositoryId !== wrapped.repositoryId) throw failure('REPO_MISMATCH', '다른 저장소의 키트입니다.');
  const { backupWrapKey, secretVaultKey, keyId } = deriveKeys(recoveryCode, wrapped.repositoryId);
  secretVaultKey.fill(0);
  let plain;
  try {
    if (keyId !== wrapped.keyId) throw failure('KEY_MISMATCH', '이 키트를 만든 복구 코드가 아닙니다.');
    const nonce = Buffer.from(wrapped.nonce, 'base64'), tag = Buffer.from(wrapped.tag, 'base64');
    if (nonce.length !== 12 || tag.length !== 16) throw failure('INVALID', '감싼 복구 봉투가 올바르지 않습니다.');
    try {
      const d = crypto.createDecipheriv('aes-256-gcm', backupWrapKey, nonce);
      d.setAAD(wrapAad(wrapped)); d.setAuthTag(tag);
      plain = Buffer.concat([d.update(Buffer.from(wrapped.ciphertext, 'base64')), d.final()]);
    } catch { throw failure('AUTH_FAILED', '키트가 바뀌었거나 손상되었습니다.'); }
  } finally { backupWrapKey.fill(0); }
  let envelope;
  try { envelope = JSON.parse(plain.toString('utf8')); } catch { throw failure('INVALID', '복구 봉투를 읽지 못했습니다.'); } finally { plain.fill(0); }
  checkEnvelope(envelope);
  if (envelope.repositoryId !== wrapped.repositoryId) throw failure('REPO_MISMATCH', '키트 안의 봉투가 다른 저장소의 것입니다.');
  if (envelope.generation !== wrapped.envelopeGeneration) throw failure('INVALID', '키트의 봉투 세대가 맞지 않습니다.');
  return envelope;
}

/**
 * The USB kit and what goes on paper. `split` (default): the kit holds no code, so the USB alone opens nothing.
 * `all-in-one` (chosen on purpose): the kit holds the code too and says so with `warning`.
 */
function buildRecoveryKit({ envelopeV3, recoveryCode, mode = 'split', createdAt } = {}) {
  if (mode !== 'split' && mode !== 'all-in-one') throw failure('INVALID', '키트 방식이 올바르지 않습니다.');
  const wrappedEnvelope = wrapEnvelope(envelopeV3, recoveryCode, { createdAt });
  const kit = { format: KIT_FORMAT, version: 1, mode, createdAt: wrappedEnvelope.createdAt, repositoryId: wrappedEnvelope.repositoryId, keyId: wrappedEnvelope.keyId, envelopeGeneration: wrappedEnvelope.envelopeGeneration, wrappedEnvelope };
  if (mode === 'all-in-one') { kit.recoveryCode = normalizeRecoveryCode(recoveryCode); kit.warning = ALL_IN_ONE_WARNING; }
  const paper = { recoveryCode: normalizeRecoveryCode(recoveryCode), repository: kit.repositoryId.slice(0, 8), keyId: kit.keyId, createdAt: kit.createdAt };
  return { kit, json: JSON.stringify(kit, null, 2), paper, fileName: KIT_NAME };
}

/** Reads a kit file's text. With a code (or an all-in-one kit) the envelope inside is opened too. */
function parseRecoveryKit(jsonText, { recoveryCode, repositoryId } = {}) {
  if (typeof jsonText !== 'string' || jsonText.length > 1024 * 1024) throw failure('INVALID', '키트 파일이 올바르지 않습니다.');
  let kit;
  try { kit = JSON.parse(jsonText.replace(/^﻿/, '')); } catch { throw failure('INVALID', '키트 파일을 읽지 못했습니다.'); }
  if (!kit || typeof kit !== 'object' || kit.format !== KIT_FORMAT || kit.version !== 1 || !['split', 'all-in-one'].includes(kit.mode)) throw failure('INVALID', '솔리오 복구 키트가 아닙니다.');
  checkWrapped(kit.wrappedEnvelope);
  const w = kit.wrappedEnvelope;
  if (kit.repositoryId !== w.repositoryId || kit.keyId !== w.keyId || kit.envelopeGeneration !== w.envelopeGeneration || kit.createdAt !== w.createdAt) throw failure('INVALID', '키트의 머리말이 안의 봉투와 맞지 않습니다.');
  if (kit.mode === 'split' && 'recoveryCode' in kit) throw failure('INVALID', '나눠 두는 키트에 복구 코드가 들어 있습니다.');
  if (kit.mode === 'all-in-one' && (kit.warning !== ALL_IN_ONE_WARNING || typeof kit.recoveryCode !== 'string')) throw failure('INVALID', '한 장 키트의 경고가 없습니다.');
  const code = recoveryCode ?? (kit.mode === 'all-in-one' ? kit.recoveryCode : undefined);
  const info = { mode: kit.mode, createdAt: kit.createdAt, repositoryId: kit.repositoryId, keyId: kit.keyId, envelopeGeneration: kit.envelopeGeneration, warning: kit.warning || null };
  if (code === undefined) return { kit: info, envelope: null, needsCode: true };
  return { kit: info, envelope: unwrapEnvelope(w, code, { repositoryId }), needsCode: false };
}

/** A kit made for an older envelope generation (or another code or repository) is stale: make a new one. */
function isKitStale(kit, currentEnvelope, { keyId } = {}) {
  const k = kit?.wrappedEnvelope ? kit : kit?.kit || kit;
  if (!k || !currentEnvelope) return true;
  if (k.repositoryId !== currentEnvelope.repositoryId) return true;
  if (k.envelopeGeneration !== currentEnvelope.generation) return true;
  if (keyId !== undefined && k.keyId !== keyId) return true;
  return false;
}

const winLike = () => process.platform === 'win32';
const norm = p => { const r = path.resolve(p); return winLike() ? r.toLowerCase() : r; };
/** Whether `child` is `parent` or inside it (both resolved; case-insensitive on Windows). */
function within(child, parent) {
  const rel = path.relative(norm(parent), norm(child));
  // A folder whose own name starts with two dots (`OneDrive\..팀`) is inside, not out (GA8).
  return rel === '' || (rel !== '..' && !rel.startsWith('..' + path.sep) && !rel.startsWith('../') && !path.isAbsolute(rel));
}
/** The OneDrive folders this PC names in its environment: what a caller that names no sync roots still has blocked (GA7). */
function defaultSyncRoots(env = process.env) {
  const roots = [];
  for (const k of ['OneDrive', 'OneDriveCommercial', 'OneDriveConsumer']) {
    const v = env?.[k];
    if (typeof v === 'string' && v && path.isAbsolute(v) && !roots.some(r => norm(r) === norm(v))) roots.push(path.resolve(v));
  }
  return roots;
}
/** Sync folders this PC names in its environment (OneDrive), and the usual Google Drive · Dropbox places in the profile. */
function systemSyncRoots({ env = process.env, homeDir } = {}) {
  const roots = defaultSyncRoots(env);
  if (homeDir) for (const n of ['OneDrive', 'Google Drive', 'My Drive', 'Dropbox', 'iCloudDrive']) roots.push(path.join(homeDir, n));
  return roots;
}

const realpathNative = p => new Promise((resolve, reject) => fsCb.realpath.native(p, (e, r) => (e ? reject(e) : resolve(r))));
/**
 * The path as the file system really names it (r3 GB3 · Fable 축 3): the longest part of `p` that exists is resolved with
 * `fs.realpath.native` — a Windows 8.3 short name (`ONEDRI~1`, `DOCUME~1`), a `subst` drive, a junction or a symbolic link
 * become the real folder — and the parts not there yet are joined back as written. Names compared by letters alone let
 * `C:\Users\me\ONEDRI~1\app\.env` pass for a folder outside OneDrive; compared this way it is inside.
 */
async function canonicalPath(p) {
  const abs = path.resolve(p), rest = [];
  for (let cur = abs; ;) {
    try { const real = await realpathNative(cur); return rest.length ? path.join(real, ...rest) : real; } catch { /* not there (or not readable): one level up */ }
    const parent = path.dirname(cur);
    if (parent === cur) return abs;
    rest.unshift(path.basename(cur)); cur = parent;
  }
}

const SYNC_ROOT_KEY = 'HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Explorer\\SyncRootManager';
/**
 * What PowerShell runs to read every provider's `UserSyncRoots` (r4 GD1): the .NET registry API, which reads the values as
 * Unicode — a Korean folder name is never turned into `?` by a console code page as `reg.exe`'s text was — each value with
 * its kind and unexpanded (DoNotExpandEnvironmentNames), the JSON sent as UTF-8.
 */
const SYNC_ROOT_SCRIPT = [
  '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
  '$out = @()',
  "$base = [Microsoft.Win32.Registry]::LocalMachine.OpenSubKey('SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Explorer\\SyncRootManager')",
  'if ($base) { foreach ($n in $base.GetSubKeyNames()) { $u = $base.OpenSubKey($n + \'\\UserSyncRoots\'); if ($u) { foreach ($v in $u.GetValueNames()) {',
  ' $k = $u.GetValueKind($v).ToString(); if ($k -eq \'String\' -or $k -eq \'ExpandString\') {',
  ' $out += [pscustomobject]@{ kind = $k; value = [string]$u.GetValue($v, $null, [Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames) } } }; $u.Close() } }; $base.Close() }',
  'ConvertTo-Json -InputObject @($out) -Compress -Depth 3',
].join('\n');
/**
 * Every `UserSyncRoots` value under SyncRootManager as `[{ kind, value }]` JSON text, read by Windows PowerShell
 * (%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe -NoProfile -NonInteractive -Command, 5 s at most), or ''
 * — read anew each time (r5 GD2): a sync folder added or moved since the last check is never missed.
 */
function defaultRegQuery({ timeoutMs, strict = false, execFile: run = execFile } = {}) {
  const ps = path.join(process.env.SystemRoot || process.env.windir || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const once = limit => new Promise(resolve => {
    try {
      run(ps, ['-NoProfile', '-NonInteractive', '-Command', SYNC_ROOT_SCRIPT], { windowsHide: true, encoding: 'utf8', timeout: limit, maxBuffer: 4 * 1024 * 1024 }, (err, stdout) => resolve({ err, stdout: String(stdout || '') }));
    } catch (err) { resolve({ err, stdout: '' }); }
  });
  if (strict !== true) return once(Number.isFinite(timeoutMs) ? timeoutMs : 5000).then(({ err, stdout }) => (err && !stdout ? '' : stdout));
  // strict (a kit or a restored secret is about to be written): a list that could not be read is never taken for 「no sync
  // folder」 — one more try, then SYNC_ROOTS_UNAVAILABLE (fail closed).
  return (async () => {
    const limit = Number.isFinite(timeoutMs) ? timeoutMs : 10000;
    for (let i = 0; i < 2; i++) { const r = await once(limit); if (!r.err) return r.stdout; }
    throw failure('SYNC_ROOTS_UNAVAILABLE', '동기화 폴더 목록을 확인하지 못했습니다.');
  })();
}
/**
 * The sync folders the registry names (r4 GD1 · GD2), from the PowerShell JSON (`[{ kind, value }]`, kinds `String` ·
 * `ExpandString`) or from `reg query … /s` text (`REG_SZ` · `REG_EXPAND_SZ` under each `UserSyncRoots` key):
 * - a plain string (REG_SZ) is taken as it is written — a `%` in it is part of the folder name (`D:\Projects 100%\Sync`);
 * - an expandable one (REG_EXPAND_SZ) has each `%NAME%` read from `env` (any case on Windows) in one pass, as Windows
 *   does (r5 GD1: any name, a hyphen too; a `%` inside a value put in stays as it is), and is passed over only when a
 *   name was not found and what is left is not an absolute path.
 * Only absolute paths count.
 */
function parseSyncRootOutput(raw, env = process.env) {
  const items = [];
  const text = typeof raw === 'string' ? raw.replace(/^\uFEFF/, '').trim() : '';
  if (Array.isArray(raw) || text.startsWith('[') || text.startsWith('{')) {
    let list = raw;
    if (!Array.isArray(raw)) { try { list = JSON.parse(text); } catch { list = []; } }
    for (const x of Array.isArray(list) ? list : [list]) if (x && typeof x.value === 'string' && (x.kind === 'String' || x.kind === 'ExpandString')) items.push({ expand: x.kind === 'ExpandString', value: x.value });
  } else {
    let inUserRoots = false;
    for (const line of String(raw || '').split(/\r?\n/)) {
      if (/^HKEY_/i.test(line)) { inUserRoots = /\\UserSyncRoots$/i.test(line.trim()); continue; }
      if (!inUserRoots) continue;
      const m = /^\s+\S.*?\s+(REG_SZ|REG_EXPAND_SZ)\s+(.+?)\s*$/.exec(line);
      if (m) items.push({ expand: m[1] === 'REG_EXPAND_SZ', value: m[2] });
    }
  }
  const lookup = k => {
    if (typeof env?.[k] === 'string') return env[k];
    const hit = Object.entries(env || {}).find(([n, v]) => n.toLowerCase() === k.toLowerCase() && typeof v === 'string');
    return hit ? hit[1] : null;
  };
  const roots = [];
  for (const { expand, value } of items) {
    let v = value;
    if (expand) {
      let unresolved = false;
      // r6 GA1 · GA15: as ExpandEnvironmentStringsW reads it — an unknown `%…%` keeps only its first `%` and reading
      // goes on from the next one, so `100% done\%LEAF%` still expands `%LEAF%`.
      let outText = '';
      for (let i = 0; i < value.length;) {
        if (value[i] !== '%') { outText += value[i]; i++; continue; }
        const end = value.indexOf('%', i + 1);
        if (end < 0) { outText += value.slice(i); unresolved = true; break; }
        const hit = end > i + 1 ? lookup(value.slice(i + 1, end)) : null;
        if (hit != null) { outText += hit; i = end + 1; continue; }
        unresolved = true; outText += '%'; i++;
      }
      v = outText;
      if (unresolved && !path.isAbsolute(v)) continue;
    }
    if (v && path.isAbsolute(v)) roots.push(path.resolve(v));
  }
  return roots;
}
/** The folders `reg query … SyncRootManager /s` (or the PowerShell JSON) lists under each provider's `UserSyncRoots`. */
const parseSyncRootManager = parseSyncRootOutput;
/** Dropbox's own record of where its folders are (`info.json`: personal.path, business.path, any team folder's path). */
function parseDropboxInfo(text) {
  let info;
  try { info = JSON.parse(String(text).replace(/^\uFEFF/, '')); } catch { return []; }
  if (!info || typeof info !== 'object') return [];
  return Object.values(info).map(v => v && typeof v === 'object' ? v.path : null).filter(p => typeof p === 'string' && path.isAbsolute(p)).map(p => path.resolve(p));
}
/**
 * Every sync folder this PC tells of (GA11 · Fable 축 3): the OneDrive folders its environment names (defaultSyncRoots),
 * the folders Dropbox's `info.json` records (%LOCALAPPDATA%, %APPDATA%, ~/.dropbox), and on Windows each provider's
 * `UserSyncRoots` in `HKLM\…\Explorer\SyncRootManager`. `readFile` and `regQuery` are what a test hands in. A folder a
 * tool keeps anywhere else (Google Drive mirroring among them) is the host's to name in `syncRoots`.
 */
async function discoverSyncRoots({ env = process.env, homeDir, platform = process.platform, readFile = fs.readFile, regQuery, strict = false } = {}) {
  const roots = [...defaultSyncRoots(env)];
  const add = list => { for (const r of list) if (!roots.some(x => norm(x) === norm(r))) roots.push(r); };
  const infos = [env?.LOCALAPPDATA && path.join(env.LOCALAPPDATA, 'Dropbox', 'info.json'), env?.APPDATA && path.join(env.APPDATA, 'Dropbox', 'info.json'), homeDir && path.join(homeDir, '.dropbox', 'info.json')];
  for (const f of infos) {
    if (typeof f !== 'string' || !path.isAbsolute(f)) continue;
    let text = null;
    try { text = await readFile(f, 'utf8'); } catch (e) {
      // strict: only a missing record is 「no Dropbox here」; a record that could not be read (EACCES · EPERM · EBUSY …)
      // is SYNC_ROOTS_UNAVAILABLE (fail closed), never a folder list with Dropbox quietly left out.
      if (strict === true && e?.code !== 'ENOENT' && e?.code !== 'ENOTDIR') throw failure('SYNC_ROOTS_UNAVAILABLE', '동기화 폴더 목록을 확인하지 못했습니다.');
      continue;
    }
    add(parseDropboxInfo(text));
  }
  if (platform === 'win32') {
    let text = '';
    if (strict === true) {
      // strict: the registry not read is SYNC_ROOTS_UNAVAILABLE, never an empty list (the caller writes nothing).
      try { text = await (regQuery ? regQuery({ timeoutMs: 10000, strict: true }) : defaultRegQuery({ timeoutMs: 10000, strict: true })); }
      catch (e) { throw e?.code === 'SYNC_ROOTS_UNAVAILABLE' ? e : failure('SYNC_ROOTS_UNAVAILABLE', '동기화 폴더 목록을 확인하지 못했습니다.'); }
      if (typeof text !== 'string' && !Array.isArray(text)) throw failure('SYNC_ROOTS_UNAVAILABLE', '동기화 폴더 목록을 확인하지 못했습니다.');
    } else {
      try { text = await (regQuery || defaultRegQuery)(); } catch { text = ''; }
    }
    add(parseSyncRootOutput(text, env));
  }
  return roots;
}
/** Every existing ancestor of `p` (and `p` itself when there) must be no symbolic link or junction. */
async function assertNoLinks(p) {
  const abs = path.resolve(p), parts = [];
  for (let cur = abs; ; cur = path.dirname(cur)) { parts.unshift(cur); if (path.dirname(cur) === cur) break; }
  for (const cur of parts) {
    let st;
    try { st = await fs.lstat(cur); } catch (e) { if (e.code === 'ENOENT') return; throw e; }
    if (st.isSymbolicLink()) throw failure('LINKED_PATH', `연결된 폴더(링크)를 거치는 자리에는 쓰지 않습니다: ${cur}`);
  }
}
const hasStream = p => { const rest = path.resolve(p).replace(/^[A-Za-z]:/, ''); return rest.includes(':'); };

/**
 * Folders as written and as they really are (canonicalPath), for `insideAny`: a place is inside one when it is inside it
 * by either spelling — written or real, for the place and for the folder alike.
 */
async function canonicalRoots(list) {
  const out = [];
  for (const r of Array.isArray(list) ? list : []) {
    if (typeof r !== 'string' || !path.isAbsolute(r)) continue;
    out.push(path.resolve(r), await canonicalPath(r));
  }
  return out;
}
async function insideAny(target, roots) {
  if (!roots.length) return false;
  const real = await canonicalPath(target);
  return roots.some(r => within(target, r) || within(real, r));
}

/**
 * Refuses a kit place inside a sync or backed-up folder, or reached through a link (so the kit never travels with the
 * backup). Every sync folder this PC tells of (discoverSyncRoots: OneDrive, SyncRootManager, Dropbox info.json) is always
 * added to whatever `syncRoots` names (GA11); only a test turns that off with `useDefaultSyncRoots: false`.
 * `includeSystemSyncRoots` adds the usual Google Drive · Dropbox places in the profile on top. The place and every folder
 * are compared as written and as the file system really names them (canonicalPath: 8.3 short names, subst, links — GB3).
 */
async function assertSafeKitPath(targetPath, { backupSources = [], syncRoots = [], useDefaultSyncRoots = true, includeSystemSyncRoots = true, homeDir, env = process.env, platform, readFile, regQuery, strictSyncRoots = false } = {}) {
  if (typeof targetPath !== 'string' || !path.isAbsolute(targetPath)) throw failure('UNSAFE_KIT_PATH', '키트를 둘 자리는 전체 경로여야 합니다.');
  if (hasStream(targetPath)) throw failure('UNSAFE_KIT_PATH', '키트를 둘 자리가 올바르지 않습니다.');
  const sync = await canonicalRoots([...(Array.isArray(syncRoots) ? syncRoots : []),
    ...(useDefaultSyncRoots === false ? [] : await discoverSyncRoots({ env, homeDir, strict: strictSyncRoots === true, ...(platform ? { platform } : {}), ...(readFile ? { readFile } : {}), ...(regQuery ? { regQuery } : {}) })),
    ...(includeSystemSyncRoots ? systemSyncRoots({ env: useDefaultSyncRoots === false ? {} : env, homeDir }) : [])]);
  if (await insideAny(targetPath, sync)) throw failure('UNSAFE_KIT_PATH', '동기화 폴더에는 키트를 두지 않습니다.');
  if (await insideAny(targetPath, await canonicalRoots(backupSources))) throw failure('UNSAFE_KIT_PATH', '백업하는 폴더에는 키트를 두지 않습니다.');
  try { await assertNoLinks(targetPath); } catch (e) { if (e.code === 'LINKED_PATH') throw failure('UNSAFE_KIT_PATH', e.message); throw e; }
  return path.resolve(targetPath);
}

module.exports = {
  ALPHABET, PREFIX, WRAP_FORMAT, KIT_FORMAT, KIT_NAME, ALL_IN_ONE_WARNING, failure, encodeBase32,
  generateRecoveryCode, normalizeRecoveryCode, parseRecoveryCode, deriveKeys, keyIdForVaultKey,
  wrapEnvelope, unwrapEnvelope, buildRecoveryKit, parseRecoveryKit, isKitStale, assertSafeKitPath,
  within, defaultSyncRoots, systemSyncRoots, checkEnvelope, assertNoLinks, hasStream, isoTime,
  canonicalPath, canonicalRoots, insideAny, realpathNative, discoverSyncRoots, parseSyncRootManager, parseSyncRootOutput, defaultRegQuery, SYNC_ROOT_SCRIPT, parseDropboxInfo, SYNC_ROOT_KEY,
};
