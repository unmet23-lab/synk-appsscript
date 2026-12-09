'use strict';
/*
 * SYNK Shield 단방향 번들 업데이터(Electron 메인 JS). 마스터 출구 예외표 「업데이트」 칸의 유일한 외부 연결이다.
 * 코어 검사 엔진(Rust)은 외부 연결 0이고, 이 파일만 서명된 규칙 번들을 받아 설치한다.
 *
 * 전용 배타 파일 잠금(bundles.lock, 본인 소유 표식) 안에서 활성 참조(bundles.json)를 다시 읽은 뒤 아래를 모두 통과해야
 * 검증된 본문을 버전별 파일(<id>-<version>-<sha8>.bundle)로 보관하고 활성 참조 하나만 원자 교체한다(실패하면 기존 번들 100% 보존):
 *   1) 서명(SIGNATURE_INVALID): Ed25519 서명 대상 = JCS({ bundleId, version, expiresAt, sha256[, payloadUrl] }) + payload SHA-256 대조.
 *      기대 종류와 다르면 바꿔치기로 거부
 *   2) 버전: 하한 = max(설치, 내장). 새 < 하한 → BUNDLE_DOWNGRADE.
 *      같음 → 만료 전이고 설치 본문이 존재하며 해시가 맞을 때만 ALREADY_UP_TO_DATE(아니면 다시 설치)
 *   3) 만료(BUNDLE_EXPIRED): expiresAt <= now
 *   4) 사전 검증(BUNDLE_COMPILE_FAILED): yara-core는 기기 엔진 컴파일, osv-index는 schema 1 구조 검증
 * 활성 참조가 손상 · 판독 불가(종류별 기록 모양이 틀린 것 포함)면 최초 설치로 보지 않고 교체를 멈춘다(BUNDLE_STATE_UNREADABLE).
 * 활성 기록에는 서명 메타(signature · keyId · version · expiresAt · sha256[, payloadUrl])를 함께 남겨 두고, 다시 시작한 뒤에도
 * 쓸 때마다 서명과 본문 해시를 다시 확인한다. 맞지 않으면 쓰지 않고 status()가 status: 'corrupt' · integrityFailed: true로 알린다.
 * 설치본이 만료일을 넘기면 status()가 stale: true(BUNDLE_STALE)를 돌려 신호등을 「확인 필요」로 내린다.
 */
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const BUNDLE_KINDS = Object.freeze(['yara-core', 'osv-index']);
const LOCK_TIMEOUT_MS = 10_000;
const LOCK_STALE_MS = 60_000;
const MAX_PAYLOAD = 64 * 1024 * 1024;
const MAX_MANIFEST = 64 * 1024;
const FETCH_TIMEOUT_MS = 60_000;
const HEX64 = /^[a-f0-9]{64}$/;
const VERSION_RE = /^\d+(\.\d+){0,5}$/;

const fail = code => ({ ok: false, error: code });
const isRecord = v => !!v && typeof v === 'object' && !Array.isArray(v);

function canonicalJson(value) {
  if (value === null) return 'null';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'number') { if (!Number.isFinite(value)) throw new TypeError('JCS: non-finite'); return Object.is(value, -0) ? '0' : JSON.stringify(value); }
  if (Array.isArray(value)) return '[' + value.map(canonicalJson).join(',') + ']';
  if (typeof value === 'object') {
    const keys = Object.keys(value).filter(k => value[k] !== undefined).sort();
    return '{' + keys.map(k => JSON.stringify(k) + ':' + canonicalJson(value[k])).join(',') + '}';
  }
  throw new TypeError('JCS: unsupported');
}

/* 서명 대상 문자열. payloadUrl이 있으면 서명 대상에 넣어 본문 주소 바꿔치기를 막는다 */
function signedMessage({ bundleId, version, expiresAt, sha256, payloadUrl }) {
  return Buffer.from(canonicalJson({
    bundleId: String(bundleId), expiresAt: String(expiresAt), sha256: String(sha256), version: String(version),
    payloadUrl: payloadUrl === undefined || payloadUrl === null ? undefined : String(payloadUrl),
  }), 'utf8');
}

/* 점 구분 숫자 버전 비교(2026.12.9.1 · 1.2.10) */
function compareVersions(a, b) {
  const pa = String(a).split('.').map(x => Number.parseInt(x, 10) || 0);
  const pb = String(b).split('.').map(x => Number.parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d < 0 ? -1 : 1;
  }
  return 0;
}

const isPidAlive = pid => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const sha256 = b => crypto.createHash('sha256').update(b).digest('hex');

/*
 * 배타 파일 잠금. 고유 임시 파일에 { pid, token, at }를 다 쓴 뒤 하드 링크로 잠금 이름을 원자 생성한다(빈 잠금 파일이 생기지 않는다).
 * 살아 있는 PID가 쥔 잠금은 시간만으로 회수하지 않는다. 판독 불가(옛 빈 파일)는 오래된 것만 회수한다.
 * 해제 때는 본인 token이 적힌 잠금만 지운다.
 */
async function withExclusiveLock(lockPath, fn, { timeoutMs = LOCK_TIMEOUT_MS, staleMs = LOCK_STALE_MS, isAlive = isPidAlive } = {}) {
  const started = Date.now();
  const token = crypto.randomBytes(12).toString('hex');
  const body = JSON.stringify({ pid: process.pid, token, at: Date.now() });
  for (;;) {
    const tmp = `${lockPath}.${process.pid}.${token}.tmp`;
    fs.writeFileSync(tmp, body, { flag: 'wx' });
    try { fs.linkSync(tmp, lockPath); fs.rmSync(tmp, { force: true }); break; }
    catch (e) {
      fs.rmSync(tmp, { force: true });
      if (e.code !== 'EEXIST') throw e;
    }
    let info = null;
    try { info = JSON.parse(fs.readFileSync(lockPath, 'utf8')); } catch { info = null; }
    if (info && Number.isInteger(info.pid)) {
      if (!isAlive(info.pid)) { removeIfSame(lockPath, info.token); continue; }
    } else {
      let st = null;
      try { st = fs.statSync(lockPath); } catch { continue; }
      if (Date.now() - st.mtimeMs > staleMs) { fs.rmSync(lockPath, { force: true }); continue; }
    }
    if (Date.now() - started > timeoutMs) throw Object.assign(new Error('BUNDLE_LOCK_TIMEOUT'), { code: 'BUNDLE_LOCK_TIMEOUT' });
    await sleep(25);
  }
  try { return await fn(); }
  finally { removeIfSame(lockPath, token); }
}
function removeIfSame(lockPath, token) {
  try {
    const info = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
    if (info && info.token === token) fs.rmSync(lockPath, { force: true });
  } catch { /* 이미 없거나 남의 것 */ }
}

/* writeSync는 요청보다 적게 쓸 수 있다. 전부 쓸 때까지 반복하고, 진전이 없으면 멈춘다 */
function writeAll(fd, data) {
  const buf = Buffer.isBuffer(data) ? data : Buffer.from(String(data), 'utf8');
  let off = 0;
  while (off < buf.length) {
    const n = fs.writeSync(fd, buf, off, buf.length - off);
    if (!(n > 0)) throw Object.assign(new Error('BUNDLE_WRITE_FAILED'), { code: 'BUNDLE_WRITE_FAILED' });
    off += n;
  }
  return buf;
}

function atomicWrite(target, data) {
  const tmp = `${target}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  const fd = fs.openSync(tmp, 'wx', 0o600);
  let buf;
  try { buf = writeAll(fd, data); fs.fsyncSync(fd); } catch (e) { fs.closeSync(fd); fs.rmSync(tmp, { force: true }); throw e; }
  fs.closeSync(fd);
  // 원자 교체 직전 임시 파일을 다시 읽어 쓴 바이트와 같은지 확인한다
  try { if (sha256(fs.readFileSync(tmp)) !== sha256(buf)) throw Object.assign(new Error('BUNDLE_WRITE_FAILED'), { code: 'BUNDLE_WRITE_FAILED' }); }
  catch (e) { fs.rmSync(tmp, { force: true }); throw e; }
  try { fs.renameSync(tmp, target); } catch (e) { fs.rmSync(tmp, { force: true }); throw e; }
}

/* osv-index 번들 구조 검증(schema 1) */
function validateOsvIndex(buf) {
  let j;
  try { j = JSON.parse(buf.toString('utf8')); } catch { return false; }
  if (!j || typeof j !== 'object' || j.schema !== 1) return false;
  if (!Array.isArray(j.sources) || !Array.isArray(j.entries)) return false;
  for (const s of j.sources) if (!s || typeof s.name !== 'string' || typeof s.license !== 'string') return false;
  for (const e of j.entries) {
    if (!e || typeof e.id !== 'string' || typeof e.ecosystem !== 'string' || typeof e.package !== 'string') return false;
    if (!Array.isArray(e.ranges) || !e.ranges.length) return false;
    for (const r of e.ranges) {
      if (!r || typeof r !== 'object') return false;
      for (const k of ['introduced', 'fixed', 'lastAffected']) if (r[k] !== undefined && typeof r[k] !== 'string') return false;
      for (const k of ['introduced', 'fixed', 'lastAffected']) if (r[k] !== undefined && !r[k].trim()) return false;
      if (r.introduced === undefined && r.fixed === undefined && r.lastAffected === undefined) return false;
    }
  }
  return true;
}

function createUpdater({ dir, publicKeys, now = () => Date.now(), compile, fetchImpl = globalThis.fetch, builtin = {}, manifestUrls = {}, trustedOrigins = [], fetchTimeoutMs = FETCH_TIMEOUT_MS } = {}) {
  if (!dir || !path.isAbsolute(dir)) throw new TypeError('updater dir must be absolute');
  const keys = (Array.isArray(publicKeys) ? publicKeys : [publicKeys]).filter(Boolean).map(k => (k instanceof crypto.KeyObject ? k : crypto.createPublicKey(k)));
  if (!keys.length) throw new TypeError('updater needs at least one Ed25519 public key');
  // 신뢰 출처 목록을 먼저 검증한다: https 원점(경로 · 계정 · 쿼리 없음)만 남긴다
  const trusted = new Set();
  for (const o of Array.isArray(trustedOrigins) ? trustedOrigins : []) {
    try { const u = new URL(String(o)); if (u.protocol === 'https:' && u.origin === String(o).replace(/\/$/, '')) trusted.add(u.origin); } catch { /* 잘못된 항목은 버린다 */ }
  }
  // 생성 때 등록한 매니페스트 주소의 원점도 신뢰한다(https만)
  for (const v of Object.values(isRecord(manifestUrls) ? manifestUrls : {})) {
    try { const u = new URL(String(v)); if (u.protocol === 'https:' && !u.username && !u.password) trusted.add(u.origin); } catch { /* 무시 */ }
  }
  const registeredOrigin = raw => {
    let u;
    try { u = new URL(String(raw)); } catch { return null; }
    if (u.protocol !== 'https:' || u.username || u.password || !trusted.has(u.origin)) return null;
    return u;
  };
  const keyIds = keys.map(k => sha256(k.export({ type: 'spki', format: 'der' })).slice(0, 16));
  const lockPath = path.join(dir, 'bundles.lock');
  const statePath = path.join(dir, 'bundles.json');

  /* 활성 참조 읽기: 없음 → 빈 상태(최초 설치), 손상 · 판독 불가 → ok: false */
  function readState() {
    let raw;
    try { raw = fs.readFileSync(statePath, 'utf8'); } catch (e) { return e?.code === 'ENOENT' ? { ok: true, state: {} } : { ok: false }; }
    try {
      const j = JSON.parse(raw);
      if (!isRecord(j)) return { ok: false };
      // 기록이 있는데 모양이 틀리면(null · 버전 없음 등) 설치 안 됨으로 보지 않는다: 설치 버전 하한이 사라져 옛 번들이 들어올 수 있다
      for (const id of BUNDLE_KINDS) if (Object.hasOwn(j, id) && !validRecord(id, j[id])) return { ok: false };
      return { ok: true, state: j };
    } catch { return { ok: false }; }
  }
  const fileOf = rec => (rec && typeof rec.file === 'string' && /^[a-z-]+-[\d.]+-[a-f0-9]{8}\.bundle$/.test(rec.file) ? path.join(dir, rec.file) : null);
  const bundleFileName = (id, version, hash) => `${id}-${version}-${hash.slice(0, 8)}.bundle`;
  function validRecord(id, r) {
    return isRecord(r) && typeof r.version === 'string' && VERSION_RE.test(r.version) && typeof r.sha256 === 'string' && HEX64.test(r.sha256)
      && typeof r.expiresAt === 'string' && Number.isFinite(Date.parse(r.expiresAt)) && r.file === bundleFileName(id, r.version, r.sha256)
      && typeof r.signature === 'string' && r.signature.length > 0 && typeof r.keyId === 'string' && /^[a-f0-9]{16}$/.test(r.keyId)
      && (r.payloadUrl === undefined || typeof r.payloadUrl === 'string');
  }
  /* 설치본 무결성: 남겨 둔 서명 메타가 지금도 신뢰하는 그 열쇠의 서명이고, 본문이 있으며 해시가 맞는가 */
  function installedIntact(id, rec) {
    const f = fileOf(rec);
    if (!f || !HEX64.test(String(rec.sha256 || ''))) return false;
    const signer = signingKeyId({ bundleId: id, version: rec.version, expiresAt: rec.expiresAt, sha256: rec.sha256, payloadUrl: rec.payloadUrl, signature: rec.signature });
    if (!signer || signer !== rec.keyId) return false;
    try { return sha256(fs.readFileSync(f)) === rec.sha256; } catch { return false; }
  }

  /* 매니페스트를 서명한 신뢰 열쇠의 id(없으면 null) */
  function signingKeyId(manifest) {
    if (!manifest || typeof manifest !== 'object') return null;
    if (!HEX64.test(String(manifest.sha256 || '')) || !VERSION_RE.test(String(manifest.version || ''))) return null;
    let sig;
    try { sig = Buffer.from(String(manifest.signature || ''), 'base64'); } catch { return null; }
    if (sig.length !== 64) return null;
    const msg = signedMessage(manifest);
    const i = keys.findIndex(k => { try { return crypto.verify(null, msg, k, sig); } catch { return false; } });
    return i < 0 ? null : keyIds[i];
  }
  const verifyManifestSignature = manifest => signingKeyId(manifest) !== null;
  function verifySignature(manifest, payload) {
    if (!verifyManifestSignature(manifest)) return false;
    return sha256(payload) === manifest.sha256;
  }

  /* 번들 하나 적용. expectedId는 호출부가 요청한 종류(바꿔치기 차단) */
  async function apply(expectedId, manifest, payload) {
    if (!BUNDLE_KINDS.includes(expectedId)) return fail('BUNDLE_KIND_INVALID');
    fs.mkdirSync(dir, { recursive: true });
    const buf = Buffer.isBuffer(payload) ? payload : Buffer.from(payload ?? '');
    if (buf.length > MAX_PAYLOAD) return fail('UPDATE_UNAVAILABLE');
    return withExclusiveLock(lockPath, async () => {
      // 1) 서명 + 종류
      if (!verifySignature(manifest, buf) || manifest.bundleId !== expectedId) return fail('SIGNATURE_INVALID');
      const read = readState();
      if (!read.ok) return fail('BUNDLE_STATE_UNREADABLE');
      const state = read.state;
      const installed = state[expectedId] && typeof state[expectedId] === 'object' ? state[expectedId] : null;
      const base = builtin[expectedId] || null;
      const exp = Date.parse(manifest.expiresAt);
      const notExpired = Number.isFinite(exp) && exp > now();
      // 2) 버전: 하한 = max(설치, 내장)
      const floor = [installed?.version, base?.version].filter(Boolean).reduce((m, v) => (m === null || compareVersions(v, m) > 0 ? v : m), null);
      if (floor !== null) {
        const c = compareVersions(manifest.version, floor);
        if (c < 0) return { ...fail('BUNDLE_DOWNGRADE'), installed: floor };
        if (c === 0 && notExpired) {
          // 새 매니페스트만이 아니라 지금 적용 중인 번들(설치본 또는 내장 기본) 자체가 만료 전이고 해시가 같아야 최신으로 본다
          const alive = rec => { const t = Date.parse(rec?.expiresAt); return Number.isFinite(t) && t > now(); };
          const sameHash = rec => HEX64.test(String(rec?.sha256 || '')) && rec.sha256 === manifest.sha256;
          const instAtFloor = installed && compareVersions(installed.version, floor) === 0 && installedIntact(expectedId, installed);
          if (instAtFloor) {
            if (alive(installed) && sameHash(installed)) return { ok: true, code: 'ALREADY_UP_TO_DATE', version: installed.version };
          } else if (base && compareVersions(base.version, floor) === 0) {
            if (alive(base) && sameHash(base)) return { ok: true, code: 'ALREADY_UP_TO_DATE', version: base.version };
          }
          // 같은 버전이지만 적용본이 만료 · 해시 불일치 · 본문 없음 · 깨짐 → 아래 검증을 모두 거쳐 다시 설치
        }
      }
      // 3) 만료
      if (!notExpired) return fail('BUNDLE_EXPIRED');
      // 4) 버전별 본문 파일 + 사전 검증
      const fileName = bundleFileName(expectedId, String(manifest.version), String(manifest.sha256));
      const target = path.join(dir, fileName);
      const tmp = `${target}.${crypto.randomBytes(4).toString('hex')}.tmp`;
      const fd = fs.openSync(tmp, 'wx', 0o600);
      try { writeAll(fd, buf); fs.fsyncSync(fd); }
      catch { fs.closeSync(fd); fs.rmSync(tmp, { force: true }); return fail('BUNDLE_WRITE_FAILED'); }
      fs.closeSync(fd);
      let valid = false;
      try {
        if (expectedId === 'yara-core') {
          const r = typeof compile === 'function' ? await compile(expectedId, buf, tmp) : { ok: false };
          valid = !!r && r.ok === true;
        } else valid = validateOsvIndex(buf);
      } catch { valid = false; }
      if (!valid) { fs.rmSync(tmp, { force: true }); return fail('BUNDLE_COMPILE_FAILED'); }
      // 원자 교체 직전 임시 파일 해시를 다시 확인한다(짧은 쓰기 · 컴파일 중 교체 차단)
      let tmpOk = false;
      try { tmpOk = sha256(fs.readFileSync(tmp)) === manifest.sha256; } catch { tmpOk = false; }
      if (!tmpOk) { fs.rmSync(tmp, { force: true }); return fail('BUNDLE_WRITE_FAILED'); }
      // 같은 버전을 다시 설치할 때는 target이 지금 쓰는 본문일 수 있다. 지우지 않고 옆으로 옮겨 두었다가,
      // 활성 참조 기록까지 끝나면 버리고 실패하면 되돌린다
      const undo = `${target}.${crypto.randomBytes(4).toString('hex')}.prev.tmp`;
      let kept = false, placed = false;
      const rollback = code => {
        try { if (placed) fs.rmSync(target, { force: true }); if (kept) fs.renameSync(undo, target); } catch { /* 되돌리지 못하면 status()가 corrupt로 알린다 */ }
        fs.rmSync(tmp, { force: true });
        return fail(code);
      };
      try {
        if (fs.existsSync(target)) { fs.renameSync(target, undo); kept = true; }
        fs.renameSync(tmp, target);
        placed = true;
      } catch { return rollback('BUNDLE_WRITE_FAILED'); }
      // 활성 참조 하나만 원자 교체(잠금 안에서 다시 읽어 손상이면 멈춤)
      const again = readState();
      if (!again.ok) return rollback('BUNDLE_STATE_UNREADABLE');
      const prev = again.state[expectedId];
      again.state[expectedId] = {
        version: String(manifest.version), sha256: manifest.sha256, expiresAt: String(manifest.expiresAt), file: fileName,
        signature: String(manifest.signature), keyId: signingKeyId(manifest), ...(manifest.payloadUrl === undefined || manifest.payloadUrl === null ? {} : { payloadUrl: String(manifest.payloadUrl) }),
        installedAt: new Date(now()).toISOString(),
      };
      try { atomicWrite(statePath, JSON.stringify(again.state, null, 2)); }
      catch { return rollback('BUNDLE_WRITE_FAILED'); }
      if (kept) { try { fs.rmSync(undo, { force: true }); } catch { /* 사용 중이면 남겨 둔다 */ } }
      // 이전 버전 본문은 활성 참조가 바뀐 뒤에만 지운다
      const old = fileOf(prev);
      if (old && path.basename(old) !== fileName) fs.rmSync(old, { force: true });
      return { ok: true, code: 'UPDATED', version: String(manifest.version) };
    });
  }

  /* 설치 상태. 내장 기본 번들이 더 새로우면 내장 쪽을 채택한다.
   * 설치 기록은 있는데 서명 · 본문이 맞지 않으면 내장으로 조용히 넘어가지 않고 integrityFailed · status: 'corrupt'를 함께 알린다 */
  function status() {
    const read = readState();
    const state = read.ok ? read.state : {};
    const out = {};
    for (const id of BUNDLE_KINDS) {
      const intact = !!state[id] && installedIntact(id, state[id]);
      const local = intact ? state[id] : null;
      const base = builtin[id];
      const pick = local && (!base || compareVersions(local.version, base.version) >= 0) ? { ...local, source: 'update' } : base ? { ...base, source: 'builtin' } : null;
      const stale = !!pick && Number.isFinite(Date.parse(pick.expiresAt)) && Date.parse(pick.expiresAt) <= now();
      out[id] = pick ? { version: pick.version, expiresAt: pick.expiresAt, source: pick.source, stale } : { version: null, stale: false, source: 'none' };
      const corrupt = !!state[id] && !intact;
      out[id].status = !read.ok ? 'unreadable' : corrupt ? 'corrupt' : pick ? 'ok' : 'none';
      out[id].integrityFailed = corrupt;
      if (!read.ok) out[id].stateUnreadable = true;
    }
    return out;
  }

  function payloadPath(id) {
    if (!BUNDLE_KINDS.includes(id)) return null;
    const read = readState();
    if (!read.ok) return null;
    const st = status()[id];
    if (!st || st.source !== 'update') return null;
    return fileOf(read.state[id]);
  }

  const originOk = (u, manifestUrl) => u.protocol === 'https:' && !u.username && !u.password && (u.origin === manifestUrl.origin || trusted.has(u.origin));

  /* 본문을 64 MiB 상한으로 스트리밍 수신(넘으면 즉시 중단) */
  async function readCapped(res, cap, controller) {
    const len = Number(res.headers?.get?.('content-length'));
    if (Number.isFinite(len) && len > cap) { controller.abort(); return null; }
    if (res.body && typeof res.body.getReader === 'function') {
      const reader = res.body.getReader();
      const chunks = [];
      let total = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > cap) { controller.abort(); try { await reader.cancel(); } catch {} return null; }
        chunks.push(Buffer.from(value));
      }
      return Buffer.concat(chunks, total);
    }
    const b = Buffer.from(await res.arrayBuffer());
    return b.length > cap ? null : b;
  }

  /* 서명 번들 받아 적용(유일한 외부 연결). 본문 요청 전에 매니페스트 서명 · 종류 · 만료 · 본문 출처를 먼저 검증한다 */
  async function fetchAndApply(bundleId, manifestUrl, { timeoutMs = fetchTimeoutMs } = {}) {
    if (!BUNDLE_KINDS.includes(bundleId)) return fail('BUNDLE_KIND_INVALID');
    if (typeof fetchImpl !== 'function') return fail('UPDATE_UNAVAILABLE');
    // 직접 호출은 https만 확인한다(등록 출처 검증은 IPC 입구 update()가 먼저 한다)
    let mu;
    try { mu = new URL(manifestUrl); } catch { return fail('UPDATE_UNAVAILABLE'); }
    if (mu.protocol !== 'https:' || mu.username || mu.password) return fail('UPDATE_UNAVAILABLE');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    timer.unref?.();
    try {
      const mres = await fetchImpl(mu, { redirect: 'error', signal: controller.signal });
      if (!mres.ok) return fail('UPDATE_UNAVAILABLE');
      const mraw = await readCapped(mres, MAX_MANIFEST, controller);
      if (!mraw) return fail('UPDATE_UNAVAILABLE');
      let manifest;
      try { manifest = JSON.parse(mraw.toString('utf8')); } catch { return fail('SIGNATURE_INVALID'); }
      // 본문 요청 전 검증: 서명(payloadUrl 포함) · 종류 · 만료 · 출처
      if (!verifyManifestSignature(manifest) || manifest.bundleId !== bundleId || typeof manifest.payloadUrl !== 'string') return fail('SIGNATURE_INVALID');
      const exp = Date.parse(manifest.expiresAt);
      if (!Number.isFinite(exp) || exp <= now()) return fail('BUNDLE_EXPIRED');
      let pu;
      try { pu = new URL(manifest.payloadUrl, mu); } catch { return fail('UPDATE_UNAVAILABLE'); }
      if (!originOk(pu, mu)) return fail('UPDATE_UNAVAILABLE');
      const pres = await fetchImpl(pu, { redirect: 'error', signal: controller.signal });
      if (!pres.ok) return fail('UPDATE_UNAVAILABLE');
      const payload = await readCapped(pres, MAX_PAYLOAD, controller);
      if (!payload) return fail('UPDATE_UNAVAILABLE');
      return await apply(bundleId, manifest, payload);
    } catch {
      return fail('UPDATE_UNAVAILABLE');
    } finally {
      clearTimeout(timer);
    }
  }

  /* 브리지 IPC 입구: update('yara-core') 또는 update(['yara-core', 'osv-index']) */
  async function update(bundleIds, opts = {}) {
    const ids = (Array.isArray(bundleIds) ? bundleIds : [bundleIds]).filter(x => BUNDLE_KINDS.includes(x));
    if (!ids.length) return fail('INVALID_ARGUMENT');
    const urls = { ...(isRecord(manifestUrls) ? manifestUrls : {}), ...(isRecord(opts.manifestUrls) ? opts.manifestUrls : {}) };
    // 미등록 출처 주소는 네트워크 요청 전에 모두 거부한다(하나라도 있으면 아무것도 받지 않는다)
    const results = {};
    for (const id of ids) if (urls[id] && !registeredOrigin(urls[id])) results[id] = { ...fail('UPDATE_UNAVAILABLE'), reason: 'UNTRUSTED_ORIGIN' };
    if (Object.keys(results).length) return { ok: false, error: 'UPDATE_UNAVAILABLE', reason: 'UNTRUSTED_ORIGIN', results };
    for (const id of ids) results[id] = urls[id] ? await fetchAndApply(id, urls[id], opts) : fail('UPDATE_UNAVAILABLE');
    const list = Object.values(results);
    const bad = list.find(r => !r.ok);
    if (bad) return { ok: false, error: bad.error, results };
    return { ok: true, code: list.every(r => r.code === 'ALREADY_UP_TO_DATE') ? 'ALREADY_UP_TO_DATE' : 'UPDATED', results };
  }

  return { apply, status, payloadPath, fetchAndApply, update, verifySignature, verifyManifestSignature };
}

module.exports = { createUpdater, compareVersions, signedMessage, canonicalJson, withExclusiveLock, validateOsvIndex, BUNDLE_KINDS, MAX_PAYLOAD };
