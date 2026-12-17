'use strict';
// SYNK 모티프 2단계 로컬 저장소 암호화(설계서 3절 · CA3 · CA8 · CA9 · CA10 · CA12 · GA2 · GA3 · GA11 · GA12).
// - 칸별 256비트 DEK + 크래시 안전 2단계 키링(dek.enc = { v: 2, current, previous })을 OS 보호기(safeStorage)로 봉인한다.
// - ledger.jsonl · state.json · packets.json은 SYNK-MOTIF-ENC-1 봉투(AES-256-GCM, AAD는 불변 kid에 묶음)로 저장한다.
// - 외부 stdio MCP 토큰마다 HKDF(rawToken)로 칸 DEK만 래핑해 tokens.json에 둔다(원시 DEK는 디스크에 0바이트).
// - 선택형 종단간 동기화(SYNK-MOTIF-E2E-1)는 scrypt 복구 암호 키로 서버가 읽지 못하는 봉투만 올린다.
// 이 모듈은 Electron을 require하지 않는다(외부 MCP 자식 프로세스도 같은 파일을 쓴다). 오류 문구에 경로 · 키 · 평문을 넣지 않는다.

const crypto = require('node:crypto');
const fsp = require('node:fs/promises');
const path = require('node:path');
const { atomicWriteFile, assertNotSymlink } = require('./solio-motif-lock.cjs');

const ENC_SCHEMA = 'SYNK-MOTIF-ENC-1';
const E2E_SCHEMA = 'SYNK-MOTIF-E2E-1';
const KEYRING_FILE = 'dek.enc';
const E2E_KEY_FILE = 'e2e-sync.key.enc';
const MCP_WRAP_INFO = 'synk-motif-mcp-dek-wrap-v1';
const FILE_KINDS = Object.freeze(['ledger', 'state', 'packets']);
const E2E_MIN_PASSPHRASE = 12;
const E2E_MAX_PASSPHRASE = 512;
const SCRYPT_PARAMS = Object.freeze({ N: 16384, r: 8, p: 1 });
const MAX_KEYRING_BYTES = 64 * 1024;

function fail(code) {
  return Object.assign(new Error(code), { code });
}

const b64 = buf => Buffer.from(buf).toString('base64');
const unb64 = (str, expectedLen = null) => {
  if (typeof str !== 'string' || !/^[A-Za-z0-9+/]*={0,2}$/.test(str)) throw fail('DECRYPT_FAILED');
  const buf = Buffer.from(str, 'base64');
  if (expectedLen !== null && buf.length !== expectedLen) throw fail('DECRYPT_FAILED');
  return buf;
};

function newKeyEntry() {
  return { kid: `k-${crypto.randomUUID()}`, dek: crypto.randomBytes(32) };
}

function validKid(kid) {
  return typeof kid === 'string' && /^[A-Za-z0-9_-]{4,80}$/.test(kid);
}

const LINUX_SAFE_BACKENDS = new Set(['gnome_libsecret', 'kwallet', 'kwallet5', 'kwallet6']);

// ── 키 보호기 어댑터(auth-store.cjs와 같은 가용 판정) ──────────────────────────
function createKeyProtector({ safeStorage = null, keyProtector = null, platform = process.platform, encryptionPolicy = 'auto' } = {}) {
  const policy = encryptionPolicy === 'strict' ? 'strict' : (encryptionPolicy === 'off' ? 'off' : 'auto');
  let backend = null;
  let kind = 'none';
  if (policy !== 'off') {
    if (keyProtector && typeof keyProtector.encryptString === 'function' && typeof keyProtector.decryptString === 'function') {
      let ok = true;
      try { ok = typeof keyProtector.isEncryptionAvailable === 'function' ? keyProtector.isEncryptionAvailable() !== false : true; } catch { ok = false; }
      if (ok) { backend = keyProtector; kind = 'injected'; }
    } else if (safeStorage) {
      let ok = false;
      try {
        // GA3: 보호기가 켜져 있고 basic_text가 아니면 기기 암호화를 쓴다.
        // GA17: Linux는 실제 키링 백엔드(libsecret · kwallet)로 확인될 때만 허용한다(unknown · basic_text · 확인 함수 없음은 거부).
        ok = typeof safeStorage.isEncryptionAvailable === 'function' &&
          safeStorage.isEncryptionAvailable() === true;
        if (ok && platform === 'linux') {
          ok = typeof safeStorage.getSelectedStorageBackend === 'function' &&
            LINUX_SAFE_BACKENDS.has(safeStorage.getSelectedStorageBackend());
        } else if (ok && typeof safeStorage.getSelectedStorageBackend === 'function') {
          ok = safeStorage.getSelectedStorageBackend() !== 'basic_text';
        }
      } catch { ok = false; }
      if (ok) { backend = safeStorage; kind = 'safe_storage'; }
    }
  }
  const available = backend !== null;
  return Object.freeze({
    available,
    policy,
    kind,
    // strict 정책에서 보호기가 없으면 어떤 기억도 읽거나 쓰지 않는다(fail-closed)
    blocked: policy === 'strict' && !available,
    seal(text) {
      if (!available) throw fail('SECURE_STORAGE_UNAVAILABLE');
      // A4: 보호기 내부 예외(키링 잠김 · 백엔드 오류)는 원문 대신 표준 코드로만 알린다
      let out;
      try { out = backend.encryptString(String(text)); } catch { throw fail('SECURE_STORAGE_UNAVAILABLE'); }
      if (out === null || out === undefined) throw fail('SECURE_STORAGE_UNAVAILABLE');
      return Buffer.isBuffer(out) ? out : Buffer.from(out);
    },
    unseal(buf) {
      if (!available) throw fail('SECURE_STORAGE_UNAVAILABLE');
      try { return String(backend.decryptString(Buffer.isBuffer(buf) ? buf : Buffer.from(buf))); } catch { throw fail('KEYRING_UNREADABLE'); }
    },
  });
}

function requireProtector(protector) {
  if (!protector || protector.available !== true) throw fail('SECURE_STORAGE_UNAVAILABLE');
}

// ── 2단계 키링(dek.enc) ───────────────────────────────────────────────────────
function serializeKeyring(ring) {
  const entry = e => (e ? { kid: e.kid, dek: b64(e.dek) } : null);
  return JSON.stringify({ v: 2, current: entry(ring.current), previous: entry(ring.previous) });
}

function parseKeyring(text) {
  let doc;
  try { doc = JSON.parse(text); } catch { throw fail('KEYRING_UNREADABLE'); }
  const entry = e => {
    if (e === null || e === undefined) return null;
    if (!e || !validKid(e.kid)) throw fail('KEYRING_UNREADABLE');
    // GA5 · A2: 손상된 dek는 DECRYPT_FAILED가 아니라 KEYRING_UNREADABLE로 알려 파기가 새 키링으로 끝나게 한다
    let dek;
    try { dek = unb64(e.dek, 32); } catch { throw fail('KEYRING_UNREADABLE'); }
    return { kid: e.kid, dek };
  };
  if (!doc || doc.v !== 2 || !doc.current) throw fail('KEYRING_UNREADABLE');
  return { v: 2, current: entry(doc.current), previous: entry(doc.previous) };
}

async function readKeyringFile(cDir, protector) {
  const file = path.join(cDir, KEYRING_FILE);
  await assertNotSymlink(file);
  let buf;
  try { buf = await fsp.readFile(file); } catch (err) { if (err?.code === 'ENOENT') return null; throw err; }
  if (buf.length === 0 || buf.length > MAX_KEYRING_BYTES) throw fail('KEYRING_UNREADABLE');
  return parseKeyring(protector.unseal(buf));
}

// GA1: atomicWriteFile 도중 멈추면 `.dek.enc.<pid>.<rand>.tmp` 같은 임시 파일에 옛 DEK(봉인본)나 옛 암호문이 남는다.
// 키를 지우는(회전 확정 · 파기 · 캐시 삭제) 시점마다 칸 폴더의 키 · 원장 임시 파일을 찾아 지운다(심볼릭 링크는 따라가지 않고 링크만 지운다).
const PURGE_BASES = Object.freeze([KEYRING_FILE, E2E_KEY_FILE, 'ledger.jsonl', 'state.json', 'packets.json']);
function isStaleTempName(name) {
  for (const base of PURGE_BASES) {
    if (name === `${base}.tmp`) return true;
    if (name.startsWith(`${base}.tmp-`)) return true;
    if (name.startsWith(`.${base}.`) && name.slice(base.length + 2).includes('tmp')) return true;
  }
  return false;
}
async function purgeStaleKeyTempFiles(cDir, rootBoundary = null) {
  if (typeof cDir !== 'string' || !cDir) return 0;
  await assertNotSymlink(cDir, { checkParentsUpTo: rootBoundary });
  let names;
  try { names = await fsp.readdir(cDir); } catch (err) { if (err?.code === 'ENOENT') return 0; throw err; }
  let removed = 0;
  for (const name of names) {
    if (!isStaleTempName(name)) continue;
    const p = path.join(cDir, name);
    let st;
    try { st = await fsp.lstat(p); } catch (err) { if (err?.code === 'ENOENT') continue; throw err; }
    if (st.isDirectory()) continue;
    try { await fsp.unlink(p); removed += 1; } catch (err) { if (err?.code !== 'ENOENT') throw err; }
  }
  return removed;
}

async function writeKeyringFile(cDir, protector, ring, rootBoundary) {
  await atomicWriteFile(path.join(cDir, KEYRING_FILE), protector.seal(serializeKeyring(ring)), { mode: 0o600, rootBoundary });
}

async function readKeyring(cDir, protector) {
  requireProtector(protector);
  return readKeyringFile(cDir, protector);
}

async function loadOrCreateKeyring(cDir, protector, rootBoundary = null) {
  requireProtector(protector);
  const existing = await readKeyringFile(cDir, protector);
  if (existing) return existing;
  const ring = { v: 2, current: newKeyEntry(), previous: null };
  await writeKeyringFile(cDir, protector, ring, rootBoundary);
  return ring;
}

// 1단계: 새 키를 current로, 옛 키를 previous로 먼저 원자 저장(이후 어디서 멈춰도 두 키가 디스크에 있다)
// GA1 · CA1: 이전 회전이 commit 전에 멈춰 previous가 남아 있으면 새 키로 덮어써 옛 키를 잃지 않고,
// 미커밋 키링을 그대로 돌려줘 남은 재암호화와 커밋을 먼저 마저 끝내게 한다.
async function beginKeyRotation(cDir, protector, rootBoundary = null) {
  const ring = await loadOrCreateKeyring(cDir, protector, rootBoundary);
  if (ring.previous !== null) return { v: 2, current: ring.current, previous: ring.previous, resumed: true };
  const next = { v: 2, current: newKeyEntry(), previous: ring.current };
  await writeKeyringFile(cDir, protector, next, rootBoundary);
  return next;
}

// 3단계: 세 파일 재암호화가 끝난 뒤에만 옛 키를 지운다(크립토 슈레딩)
async function commitKeyRotation(cDir, protector, rootBoundary = null) {
  const ring = await loadOrCreateKeyring(cDir, protector, rootBoundary);
  const next = { v: 2, current: ring.current, previous: null };
  // GA2: 정식 키링에서 옛 키를 내리기 전에, 앞선 중단으로 남은 옛 DEK 임시 파일부터 디스크에서 지운다
  await purgeStaleKeyTempFiles(cDir, rootBoundary);
  await writeKeyringFile(cDir, protector, next, rootBoundary);
  await purgeStaleKeyTempFiles(cDir, rootBoundary);
  return next;
}

// finalizeWipe 1단계(GB1 · CB5): 새 키를 current로, 지금 키만 previous로 원자 저장한다(더 옛 previous는 파기 대상이라 버린다).
// 이 키링으로 무덤 원장을 먼저 새 키로 쓰고, 마지막에 commitKeyRotation으로 옛 키를 지운다. 키링을 못 읽으면 새 키링으로 원자 교체한다.
async function beginWipeRotation(cDir, protector, rootBoundary = null) {
  requireProtector(protector);
  let existing = null;
  try { existing = await readKeyringFile(cDir, protector); } catch (err) { if (err?.code !== 'KEYRING_UNREADABLE') throw err; existing = null; }
  const ring = { v: 2, current: newKeyEntry(), previous: existing ? existing.current : null };
  await writeKeyringFile(cDir, protector, ring, rootBoundary);
  // 더 옛 previous가 담긴 멈춘 회전 임시 파일까지 파기 대상이다
  await purgeStaleKeyTempFiles(cDir, rootBoundary);
  return ring;
}

// finalizeWipe 전용: 새 DEK/kid 키링으로 옛 키링을 원자 교체해 옛 암호문을 수학적으로 다시 열 수 없게 한다
// GA4: 먼저 지우지 않는다. 새 키링을 봉인해 임시 파일에 쓴 뒤 rename으로 교체하므로 봉인 · 저장이 실패하면 옛 dek.enc가 그대로 남는다.
async function shredKeyring(cDir, protector, rootBoundary = null) {
  requireProtector(protector);
  await assertNotSymlink(path.join(cDir, KEYRING_FILE));
  const ring = { v: 2, current: newKeyEntry(), previous: null };
  await writeKeyringFile(cDir, protector, ring, rootBoundary);
  await purgeStaleKeyTempFiles(cDir, rootBoundary);
  return ring;
}

// ── 파일 봉투(SYNK-MOTIF-ENC-1) ──────────────────────────────────────────────
function contentAad({ subjectHash, compartmentId, fileKind }, kid) {
  if (typeof subjectHash !== 'string' || !subjectHash || !['personal', 'company'].includes(compartmentId) || !FILE_KINDS.includes(fileKind)) {
    throw fail('ENCRYPTION_CONTEXT_INVALID');
  }
  return Buffer.from(`${subjectHash}:${compartmentId}:${fileKind}:${kid}`, 'utf8');
}

function gcmSeal(key, plaintext, aad) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(aad);
  const ct = Buffer.concat([cipher.update(Buffer.from(plaintext, 'utf8')), cipher.final()]);
  return { iv: b64(iv), tag: b64(cipher.getAuthTag()), ct: b64(ct) };
}

function gcmOpen(key, { iv, tag, ct }, aad, code = 'DECRYPT_FAILED') {
  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, unb64(iv, 12));
    decipher.setAAD(aad);
    decipher.setAuthTag(unb64(tag, 16));
    return Buffer.concat([decipher.update(unb64(ct)), decipher.final()]).toString('utf8');
  } catch {
    throw fail(code);
  }
}

function encryptMotifContent(plaintext, keyEntry, ctx = {}) {
  if (!keyEntry || !validKid(keyEntry.kid) || !Buffer.isBuffer(keyEntry.dek) || keyEntry.dek.length !== 32) throw fail('ENCRYPTION_KEY_INVALID');
  const sealed = gcmSeal(keyEntry.dek, String(plaintext ?? ''), contentAad(ctx, keyEntry.kid));
  return JSON.stringify({ schema: ENC_SCHEMA, v: 1, alg: 'A256GCM', kid: keyEntry.kid, ...sealed }) + '\n';
}

// 암호화 봉투면 파싱한 객체, 1차 평문이면 null
// GA6 · CA2: 봉투 표식이 있는데 깨졌으면 평문으로 폴백하지 않고 DECRYPT_FAILED로 닫는다(fail-closed).
// GA2: 평문 기억 값 안에 표식 글자가 있어도 봉투로 오탐하지 않는다.
// GA8: 키 순서와 무관하게 온전한 JSON 객체의 schema 값으로 판별한다.
const ENVELOPE_HEAD_RE = /^\{\s*"schema"\s*:\s*"SYNK-MOTIF-ENC-1"/;
const ENVELOPE_LOOSE_HEAD_RE = /^\{\s*"(?:schema|v|alg|kid)"/;
const ENVELOPE_SCHEMA_RE = /"schema"\s*:\s*"SYNK-MOTIF-ENC-1"/;
const NDJSON_RECORD_RE = /\n\s*\{\s*"id"\s*:/;
// 'envelope' | 'broken' | null(평문)
// GA6: 첫 줄이 봉투 머리글이면(정규식 또는 첫 줄 JSON의 schema) 뒤에 원장 줄이 붙어 있어도 평문으로 보지 않는다
function firstLineIsEnvelope(text) {
  const nl = text.indexOf('\n');
  if (nl < 0) return false;
  const first = text.slice(0, nl).trim();
  if (ENVELOPE_HEAD_RE.test(first)) return true;
  try {
    const head = JSON.parse(first);
    return !!head && typeof head === 'object' && !Array.isArray(head) && head.schema === ENC_SCHEMA;
  } catch { return false; }
}
function classifyEnvelope(text) {
  if (!text.startsWith('{')) return { kind: null };
  if (firstLineIsEnvelope(text)) {
    let whole = null;
    try { whole = JSON.parse(text); } catch { whole = null; }
    if (!whole || typeof whole !== 'object' || Array.isArray(whole) || whole.schema !== ENC_SCHEMA) return { kind: 'broken' };
    return { kind: 'envelope', doc: whole };
  }
  let doc;
  try { doc = JSON.parse(text); } catch {
    const headLooks = ENVELOPE_HEAD_RE.test(text) || (ENVELOPE_LOOSE_HEAD_RE.test(text) && ENVELOPE_SCHEMA_RE.test(text));
    return { kind: headLooks && !NDJSON_RECORD_RE.test(text) ? 'broken' : null };
  }
  if (!doc || typeof doc !== 'object' || Array.isArray(doc) || doc.schema !== ENC_SCHEMA) return { kind: null };
  return { kind: 'envelope', doc };
}
function looksLikeEnvelope(rawText) {
  if (typeof rawText !== 'string') return false;
  return classifyEnvelope(rawText.trim()).kind !== null;
}
function parseEnvelope(rawText) {
  const text = typeof rawText === 'string' ? rawText.trim() : '';
  const { kind, doc } = classifyEnvelope(text);
  if (kind === null) return null;
  if (kind === 'broken') throw fail('DECRYPT_FAILED');
  if (doc.v !== 1 || doc.alg !== 'A256GCM' || !validKid(doc.kid) ||
    typeof doc.iv !== 'string' || typeof doc.tag !== 'string' || typeof doc.ct !== 'string') throw fail('DECRYPT_FAILED');
  return doc;
}

function isEncryptedContent(rawText) {
  return parseEnvelope(rawText) !== null;
}

function envelopeKid(rawText) {
  return parseEnvelope(rawText)?.kid ?? null;
}

function keyForKid(keyringOrKey, kid) {
  if (!keyringOrKey) return null;
  if (keyringOrKey.current || keyringOrKey.previous) {
    if (keyringOrKey.current?.kid === kid) return keyringOrKey.current;
    if (keyringOrKey.previous?.kid === kid) return keyringOrKey.previous;
    return null;
  }
  return keyringOrKey.kid === kid ? keyringOrKey : null;
}

function decryptMotifContent(rawText, keyringOrKey, ctx = {}) {
  const env = parseEnvelope(rawText);
  if (!env) return { plaintext: typeof rawText === 'string' ? rawText : '', wasPlaintext: true, kid: null };
  if (env.v !== 1 || env.alg !== 'A256GCM' || !validKid(env.kid)) throw fail('DECRYPT_FAILED');
  const key = keyForKid(keyringOrKey, env.kid);
  if (!key) throw fail('DECRYPT_FAILED');
  const plaintext = gcmOpen(key.dek, env, contentAad(ctx, env.kid));
  return { plaintext, wasPlaintext: false, kid: env.kid };
}

// ── MCP 토큰 래핑 DEK(CA8 · GA11) ────────────────────────────────────────────
function tokenKek(rawToken, tokenId) {
  if (typeof rawToken !== 'string' || !rawToken || typeof tokenId !== 'string' || !tokenId) throw fail('WRAP_CONTEXT_INVALID');
  return Buffer.from(crypto.hkdfSync('sha256', Buffer.from(rawToken, 'utf8'), Buffer.from(tokenId, 'utf8'), Buffer.from(MCP_WRAP_INFO, 'utf8'), 32));
}

function wrapAad({ tokenId, subjectHash, compartmentId }, kid) {
  return Buffer.from(`${tokenId}:${subjectHash}:${compartmentId}:${kid}`, 'utf8');
}

function wrapDekForToken({ rawToken, tokenId, subjectHash, compartmentId, keyEntry }) {
  if (!keyEntry || !validKid(keyEntry.kid) || !Buffer.isBuffer(keyEntry.dek)) throw fail('ENCRYPTION_KEY_INVALID');
  const sealed = gcmSeal(tokenKek(rawToken, tokenId), keyEntry.dek.toString('base64'), wrapAad({ tokenId, subjectHash, compartmentId }, keyEntry.kid));
  return { v: 1, alg: 'A256GCM-HKDF', kid: keyEntry.kid, ...sealed };
}

function unwrapDekWithToken({ rawToken, tokenId, subjectHash, compartmentId, wrapped }) {
  if (!wrapped || wrapped.v !== 1 || !validKid(wrapped.kid)) throw fail('UNWRAP_FAILED');
  const dekB64 = gcmOpen(tokenKek(rawToken, tokenId), wrapped, wrapAad({ tokenId, subjectHash, compartmentId }, wrapped.kid), 'UNWRAP_FAILED');
  const dek = unb64(dekB64, 32);
  return { kid: wrapped.kid, dek };
}

// ── 선택형 종단간 동기화(SYNK-MOTIF-E2E-1 · CA10 · CA12) ─────────────────────
function newE2eSalt() {
  return crypto.randomBytes(16).toString('base64');
}

// GA5: 화면 · preload · 호스트가 모두 같은 규칙(NFC 정규화 뒤 코드포인트 12자 이상 512자 이하)으로 검사한다
function checkE2ePassphrase(passphrase) {
  if (typeof passphrase !== 'string') return 'E2E_PASSPHRASE_TOO_SHORT';
  const norm = passphrase.normalize('NFC');
  const cpLen = [...norm].length;
  if (cpLen < E2E_MIN_PASSPHRASE) return 'E2E_PASSPHRASE_TOO_SHORT';
  if (cpLen > E2E_MAX_PASSPHRASE) return 'E2E_PASSPHRASE_TOO_LONG';
  return null;
}

function deriveE2eSyncKey(passphrase, saltB64) {
  const bad = checkE2ePassphrase(passphrase);
  if (bad) return Promise.reject(fail(bad));
  let salt;
  try { salt = unb64(saltB64); } catch { return Promise.reject(fail('E2E_SALT_INVALID')); }
  if (salt.length < 16) return Promise.reject(fail('E2E_SALT_INVALID'));
  return new Promise((resolve, reject) => {
    crypto.scrypt(passphrase.normalize('NFC'), salt, 32, { ...SCRYPT_PARAMS, maxmem: 64 * 1024 * 1024 }, (err, key) => {
      if (err) reject(fail('E2E_KDF_FAILED'));
      else resolve(Buffer.from(key));
    });
  });
}

// GA7: 솔트와 scrypt 파라미터(N · r · p)도 AAD에 묶어, 봉투의 kdf를 바꾸면 캐시 키로 열어도 gcmOpen이 즉시 거부한다
function e2eAad({ subjectHash, compartmentId, wipeEpoch }, kdf) {
  if (typeof subjectHash !== 'string' || !subjectHash || !['personal', 'company'].includes(compartmentId) ||
    typeof wipeEpoch !== 'number' || !Number.isSafeInteger(wipeEpoch) || wipeEpoch < 0) {
    throw fail('ENCRYPTION_CONTEXT_INVALID');
  }
  const posInt = n => typeof n === 'number' && Number.isSafeInteger(n) && n > 0;
  if (!kdf || typeof kdf !== 'object' || typeof kdf.salt !== 'string' || !kdf.salt || !posInt(kdf.N) || !posInt(kdf.r) || !posInt(kdf.p)) {
    throw fail('ENCRYPTION_CONTEXT_INVALID');
  }
  return Buffer.from(`${subjectHash}:${compartmentId}:e2e:${wipeEpoch}:kdf=scrypt:${kdf.N}:${kdf.r}:${kdf.p}:${kdf.salt}`, 'utf8');
}

function e2eKeyId(syncKey) {
  return crypto.createHash('sha256').update('synk-motif-e2e-kid\0').update(syncKey).digest('hex').slice(0, 16);
}

function sealE2eSyncPayload(payloadObj, syncKey, saltB64, ctx = {}) {
  if (!Buffer.isBuffer(syncKey) || syncKey.length !== 32) throw fail('E2E_KEY_INVALID');
  const kdf = { alg: 'scrypt', N: SCRYPT_PARAMS.N, r: SCRYPT_PARAMS.r, p: SCRYPT_PARAMS.p, salt: saltB64 };
  const sealed = gcmSeal(syncKey, JSON.stringify(payloadObj ?? null), e2eAad(ctx, kdf));
  return JSON.stringify({
    schema: E2E_SCHEMA,
    v: 1,
    alg: 'A256GCM',
    kid: e2eKeyId(syncKey),
    kdf,
    wipeEpoch: ctx.wipeEpoch,
    ...sealed,
  });
}

function readE2eEnvelope(envelopeStr) {
  let doc;
  try { doc = typeof envelopeStr === 'string' ? JSON.parse(envelopeStr) : envelopeStr; } catch { throw fail('E2E_ENVELOPE_INVALID'); }
  if (!doc || typeof doc !== 'object' || doc.schema !== E2E_SCHEMA || doc.v !== 1 || doc.alg !== 'A256GCM') throw fail('E2E_ENVELOPE_INVALID');
  const kdf = doc.kdf;
  const posInt = n => typeof n === 'number' && Number.isSafeInteger(n) && n > 0;
  if (!kdf || typeof kdf !== 'object' || kdf.alg !== 'scrypt' || !posInt(kdf.N) || !posInt(kdf.r) || !posInt(kdf.p) || typeof kdf.salt !== 'string') {
    throw fail('E2E_ENVELOPE_INVALID');
  }
  const b64Len = (str) => {
    if (typeof str !== 'string' || !/^[A-Za-z0-9+/]*={0,2}$/.test(str)) return -1;
    return Buffer.from(str, 'base64').length;
  };
  if (b64Len(kdf.salt) < 16 || b64Len(doc.iv) !== 12 || b64Len(doc.tag) !== 16 || b64Len(doc.ct) <= 0) throw fail('E2E_ENVELOPE_INVALID');
  if (doc.kid !== undefined && (typeof doc.kid !== 'string' || !doc.kid)) throw fail('E2E_ENVELOPE_INVALID');
  if (doc.wipeEpoch !== undefined && !(typeof doc.wipeEpoch === 'number' && Number.isSafeInteger(doc.wipeEpoch) && doc.wipeEpoch >= 0)) {
    throw fail('E2E_ENVELOPE_INVALID');
  }
  return doc;
}

function openE2eSyncPayload(envelopeStr, syncKey, ctx = {}) {
  const doc = readE2eEnvelope(envelopeStr);
  if (doc.wipeEpoch !== undefined && doc.wipeEpoch !== ctx.wipeEpoch) throw fail('E2E_ENVELOPE_INVALID');
  if (!Buffer.isBuffer(syncKey) || syncKey.length !== 32) throw fail('E2E_PASSPHRASE_REQUIRED');
  if (doc.kid && doc.kid !== e2eKeyId(syncKey)) throw fail('E2E_PASSPHRASE_REQUIRED');
  // A5: kid가 이 키와 이미 맞았는데 열리지 않으면 암호가 아니라 봉투 손상 · 변조다
  const kidMatched = typeof doc.kid === 'string' && doc.kid === e2eKeyId(syncKey);
  const text = gcmOpen(syncKey, doc, e2eAad(ctx, doc.kdf), kidMatched ? 'E2E_ENVELOPE_INVALID' : 'E2E_PASSPHRASE_REQUIRED');
  try { return JSON.parse(text); } catch { throw fail('E2E_ENVELOPE_INVALID'); }
}

// 로컬 캐시(e2e-sync.key.enc): 복구 암호에서 유도한 키와 솔트만 OS 보호기로 봉인해 둔다(복구 암호 자체는 저장하지 않는다)
async function saveE2eKeyCache(cDir, protector, { key, salt }, rootBoundary = null) {
  requireProtector(protector);
  if (!Buffer.isBuffer(key) || key.length !== 32 || typeof salt !== 'string') throw fail('E2E_KEY_INVALID');
  const body = JSON.stringify({ v: 1, salt, key: b64(key), kid: e2eKeyId(key) });
  await atomicWriteFile(path.join(cDir, E2E_KEY_FILE), protector.seal(body), { mode: 0o600, rootBoundary });
}

async function loadE2eKeyCache(cDir, protector) {
  if (!protector || protector.available !== true) return null;
  const file = path.join(cDir, E2E_KEY_FILE);
  await assertNotSymlink(file);
  let buf;
  try { buf = await fsp.readFile(file); } catch (err) { if (err?.code === 'ENOENT') return null; throw err; }
  if (!buf.length || buf.length > MAX_KEYRING_BYTES) return null;
  let doc;
  try { doc = JSON.parse(protector.unseal(buf)); } catch { return null; }
  if (!doc || doc.v !== 1 || typeof doc.salt !== 'string') return null;
  try { return { salt: doc.salt, key: unb64(doc.key, 32), kid: doc.kid }; } catch { return null; }
}

async function deleteE2eKeyCache(cDir, rootBoundary = null) {
  const file = path.join(cDir, E2E_KEY_FILE);
  // A3: 지우기 전에 칸 폴더에서 저장소 경계까지 링크가 끼어 있지 않은지 확인한다
  await assertNotSymlink(file, { checkParentsUpTo: rootBoundary });
  try { await fsp.unlink(file); } catch (err) { if (err?.code !== 'ENOENT') throw err; }
  // GA1: 저장 도중 멈춘 키 캐시 임시 파일에도 유도 키가 남지 않게 한다
  await purgeStaleKeyTempFiles(cDir, rootBoundary);
}

module.exports = {
  ENC_SCHEMA,
  E2E_SCHEMA,
  KEYRING_FILE,
  E2E_KEY_FILE,
  FILE_KINDS,
  E2E_MIN_PASSPHRASE,
  E2E_MAX_PASSPHRASE,
  SCRYPT_PARAMS,
  checkE2ePassphrase,
  createKeyProtector,
  readKeyring,
  loadOrCreateKeyring,
  beginKeyRotation,
  commitKeyRotation,
  beginWipeRotation,
  shredKeyring,
  purgeStaleKeyTempFiles,
  encryptMotifContent,
  decryptMotifContent,
  isEncryptedContent,
  looksLikeEnvelope,
  ENVELOPE_HEAD_RE,
  envelopeKid,
  wrapDekForToken,
  unwrapDekWithToken,
  newE2eSalt,
  deriveE2eSyncKey,
  sealE2eSyncPayload,
  openE2eSyncPayload,
  readE2eEnvelope,
  e2eKeyId,
  saveE2eKeyCache,
  loadE2eKeyCache,
  deleteE2eKeyCache,
};
