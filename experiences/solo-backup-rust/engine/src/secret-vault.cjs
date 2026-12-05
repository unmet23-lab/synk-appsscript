'use strict';
// 비밀 열쇠 금고 (RECOVERY_VAULT_AND_CONTINUITY_DESIGN.md 2.4): SSH 열쇠 쌍 · ~/.ssh/config · .env · 지정한 API 열쇠 파일을 복구 코드에서
// 유도한 열쇠로만 열리게 묶는다. AI 구독 로그인 파일은 어떤 경우에도 담지 않는다(1장 1). 복원은 덮어쓰지 않고, 동기화 · 백업 폴더나
// 링크를 거치는 자리에 쓰지 않으며, 금고의 모든 파일(공개키 포함)은 처음부터 주인만 여는 격리 폴더에서 만들어 하드링크로 놓는다.
const crypto = require('node:crypto');
const zlib = require('node:zlib');
const fs = require('node:fs/promises');
const path = require('node:path');
const { execFile } = require('node:child_process');
const os = require('node:os');
const { deriveKeys, keyIdForVaultKey, failure, within, assertNoLinks, hasStream, isoTime, canonicalPath, canonicalRoots, insideAny, realpathNative, discoverSyncRoots } = require('./recovery-code.cjs');
const { looksSecret } = require('./move-apps.cjs');

const FORMAT = 'synk-secret-vault-v1';
const TAG = 'secret-vault';
const KINDS = new Set(['ssh_private_key', 'ssh_public_key', 'ssh_config', 'ssh_known_hosts', 'env_file', 'api_key_file']);
const SSH_KINDS = new Set(['ssh_private_key', 'ssh_public_key', 'ssh_config', 'ssh_known_hosts']);
// Every vault file is placed owner-only (r3 GB5 · GB9): this set only says which kinds are secrets in what is shown.
const SECRET_KINDS = new Set(['ssh_private_key', 'ssh_config', 'api_key_file', 'env_file']);
const DEVICE = /^[a-z0-9]{12}$/;
const REPO = /^[A-Za-z0-9._-]{1,128}$/;
const KEY_ID = /^[a-f0-9]{16}$/;
const B64 = /^[A-Za-z0-9+/]*={0,2}$/;
const LIMITS = Object.freeze({ maxFileBytes: 1024 * 1024, maxTotalBytes: 16 * 1024 * 1024, maxFiles: 200 });
// 구독 로그인 파일 (engine.cjs AI_LOGIN_FILES와 같은 이름들, 같은 계정 정보가 든 두 파일, 그리고 이름을 바꾼 프로필 폴더 — r3 GB4).
const AI_LOGIN = [
  /(^|\/)\.credentials\.json$/i, /(^|\/)\.?claude[^/]*\/\.credentials\.json$/i, /(^|\/)\.?codex[^/]*\/auth\.json$/i,
  /(^|\/)\.?gemini[^/]*\/(?:oauth_creds|google_accounts)\.json$/i, /(^|\/)\.claude\.json$/i,
];

const slash = p => p.split(path.sep).join('/');
const sha256 = buf => crypto.createHash('sha256').update(buf).digest('hex');
const samePath = (a, b) => (process.platform === 'win32' ? path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase() : path.resolve(a) === path.resolve(b));

/** Whether a path is a subscription sign-in file by where it is: the names above, or `auth.json` in `CODEX_HOME` (GB4). */
function isAiLoginPath(abs, { homeDir, env = process.env } = {}) {
  if (typeof abs !== 'string' || !abs) return false;
  const probes = ['/' + slash(abs)];
  if (homeDir && within(abs, homeDir) && path.resolve(abs) !== path.resolve(homeDir)) probes.push('/' + slash(path.relative(homeDir, abs)));
  if (AI_LOGIN.some(re => probes.some(p => re.test(p)))) return true;
  const codexHome = env?.CODEX_HOME;
  return typeof codexHome === 'string' && path.isAbsolute(codexHome) && path.isAbsolute(abs) && samePath(abs, path.join(codexHome, 'auth.json'));
}
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
/**
 * Whether a file's bytes are a subscription sign-in file by what is in it, whatever its name (GB4): Claude's
 * `claudeAiOauth`, Codex's ChatGPT sign-in (`auth_mode: 'chatgpt'` or tokens), a Google/Gemini OAuth record (a refresh
 * token with an id or access token and the fields such a record has), or Gemini's `google_accounts.json` — signed in
 * (`active` an account) or signed out (`active: null` with the old accounts' e-mail addresses in `old`, r4 GD4).
 */
function isAiLoginContent(data) {
  let o;
  try { o = JSON.parse((Buffer.isBuffer(data) ? data.toString('utf8') : String(data)).replace(/^﻿/, '')); } catch { return false; }
  if (!o || typeof o !== 'object' || Array.isArray(o)) return false;
  if (has(o, 'claudeAiOauth')) return true;
  if (o.auth_mode === 'chatgpt') return true;
  if (o.tokens && typeof o.tokens === 'object' && ['refresh_token', 'id_token', 'access_token'].some(k => has(o.tokens, k))) return true;
  if (has(o, 'refresh_token') && (has(o, 'id_token') || has(o, 'access_token')) && (['token_uri', 'client_id', 'scope', 'expiry_date'].some(k => has(o, k)) || o.type === 'authorized_user')) return true;
  // r5 GE4: an access token alone, as Google hands one out without a refresh token (Gemini CLI saves it as it comes).
  // r6 GA2: only a subscription sign-in's shape — Gemini CLI's `oauth_creds.json` (token_type with a numeric expiry_date),
  // a Google OAuth scope, or an OIDC id_token — so a plain OAuth API token (GitHub's `{access_token, token_type, scope}`) is a file like any other.
  if (has(o, 'access_token') && has(o, 'token_type') && typeof o.expiry_date === 'number') return true;
  if (has(o, 'access_token') && typeof o.scope === 'string' && /(?:googleapis\.com\/auth\/|cloud-platform|userinfo\.email)/i.test(o.scope)) return true;
  if (has(o, 'access_token') && has(o, 'id_token')) return true;
  if ((typeof o.active === 'string' || o.active === null) && Array.isArray(o.old) && (typeof o.active === 'string' || o.old.some(x => typeof x === 'string' && x.includes('@')))) return true;
  return false;
}

const KEY_LINE = /^\s*((?:ssh|ecdsa|sk)-[A-Za-z0-9@.-]+)\s+([A-Za-z0-9+/]+={0,3})(?:\s|$)/;
/** Whether a key blob is the type the line names (its first SSH string). */
function blobMatches(type, b64) {
  const blob = Buffer.from(b64, 'base64');
  if (blob.length < 4) return null;
  const n = blob.readUInt32BE(0);
  if (4 + n > blob.length || blob.subarray(4, 4 + n).toString('latin1') !== type) return null;
  return blob;
}
// r5 GE6: an OpenSSH certificate (`<type>-cert-v01@openssh.com`: type, nonce, then the inner key's fields) is fingerprinted
// by its inner key, as `ssh-keygen -lf` prints it: how many SSH strings each inner key type has after its name.
const CERT_INNER = { 'ssh-ed25519': 1, 'ssh-rsa': 2, 'ssh-dss': 4, 'ecdsa-sha2-nistp256': 2, 'ecdsa-sha2-nistp384': 2, 'ecdsa-sha2-nistp521': 2, 'sk-ssh-ed25519@openssh.com': 2, 'sk-ecdsa-sha2-nistp256@openssh.com': 3 };
/** `SHA256:<base64>` of a key blob (a certificate's inner key), or null for a certificate that cannot be read. */
function blobFingerprint(type, blob) {
  if (type.endsWith('-cert-v01@openssh.com')) {
    let base = type.slice(0, -'-cert-v01@openssh.com'.length);
    if (base.startsWith('sk-')) base += '@openssh.com';
    if (!CERT_INNER[base]) return null;
    let at = 4 + blob.readUInt32BE(0);
    const take = () => { if (at + 4 > blob.length) return null; const end = at + 4 + blob.readUInt32BE(at); if (end > blob.length) return null; const part = blob.subarray(at, end); at = end; return part; };
    if (!take()) return null; // nonce
    const parts = [];
    for (let i = 0; i < CERT_INNER[base]; i++) { const part = take(); if (!part) return null; parts.push(part); }
    const name = Buffer.from(base, 'latin1'), len = Buffer.alloc(4);
    len.writeUInt32BE(name.length);
    blob = Buffer.concat([len, name, ...parts]);
  }
  return 'SHA256:' + crypto.createHash('sha256').update(blob).digest('base64').replace(/=+$/, '');
}
/** `SHA256:<base64>` of an OpenSSH public key line, the form `ssh-keygen -lf` prints; null when the text is not one. */
function sshFingerprint(text) {
  const m = new RegExp(KEY_LINE.source, 'm').exec(String(text));
  if (!m) return null;
  const blob = blobMatches(m[1], m[2]);
  return blob ? blobFingerprint(m[1], blob) : null;
}
const KNOWN_HOST_LINE = /^\s*(?:@(?:cert-authority|revoked)\s+)?\S+\s+((?:ssh|ecdsa|sk)-[A-Za-z0-9@.-]+)\s+([A-Za-z0-9+/]+={0,3})(?:\s|$)/;
/**
 * Every line that is not empty or a `#` comment must be a public key (`ssh-…`, `ecdsa-…`, `sk-…` with its matching blob)
 * — or for known_hosts a `[@marker] hosts type blob` entry — at least one such line, and nothing secret-shaped anywhere
 * once the keys themselves are set aside (GB5: a private key or token filed as a public file is refused).
 * Returns the first key's fingerprint, or null.
 */
function publicFileFingerprint(text, { knownHosts = false } = {}) {
  const s = String(text);
  if (/-----BEGIN/.test(s)) return null;
  const re = knownHosts ? KNOWN_HOST_LINE : KEY_LINE;
  let first = null, rest = '';
  for (const line of s.split(/\r?\n/)) {
    if (!line.trim() || /^\s*#/.test(line)) { rest += line + '\n'; continue; }
    const m = re.exec(line);
    const blob = m && blobMatches(m[1], m[2]);
    const fp = blob && blobFingerprint(m[1], blob);
    if (!fp) return null;
    first ??= fp;
    rest += line.replace(m[1], ' ').replace(m[2], ' ') + '\n';
  }
  if (!first || looksSecret(rest)) return null;
  return first;
}
/** The `Host` names an ssh config lists (patterns as written, the lone `*` left out). */
function sshHosts(text) {
  const hosts = [];
  for (const line of String(text).split(/\r?\n/)) {
    const m = /^\s*host(?:\s*=\s*|\s+)(.+)$/i.exec(line);
    if (!m) continue;
    for (const h of m[1].replace(/#.*$/, '').split(/\s+/).filter(Boolean)) if (h !== '*' && !hosts.includes(h)) hosts.push(h);
  }
  return hosts;
}

/** Reads one chosen file under the rules; returns { entry } or { reason }. */
async function readItem(item, homeDir, limits, env = process.env) {
  if (!item || typeof item !== 'object' || typeof item.path !== 'string' || !item.path) return { reason: 'invalid' };
  if (!KINDS.has(item.kind)) return { reason: 'unknown_kind' };
  const raw = item.path;
  if (raw.split(/[\\/]/).includes('..')) return { reason: 'path_escape' };
  const abs = path.isAbsolute(raw) ? path.resolve(raw) : path.resolve(homeDir, raw);
  if (!path.isAbsolute(raw) && !within(abs, homeDir)) return { reason: 'path_escape' };
  if (hasStream(abs)) return { reason: 'alternate_stream' };
  const inHome = within(abs, homeDir) && path.resolve(abs) !== path.resolve(homeDir);
  const rel = inHome ? slash(path.relative(homeDir, abs)) : null;
  if (isAiLoginPath(abs, { homeDir, env })) return { reason: 'ai_login_token' };
  try { await assertNoLinks(abs); } catch (e) { if (e.code === 'LINKED_PATH') return { reason: 'link' }; throw e; }
  let st;
  try { st = await fs.lstat(abs); } catch { return { reason: 'missing' }; }
  if (st.isSymbolicLink()) return { reason: 'link' };
  if (!st.isFile()) return { reason: 'not_file' };
  if (st.size > limits.maxFileBytes) return { reason: 'too_large' };
  const fh = await fs.open(abs, 'r');
  let data;
  try {
    const now = await fh.stat();
    if (now.size > limits.maxFileBytes || (st.ino && now.ino && now.ino !== st.ino)) return { reason: 'changed' };
    data = await fh.readFile();
  } finally { await fh.close(); }
  const refuse = reason => { data.fill(0); return { reason }; };
  if (data.length > limits.maxFileBytes) return refuse('too_large');
  // A sign-in file by what is in it, whatever it is called or filed as (GB4).
  if (isAiLoginContent(data)) return refuse('ai_login_token');
  const text = data.toString('utf8');
  const entry = { kind: item.kind, base: inHome ? 'profile' : 'mapped', relPath: inHome ? rel : slash(abs).replace(/^([A-Za-z]):/, '$1'), originalPath: abs, size: data.length, sha256: sha256(data), mtime: new Date(st.mtimeMs).toISOString(), data };
  if (item.kind === 'ssh_public_key') {
    const fp = publicFileFingerprint(text);
    if (!fp) return refuse('bad_public_key');
    entry.sshFingerprint = fp;
  }
  if (item.kind === 'ssh_known_hosts' && !publicFileFingerprint(text, { knownHosts: true })) return refuse('bad_known_hosts');
  if (item.kind === 'ssh_private_key' && !/-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(text)) return refuse('bad_private_key');
  if (item.kind === 'ssh_config') entry.sshHosts = sshHosts(text);
  return { entry };
}

/**
 * Reads the files the person chose for the vault. Refuses AI sign-in files, links, junctions, paths out of the profile
 * (relative ones), alternate data streams, and anything over the limits. Pairs `id_x` with `id_x.pub` by `pairId`.
 * Returns { entries, rejected: [{ path, kind, reason }] }; an entry's bytes are in `data` (a Buffer).
 */
async function collectSecretEntries({ items = [], homeDir, maxFileBytes = LIMITS.maxFileBytes, maxTotalBytes = LIMITS.maxTotalBytes, maxFiles = LIMITS.maxFiles, env = process.env } = {}) {
  if (typeof homeDir !== 'string' || !path.isAbsolute(homeDir)) throw failure('INVALID', '사용자 폴더 경로가 필요합니다.');
  const entries = [], rejected = [], seen = new Set();
  let total = 0;
  for (const item of items) {
    // One file locked or gone (EACCES · EBUSY · ENOENT) is that item's refusal, not the end of the whole collection (GA22).
    let r;
    try { r = await readItem(item, homeDir, { maxFileBytes }, env); } catch (e) { r = { reason: 'unreadable', error: e?.code || 'FAILED' }; }
    const where = item?.path ?? null;
    if (!r.entry) { rejected.push({ path: where, kind: item?.kind ?? null, reason: r.reason, ...(r.error ? { error: r.error } : {}) }); continue; }
    // r5 GE5: the same file by the name the disk gives it (case kept): `.env` and `.ENV` in a case-sensitive folder are two.
    const key = await canonicalPath(r.entry.originalPath);
    if (seen.has(key)) continue;
    if (entries.length >= maxFiles) { rejected.push({ path: where, kind: item.kind, reason: 'too_many' }); r.entry.data.fill(0); continue; }
    if (total + r.entry.size > maxTotalBytes) { rejected.push({ path: where, kind: item.kind, reason: 'total_limit' }); r.entry.data.fill(0); continue; }
    seen.add(key); total += r.entry.size; entries.push(r.entry);
  }
  pairKeys(entries);
  return { entries, rejected };
}

/**
 * Reads again, from the disk, every file a stored vault noted (`lastSecretVault.sealedFiles`) — for the automatic reseal
 * right before a backup or a fill (2026-12-05). Every rule `collectSecretEntries` reads by holds the same (readItem: no
 * link or junction on the way, a plain file, no alternate stream, no sign-in file by path — the given profile, this
 * account's profile and CODEX_HOME — nor by content, the size limits, the SSH formats), and each entry keeps the place it
 * was sealed from (`base`, `relPath`, `rootId`). All or nothing: a note from an older vault (r1 ~ r3, without `kind` ·
 * `base` · `relPath`), any file refused (gone, link, unreadable, too large, a sign-in file …) or a count that does not
 * match ends it with every byte read wiped — a file gone from the disk is never quietly dropped from the vault.
 * Returns { entries } or { refused: { path, reason } }.
 */
async function recollectSealedEntries(sealedFiles, { homeDir = os.homedir(), env = process.env, maxFileBytes = LIMITS.maxFileBytes, maxTotalBytes = LIMITS.maxTotalBytes, maxFiles = LIMITS.maxFiles } = {}) {
  if (!Array.isArray(sealedFiles) || !sealedFiles.length) return { refused: { path: null, reason: 'no_notes' } };
  if (typeof homeDir !== 'string' || !path.isAbsolute(homeDir)) return { refused: { path: null, reason: 'invalid' } };
  for (const f of sealedFiles) {
    if (!f || typeof f.path !== 'string' || !path.isAbsolute(f.path) || f.path.split(/[\\/]/).includes('..') || !KINDS.has(f.kind) || !['profile', 'mapped'].includes(f.base)
      || typeof f.relPath !== 'string' || !f.relPath || (f.base === 'profile' && !safeRel(f.relPath)) || (f.rootId !== undefined && typeof f.rootId !== 'string')) return { refused: { path: f?.path ?? null, reason: 'old_notes' } };
  }
  if (sealedFiles.length > maxFiles) return { refused: { path: null, reason: 'too_many' } };
  const entries = [], seen = new Set();
  const stop = (p, reason) => { wipe(entries); entries.length = 0; return { refused: { path: p, reason } }; };
  let total = 0;
  for (const f of sealedFiles) {
    const abs = path.resolve(f.path);
    // Both profiles: the one handed in and this account's own, plus the profile relPath itself (r3 GB4).
    if (isAiLoginPath(abs, { homeDir, env }) || isAiLoginPath(abs, { homeDir: os.homedir(), env })
      || (f.base === 'profile' && (isAiLoginPath(path.resolve(homeDir, ...f.relPath.split('/')), { homeDir, env }) || isAiLoginPath(path.resolve(os.homedir(), ...f.relPath.split('/')), { homeDir: os.homedir(), env })))) return stop(abs, 'ai_login_token');
    let r;
    try { r = await readItem({ kind: f.kind, path: abs }, homeDir, { maxFileBytes }, env); } catch (e) { r = { reason: 'unreadable', error: e?.code || 'FAILED' }; }
    if (!r.entry) return stop(abs, r.reason);
    const key = await canonicalPath(r.entry.originalPath).catch(() => null);
    if (!key || seen.has(key)) { r.entry.data.fill(0); return stop(abs, 'duplicate'); }
    if (total + r.entry.size > maxTotalBytes) { r.entry.data.fill(0); return stop(abs, 'total_limit'); }
    // Kept where it was sealed from, as it was checked then.
    r.entry.base = f.base; r.entry.relPath = f.relPath;
    if (f.rootId) r.entry.rootId = f.rootId; else delete r.entry.rootId;
    seen.add(key); total += r.entry.size; entries.push(r.entry);
  }
  if (entries.length !== sealedFiles.length) return stop(null, 'count_mismatch');
  pairKeys(entries);
  return { entries };
}

/** SSH 열쇠 쌍: the private key `x` and the public key `x.pub` beside it share one pairId. */
function pairKeys(entries) {
  const low = p => process.platform === 'win32' ? p.toLowerCase() : p;
  for (const pub of entries.filter(e => e.kind === 'ssh_public_key' && /\.pub$/i.test(e.originalPath))) {
    const stem = low(pub.originalPath.slice(0, -4));
    const priv = entries.find(e => e.kind === 'ssh_private_key' && low(e.originalPath) === stem && !e.pairId);
    if (priv) { const id = 'pair-' + sha256('synk-ssh-pair:' + stem).slice(0, 16); priv.pairId = id; pub.pairId = id; }
  }
}

const vaultAad = v => Buffer.from([FORMAT, 1, v.repositoryId, v.deviceId, v.keyId, v.createdAt, v.itemCount, v.totalBytes].join('|'));
const ENTRY_KEYS = ['kind', 'pairId', 'base', 'rootId', 'relPath', 'originalPath', 'size', 'sha256', 'mtime', 'sshFingerprint', 'sshHosts'];

/**
 * The vault key to seal or open with, as a copy the caller wipes: derived from the paper code (`recoveryCode`), or the key
 * itself (`secretVaultKey`, 32 bytes — this PC's DPAPI copy for the automatic reseal). Never both (INVALID). A `keyId`
 * given that is not the key's is KEY_MISMATCH. The caller's buffer is never changed.
 */
function resolveVaultKey({ recoveryCode, secretVaultKey, keyId, repositoryId } = {}) {
  if (recoveryCode !== undefined && secretVaultKey !== undefined) throw failure('INVALID', '복구 코드와 금고 열쇠는 함께 줄 수 없습니다.');
  let key, id;
  if (secretVaultKey === undefined) {
    const k = deriveKeys(recoveryCode, repositoryId);
    k.backupWrapKey.fill(0);
    key = k.secretVaultKey; id = k.keyId;
  } else {
    if (typeof repositoryId !== 'string' || !REPO.test(repositoryId)) throw failure('INVALID', '저장소 번호가 올바르지 않습니다.');
    if (!Buffer.isBuffer(secretVaultKey) || secretVaultKey.length !== 32) throw failure('INVALID', '금고 열쇠가 올바르지 않습니다.');
    key = Buffer.from(secretVaultKey); id = keyIdForVaultKey(key);
  }
  if (keyId !== undefined && keyId !== id) { key.fill(0); throw failure('KEY_MISMATCH', '이 금고 열쇠의 번호가 맞지 않습니다.'); }
  return { secretVaultKey: key, keyId: id };
}

/** Seals the entries (gzip, then AES-256-GCM with the vault key — from the code or given; every header field is in the AAD). */
function encryptSecretVault({ entries, recoveryCode, secretVaultKey: givenKey, keyId: givenKeyId, repositoryId, deviceId, createdAt } = {}) {
  if (!Array.isArray(entries)) throw failure('INVALID', '금고에 넣을 항목이 없습니다.');
  if (typeof deviceId !== 'string' || !DEVICE.test(deviceId)) throw failure('INVALID', '기기 번호가 올바르지 않습니다.');
  const at = isoTime(createdAt, new Date().toISOString());
  const { secretVaultKey, keyId } = resolveVaultKey({ recoveryCode, secretVaultKey: givenKey, keyId: givenKeyId, repositoryId });
  let packed = null;
  try {
    const list = entries.map(e => {
      if (!KINDS.has(e.kind) || !Buffer.isBuffer(e.data) && typeof e.dataBase64 !== 'string') throw failure('INVALID', '금고 항목이 올바르지 않습니다.');
      const data = Buffer.isBuffer(e.data) ? e.data : Buffer.from(e.dataBase64, 'base64');
      const out = {};
      for (const k of ENTRY_KEYS) if (e[k] !== undefined) out[k] = e[k];
      out.size = data.length; out.sha256 = sha256(data); out.dataBase64 = data.toString('base64');
      return out;
    });
    const head = { format: FORMAT, version: 1, repositoryId, deviceId, keyId, createdAt: at, itemCount: list.length, totalBytes: list.reduce((n, e) => n + e.size, 0) };
    packed = zlib.gzipSync(Buffer.from(JSON.stringify({ schema: 1, deviceId, createdAt: at, entries: list }), 'utf8'));
    const nonce = crypto.randomBytes(12);
    const c = crypto.createCipheriv('aes-256-gcm', secretVaultKey, nonce);
    c.setAAD(vaultAad(head));
    const ciphertext = Buffer.concat([c.update(packed), c.final()]);
    return { ...head, nonce: nonce.toString('base64'), tag: c.getAuthTag().toString('base64'), ciphertext: ciphertext.toString('base64') };
  } finally { secretVaultKey.fill(0); if (packed) packed.fill(0); }
}

function readEnvelope(v) {
  if (typeof v === 'string' || Buffer.isBuffer(v)) { try { v = JSON.parse(String(v).replace(/^\uFEFF/, '')); } catch { throw failure('INVALID', '금고 파일을 읽지 못했습니다.'); } }
  const keys = ['format', 'version', 'repositoryId', 'deviceId', 'keyId', 'createdAt', 'itemCount', 'totalBytes', 'nonce', 'tag', 'ciphertext'];
  if (!v || typeof v !== 'object' || Object.keys(v).length !== keys.length || !keys.every(k => k in v) || v.format !== FORMAT || v.version !== 1
    || typeof v.repositoryId !== 'string' || !REPO.test(v.repositoryId) || typeof v.deviceId !== 'string' || !DEVICE.test(v.deviceId)
    || typeof v.keyId !== 'string' || !KEY_ID.test(v.keyId) || !Number.isSafeInteger(v.itemCount) || v.itemCount < 0
    || !Number.isSafeInteger(v.totalBytes) || v.totalBytes < 0 || [v.nonce, v.tag, v.ciphertext].some(x => typeof x !== 'string' || !B64.test(x))) throw failure('INVALID', '금고 파일이 올바르지 않습니다.');
  isoTime(v.createdAt);
  return v;
}

/**
 * Opens a vault in memory. Codes: REPO_MISMATCH (another repository), BAD_CODE / BAD_CHECKSUM (mistyped code),
 * KEY_MISMATCH (a valid code, but not the one that made this vault — an older or another device's), AUTH_FAILED
 * (the vault was changed), INVALID. Returns { deviceId, createdAt, keyId, entries } with each entry's bytes in `data`.
 */
function decryptSecretVault(vaultEnvelope, { recoveryCode, secretVaultKey: givenKey, keyId: givenKeyId, repositoryId } = {}) {
  const v = readEnvelope(vaultEnvelope);
  if (repositoryId !== undefined && repositoryId !== v.repositoryId) throw failure('REPO_MISMATCH', '다른 저장소의 금고입니다.');
  const { secretVaultKey, keyId } = resolveVaultKey({ recoveryCode, secretVaultKey: givenKey, keyId: givenKeyId, repositoryId: v.repositoryId });
  let packed;
  try {
    if (keyId !== v.keyId) throw failure('KEY_MISMATCH', '이 금고를 만든 복구 코드가 아닙니다. 예전 코드나 다른 기기의 코드인지 확인해 주세요.');
    const nonce = Buffer.from(v.nonce, 'base64'), tag = Buffer.from(v.tag, 'base64');
    if (nonce.length !== 12 || tag.length !== 16) throw failure('INVALID', '금고 파일이 올바르지 않습니다.');
    try {
      const d = crypto.createDecipheriv('aes-256-gcm', secretVaultKey, nonce);
      d.setAAD(vaultAad(v)); d.setAuthTag(tag);
      packed = Buffer.concat([d.update(Buffer.from(v.ciphertext, 'base64')), d.final()]);
    } catch { throw failure('AUTH_FAILED', '금고가 바뀌었거나 손상되었습니다.'); }
  } finally { secretVaultKey.fill(0); }
  let payload;
  try {
    const plain = zlib.gunzipSync(packed, { maxOutputLength: 64 * 1024 * 1024 });
    payload = JSON.parse(plain.toString('utf8')); plain.fill(0);
  } catch { throw failure('INVALID', '금고 내용을 읽지 못했습니다.'); } finally { packed.fill(0); }
  if (!payload || payload.schema !== 1 || payload.deviceId !== v.deviceId || payload.createdAt !== v.createdAt || !Array.isArray(payload.entries) || payload.entries.length !== v.itemCount) throw failure('INVALID', '금고 내용이 머리말과 맞지 않습니다.');
  let total = 0;
  const entries = payload.entries.map(e => {
    if (!e || !KINDS.has(e.kind) || typeof e.dataBase64 !== 'string' || typeof e.relPath !== 'string' || !['profile', 'mapped'].includes(e.base)) throw failure('INVALID', '금고 항목이 올바르지 않습니다.');
    const data = Buffer.from(e.dataBase64, 'base64');
    if (data.length !== e.size || sha256(data) !== e.sha256) throw failure('INVALID', '금고 항목의 내용이 맞지 않습니다.');
    total += data.length;
    const { dataBase64, ...rest } = e;
    return { ...rest, data };
  });
  if (total !== v.totalBytes) throw failure('INVALID', '금고 내용의 크기가 맞지 않습니다.');
  return { deviceId: v.deviceId, createdAt: v.createdAt, keyId: v.keyId, entries };
}

function summary(entries) {
  const out = { sshPublicKeys: [], sshPrivateKeys: [], sshHosts: [], envFiles: [], otherFiles: [] };
  for (const e of entries) {
    if (e.kind === 'ssh_public_key') out.sshPublicKeys.push({ relPath: e.relPath, fingerprint: (e.data && sshFingerprint(e.data.toString('utf8'))) || e.sshFingerprint || null, pairId: e.pairId || null });
    else if (e.kind === 'ssh_private_key') out.sshPrivateKeys.push({ relPath: e.relPath, pairId: e.pairId || null });
    else if (e.kind === 'ssh_config') { for (const h of e.sshHosts || sshHosts(e.data?.toString('utf8') || '')) if (!out.sshHosts.includes(h)) out.sshHosts.push(h); out.otherFiles.push({ kind: e.kind, relPath: e.relPath }); }
    else if (e.kind === 'env_file') out.envFiles.push(e.base === 'mapped' ? e.originalPath : e.relPath);
    else out.otherFiles.push({ kind: e.kind, relPath: e.base === 'mapped' ? e.originalPath : e.relPath });
  }
  return out;
}
const wipe = entries => { for (const e of entries) if (Buffer.isBuffer(e.data)) e.data.fill(0); };

/** 분실 · 도난: opens the vault in memory only and lists what to revoke and reissue. Nothing is written to disk. */
function inspectSecretVault(vaultEnvelope, opts = {}) {
  const opened = decryptSecretVault(vaultEnvelope, opts);
  try { return { deviceId: opened.deviceId, createdAt: opened.createdAt, keyId: opened.keyId, ...summary(opened.entries) }; } finally { wipe(opened.entries); }
}

// ---- 주인만 쓰는 파일 놓기 (2.4 「소유자 전용 ACL」).
const systemTool = name => path.join(process.env.SystemRoot || process.env.windir || 'C:\\Windows', 'System32', name);
const run = (file, args) => new Promise(resolve => execFile(file, args, { windowsHide: true, encoding: 'latin1', timeout: 30000 }, (err, stdout) => resolve({ code: err ? (typeof err.code === 'number' ? err.code : -1) : 0, stdout: String(stdout || '') })));
/** The current user's SID from whoami (no parsing of localized words: the SID is the only `S-1-…` on the line), and the name before it. */
async function currentUser(runner = run) {
  const r = await runner(systemTool('whoami.exe'), ['/user', '/fo', 'csv', '/nh']);
  const m = r.code === 0 && /"?(S-1-\d+(?:-\d+)+)"?\s*$/m.exec(r.stdout.trim());
  if (!m) throw failure('ACL_FAILED', '현재 사용자를 확인하지 못했습니다.');
  const n = /^\s*"([^"]+)"\s*,/m.exec(r.stdout);
  return { sid: m[1], name: n ? n[1] : null };
}
async function currentSid(runner = run) { return (await currentUser(runner)).sid; }
/** The staging folder beside the target: random, never an existing one. */
const stageName = dir => path.join(dir, `~synk-sv-stage-${crypto.randomBytes(8).toString('hex')}`);
// A drive that cannot make a hard link: a secret is refused there (no rename, no making the target itself, GA4 · GA9).
const NO_LINK = new Set(['EXDEV', 'ENOSYS', 'EPERM', 'ENOTSUP', 'EOPNOTSUPP']);

/**
 * Makes `placeOwnerOnlyFile(target, data, { syncRoots, backupSources })` (GA4 · GA8 · GA9, r3 GB3 · GB5 · GB8 · GB9):
 * 1. before anything is written: the target's folder chain has no link, the folder as the file system really names it
 *    (canonicalPath: 8.3 short names, subst) is outside every sync and backed-up folder (compared real against real),
 *    and its (dev, ino) is noted;
 * 2. an empty staging folder `~synk-sv-stage-<hex>` is made in it and, before any file exists in it, given owner-only
 *    access that its files inherit (Windows: `icacls <stage> /inheritance:r /grant:r *SID:(OI)(CI)(F)` must exit 0;
 *    elsewhere chmod 700) — so a file made there is owner-only from the moment the kernel creates it;
 * 3. the staging folder is still the one made (its (dev, ino)), the target's folder is still the one checked (its
 *    (dev, ino)), no link is on the way and the staging folder's real path is the checked folder's real path plus its name;
 * 4. the file is made there with `wx`, made explicitly owner-only too (Windows: `/inheritance:r /grant:r *SID:(R,W)`),
 *    written and synced — a sync error other than EINVAL · ENOTSUP (the drive cannot sync) fails the placing (GB8) — and
 *    closed;
 * 5. it is put in place with a hard link (the same file, its owner-only access with it; an existing target is never
 *    replaced: EEXIST), and the placed file's real path must then be the checked folder's real path plus its name and
 *    outside the sync and backed-up folders: if not, nothing is removed by name (another program may own what stands
 *    there) and PLACED_ELSEWHERE is told. The staging folder always goes in `finally`.
 * Every vault file is placed this way, public keys and known_hosts too (GB5 · GB9): there is no plain-file branch. A drive
 * without hard links refuses them all with UNSUPPORTED_VOLUME_NO_ACL (never a rename, never a target made empty first).
 * A process of the same user swapping a parent folder between these checks and the link is outside what this layer
 * stops (it could read the restored file anyway); an atomic, handle-based placing is the Tauri host's hook.
 * Returns { placed, dev, ino, size } of the file placed (read from its own handle, not by name).
 */
function makePlaceOwnerOnlyFile({ platform = process.platform, runner = run, link = fs.link } = {}) {
  let sid = null, me = null;
  const owner = async () => { if (!sid) ({ sid, name: me } = await currentUser(runner)); return sid; };
  const icacls = async (p, grant) => {
    const r = await runner(systemTool('icacls.exe'), [p, '/inheritance:r', '/grant:r', `*${await owner()}:${grant}`]);
    if (r.code !== 0) throw failure('ACL_FAILED', '주인만 쓰는 권한을 걸지 못했습니다.');
    // r5 GE2: `/inheritance:r` drops inherited entries and `/grant:r` replaces only the owner's: another account's explicit
    // entry (such as BUILTIN\Administrators stamped by CREATOR OWNER when elevated on Windows) would stay.
    // Remove any remaining non-owner explicit ACE once and re-verify that only the owner remains.
    const mine = [sid, '*' + sid, ...(me ? [me] : [])].map(x => ' ' + x.toLowerCase());
    const extraPrincipals = stdout => {
      const out = [], seen = new Set();
      const prefix = p.toLowerCase();
      for (const line of String(stdout || '').split(/\r?\n/)) {
        const m = /^(.*?):((?:\([^)]*\))+)\s*$/.exec(line);
        if (!m) continue;
        let raw = m[1];
        if (raw.toLowerCase().startsWith(prefix) && /\s/.test(raw[p.length] || '')) raw = raw.slice(p.length);
        const acct = raw.trim();
        if (!mine.some(x => (' ' + acct).toLowerCase().endsWith(x))) {
          const key = acct.toLowerCase();
          if (!seen.has(key)) { seen.add(key); out.push(acct); }
        }
      }
      return out;
    };
    let q = await runner(systemTool('icacls.exe'), [p]);
    if (q.code !== 0) throw failure('ACL_FAILED', '주인만 쓰는 권한을 확인하지 못했습니다.');
    let extras = extraPrincipals(q.stdout);
    if (extras.length) {
      const removable = extras.filter(acct => acct && /^[\x20-\x7e]+$/.test(acct));
      if (removable.length) {
        const rmArgs = [p, '/inheritance:r'];
        for (const acct of removable) rmArgs.push('/remove', /^S-1-\d+(?:-\d+)+$/i.test(acct) ? '*' + acct : acct);
        rmArgs.push('/grant:r', `*${sid}:${grant}`);
        const c = await runner(systemTool('icacls.exe'), rmArgs);
        if (c.code !== 0) throw failure('ACL_FAILED', '주인 말고 다른 계정의 권한을 지우지 못했습니다.');
        q = await runner(systemTool('icacls.exe'), [p]);
        if (q.code !== 0) throw failure('ACL_FAILED', '주인만 쓰는 권한을 확인하지 못했습니다.');
        extras = extraPrincipals(q.stdout);
      }
    }
    if (extras.length) throw failure('ACL_FAILED', '주인 말고 다른 계정의 권한이 남아 있어 비밀 파일을 놓지 않았습니다.');
  };
  const protectStage = async dir => { if (platform === 'win32') await icacls(dir, '(OI)(CI)(F)'); else await fs.chmod(dir, 0o700); };
  const protectFile = async (file, fh) => { if (platform === 'win32') await icacls(file, '(R,W)'); else await fh.chmod(0o600); };
  /** Writes `data` through one handle opened with `wx` and mode 600; returns that handle's stat. */
  const writeNew = async (file, data, { before } = {}) => {
    const fh = await fs.open(file, 'wx', 0o600);
    try {
      if (before) await before(fh);
      await fh.writeFile(data);
      // A drive that cannot sync says EINVAL or ENOTSUP; any other sync error (EIO, ENOSPC …) is a failed placing (GB8).
      try { await fh.sync(); } catch (e) { if (e?.code !== 'EINVAL' && e?.code !== 'ENOTSUP') throw e; }
      return await fh.stat({ bigint: true });
    } finally { await fh.close(); }
  };
  const taken = e => e.code === 'EEXIST' || e.code === 'EISDIR' ? failure('EXISTS', '이미 같은 이름의 파일이 있습니다.') : e;
  const changed = () => failure('CHANGED', '놓을 자리가 바뀌었습니다.');
  return async function placeOwnerOnlyFile(target, data, { syncRoots = [], backupSources = [] } = {}) {
    const dir = path.dirname(target);
    await assertNoLinks(dir);
    const dirStat = await fs.lstat(dir, { bigint: true }).catch(e => { if (e.code === 'ENOENT' || e.code === 'ENOTDIR') return null; throw e; });
    if (!dirStat || !dirStat.isDirectory()) throw failure('MISSING_PARENT', '놓을 폴더가 없습니다.');
    const canonDir = await canonicalPath(dir);
    const roots = await canonicalRoots([...(Array.isArray(syncRoots) ? syncRoots : []), ...(Array.isArray(backupSources) ? backupSources : [])]);
    const unsafe = p => roots.some(r => within(p, r));
    if (unsafe(dir) || unsafe(canonDir)) throw failure('UNSAFE_TARGET', '동기화하거나 백업하는 폴더에는 비밀 파일을 놓지 않습니다.');
    const stage = stageName(dir);
    await fs.mkdir(stage, { mode: 0o700 });
    let made = null;
    try {
      made = await fs.lstat(stage, { bigint: true });
      await protectStage(stage);
      // Still the folder this run made (not swapped for a link while its access was being set), still in the folder checked.
      const now = await fs.lstat(stage, { bigint: true });
      if (now.isSymbolicLink() || !now.isDirectory() || now.ino !== made.ino || now.dev !== made.dev) throw changed();
      const dirNow = await fs.lstat(dir, { bigint: true });
      if (dirNow.isSymbolicLink() || !dirNow.isDirectory() || dirNow.ino !== dirStat.ino || dirNow.dev !== dirStat.dev) throw changed();
      await assertNoLinks(stage);
      if (!samePath(await canonicalPath(stage), path.join(canonDir, path.basename(stage)))) throw changed();
      const staged = path.join(stage, 'f');
      const fst = await writeNew(staged, data, { before: fh => protectFile(staged, fh) });
      try { await link(staged, target); }
      catch (e) {
        if (!NO_LINK.has(e.code)) throw taken(e);
        throw failure('UNSUPPORTED_VOLUME_NO_ACL', '이 드라이브에서는 주인만 읽는 파일을 안전하게 놓을 수 없습니다.');
      }
      // Where it really went: told, never removed by name (GB3 · Fable 축 3).
      const placedReal = await realpathNative(target).catch(() => null);
      if (!placedReal || !samePath(placedReal, path.join(canonDir, path.basename(target))) || unsafe(placedReal)) throw failure('PLACED_ELSEWHERE', '파일이 예상한 경로와 다른 곳에 놓였습니다.');
      return { placed: target, dev: fst.dev, ino: fst.ino, size: fst.size };
    } finally {
      // r5 GE1: only the folder this run made is removed — one swapped in its place is someone else's.
      const cur = made && await fs.lstat(stage, { bigint: true }).catch(() => null);
      if (cur && !cur.isSymbolicLink() && cur.isDirectory() && cur.dev === made.dev && cur.ino === made.ino) await fs.rm(stage, { recursive: true, force: true }).catch(() => {});
    }
  };
}
const defaultPlaceOwnerOnlyFile = makePlaceOwnerOnlyFile();

const exists = p => fs.lstat(p).then(() => true, e => e.code === 'ENOENT' ? false : true);
const safeRel = rel => typeof rel === 'string' && rel && !rel.startsWith('/') && !/^[A-Za-z]:/.test(rel) && !rel.split(/[\\/]/).some(x => x === '..' || x === '') && !rel.includes(':');

/**
 * Puts the vault's files on this PC. `reason: 'lost_or_stolen'` without `allowOnLost` writes nothing and returns the
 * revoke list. Nothing existing is replaced; a mapped file (.env) goes where `mapPath(originalPath, entry)` says, never
 * into a sync or backed-up folder nor a folder that is not there. Every sync folder this PC tells of (discoverSyncRoots:
 * OneDrive, SyncRootManager, Dropbox info.json) is always among the sync roots, whatever `syncRoots` names (GA11; only a
 * test turns that off with `useDefaultSyncRoots: false`), and places are compared as the file system really names them
 * (canonicalPath — GB3). A subscription sign-in file is never put back, whatever an older vault holds (GB4: by its path
 * and by its content), and every file is placed owner-only (GB5 · GB9).
 * A key pair (GA10): both targets must be free before either is placed; the public key goes first and the private key
 * only after it. A public key that fails keeps the private key back. A private key that fails after its public key
 * went is never answered by deleting anything by name (another program may own that path by then): the pair is told
 * as it is in `pairs` — { status: 'partial_concurrent', code: 'PAIR_CONCURRENT_CONFLICT', placed, failed } when the
 * private key's place was taken meanwhile, `partial` · PAIR_PARTIAL_PLACED for any other failure.
 * Returns { blocked: false, results: [{ kind, relPath, target, status }], pairs, restored, status } — status restored ·
 * skipped_exists · skipped_unsafe_target · skipped_missing_parent · skipped_unmapped · skipped_pair · failed.
 */
async function restoreSecretVault(vaultEnvelope, { recoveryCode, repositoryId, reason, allowOnLost = false, homeDir, mapPath, syncRoots = [], useDefaultSyncRoots = true, backupSources = [], placeOwnerOnlyFile = defaultPlaceOwnerOnlyFile, env = process.env, platform, readFile, regQuery, strictSyncRoots = false, onlyRelPaths } = {}) {
  if (onlyRelPaths !== undefined && (!Array.isArray(onlyRelPaths) || onlyRelPaths.some(x => typeof x !== 'string' || !x))) throw failure('INVALID', '꺼낼 파일 목록이 올바르지 않습니다.');
  if (reason === 'lost_or_stolen' && allowOnLost !== true) return { blocked: true, reason: 'lost_or_stolen', inspect: inspectSecretVault(vaultEnvelope, { recoveryCode, repositoryId }) };
  if (typeof homeDir !== 'string' || !path.isAbsolute(homeDir)) throw failure('INVALID', '사용자 폴더 경로가 필요합니다.');
  const opened = decryptSecretVault(vaultEnvelope, { recoveryCode, repositoryId });
  try {
    const sync = [...(Array.isArray(syncRoots) ? syncRoots : []),
      ...(useDefaultSyncRoots === false ? [] : await discoverSyncRoots({ env, homeDir, strict: strictSyncRoots === true, ...(platform ? { platform } : {}), ...(readFile ? { readFile } : {}), ...(regQuery ? { regQuery } : {}) }))].filter(r => typeof r === 'string' && path.isAbsolute(r));
    const backups = (Array.isArray(backupSources) ? backupSources : []).filter(r => typeof r === 'string' && path.isAbsolute(r));
    const roots = await canonicalRoots([...sync, ...backups]);
    const unsafe = p => insideAny(p, roots);
    // Only the SSH files may have their ~/.ssh folder made for them; a project's .env or key file never makes its folder (GA9).
    const sshDir = path.resolve(homeDir, '.ssh');
    const makesFolder = (e, target) => SSH_KINDS.has(e.kind) && e.base === 'profile' && samePath(path.dirname(target), sshDir);
    // Where each entry goes, and whether it may.
    const plans = [];
    // GB1 · GB8: a list of relPaths puts back only those entries (the files an earlier restore skipped); the rest is not touched.
    const only = Array.isArray(onlyRelPaths) ? new Set(onlyRelPaths) : null;
    for (const e of opened.entries) {
      if (only && !only.has(e.relPath)) continue;
      const plan = { entry: e, result: { kind: e.kind, relPath: e.relPath, target: null, status: null } };
      plans.push(plan);
      // A sign-in file an older vault may hold: never put back (GB4), by where it was, where it would go, or what it is.
      const loginAt = p => isAiLoginPath(p, { homeDir, env });
      if ((e.base === 'profile' && loginAt(path.resolve(homeDir, ...String(e.relPath).split('/')))) || loginAt(e.originalPath) || isAiLoginContent(e.data)) { plan.result.status = 'skipped_unsafe_target'; continue; }
      let target = null;
      if (e.base === 'profile') {
        if (!safeRel(e.relPath)) { plan.result.status = 'skipped_unsafe_target'; continue; }
        target = path.resolve(homeDir, ...e.relPath.split('/'));
        if (!within(target, homeDir)) { plan.result.status = 'skipped_unsafe_target'; continue; }
      } else {
        const mapped = typeof mapPath === 'function' ? await mapPath(e.originalPath, e) : null;
        if (typeof mapped !== 'string' || !mapped) { plan.result.status = 'skipped_unmapped'; continue; }
        if (!path.isAbsolute(mapped) || hasStream(mapped)) { plan.result.status = 'skipped_unsafe_target'; continue; }
        target = path.resolve(mapped);
      }
      plan.result.target = target;
      if (loginAt(target) || await unsafe(target)) { plan.result.status = 'skipped_unsafe_target'; continue; }
      try { await assertNoLinks(path.dirname(target)); } catch (err) { if (err.code !== 'LINKED_PATH') throw err; plan.result.status = 'skipped_unsafe_target'; continue; }
      if (!makesFolder(e, target)) {
        const parent = await fs.lstat(path.dirname(target)).catch(() => null);
        if (!parent || !parent.isDirectory()) { plan.result.status = 'skipped_missing_parent'; continue; }
      }
      if (await exists(target)) plan.result.status = 'skipped_exists';
    }
    // A pair goes together: one side not free keeps the other back, before anything is placed (r4 GD6) —
    // - the public key already there as a plain file (no link) whose bytes are the vault's own (an earlier restore placed
    //   it, or it was kept apart): it stays `skipped_exists` and only the private key, still free, is placed;
    // - anything else (another public key, an unsafe place, no folder …): the free side is `skipped_pair`, with the real
    //   reason — the other side's status — in `reason`.
    const pairs = new Map();
    for (const p of plans) if (p.entry.pairId) { if (!pairs.has(p.entry.pairId)) pairs.set(p.entry.pairId, []); pairs.get(p.entry.pairId).push(p); }
    const sameBytes = async p => { try { const now = await fileNow(p.result.target); return now.sha256 === p.entry.sha256; } catch { return false; } };
    for (const group of pairs.values()) {
      const held = group.find(p => p.result.status);
      if (!held) continue;
      const pub = group.find(p => p.entry.kind === 'ssh_public_key'), priv = group.find(p => p.entry.kind === 'ssh_private_key');
      if (group.length === 2 && pub && priv && pub.result.status === 'skipped_exists' && priv.result.status === null && await sameBytes(pub)) { pub.keptExisting = true; continue; }
      for (const p of group) if (!p.result.status) { p.result.status = 'skipped_pair'; p.result.reason = held.result.status; }
    }
    const placeOne = async p => {
      const dir = path.dirname(p.result.target);
      if (makesFolder(p.entry, p.result.target) && !(await exists(dir))) { await fs.mkdir(dir, { recursive: true }); await assertNoLinks(dir); }
      // Every vault file is owner-only (GB5 · GB9); the placing checks the real folder against the same roots (GB3).
      await placeOwnerOnlyFile(p.result.target, p.entry.data, { ownerOnly: true, syncRoots: sync, backupSources: backups });
    };
    const failed = (p, err) => { p.result.status = err?.code === 'EXISTS' ? 'skipped_exists' : err?.code === 'UNSAFE_TARGET' ? 'skipped_unsafe_target' : 'failed'; p.result.error = err?.code || 'FAILED'; };
    const pairOutcomes = [];
    for (const [pairId, group] of pairs) {
      if (group.some(p => p.result.status && !p.keptExisting)) continue;
      const todo = group.filter(p => !p.keptExisting), kept = group.filter(p => p.keptExisting).map(p => p.result.relPath);
      // Public first (nothing secret on disk if it fails), private after.
      const ordered = [...todo].sort((a, b) => (a.entry.kind === 'ssh_private_key' ? 1 : 0) - (b.entry.kind === 'ssh_private_key' ? 1 : 0));
      const placed = [];
      for (const p of ordered) {
        try { await placeOne(p); p.result.status = 'restored'; placed.push(p); }
        catch (err) {
          failed(p, err);
          const rest = todo.filter(q => !q.result.status);
          for (const q of rest) { q.result.status = 'skipped_pair'; q.result.error = 'PAIR_HELD_BACK'; }
          if (placed.length) {
            // Never undone by name: what stands at that path now may be someone else's (GA10).
            const conflict = err?.code === 'EXISTS';
            const outcome = { pairId, status: conflict ? 'partial_concurrent' : 'partial', code: conflict ? 'PAIR_CONCURRENT_CONFLICT' : 'PAIR_PARTIAL_PLACED',
              placed: placed.map(q => q.result.relPath), failed: [p, ...rest].map(q => q.result.relPath) };
            for (const q of placed) q.result.pairPartial = outcome.code;
            pairOutcomes.push(outcome);
          } else pairOutcomes.push({ pairId, status: 'not_placed', code: 'PAIR_NOT_PLACED', placed: [], failed: [p, ...rest].map(q => q.result.relPath), ...(kept.length ? { kept } : {}) });
          break;
        }
      }
      if (placed.length === todo.length) pairOutcomes.push({ pairId, status: 'restored', code: null, placed: placed.map(q => q.result.relPath), failed: [], ...(kept.length ? { kept } : {}) });
    }
    for (const p of plans) {
      if (p.result.status || p.entry.pairId) continue;
      try { await placeOne(p); p.result.status = 'restored'; } catch (err) { failed(p, err); }
    }
    const results = plans.map(p => p.result);
    const partial = pairOutcomes.find(o => o.status === 'partial_concurrent') || pairOutcomes.find(o => o.status === 'partial');
    return { blocked: false, results, pairs: pairOutcomes, restored: results.filter(r => r.status === 'restored').length,
      status: partial ? partial.status : 'done', ...(partial ? { code: partial.code } : {}) };
  } finally { wipe(opened.entries); }
}

/** The vault's name inside its restic snapshot, and the snapshot's tags (beside the app's and the vault's). */
function snapshotFilename(deviceId) {
  if (typeof deviceId !== 'string' || !DEVICE.test(deviceId)) throw failure('INVALID', '기기 번호가 올바르지 않습니다.');
  return `synk-secret-vault-${deviceId}.enc`;
}
/** `key:<keyId>` tells which recovery code a vault snapshot opens with, without opening it (GA20). */
function snapshotTags(deviceId, keyId) {
  snapshotFilename(deviceId);
  if (keyId === undefined) return [TAG, `device:${deviceId}`];
  if (typeof keyId !== 'string' || !KEY_ID.test(keyId)) throw failure('INVALID', '열쇠 번호가 올바르지 않습니다.');
  return [TAG, `device:${deviceId}`, `key:${keyId}`];
}

/** The bytes at `p` now, read without following a link: { sha256 } or { gone } · { linked } (r3 GB1 · GA2). */
async function fileNow(p) {
  let st;
  try { st = await fs.lstat(p); } catch (e) { if (e.code === 'ENOENT' || e.code === 'ENOTDIR') return { gone: true }; throw e; }
  if (st.isSymbolicLink() || !st.isFile()) return { linked: true };
  const fh = await fs.open(p, 'r');
  try {
    const now = await fh.stat();
    if (!now.isFile() || (st.ino && now.ino && now.ino !== st.ino)) return { linked: true };
    const hash = crypto.createHash('sha256'), buf = Buffer.allocUnsafe(1 << 16);
    for (;;) { const { bytesRead } = await fh.read(buf, 0, buf.length, null); if (!bytesRead) break; hash.update(buf.subarray(0, bytesRead)); }
    buf.fill(0);
    return { sha256: hash.digest('hex') };
  } finally { await fh.close(); }
}

/**
 * The work of storing a vault, for an engine's own `storeSecretVault` (run inside its `operation('vault')`) and for a
 * stand-in without one. The vault is sealed for the engine's own repository: a `repositoryId` handed in that is not the
 * engine's is refused with REPO_MISMATCH before anything is sealed, stored or noted (GB2). The sealed vault is opened
 * again, and right before the upload every file in it is read once more from the disk: one that is gone, became a link
 * or changed since it was collected fails with VAULT_SOURCE_CHANGED, nothing stored, nothing noted (GB1). The stored
 * vault notes `sealedFiles` (path, sha256, size) — what each backup compares the disk with (engine checkSecretVaultStale,
 * GA2) — and clears the changed and missing notes.
 */
// The settings a stored vault writes (r4 GD9): kept before, put back when the settings file could not be written.
const VAULT_NOTES = ['secretVaultSaved', 'secretVaultPaths', 'lastSecretVault', 'secretVaultStale', 'secretVaultMissing', 'lastSecretVaultError', 'lastPlainBeforeVaultAt', 'secretVaultExcludedSince', 'secretVaultExcludedSnapshot', 'secretVaultPriorPlainGoneAt', 'secretVaultKeysRotatedAt', 'secretVaultExcludedIds', 'secretVaultKeyToken'];
// ---- 이 PC의 금고 열쇠 (2026-12-05 유호님 승인, 설계 1장 2): the vault key alone — never the paper code, never the backup
// wrap key — sealed by this PC's secret store (DPAPI) in the engine's own state folder, which no backup holds. It lets the
// next backup or fill reseal changed secret files without the paper code. Nothing of it goes to the cloud or the settings.
const KEY_FILE = 'secret-vault-key.bin';
const keyFilePath = engine => (typeof engine?.stateDir === 'string' && engine.stateDir ? path.join(engine.stateDir, KEY_FILE) : null);
const autoResealOn = engine => engine?.config?.secretVaultAutoReseal !== false;
/**
 * Removes this PC's copy of the vault key (none there is fine). Never throws by default; `strict` (turning the automatic
 * reseal off, GA1) passes on every failure but "not there" (EBUSY, EPERM, EACCES …), so the caller hears of a copy left behind.
 */
async function clearVaultKeyFile(engine, { strict = false } = {}) {
  const file = keyFilePath(engine);
  if (!file) return;
  try { await fs.rm(file, { force: true }); } catch (err) { if (strict && err?.code !== 'ENOENT') throw err; }
}
/**
 * Writes this PC's copy of the vault key: { version: 1, repositoryId, deviceId, keyId, keyToken, secretVaultKeyBase64 },
 * DPAPI-sealed. `keyToken` is the settings' `secretVaultKeyToken` of this copy (GA1): a copy whose token the settings no
 * longer hold (the reseal turned off, a copy that could not be removed) is never read again.
 */
async function writeVaultKeyFile(engine, { secretVaultKey, keyId, deviceId, keyToken = engine?.config?.secretVaultKeyToken }) {
  const file = keyFilePath(engine);
  if (!file || typeof engine.secretStore?.encrypt !== 'function') return false;
  if (!Buffer.isBuffer(secretVaultKey) || secretVaultKey.length !== 32 || keyIdForVaultKey(secretVaultKey) !== keyId) throw failure('INVALID', '금고 열쇠가 올바르지 않습니다.');
  if (typeof keyToken !== 'string' || !keyToken) throw failure('INVALID', '금고 열쇠 사본 번호가 없습니다.');
  const { atomic } = require('./paths.cjs');
  const b64 = secretVaultKey.toString('base64');
  // Told nowhere: a message that would carry it is cleaned of it while it exists (engine.clean), then forgotten.
  const secrets = Array.isArray(engine.transientSecrets) ? engine.transientSecrets : null;
  if (secrets) secrets.push(b64);
  try {
    const sealed = await engine.secretStore.encrypt(JSON.stringify({ version: 1, repositoryId: engine.config.repositoryId, deviceId, keyId, keyToken, secretVaultKeyBase64: b64 }));
    await atomic(file, sealed);
    return true;
  } finally { if (secrets) { const i = secrets.indexOf(b64); if (i >= 0) secrets.splice(i, 1); } }
}
/**
 * This PC's copy of the vault key, only when it is the one the stored vault was sealed with: version 1, this repository,
 * the vault's device and key number, the settings' current `secretVaultKeyToken` (GA1), 32 bytes whose key number is that
 * one. Anything else (none, damaged, another repository or key, a copy the settings gave up) is null — never a reason to stop a backup. Returns { secretVaultKey, keyId, deviceId } (the caller wipes it).
 */
async function readVaultKeyFile(engine) {
  const file = keyFilePath(engine), c = engine?.config;
  if (!file || !c || typeof c.secretVaultKeyToken !== 'string' || c.secretVaultKeyToken.length === 0 || typeof engine.secretStore?.decrypt !== 'function') return null;
  let o;
  try { const raw = await engine.secretStore.decrypt(await fs.readFile(file)); o = JSON.parse(Buffer.isBuffer(raw) ? raw.toString('utf8') : String(raw)); } catch { return null; }
  let buf = null;
  try {
    if (!o || typeof o !== 'object' || o.version !== 1 || typeof c.repositoryId !== 'string' || o.repositoryId !== c.repositoryId
      || typeof c.secretVaultKeyToken !== 'string' || c.secretVaultKeyToken.length === 0 || o.keyToken !== c.secretVaultKeyToken
      || typeof o.deviceId !== 'string' || !DEVICE.test(o.deviceId) || o.deviceId !== c.lastSecretVault?.deviceId
      || typeof o.keyId !== 'string' || !KEY_ID.test(o.keyId) || o.keyId !== c.lastSecretVault?.keyId
      || typeof o.secretVaultKeyBase64 !== 'string' || !B64.test(o.secretVaultKeyBase64)) return null;
    buf = Buffer.from(o.secretVaultKeyBase64, 'base64');
    if (buf.length !== 32 || keyIdForVaultKey(buf) !== o.keyId) return null;
    const out = { secretVaultKey: buf, keyId: o.keyId, deviceId: o.deviceId };
    buf = null;
    return out;
  } finally { if (buf) buf.fill(0); if (o && typeof o === 'object') o.secretVaultKeyBase64 = null; }
}

async function storeSecretVaultBody(engine, { entries, recoveryCode, secretVaultKey: givenKey, keyId: givenKeyId, repositoryId, deviceId, createdAt, host = engine.hostName || engine.config.vaultId, env = process.env, allowRemoval = false, skipKeyStore = false } = {}) {
  const { APP } = require('./engine.cjs');
  const repo = engine.config.repositoryId;
  if (repositoryId !== undefined && repositoryId !== repo) throw failure('REPO_MISMATCH', '이 백업의 저장소와 다른 저장소 번호입니다. 금고를 저장하지 않았습니다.');
  if (recoveryCode !== undefined && givenKey !== undefined) throw failure('INVALID', '복구 코드와 금고 열쇠는 함께 줄 수 없습니다.');
  if (!Array.isArray(entries) || entries.length === 0) throw failure('EMPTY_VAULT', '금고에 넣을 파일이 없어 저장하지 않았습니다.');
  // r4 GD3: whatever way the entries were made, a subscription sign-in file never goes in — by where it was, or by what it is.
  for (const e of entries) {
    const bytes = Buffer.isBuffer(e?.data) ? e.data : typeof e?.dataBase64 === 'string' ? Buffer.from(e.dataBase64, 'base64') : null;
    if (isAiLoginPath(e?.originalPath, { env }) || (bytes && isAiLoginContent(bytes))) throw failure('AI_LOGIN_FORBIDDEN', '구독 로그인 파일은 금고에 저장할 수 없습니다.');
  }
  if (typeof deviceId !== 'string' || !DEVICE.test(deviceId)) throw failure('INVALID', '기기 번호가 올바르지 않습니다.');
  // One copy of the vault key for the whole store (sealed, opened again, kept on this PC), wiped in `finally`.
  const { secretVaultKey, keyId } = resolveVaultKey({ recoveryCode, secretVaultKey: givenKey, keyId: givenKeyId, repositoryId: repo });
  try {
    return await storeSealed(engine, { entries, secretVaultKey, keyId, repo, deviceId, createdAt, host, allowRemoval, keepKey: givenKey === undefined && !skipKeyStore, APP });
  } finally { secretVaultKey.fill(0); }
}
async function storeSealed(engine, { entries, secretVaultKey, keyId, repo, deviceId, createdAt, host, allowRemoval, keepKey, APP }) {
  const v = encryptSecretVault({ entries, secretVaultKey, keyId, repositoryId: repo, deviceId, createdAt });
  // What is really inside, read back with the same key: the only source of the paths the plain backup leaves out.
  const opened = decryptSecretVault(v, { secretVaultKey, keyId, repositoryId: repo });
  let sealedPaths, sealedFiles;
  try {
    if (opened.entries.length !== entries.length) throw failure('INVALID', '금고 내용이 넣은 파일과 맞지 않습니다.');
    const placed = opened.entries.filter(e => typeof e.originalPath === 'string' && path.isAbsolute(e.originalPath));
    sealedPaths = [...new Set(placed.map(e => path.resolve(e.originalPath)))];
    // 2026-12-05: where each file was sealed from, nothing secret (kind · base · relPath · rootId) — what the automatic
    // reseal reads the same files again by (recollectSealedEntries).
    sealedFiles = placed.map(e => ({ path: path.resolve(e.originalPath), sha256: e.sha256, size: e.size, kind: e.kind, base: e.base, relPath: e.relPath, ...(e.rootId ? { rootId: e.rootId } : {}) }));
    // GB1: what goes up is what is on the disk now — a file changed since it was collected is not sealed by its old bytes.
    for (const e of placed) {
      let now;
      // r5 GE7: a parent folder turned into a link (a junction) since it was chosen is a changed place too.
      try { await assertNoLinks(path.resolve(e.originalPath)); now = await fileNow(path.resolve(e.originalPath)); } catch (err) { throw failure('VAULT_SOURCE_CHANGED', `금고에 넣을 파일을 다시 읽지 못했습니다(${err?.code || 'FAILED'}). 다시 골라 주세요.`); }
      if (now.sha256 !== e.sha256) throw failure('VAULT_SOURCE_CHANGED', '금고에 넣을 파일이 고른 뒤에 바뀌었거나 사라졌습니다. 다시 골라 주세요.');
    }
  } finally { wipe(opened.entries); }
  if (!sealedPaths.length) throw failure('EMPTY_VAULT', '금고에 넣은 파일의 자리를 확인하지 못했습니다.');
  // r5 GE5: paths compared as the disk names them (case kept). r5 GA1: a file the vault held that this seal leaves out (a
  // locked one is only `rejected` by the collection) would go back into the plain backup — refused unless asked for.
  const c = engine.config;
  const prior = (Array.isArray(c.secretVaultPaths) ? c.secretVaultPaths : []).filter(p => typeof p === 'string' && path.isAbsolute(p));
  const known = new Set(await Promise.all(prior.map(p => canonicalPath(p))));
  const sealedKeys = new Set(await Promise.all(sealedPaths.map(p => canonicalPath(p))));
  if (c.secretVaultEnabled === true && allowRemoval !== true && [...known].some(k => !sealedKeys.has(k))) throw failure('VAULT_REMOVAL_NOT_ALLOWED', '이미 금고에 있던 파일이 빠졌습니다. 잠긴 파일이 없는지 확인하거나 보호 해제를 명시적으로 선택해 주세요.');
  const added = [...sealedKeys].some(k => !known.has(k));
  const out = await engine.run(['backup', '--stdin', '--stdin-filename', snapshotFilename(deviceId), '--host', host, '--tag', [APP, `vault:${engine.config.vaultId}`, ...snapshotTags(deviceId, v.keyId)].join(','), '--json'], { stdinText: JSON.stringify(v), timeoutMs: 300000 });
  let id = null;
  for (const line of String(out || '').split(/\r?\n/)) { try { const m = JSON.parse(line); if (m?.message_type === 'summary' && /^[a-f0-9]{64}$/.test(m.snapshot_id || '')) id = m.snapshot_id; } catch {} }
  // No snapshot number: nothing is known to be stored, so nothing is marked and the plain backup keeps everything.
  if (!id) throw failure('VAULT_NOT_STORED', '금고를 저장했는지 확인하지 못했습니다.');
  const before = Object.fromEntries(VAULT_NOTES.filter(k => Object.prototype.hasOwnProperty.call(c, k)).map(k => [k, c[k]]));
  // r4 GC8 · GA1: a file sealed now that the vault did not hold before was in every plain backup until now. The switch is
  // noted anew from the next excluding backup, and the last plain backup is the latest one — so the snapshots that still
  // hold that file are warned about, and only their being gone (cleanup) ends it.
  if (added && (c.lastBackup?.at || c.secretVaultExcludedSince)) {
    const nowIso = new Date(typeof engine.now === 'function' ? engine.now() : Date.now()).toISOString();
    c.lastPlainBeforeVaultAt = c.lastBackup?.at || c.lastPlainBeforeVaultAt || nowIso;
    delete c.secretVaultExcludedSince; delete c.secretVaultExcludedSnapshot; delete c.secretVaultPriorPlainGoneAt;
    // r5 GE3 · GC4: the excluding snapshots start anew.
    delete c.secretVaultExcludedIds;
  }
  // r5 GA2 · r6 GA9 · GA19: keys replaced before this file was sealed never cover it — whatever backups came before (even
  // none, with only the first pending vault). Rolled back with the rest (VAULT_NOTES) if the settings are not saved.
  if (added) delete c.secretVaultKeysRotatedAt;
  engine.config.secretVaultSaved = true;
  engine.config.secretVaultPaths = sealedPaths;
  engine.config.lastSecretVault = { id, at: new Date(typeof engine.now === 'function' ? engine.now() : Date.now()).toISOString(), deviceId, keyId: v.keyId, itemCount: v.itemCount, sealedPaths, sealedFiles };
  engine.config.secretVaultStale = null;
  engine.config.secretVaultMissing = null;
  engine.config.lastSecretVaultError = null;
  // GA1: a copy kept now gets a new number of its own, saved with the vault's notes (and rolled back with them); the
  // automatic reseal (skipKeyStore) keeps the copy's number, and with the reseal off no copy is valid.
  const storeKey = keepKey && autoResealOn(engine) && keyFilePath(engine) && typeof engine.secretStore?.encrypt === 'function';
  if (storeKey) c.secretVaultKeyToken = crypto.randomUUID();
  else if (!autoResealOn(engine)) delete c.secretVaultKeyToken;
  if (typeof engine.save === 'function') {
    try { await engine.save(); } catch (err) {
      // r4 GD9: nothing noted that the settings file does not hold — this engine and a restarted one agree.
      for (const k of VAULT_NOTES) { if (Object.prototype.hasOwnProperty.call(before, k)) c[k] = before[k]; else delete c[k]; }
      throw err;
    }
  }
  // Only once the vault and its settings are both kept (2026-12-05): this PC's copy of the key follows the code that made
  // it (a new code, a new key). A copy that could not be written is removed, never left to disagree; the vault stays stored.
  if (!autoResealOn(engine)) await clearVaultKeyFile(engine);
  else if (storeKey) {
    try { await writeVaultKeyFile(engine, { secretVaultKey, keyId: v.keyId, deviceId, keyToken: c.secretVaultKeyToken }); } catch {
      await clearVaultKeyFile(engine);
      // The number is given up too: whatever part of the copy is left is never read (GA1).
      delete c.secretVaultKeyToken;
      if (typeof engine.save === 'function') await engine.save().catch(() => {});
    }
  }
  return engine.config.lastSecretVault;
}
/**
 * Seals `entries` and stores the vault as its own small restic snapshot, like the move kit (1장 3: history and the
 * 30-day net, no overwrite). The stored vault is what lets the plain backup leave secret files out (engine.cjs
 * secretVaultExcludes, GA1 · GA2 · GA5 · GA6), so what it marks comes only from the vault itself: an empty vault is
 * refused (EMPTY_VAULT), the sealed vault is opened again before it is stored, and `secretVaultPaths` is exactly the
 * `originalPath` of every entry found inside — there is no way to name a path the vault does not hold.
 * A BackupEngine stores it as one of its jobs (`engine.storeSecretVault` → `operation('vault')`, Fable 축 1-5: never beside
 * a running backup or settings write, refused on a restore-only or read-only connection); a stand-in without jobs runs
 * the same work directly, refused when it says it is not a backup connection.
 * Returns `lastSecretVault`: { id, at, deviceId, keyId, itemCount, sealedPaths, sealedFiles }.
 */
async function storeSecretVault(engine, opts = {}) {
  if (typeof engine?.storeSecretVault === 'function' && typeof engine.operation === 'function') return engine.storeSecretVault(opts);
  const c = engine?.config || {};
  if (c.readOnly === true || (c.mode !== undefined && c.mode !== 'backup')) throw failure('NOT_BACKUP', '백업용 연결에서만 금고를 저장할 수 있습니다.');
  return storeSecretVaultBody(engine, opts);
}

module.exports = {
  FORMAT, TAG, KINDS, SECRET_KINDS, LIMITS, AI_LOGIN, sshFingerprint, sshHosts, publicFileFingerprint, isAiLoginPath, isAiLoginContent,
  collectSecretEntries, recollectSealedEntries, resolveVaultKey, encryptSecretVault, decryptSecretVault, inspectSecretVault, restoreSecretVault,
  KEY_FILE, readVaultKeyFile, writeVaultKeyFile, clearVaultKeyFile,
  makePlaceOwnerOnlyFile, defaultPlaceOwnerOnlyFile, currentSid, currentUser, snapshotFilename, snapshotTags, storeSecretVault, storeSecretVaultBody, fileNow,
};
