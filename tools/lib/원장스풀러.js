'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { randomUUID, timingSafeEqual } = require('node:crypto');
const { nativeResult, runNativeCommandSync } = require('./cortex-native-bridge.cjs');
const { parseExactJson } = require('./cortex-json.cjs');
const { createDeadline, sha256Digest, sha256Hex, stripUtf8Bom, writeFileAtomicSync } = require('./cortex-common.cjs');

const DEFAULT_SPOOL_DIR = path.join(os.homedir(), 'SYNK_보안', '원장스풀');
const MAX_LINE_BYTES = 262_144;
const MAX_SPOOL_BYTES = 67_108_864;
const DAY_MS = 86_400_000;
const TTL_MS = 14 * DAY_MS;
const LOCK_WAIT_MS = 400;
const LOCK_RETRY_MS = 20;
const lockWait = new Int32Array(new SharedArrayBuffer(4));
const SEGMENT = /^seg-(\d+)-(\d+)\.jsonl$/;
const PERMANENT_CODES = [
  'ACCOUNT_DELETED_WRITE_BLOCKED', 'UNDER_14_UNCONSENTED_BLOCKED', 'SELF_CERTIFYING_SESSION_ID_MISMATCH',
  'ANON_SESSION_SECRET_MISMATCH', 'ANON_SIGNAL_OWNER_MISMATCH', 'ANON_DIFF_OWNER_MISMATCH',
];
const DEFERRED = 'AGE_CONSENT_UNVERIFIED_DEFERRED';
const QUARANTINED = 'IDEMPOTENCY_PAYLOAD_MISMATCH';
const DISPOSITION_CODE = new RegExp(`\\b(${[...PERMANENT_CODES, DEFERRED, QUARANTINED].join('|')})\\b`);
const switchOff = () => process.env.SYNK_AGENT_LOOP_V1 === 'off' || process.env.SYNK_TIER4_TRACE_V1 === 'off';
const skipped = () => ({ ok: true, skipped: true, reason: 'switch_off' });
const fail = code => Object.assign(new Error(code), { code });

// Expand the JSON wire spelling and round ties away from zero, matching PostgreSQL numeric.
function numericText(value, places) {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw fail('INVALID_SPOOL_PAYLOAD');
  const [coefficient, exponent = '0'] = String(Math.abs(value)).split('e');
  const [whole, fraction = ''] = coefficient.split('.');
  const digits = whole + fraction;
  const position = whole.length + Number(exponent);
  const scale = places ?? Math.max(0, digits.length - position);
  const cut = position + scale;
  let units = cut <= 0 ? 0n : BigInt(digits.slice(0, cut).padEnd(cut, '0'));
  if (cut >= 0 && Number(digits[cut]) >= 5) units += 1n;
  const result = units.toString().padStart(scale + 1, '0');
  const sign = value < 0 && units !== 0n ? '-' : '';
  return sign + (scale ? `${result.slice(0, -scale)}.${result.slice(-scale)}` : result);
}

function canonicalJson(value, postgres = false) {
  if (Array.isArray(value)) return `[${value.map(entry => canonicalJson(entry, postgres)).join(postgres ? ', ' : ',')}]`;
  if (value !== null && typeof value === 'object') {
    const keys = Object.keys(value);
    if (postgres) {
      // jsonb orders object keys by UTF-8 byte length, then by byte value.
      keys.sort((a, b) => Buffer.byteLength(a) - Buffer.byteLength(b) || Buffer.compare(Buffer.from(a), Buffer.from(b)));
    } else keys.sort();
    return `{${keys.map(key => `${JSON.stringify(key)}${postgres ? ': ' : ':'}${canonicalJson(value[key], postgres)}`).join(postgres ? ', ' : ',')}}`;
  }
  if (typeof value === 'number') return numericText(value);
  return JSON.stringify(value);
}

function spoolField(record, snake) {
  const camel = snake.replace(/_([a-z])/g, (_, letter) => letter.toUpperCase());
  for (const key of [camel, snake, `p_${snake}`]) if (Object.hasOwn(record, key)) return record[key];
  return undefined;
}

function computeCanonicalPayloadSha256(record) {
  const normalized = JSON.parse(JSON.stringify(record));
  const payload = normalized?.rpcArgs ?? normalized?.payload ?? normalized;
  if (payload === null || typeof payload !== 'object') return sha256Hex(canonicalJson(normalized));
  const get = field => spoolField(payload, field);
  const businessUnit = get('business_unit');
  if (businessUnit === undefined) return sha256Hex(canonicalJson(normalized));

  const optionalNumber = (key, precision) => get(key) == null ? '' : numericText(get(key), precision);
  const requiredText = ['business_unit', 'engine_source', 'task_signature', 'execution_layer', 'model_provider_id'];
  if (requiredText.some(key => typeof get(key) !== 'string') || get('chosen_action') == null) {
    throw fail('INVALID_SPOOL_PAYLOAD');
  }
  const parent = get('parent_trace_id') ?? '';
  const latency = get('latency_ms') ?? 0;
  const exploration = get('is_exploration') ?? false;
  if (typeof parent !== 'string' || !Number.isInteger(latency) || typeof exploration !== 'boolean') {
    throw fail('INVALID_SPOOL_PAYLOAD');
  }
  const fields = [
    parent.toLowerCase(), businessUnit, get('engine_source'), get('task_signature'),
    canonicalJson(get('state_snapshot') ?? {}, true), canonicalJson(get('candidate_actions') ?? [], true),
    canonicalJson(get('chosen_action'), true), numericText(get('propensity_score'), 6), exploration,
    get('execution_layer'), get('model_provider_id'), get('sovereign_model_id') ?? '', get('frontier_assimilation_id') ?? '',
    optionalNumber('confidence', 6), optionalNumber('entropy', 6), numericText(get('risk_weight') ?? 0, 4),
    get('escalated_reason') ?? '', latency, numericText(get('cost_usd') ?? 0, 8),
  ];
  return sha256Hex(fields.join('|'));
}

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const SHA256_HEX = /^[0-9a-f]{64}$/i;

function createSpoolAuthProof({ gatewayKey, traceId, payloadSha256, synkUserId, authUserId, authSessionId, iat, proofIssuedAt }) {
  const ids = [traceId, synkUserId, authUserId, authSessionId];
  const timestamps = [iat, proofIssuedAt];
  if (!(gatewayKey instanceof Uint8Array) || gatewayKey.length === 0 ||
      ids.some(id => typeof id !== 'string' || !UUID.test(id)) ||
      typeof payloadSha256 !== 'string' || !SHA256_HEX.test(payloadSha256) ||
      timestamps.some(value => !Number.isSafeInteger(value) && typeof value !== 'bigint')) {
    throw fail('INVALID_SPOOL_AUTH_PROOF_INPUT');
  }
  const domain = `spool_trace:${traceId.toLowerCase()}:${payloadSha256.toLowerCase()}`;
  const subjects = [synkUserId, authUserId, authSessionId].map(id => id.toLowerCase());
  const payloadBytes = Buffer.from(`:${[domain, ...subjects, ...timestamps].join(':')}`, 'utf8');
  return sha256Digest(Buffer.concat([gatewayKey, payloadBytes]));
}

function verifySpoolAuthProof(args, proof = args?.proof) {
  const hex = typeof proof === 'string' ? proof.replace(/^\\x/, '') : null;
  const bytes = hex && SHA256_HEX.test(hex) ? Buffer.from(hex, 'hex') : proof;
  if (!(bytes instanceof Uint8Array) || bytes.length !== 32) return false;
  try {
    return timingSafeEqual(createSpoolAuthProof(args), bytes);
  } catch {
    return false;
  }
}

let ageGate;
const FALLBACK_AGE = /(?:\b(?:i\s+am|i['’]m)\s+(?:[0-9]|1[0-3])\b|(?:^|[\s,.!?])(?:저는|나는|제가|난|나|저)?\s*(?:만\s*)?(?:(?:[0-9]|1[0-3])\s*(?:살|세)|(?:열[한두세]?|한|두|세|네|다섯|여섯|일곱|여덟|아홉)\s*살|14\s*세\s*미만|초등학생|초딩|초[1-6]|중1))/iu;

// 서버 묶음(tools/자동화서버/설치.mjs collectFiles)은 tools 밖을 싣지 않는다. 경로를 조각으로 두어 정적 추적에 걸리지 않게 하고,
// 서버처럼 이 파일이 없으면 아래 catch가 FALLBACK_AGE로 닫힌 쪽(fail-closed)을 지킨다. 해석 기준은 이 모듈 자리 그대로다.
const AGE_GATE_SPEC = ['..', '..', 'packages', 'motif', 'src', 'gate.mjs'].join('/');

async function hasUnder14Cue(...inputs) {
  ageGate ??= import(AGE_GATE_SPEC)
    .then(module => text => module.detectAgeSignal(text).signal === 'under_14_candidate')
    .catch(() => text => FALLBACK_AGE.test(text.normalize('NFKC')));
  const detectsAge = await ageGate;
  const pending = [...inputs];
  const inspected = new WeakSet();
  while (pending.length) {
    const value = pending.pop();
    if (typeof value === 'string' && (value === 'under_14_unconsented' || detectsAge(value))) return true;
    if (value && typeof value === 'object' && !inspected.has(value)) {
      inspected.add(value);
      for (const child of Object.values(value)) pending.push(child);
    }
  }
  return false;
}

function lstat(file) {
  return fs.lstatSync(file, { throwIfNoEntry: false });
}

function safeDirectory(dir, create = false, mode = 0o700) {
  const absolute = path.resolve(dir);
  const parent = path.dirname(absolute);
  if (absolute !== parent && !safeDirectory(parent, create)) return false;
  let stat = lstat(absolute);
  if (!stat && create) {
    try {
      fs.mkdirSync(absolute, { mode });
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
    }
    stat = lstat(absolute);
  }
  if (!stat) return false;
  if (stat.isSymbolicLink()) throw fail('SPOOL_SYMLINK_REJECTED');
  if (!stat.isDirectory()) throw fail('SPOOL_INVALID_DIRECTORY');
  return true;
}

const sharedMode = mode => (mode & 0o077) === 0o070;
const sharedDirectory = dir => process.platform !== 'win32' && sharedMode(fs.statSync(dir).mode);

function privateDirectory(dir, root = dir) {
  const inherit = dir !== root && sharedDirectory(root);
  safeDirectory(dir, true, inherit ? 0o770 : 0o700);
  if (process.platform === 'win32') return;
  const { mode } = fs.statSync(dir);
  const wanted = inherit || sharedMode(mode) ? 0o770 : 0o700;
  if ((mode & 0o777) === wanted) return;
  // 공유 폴더에서 상속받은 setgid만 보존한다. RestrictSUIDSGID가 거부할 때만 다시 시도한다.
  if (inherit && (mode & 0o2000)) {
    try { return fs.chmodSync(dir, wanted | 0o2000); }
    catch (e) { if (e.code !== 'EPERM') throw e; }
  }
  fs.chmodSync(dir, wanted);
}

function openSpoolFile(file) {
  const mode = sharedDirectory(path.dirname(file)) ? 0o660 : 0o600;
  const fd = fs.openSync(file, 'wx', mode);
  try {
    // umask가 지운 그룹 권한을 공개 전에 복구한다.
    if (process.platform !== 'win32' && (fs.fstatSync(fd).mode & 0o777) !== mode) fs.fchmodSync(fd, mode);
    return fd;
  } catch (error) {
    fs.closeSync(fd);
    unlinkIfPresent(file);
    throw error;
  }
}

function regularFile(file) {
  const stat = lstat(file);
  // 다른 일꾼이 지우는 순간에는 이름이 아직 보이고 연결 수만 0이다. 바꿔치기가 아니라 이미 없는 파일이다.
  if (stat?.nlink === 0) return undefined;
  if (stat && (stat.isSymbolicLink() || stat.nlink !== 1)) throw fail('SPOOL_SYMLINK_REJECTED');
  if (stat && !stat.isFile()) throw fail('SPOOL_INVALID_FILE');
  return stat;
}

function atomicWrite(file, contents) {
  regularFile(file);
  const dir = path.dirname(path.resolve(file));
  const tempName = `.spool-tmp-${process.pid}-${randomUUID()}`;
  const segment = SEGMENT.test(path.basename(file));
  const mode = segment && sharedDirectory(dir) ? 0o660 : 0o600;
  try {
    writeFileAtomicSync(file, contents, {
      rootDir: dir, tempName, mode,
      commit: segment && process.platform !== 'win32' ? rename => {
        const tmp = path.join(dir, tempName);
        if ((regularFile(tmp).mode & 0o777) !== mode) fs.chmodSync(tmp, mode);
        rename();
      } : undefined,
    });
  } catch (error) {
    if (error.code === 'SYMLINK_REJECTED') throw fail('SPOOL_SYMLINK_REJECTED');
    throw error;
  }
}

function processExists(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code !== 'ESRCH';
  }
}

// Windows에서는 다른 일꾼이 지우는 순간의 잠금 파일을 열면 「이미 있음」이 아니라 이 오류들이 나온다.
const lockClosing = error => process.platform === 'win32' && ['EPERM', 'EACCES', 'EBUSY'].includes(error.code);

function acquireLock(root, name) {
  const file = path.join(root, name);
  const existing = regularFile(file);
  if (existing) {
    let pid;
    try {
      pid = Number(fs.readFileSync(file, 'utf8'));
    } catch (error) {
      if (['ENOENT', 'EACCES'].includes(error.code) || lockClosing(error)) throw fail('SPOOL_BUSY');
      throw error;
    }
    // An owner may have just opened the lock file and still be about to write its PID.
    const stale = Number.isSafeInteger(pid) && pid > 0 ? !processExists(pid) : Date.now() - existing.mtimeMs > 60_000;
    if (!stale) throw fail('SPOOL_BUSY');
    const current = regularFile(file);
    if (!current || current.ino !== existing.ino || current.mtimeMs !== existing.mtimeMs) throw fail('SPOOL_BUSY');
    unlinkIfPresent(file);
  }
  let fd;
  try {
    fd = openSpoolFile(file);
  } catch (error) {
    if (error.code === 'EEXIST' || lockClosing(error)) throw fail('SPOOL_BUSY');
    throw error;
  }
  try {
    fs.writeFileSync(fd, String(process.pid));
  } catch (error) {
    fs.unlinkSync(file);
    throw error;
  } finally {
    fs.closeSync(fd);
  }
  return () => fs.unlinkSync(file);
}

function withStorageLock(root, operation, waitMs = LOCK_WAIT_MS) {
  safeDirectory(root);
  const deadline = createDeadline(waitMs);
  let release;
  while (!release) {
    try {
      release = acquireLock(root, '.storage.lock');
    } catch (error) {
      const remaining = deadline.remainingMs();
      if (error.code !== 'SPOOL_BUSY' || remaining <= 0) throw error;
      Atomics.wait(lockWait, 0, 0, Math.min(LOCK_RETRY_MS, remaining));
    }
  }
  try {
    return operation();
  } finally {
    release();
  }
}

function segments(root, folder = '') {
  const dir = path.join(root, folder);
  if (!safeDirectory(dir)) return [];
  return fs.readdirSync(dir).flatMap(name => {
    const match = name.match(SEGMENT);
    if (!match) return [];
    const file = path.join(dir, name);
    const info = regularFile(file);
    return info ? [{ file, folder, at: Number(match[1]), size: info.size }] : [];
  }).sort((a, b) => a.at - b.at || a.file.localeCompare(b.file));
}

function newSegment(root, folder, nowMs) {
  const dir = path.join(root, folder);
  privateDirectory(dir, root);
  let timestamp = nowMs;
  let file = path.join(dir, `seg-${timestamp}-${process.pid}.jsonl`);
  while (lstat(file)) {
    regularFile(file);
    file = path.join(dir, `seg-${++timestamp}-${process.pid}.jsonl`);
  }
  return file;
}

function readSegment(segment) {
  const { file } = segment;
  const stat = regularFile(file);
  if (!stat) return null;
  if (stat.size > MAX_SPOOL_BYTES) throw fail('SPOOL_CORRUPT_SEGMENT');
  // 복구 인덱스와 원문 바이트가 묶여 있어 손상 줄을 건너뛰거나 재직렬화하지 않는다.
  const body = stripUtf8Bom(fs.readFileSync(file, 'utf8'));
  const lines = body.trimEnd().split('\n');
  let hold = null;
  let move = null;
  if (lines[0].startsWith('{"_spoolHold":')) {
    const header = JSON.parse(lines.shift());
    hold = header._spoolHold;
    move = header.move ?? null;
  }
  return {
    hold,
    move,
    lines,
    records: lines.map(line => {
      if (Buffer.byteLength(line) > MAX_LINE_BYTES) throw fail('SPOOL_LINE_TOO_LARGE');
      return parseExactJson(line);
    }),
  };
}

const expiredHold = (segment, hold, nowMs) => nowMs - (hold?.deferredAt ?? hold?.quarantinedAt ?? segment.at) > TTL_MS;

function evictable(record, nowMs) {
  const expiry = record?.expiresAt;
  const expiryMs = typeof expiry === 'string' ? Date.parse(expiry) : expiry;
  return (Number.isFinite(expiryMs) && expiryMs <= nowMs) || record?.critical === false || record?.nonCritical === true;
}

// additionalBytes is the peak at-rest growth of the whole spool tree (main + deferred/ + quarantine/), including any
// hold/move metadata a settle wraps around a row, so the tree never exceeds MAX_SPOOL_BYTES even transiently.
function reserveCapacity(root, additionalBytes, nowMs, keep = null) {
  const entries = [...segments(root), ...segments(root, 'deferred'), ...segments(root, 'quarantine')]
    .sort((a, b) => a.at - b.at);
  let total = entries.reduce((sum, entry) => sum + entry.size, 0);
  if (total + additionalBytes <= MAX_SPOOL_BYTES) return;
  const draining = lstat(path.join(root, '.drain.lock'));
  for (const entry of entries) {
    if (draining && entry.folder !== 'quarantine') continue;
    if (keep && entry.file === keep) continue;
    let disposable;
    try {
      const segment = readSegment(entry);
      disposable = !segment?.move && (entry.folder ? expiredHold(entry, segment?.hold, nowMs)
        : segment?.records.every(record => evictable(record, nowMs)));
    } catch {
      disposable = false;
    }
    if (!disposable) continue;
    fs.unlinkSync(entry.file);
    total -= entry.size;
    if (total + additionalBytes <= MAX_SPOOL_BYTES) return;
  }
  throw fail('SPOOL_CAPACITY_EXCEEDED');
}

function operationTime(nowMs) {
  if (!Number.isSafeInteger(nowMs) || nowMs < 0) throw fail('INVALID_SPOOL_TIMESTAMP');
  return nowMs;
}

// A file-backed producer supplies byte offsets. The age gate inspects a copy,
// and the native reader checks its hash before publishing the original bytes.
async function appendSpoolFile(inputPath, options = {}) {
  return appendSpoolRecord(undefined, { ...options, inputPath: path.resolve(inputPath) });
}

function sourceBytes(inputPath, offset, length) {
  safeDirectory(path.dirname(inputPath));
  const stat = regularFile(inputPath);
  const size = length ?? (stat?.size - offset);
  if (![offset, size].every(n => Number.isSafeInteger(n) && n >= 0) || offset + size > stat.size) throw fail('INVALID_SPOOL_PAYLOAD');
  if (size > MAX_LINE_BYTES + 2) throw fail('SPOOL_LINE_TOO_LARGE');
  const bytes = Buffer.alloc(size);
  const fd = fs.openSync(inputPath, 'r');
  try {
    if (fs.readSync(fd, bytes, 0, size, offset) !== size) throw fail('SPOOL_INPUT_CHANGED');
    return bytes;
  } finally { fs.closeSync(fd); }
}

// Only a single append has a recoverable name. Atomic rewrites, hold moves and
// pre-upgrade temporary files must never be replayed as new decisions.
const PENDING_APPEND = /^\.spool-tmp-([1-9][0-9]{0,9})-append-v1-([1-9][0-9]{0,15})-([0-9a-f]{64})-([0-9a-f-]{36})$/;
const pendingName = (at, hash) => `.spool-tmp-${process.pid}-append-v1-${at}-${hash}-${randomUUID()}`;

function finishAppend(root, tmp, line, nowMs, createdAt = nowMs) {
  const result = nativeResult(runNativeCommandSync({
    cmd: 'ledger-append', workspaceRoot: root,
    payload: { nowMs, inputPath: tmp, producerPid: process.pid, sha256: sha256Hex(line) },
    jsFallback: () => { reserveCapacity(root, Buffer.byteLength(line), nowMs); return { ok: true }; },
  }));
  if (result.ok) fs.renameSync(tmp, newSegment(root, '', createdAt));
  return result;
}

function pendingAppends(root) {
  if (!safeDirectory(root)) return [];
  return fs.readdirSync(root).filter(name => PENDING_APPEND.test(name)).sort();
}

// 각 기록의 저장 단계마다 잠금 획득 전의 충돌만 최대 두 번 재시도한다.
// 이미 끝난 원격 전송은 다시 하지 않고 로컬 저장 단계만 기다린다.
function retryStorage() {
  return async function retry(operation) {
    const delays = [250, 1000];
    for (;;) {
      try { return operation(); }
      catch (e) {
        if (e?.code !== 'SPOOL_BUSY' || !delays.length) throw e;
        await new Promise(resolve => setTimeout(resolve, delays.shift()));
      }
    }
  };
}

async function recoverAppends({ spoolDir, validRecord, nowMs = Date.now(), limit = 8 }) {
  const root = path.resolve(spoolDir);
  const counts = { restored: 0, incomplete: 0 };
  if (switchOff()) return counts;
  operationTime(nowMs);
  const retry = retryStorage();
  const candidates = pendingAppends(root);
  // 일반 조각만 있는 PC도 이미 걸려 있는 저장 잠금은 전송 전에 기다린다.
  // 전송 후 잠금인지 판별할 수 없는 네이티브 드레인을 다시 부르지 않는다.
  if (!candidates.length && safeDirectory(root) && regularFile(path.join(root, '.storage.lock'))) {
    try { await retry(() => withStorageLock(root, () => {})); }
    catch (error) {
      if (error.code !== 'SPOOL_BUSY') throw error;
      counts.busy = true;
    }
    return counts;
  }
  for (const name of candidates) {
    if (switchOff() || counts.restored >= Math.min(8, limit)) break;
    const [, pidText, created, hash] = PENDING_APPEND.exec(name);
    const pid = Number(pidText), at = Number(created);
    if (pid > 2147483647 || !Number.isSafeInteger(at) || nowMs - at < 300000 || processExists(pid)) continue;
    const file = path.join(root, name);
    try {
      const stat = regularFile(file);
      if (!stat || nowMs - stat.mtimeMs < 300000) continue;
      if (stat.size > MAX_LINE_BYTES + 1 || nowMs - at >= TTL_MS) throw fail('SPOOL_INVALID_RECOVERY');
      const raw = fs.readFileSync(file);
      const line = raw.toString('utf8');
      if (!raw.equals(Buffer.from(line)) || !line.endsWith('\n') || /[\r\n]/.test(line.slice(0, -1)) ||
          sha256Hex(line) !== hash) throw fail('SPOOL_CORRUPT_SEGMENT');
      const record = JSON.parse(line);
      if (!validRecord(record) || await hasUnder14Cue(record)) throw fail('SPOOL_INVALID_RECOVERY');
      await retry(() => withStorageLock(root, () => {
        const current = regularFile(file);
        if (!current || switchOff() || processExists(pid)) return;
        if (current.ino !== stat.ino || current.mtimeMs !== stat.mtimeMs ||
            current.size !== raw.length || !raw.equals(fs.readFileSync(file))) throw fail('SPOOL_CHANGED');
        // Claim under the normal producer lock. A crash before the final rename
        // leaves exactly one recoverable file, including during recovery itself.
        const tmp = path.join(root, pendingName(at, hash));
        fs.renameSync(file, tmp);
        try {
          const result = finishAppend(root, tmp, line, nowMs, at);
          if (!result.ok) throw fail(result.reason || 'SPOOL_WRITE_FAILED');
          counts.restored++;
        } catch (e) {
          if (!lstat(file) && regularFile(tmp)) fs.renameSync(tmp, file);
          throw e;
        }
      }));
    } catch (e) {
      if (e.code === 'ENOENT') continue;
      if (e.code === 'SPOOL_BUSY') { counts.busy = true; break; }
      counts.incomplete++;
      const reason = e instanceof SyntaxError ? 'INVALID_JSON' :
        (['SPOOL_INVALID_RECOVERY','SPOOL_CORRUPT_SEGMENT','SPOOL_BUSY','SPOOL_CHANGED','SPOOL_UNSAFE_PATH'].includes(e.code)
          ? e.code : 'CHECK_FAILED');
      if (['INVALID_JSON','SPOOL_INVALID_RECOVERY','SPOOL_CORRUPT_SEGMENT'].includes(reason)) {
        counts.manualReview = (counts.manualReview ?? 0) + 1;
      }
      // 파일 안의 내용과 경로는 출력하지 않는다. 파일명 끝의 임의 식별자로만 찾는다.
      counts.issues ??= [];
      if (counts.issues.length < 8) counts.issues.push({ id: name.slice(-12), reason });
    }
  }
  return counts;
}

async function appendSpoolRecord(record, { spoolDir = DEFAULT_SPOOL_DIR, nowMs = Date.now(), text, metadata, ageConsentStatus,
  inputPath, offset = 0, length } = {}) {
  if (switchOff()) return skipped();
  try {
    operationTime(nowMs);
    if (inputPath !== undefined) inputPath = path.resolve(inputPath);
    const bytes = inputPath && sourceBytes(inputPath, offset, length);
    const json = bytes ? stripUtf8Bom(bytes.toString('utf8')).trim()
      : JSON.stringify(record, (_, value) => typeof value === 'bigint' ? JSON.rawJSON(String(value)) : value);
    if (json === undefined) throw fail('INVALID_SPOOL_PAYLOAD');
    if (/[\r\n]/.test(json)) throw fail('INVALID_SPOOL_PAYLOAD');
    const stored = JSON.parse(json);
    if (!stored || typeof stored !== 'object' || Array.isArray(stored) || Object.hasOwn(stored, '_spoolHold')) {
      throw fail('INVALID_SPOOL_PAYLOAD');
    }
    if (await hasUnder14Cue(stored, text, metadata, ageConsentStatus)) {
      return { ok: false, dropped: true, reason: 'UNDER_14_CUE_DROPPED' };
    }
    if (switchOff()) return skipped();
    if (Buffer.byteLength(json) > MAX_LINE_BYTES) throw fail('SPOOL_LINE_TOO_LARGE');
    const root = path.resolve(spoolDir);
    privateDirectory(root);
    const appendJs = () => {
      reserveCapacity(root, Buffer.byteLength(json) + 1, nowMs);
      atomicWrite(newSegment(root, '', nowMs), `${json}\n`);
      return { ok: true };
    };
    if (bytes) return nativeResult(runNativeCommandSync({
      cmd: 'spool-append', workspaceRoot: root,
      payload: { nowMs, inputPath, offset, length: bytes.length, sha256: sha256Hex(bytes) },
      jsFallback: () => withStorageLock(root, appendJs),
    }));
    return withStorageLock(root, () => {
      const line = json + '\n';
      const resumable = stored.schema === 'synk-learning-capture/v1' && stored.recordKind === 'decision_trace' &&
        !Object.hasOwn(stored, 'rpcName') && !Object.hasOwn(stored, 'rpcArgs');
      const tmp = path.join(root, resumable ? pendingName(nowMs, sha256Hex(line)) : `.spool-tmp-${process.pid}-${randomUUID()}`);
      const fd = openSpoolFile(tmp);
      try {
        try { fs.writeFileSync(fd, line); fs.fsyncSync(fd); }
        finally { fs.closeSync(fd); }
        return finishAppend(root, tmp, line, nowMs);
      } finally { unlinkIfPresent(tmp); }
    });
  } catch (error) {
    return { ok: false, reason: error.code ?? 'SPOOL_WRITE_FAILED' };
  }
}

function disposition(result) {
  const details = [result, result?.error].flatMap(value => [value, value?.code, value?.reason, value?.message]);
  for (const detail of details) {
    const code = typeof detail === 'string' ? detail.match(DISPOSITION_CODE)?.[1] : undefined;
    if (code === DEFERRED) return 'deferred';
    if (code === QUARANTINED) return 'quarantine';
    if (code) return 'dropped';
  }
  if (result === true || result?.ok === true ||
      (result !== null && typeof result === 'object' && 'error' in result && result.error === null)) return 'sent';
  return 'retry';
}

function segmentText(lines, hold, move) {
  const header = hold || move ? `${JSON.stringify({ _spoolHold: hold, move })}\n` : '';
  return header + `${lines.join('\n')}\n`;
}

function removeLine(segment, contents, index) {
  contents.lines.splice(index, 1);
  if (contents.lines.length) atomicWrite(segment.file, segmentText(contents.lines, contents.hold));
  else fs.unlinkSync(segment.file);
}

function unlinkIfPresent(file) {
  try {
    fs.unlinkSync(file);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}

function completeMove(root, segment, contents, move, reserveAtMs = null) {
  const { folder, name, index, hold } = move;
  if ((folder !== 'deferred' && folder !== 'quarantine') || !SEGMENT.test(name) ||
      !Number.isInteger(index) || contents.lines[index] === undefined ||
      !Number.isSafeInteger(hold?.[folder === 'deferred' ? 'deferredAt' : 'quarantinedAt'])) {
    throw fail('SPOOL_CORRUPT_SEGMENT');
  }
  const dir = path.join(root, folder);
  privateDirectory(dir, root);
  const destination = path.join(dir, name);
  const target = segmentText([contents.lines[index]], hold);
  if (!regularFile(destination)) {
    // Resuming an interrupted move publishes a new wrapped segment: reserve its final bytes first (fail closed, the row stays put).
    if (reserveAtMs !== null) reserveCapacity(root, Buffer.byteLength(target), reserveAtMs, segment.file);
    atomicWrite(destination, target);
  } else if (fs.readFileSync(destination, 'utf8') !== target) throw fail('SPOOL_CORRUPT_SEGMENT');
  removeLine(segment, contents, index);
}

function settleRecord(root, segment, contents, index, status, nowMs) {
  return withStorageLock(root, () => {
    if (status === 'deferred' || status === 'quarantine') {
      const hold = status === 'deferred' ? { deferredAt: nowMs } : { quarantinedAt: nowMs };
      const name = path.basename(newSegment(root, status, nowMs));
      const move = { folder: status, name, index, hold };
      // Capacity is checked against the wrapped bytes: the source briefly carries the move header while the destination
      // holds the row plus its hold header. When even evicting expired holds cannot make room, apply backpressure:
      // leave the row where it is (retried on the next drain) instead of overflowing the 64 MiB cap.
      const staged = segmentText(contents.lines, contents.hold, move);
      const target = segmentText([contents.lines[index]], hold);
      const current = regularFile(segment.file)?.size ?? 0;
      const growth = Math.max(0, Buffer.byteLength(staged) - current) + Buffer.byteLength(target);
      try {
        reserveCapacity(root, growth, nowMs, segment.file);
      } catch (error) {
        if (error.code === 'SPOOL_CAPACITY_EXCEEDED') return false;
        throw error;
      }
      // Persist the disposition before publishing the destination, so an interrupted move never resends the source row.
      atomicWrite(segment.file, staged);
      completeMove(root, segment, contents, move);
    } else {
      removeLine(segment, contents, index);
    }
    return true;
  });
}

async function drainSpoolSegments({ spoolDir = DEFAULT_SPOOL_DIR, transport, nowMs = Date.now() } = {}) {
  if (switchOff()) return skipped();
  const retry = retryStorage();
  const summary = { ok: true, sent: 0, dropped: 0, deferred: 0, quarantined: 0, expired: 0, retained: 0 };
  let release;
  try {
    operationTime(nowMs);
    const root = path.resolve(spoolDir);
    if (!safeDirectory(root)) return summary;
    if (typeof transport !== 'function') throw fail('INVALID_SPOOL_TRANSPORT');
    privateDirectory(root);
    release = acquireLock(root, '.drain.lock');
    const entries = withStorageLock(root, () => [
      ...segments(root), ...segments(root, 'deferred'), ...segments(root, 'quarantine'),
    ]).map(entry => {
      try {
        const contents = readSegment(entry);
        if (contents?.move) {
          withStorageLock(root, () => completeMove(root, entry, contents, contents.move, nowMs));
          contents.records.splice(contents.move.index, 1);
        }
        return { entry, contents };
      } catch (error) {
        if (entry.folder && expiredHold(entry, null, nowMs)) {
          withStorageLock(root, () => unlinkIfPresent(entry.file));
          summary.expired++;
        } else {
          summary.ok = false;
          summary.reason ??= error.code ?? 'SPOOL_CORRUPT_SEGMENT';
        }
        return { entry, contents: null };
      }
    });
    for (const { entry, contents } of entries) {
      if (switchOff()) return skipped();
      if (!contents?.lines.length) continue;
      if (entry.folder && expiredHold(entry, contents.hold, nowMs)) {
        // A settle's capacity reservation may already have evicted this expired hold.
        withStorageLock(root, () => unlinkIfPresent(entry.file));
        summary.expired += contents.records.length;
        continue;
      }
      if (entry.folder === 'quarantine') continue;
      let index = 0;
      for (const record of contents.records) {
        if (switchOff()) return skipped();
        let status = 'quarantine';
        if (entry.folder || !expiredHold(entry, null, nowMs)) {
          try {
            status = disposition(await transport(record));
          } catch (error) {
            status = disposition(error);
          }
        }
        if (status === 'retry' || (status === 'deferred' && entry.folder === 'deferred')) {
          summary[status === 'retry' ? 'retained' : 'deferred']++;
          index++;
        } else if (await retry(() => {
          try { return settleRecord(root, entry, contents, index, status, nowMs); }
          catch (e) { if (e.code === 'SPOOL_BUSY') e.settling = true; throw e; }
        })) {
          summary[status === 'quarantine' ? 'quarantined' : status]++;
        } else {
          summary.retained++;
          summary.backpressure = (summary.backpressure ?? 0) + 1;
          index++;
        }
      }
    }
    return summary;
  } catch (error) {
    if (error.settling) summary.retained++;
    return { ...summary, ok: false, reason: error.code ?? 'SPOOL_DRAIN_FAILED' };
  } finally {
    if (release) release();
  }
}

const EXPIRED_AT = '1970-01-01T00:00:00.000Z';
const MAX_DATE_MS = 8_640_000_000_000_000;

function computeEffectiveRetrainDueAt(modelRow, batchRows = []) {
  let earliest = Infinity;
  for (const batch of batchRows) {
    if (batch.has_deleted_contributor === true && !batch.first_deleted_at) return EXPIRED_AT;
    if (batch.first_deleted_at == null) continue;
    const due = (typeof batch.first_deleted_at === 'string' ? Date.parse(batch.first_deleted_at) : NaN) + 30 * DAY_MS;
    if (!Number.isFinite(due) || due > MAX_DATE_MS) return EXPIRED_AT;
    earliest = Math.min(earliest, due);
  }
  if (modelRow.retrain_due_at != null) {
    const due = typeof modelRow.retrain_due_at === 'string' ? Date.parse(modelRow.retrain_due_at) : NaN;
    if (!Number.isFinite(due)) return EXPIRED_AT;
    earliest = Math.min(earliest, due);
  }
  return earliest === Infinity ? null : new Date(earliest).toISOString();
}

function assertSovereignModelEligible(model, manifest, nowMs = Date.now()) {
  const due = model?.effective_retrain_due_at;
  const dueMs = due === null ? Infinity : (typeof due === 'string' ? Date.parse(due) : NaN);
  const syncedMs = typeof manifest?.syncedAt === 'number' && Number.isFinite(manifest.syncedAt) ? manifest.syncedAt : NaN;
  if (!Number.isSafeInteger(nowMs) || Number.isNaN(dueMs) || dueMs <= nowMs || !Number.isSafeInteger(syncedMs) ||
      syncedMs > nowMs + 60_000 || nowMs - syncedMs > DAY_MS) {
    throw fail('SOVEREIGN_MANIFEST_EXPIRED_OR_CORRUPT');
  }
  return true;
}

const SERVING_STAGES = new Set(['SHADOW', 'CANARY', 'CANARY_DRAINING', 'ACTIVE_PRIMARY']);

async function syncSovereignManifest({ fetchModelsFn, manifestPath, nowMs = Date.now() }) {
  if (switchOff()) return skipped();
  operationTime(nowMs);
  const fetched = await fetchModelsFn();
  if (switchOff()) return skipped();
  const rows = Array.isArray(fetched) ? fetched : fetched?.models ?? fetched?.data;
  const batches = fetched?.batches ?? [];
  if (fetched?.error || !Array.isArray(rows) || !Array.isArray(batches)) throw fail('SOVEREIGN_MANIFEST_FETCH_FAILED');
  const batchesById = Map.groupBy(batches.filter(batch => batch && batch.batch_id != null), batch => batch.batch_id);
  const models = [];
  for (const row of rows) {
    if (!row || typeof row !== 'object' || Array.isArray(row)) continue;
    if (row.deployment_stage != null && !SERVING_STAGES.has(row.deployment_stage)) continue;
    const batchId = row.training_batch_id;
    const joined = [row.synk_engine_training_batches, row.batchRows].flat().filter(Boolean);
    const modelBatches = batchId == null ? joined :
      [...(batchesById.get(batchId) ?? []), ...joined.filter(batch => batch.batch_id === batchId)];
    if (batchId != null && !modelBatches.length) continue;
    const effective = computeEffectiveRetrainDueAt(row, modelBatches);
    const reported = row.effective_retrain_due_at;
    const reportedMs = typeof reported === 'string' ? Date.parse(reported) : NaN;
    if (reported != null && !Number.isFinite(reportedMs)) continue;
    const due = Number.isFinite(reportedMs) && (effective === null || reportedMs < Date.parse(effective))
      ? new Date(reportedMs).toISOString() : effective;
    const model = { ...row, effective_retrain_due_at: due };
    if (due !== null && Date.parse(due) <= nowMs) continue;
    models.push(model);
  }
  const manifest = { syncedAt: nowMs, models };
  const file = path.resolve(manifestPath);
  safeDirectory(path.dirname(file), true);
  atomicWrite(file, `${JSON.stringify(manifest)}\n`);
  return manifest;
}

module.exports = {
  pendingAppends, recoverAppends, withStorageLock,
  appendSpoolFile,
  appendSpoolRecord,
  enqueueSpoolRecord: appendSpoolRecord,
  drainSpoolSegments,
  computeCanonicalPayloadSha256,
  createSpoolAuthProof,
  verifySpoolAuthProof,
  computeEffectiveRetrainDueAt,
  syncSovereignManifest,
  assertSovereignModelEligible,
};
