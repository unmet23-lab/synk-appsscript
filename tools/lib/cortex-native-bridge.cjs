'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const childProcess = require('node:child_process');
const { spawn, spawnSync } = childProcess;
const { randomUUID } = require('node:crypto');
const { assertNoSymlinkChain, nowMonotonicMs, readJsonSafeSync, sha256FileSync, writeJsonAtomicSync } = require('./cortex-common.cjs');

const DEFAULT_PINS = path.join(__dirname, '..', 'cortex-native', 'pins.json');
const PIN_SCHEMA = 'synk-cortex-native-pins/v1';
const DEFAULT_TIMEOUT_MS = 30_000;
const BINARY_NAME = /^synk-cortex-([0-9a-f]{12})(?:\.exe)?$/;
const verifiedBinaryCache = new Map();
const lastMarkedAt = new Map();
const usage = { native: 0, fallback: 0 };

function getNativeUsageStats() {
  return { ...usage };
}

function resolveWalTelemetryDir(env = process.env) {
  if (env.SYNK_CORTEX_TELEMETRY_DIR) return path.resolve(env.SYNK_CORTEX_TELEMETRY_DIR);
  if (process.platform === 'win32') {
    const local = env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    return path.join(local, 'SYNK', 'cortex-native', 'telemetry', 'wal');
  }
  const server = '/srv/synk-auto/state/telemetry/wal';
  if (process.platform === 'linux') {
    try {
      let parent = server;
      while (parent !== '/srv/synk-auto' && !fs.existsSync(parent)) parent = path.dirname(parent);
      if (fs.statSync(parent).isDirectory()) {
        fs.accessSync(parent, fs.constants.W_OK | fs.constants.X_OK);
        return server;
      }
    } catch { /* 개인 실행은 XDG 상태 경로를 쓴다. */ }
  }
  return path.join(env.XDG_STATE_HOME || path.join(os.homedir(), '.local', 'state'), 'synk', 'cortex-native', 'telemetry', 'wal');
}

// 같은 날의 여러 워커가 동시에 읽고 쓰더라도 카운터를 잃지 않게 짧게 직렬화한다.
// 통계 기록은 WAL 실행 결과나 재시도 여부를 바꾸지 않는다.
function recordWalTelemetry({ engine, nowMs = Date.now(), env = process.env, source = 'wal' } = {}) {
  let lock, fd;
  try {
    if ((env.NODE_TEST_CONTEXT || process.env.NODE_TEST_CONTEXT) && !env.SYNK_CORTEX_TELEMETRY_DIR) return;
    if (!['rust', 'native', 'js', 'fallback'].includes(engine)) return;
    const dir = resolveWalTelemetryDir(env);
    const date = new Date(nowMs).toISOString().slice(0, 10);
    const file = path.join(dir, `wal-${date}.json`);
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    lock = file + '.lock';
    const end = nowMonotonicMs() + 150;
    while (fd === undefined) {
      try { fd = fs.openSync(lock, 'wx', 0o600); } catch (e) {
        if (e.code !== 'EEXIST' || nowMonotonicMs() >= end) return;
        const st = fs.lstatSync(lock, { throwIfNoEntry: false });
        if (st?.isFile() && Date.now() - st.mtimeMs > 60_000) fs.unlinkSync(lock);
        else Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5);
      }
    }
    let prev = {};
    try { prev = readJsonSafeSync(file); } catch (e) { if (e.code !== 'ENOENT') return; }
    const native = engine === 'rust' || engine === 'native';
    const last = Math.max(prev.lastObservedAtMs ?? nowMs, nowMs);
    const data = {
      source, date, native: (prev.native ?? 0) + Number(native), fallback: (prev.fallback ?? 0) + Number(!native),
      firstObservedAtMs: Math.min(prev.firstObservedAtMs ?? nowMs, nowMs), lastObservedAtMs: last,
      updatedAt: new Date(last).toISOString(),
    };
    writeJsonAtomicSync(file, data, { rootDir: dir });
    return data;
  } catch { /* 읽기 전용 경로 등 관측 실패는 무시한다. */ }
  finally {
    if (fd !== undefined) {
      try { fs.closeSync(fd); } catch {}
      try { fs.unlinkSync(lock); } catch {}
    }
  }
}

function observeWal(options, frame) {
  if (options?.cmd === 'wal-commit' || options?.cmd === 'wal-recover') {
    recordWalTelemetry({ engine: frame.meta.engine, env: options.env });
  }
  return frame;
}

function remember(cache, key, value) {
  cache.set(key, value);
  if (cache.size > 16) cache.delete(cache.keys().next().value);
}

const MUTATING_COMMANDS = Object.freeze(new Set([
  'wal', 'wal-commit', 'wal-recover', 'ledger', 'ledger-append', 'spool-append', 'ledger-drain',
  'distill-pack', 'net', 'vault-encrypt', 'vault-decrypt',
]));

function parseNativeMode(env = process.env) {
  const mode = String(env.SYNK_CORTEX_NATIVE ?? '').trim().toLowerCase() || 'auto';
  if (['auto', 'off', 'require'].includes(mode)) return mode;
  throw Object.assign(new Error('CORTEX_NATIVE_MODE_INVALID'), { code: 'CORTEX_NATIVE_MODE_INVALID' });
}

function platformKey(platform = process.platform, arch = process.arch) {
  return `${platform}-${arch}`;
}

function defaultNativeBinDir({ env = process.env, platform = process.platform, homeDir = os.homedir() } = {}) {
  if (platform === 'win32') {
    return path.join(env.LOCALAPPDATA || path.join(homeDir, 'AppData', 'Local'), 'SYNK', 'cortex-native', 'bin');
  }
  return env.SYNK_CORTEX_BIN_DIR || '/srv/synk-auto/bin';
}

function hashedBinaryName(sha256, platform = process.platform) {
  return `synk-cortex-${sha256.slice(0, 12).toLowerCase()}${platform === 'win32' ? '.exe' : ''}`;
}

function verifyPinnedBinary({
  pinsPath = DEFAULT_PINS, platform = process.platform, arch = process.arch, binDir = defaultNativeBinDir({ platform }),
} = {}) {
  let pins;
  try {
    pins = readJsonSafeSync(pinsPath);
  } catch (error) {
    return { available: false, reason: error.code === 'ENOENT' ? 'PINS_NOT_FOUND' : 'PINS_INVALID' };
  }
  if (pins?.schema !== PIN_SCHEMA || !Number.isInteger(pins.protocolVersion) || pins.protocolVersion < 1 ||
      !pins.binaries || typeof pins.binaries !== 'object' || Array.isArray(pins.binaries)) {
    return { available: false, reason: 'PINS_INVALID' };
  }
  const { protocolVersion } = pins;
  const unavailable = reason => ({ available: false, reason, protocolVersion });
  const pin = pins.binaries[platformKey(platform, arch)];
  if (pin == null) return unavailable('PIN_NOT_CONFIGURED');
  if (typeof pin.sha256 !== 'string' || !/^[a-f0-9]{64}$/i.test(pin.sha256) ||
      !Number.isSafeInteger(pin.size) || pin.size < 0) return unavailable('PIN_INVALID');

  const sha256 = pin.sha256.toLowerCase();
  // 상대 경로 '.'를 받더라도 spawn이 PATH에서 같은 이름의 다른 파일을 찾지 않게 한다.
  const binPath = path.resolve(binDir, hashedBinaryName(sha256, platform));
  try {
    assertNoSymlinkChain(binDir, binPath);
    const st = fs.lstatSync(binPath, { bigint: true });
    if (st.isSymbolicLink() || !st.isFile()) return unavailable('BINARY_SYMLINK_OR_NOT_FILE');
    if (Number(st.size) !== pin.size) return unavailable('BINARY_SIZE_MISMATCH');
    const key = `${binPath}\0${st.dev}:${st.ino}:${st.size}:${st.mtimeNs}:${st.ctimeNs}`;
    if (verifiedBinaryCache.get(key) !== sha256) {
      // Bound the cold Windows read buffer. The digest still covers every byte through EOF.
      const readOptions = platform === 'win32' ? { chunkSize: 512 * 1024 } : undefined;
      if (sha256FileSync(binPath, readOptions) !== sha256) return unavailable('BINARY_HASH_MISMATCH');
      remember(verifiedBinaryCache, key, sha256);
    }
    return { available: true, binPath, sha256, size: pin.size, protocolVersion };
  } catch (error) {
    if (error.code === 'ENOENT') return unavailable('BINARY_NOT_FOUND');
    if (error.code === 'SYMLINK_REJECTED' || error.code === 'ENOTDIR') return unavailable('BINARY_SYMLINK_OR_NOT_FILE');
    return unavailable('BINARY_UNREADABLE');
  }
}

function pruneOldNativeBinaries({
  binDir = defaultNativeBinDir(), pinsPath = DEFAULT_PINS, activeHashes = [], nowMs = Date.now(), retentionDays = 14, keepLatest = 3,
} = {}) {
  const counts = { kept: 0, removed: 0, skippedLocked: 0 };
  if (!Number.isFinite(nowMs) || !Number.isFinite(retentionDays) || retentionDays < 0 ||
      !Number.isSafeInteger(keepLatest) || keepLatest < 0) throw new RangeError('INVALID_RETENTION');
  const active = new Set(Array.from(activeHashes, hash => hash.slice(0, 12).toLowerCase()));
  // 호출자가 넘긴 다른 작업본의 핀과 현재 작업본의 핀을 모두 지킨다.
  let pins;
  try { pins = readJsonSafeSync(pinsPath); }
  catch (e) { if (e.code !== 'ENOENT') throw e; }
  if (pins) {
    if (pins.schema !== PIN_SCHEMA || !pins.binaries || typeof pins.binaries !== 'object' || Array.isArray(pins.binaries)) {
      throw new Error('PINS_INVALID');
    }
    for (const pin of Object.values(pins.binaries)) {
      if (pin == null) continue;
      if (!/^[0-9a-f]{64}$/i.test(pin.sha256)) throw new Error('PIN_INVALID');
      active.add(pin.sha256.slice(0, 12).toLowerCase());
    }
  }
  const cutoff = nowMs - retentionDays * 86400_000;
  const recent = st => Math.max(st.mtimeMs, st.atimeMs || 0) >= cutoff;
  const dir = fs.lstatSync(binDir, { throwIfNoEntry: false });
  if (!dir || !dir.isDirectory() || dir.isSymbolicLink()) return counts;
  const binaries = [];
  for (const name of fs.readdirSync(binDir)) {
    const match = BINARY_NAME.exec(name);
    if (!match) continue;
    const file = path.join(binDir, name);
    const st = fs.lstatSync(file, { throwIfNoEntry: false });
    if (st?.isFile() && !st.isSymbolicLink()) binaries.push({ file, hash: match[1], st });
  }
  binaries.sort((a, b) => b.st.mtimeMs - a.st.mtimeMs || a.file.localeCompare(b.file));
  for (const [index, { file, hash, st }] of binaries.entries()) {
    if (index < keepLatest || active.has(hash) || recent(st)) {
      counts.kept++;
      continue;
    }
    try {
      // 후보를 모은 사이에 교체하거나 사용한 판은 남긴다.
      const current = fs.lstatSync(file);
      if (!current.isFile() || current.dev !== st.dev || current.ino !== st.ino ||
          current.mtimeMs !== st.mtimeMs || recent(current)) {
        counts.kept++;
        continue;
      }
      fs.unlinkSync(file);
      counts.removed++;
      const refs = file.replace(/\.exe$/, '') + '.refs';
      const companion = fs.lstatSync(refs, { throwIfNoEntry: false });
      if (companion?.isFile() && !companion.isSymbolicLink() && !recent(companion)) fs.unlinkSync(refs);
    } catch (error) {
      if (['EBUSY', 'EPERM', 'EACCES'].includes(error.code)) counts.skippedLocked++;
      else if (error.code !== 'ENOENT') throw error;
    }
  }
  return counts;
}

// Attach provenance to the in-process result without changing its on-disk schema.
function nativeResult(frame) {
  if (frame.error) throw Object.assign(new Error(frame.error), { code: frame.error.split(':')[0] });
  const value = frame.result;
  if (value && typeof value === 'object') {
    Object.defineProperty(value, 'meta', { value: frame.meta, configurable: true });
    if (!Object.hasOwn(value, 'engine')) Object.defineProperty(value, 'engine', { value: frame.meta.engine, configurable: true });
  }
  return value;
}

function normalizeParityOutput(envelope) {
  return { ok: Boolean(envelope.ok), exitCode: envelope.exitCode, result: envelope.result ?? null };
}

async function fallback(jsFallback, payload, reason, cause) {
  return fallbackFrame(await jsFallback(payload, reason, cause), reason);
}

function fallbackFrame(output, reason) {
  usage.fallback++;
  const meta = { engine: 'js', reason };
  if (typeof output?.ok === 'boolean' && Number.isInteger(output.exitCode) && Object.hasOwn(output, 'result')) {
    return { ...normalizeParityOutput(output), meta, ...(output.error !== undefined ? { error: output.error } : {}) };
  }
  return { ok: true, exitCode: 0, meta, result: output };
}

// 자식에게 요청을 보내기 전에 시작이 실패한 경우만 변경 명령을 다시 실행할 수 있다.
class NativeStartError extends Error {
  constructor(cause) {
    super('CORTEX_NATIVE_START_FAILED', { cause });
    this.code = cause.code;
  }
}

function markUsed(file) {
  try {
    const now = Date.now();
    if (now - (lastMarkedAt.get(file) || 0) < 3600_000) return;
    const st = fs.lstatSync(file);
    if (!st.isFile()) return;
    if (now - (st.atimeMs || 0) < 3600_000) {
      remember(lastMarkedAt, file, st.atimeMs);
      return;
    }
    fs.utimesSync(file, new Date(now), st.mtime);
    remember(lastMarkedAt, file, now);
  } catch { /* 이미지 잠금이나 읽기 전용 볼륨이어도 명령은 계속한다. */ }
}

// A platform can still pin an older v1 binary. Check support before handing
// over a non-rewindable input stream or any private key material.
const commandSets = new Map();
function verifyForCommand(pinsPath, binDir, command) {
  const v = verifyPinnedBinary({ pinsPath, binDir });
  if (!command || !v.available) return v;
  if (!commandSets.has(v.sha256)) {
    const list = () => spawnSync(v.binPath, ['--optional-commands'], {
      encoding: 'utf8', windowsHide: true, timeout: 5000, stdio: ['ignore', 'pipe', 'ignore'],
    });
    let probe = list();
    if (probe.status == null || ['EBUSY', 'EPERM'].includes(probe.error?.code)) {
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10);
      const current = verifyPinnedBinary({ pinsPath, binDir });
      if (!current.available) return current;
      if (current.sha256 !== v.sha256 || current.protocolVersion !== v.protocolVersion) {
        return { available: false, reason: 'COMMAND_LIST_UNAVAILABLE' };
      }
      probe = list();
    }
    if (probe.error || probe.status !== 0) return { available: false, reason: 'COMMAND_LIST_UNAVAILABLE' };
    remember(commandSets, v.sha256, new Set(probe.stdout.trim().split(/\s+/)));
  }
  return commandSets.get(v.sha256).has(command) ? v : { available: false, reason: 'COMMAND_UNAVAILABLE' };
}

// Only vault-encrypt has a binary tail. A zero length commits the stream.
// EOF without that frame is an error, including a failed upstream compressor.
async function* vaultFrames(header, readable) {
  yield header;
  for await (const chunk of readable) {
    const data = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    if (!data.length) continue;
    const size = Buffer.allocUnsafe(4);
    size.writeUInt32BE(data.length);
    yield size;
    yield data;
  }
  yield Buffer.alloc(4);
}

// close까지 기다려 마지막 stdout 조각과 프로세스 종료 상태를 함께 확인한다.
function exchange(binPath, request, spawnImpl, env, vaultStream) {
  const input = JSON.stringify(request) + '\n';
  return new Promise((resolve, reject) => {
    let child;
    try {
      child = spawnImpl(binPath, [request.cmd, '--stdio-json'], {
        env, windowsHide: true, shell: false, stdio: ['pipe', 'pipe', 'ignore'],
      });
    } catch (e) { reject(new NativeStartError(e)); return; }
    let started = false, streamError;
    const chunks = [];
    let done = false;
    const timer = setTimeout(() => {
      const error = new Error('CORTEX_NATIVE_TIMEOUT');
      fail(started ? error : new NativeStartError(error));
    }, request.timeoutMs);
    function fail(error) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try { child.kill('SIGKILL'); } catch { /* 이미 종료됨 */ }
      reject(error);
    }
    child.once('error', error => fail(started ? error : new NativeStartError(error)));
    child.stdin.on('error', error => {
      if (vaultStream) streamError = error;
      else fail(error);
    });
    child.stdout.on('error', fail);
    child.stdout.on('data', chunk => chunks.push(Buffer.from(chunk)));
    child.once('close', (code, signal) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (signal || code == null) return reject(new Error('CORTEX_NATIVE_SIGNAL'));
      try {
        const frame = decodeFrame(Buffer.concat(chunks), request, code);
        if (streamError && frame.ok) return reject(streamError);
        resolve(frame);
      } catch (error) {
        reject(error);
      }
    });
    child.once('spawn', () => {
      if (done) return;
      started = true;
      markUsed(binPath);
      if (vaultStream) {
        // Let Rust see EOF and remove its own temporary file on input failure.
        require('node:stream/promises').pipeline(vaultFrames(input, vaultStream), child.stdin)
          .catch(error => { streamError = error; });
        return;
      }
      try { child.stdin.end(input); } catch (error) { fail(error); }
    });
  });
}

const STREAM_REPLY = Symbol();
function decodeFrame(bytes, request, code) {
  const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  const response = JSON.parse(text);
  // JSON 파싱에 성공해도 일부만 수신한 v1 프레임을 성공으로 복구하지 않는다.
  const meta = response?.meta;
  if (response?.requestId !== request.requestId || typeof response.ok !== 'boolean'
      || !Number.isInteger(response.exitCode) || !Object.hasOwn(response, 'result')
      || !Object.hasOwn(response, 'error') || Object.keys(response).length !== 6
      || !['string', 'object'].includes(typeof response.error) || Array.isArray(response.error)
      || meta?.engine !== 'rust' || !Number.isFinite(meta.elapsedMs) || meta.elapsedMs < 0) {
    throw new Error('CORTEX_NATIVE_RESPONSE_INVALID');
  }
  if (code === STREAM_REPLY) code = response.ok ? 0 : 2;
  if (response.exitCode !== code || response.ok !== (code === 0)) throw new Error('CORTEX_NATIVE_EXIT');
  return response;
}

// One child per final review. No path or request goes to stdin until the
// caller has validated the original tree, the frozen copy and the entry.
function prepareWalProcess() {
  if (process.platform !== 'win32' || parseNativeMode() === 'off') return null;
  const pin = verifyPinnedBinary();
  if (!pin.available) return null;
  const env = { ...process.env }, cwd = process.cwd(), start = nowMonotonicMs();
  const idleMs = 5000, timeoutMs = 120000, cmd = 'wal-commit';
  let child;
  try {
    child = childProcess.spawn(pin.binPath, [cmd, '--stdio-json'], {
      cwd, env, windowsHide: true, shell: false, stdio: ['pipe', 'pipe', 'ignore'],
    });
  } catch { return null; }

  let used = false, sending = false, stopping = false, closed = false, failure;
  const chunks = [];
  let size = 0;
  const ended = new Promise(resolve => child.once('close', (code, signal) => {
    closed = true;
    clearTimeout(timer);
    resolve({ code, signal });
  }));
  let timer = setTimeout(stop, idleMs);
  function stop() {
    clearTimeout(timer);
    if (closed || stopping) return;
    stopping = true;
    child.stdin?.destroy();
    try { child.kill('SIGKILL'); } catch { /* still wait for close */ }
  }
  function fail(error) {
    failure ??= error;
    stop();
  }
  child.on('error', fail);
  child.stdin?.on('error', fail);
  child.stdout?.on('error', fail);
  child.stdout?.on('data', chunk => {
    size += chunk.length;
    if (!sending || size > 64 * 1024 * 1024) return fail(new Error('CORTEX_NATIVE_RESPONSE_INVALID'));
    if (!stopping) chunks.push(chunk);
  });
  async function close() {
    if (!sending) stop();
    await ended;
  }

  async function submit(workspaceRoot, payload) {
    if (used) throw new Error('CORTEX_WAL_ALREADY_USED');
    used = true;
    const request = { requestId: randomUUID(), workspaceRoot, cmd, payload, timeoutMs };
    const input = JSON.stringify(request) + '\n';
    const current = verifyPinnedBinary();
    // Synchronous final checks can delay delivery of the spawn/exit events.
    // Only a known pre-send failure may fall back to a fresh invocation.
    if (!current.available || current.sha256 !== pin.sha256 || current.binPath !== pin.binPath
        || current.protocolVersion !== pin.protocolVersion || process.cwd() !== cwd
        || !require('node:util').isDeepStrictEqual(env, { ...process.env })
        || closed || stopping || !child.pid || child.exitCode != null || child.signalCode != null
        || !child.stdout || !child.stdin?.writable || child.killed || nowMonotonicMs() - start >= idleMs) {
      await close();
      return null;
    }
    clearTimeout(timer);
    timer = setTimeout(() => fail(new Error('CORTEX_NATIVE_TIMEOUT')), timeoutMs);
    sending = true;
    try { child.stdin.end(input); } catch (error) { fail(error); }
    const { code, signal } = await ended;
    try {
      if (failure) throw failure;
      if (signal || code == null) throw new Error('CORTEX_NATIVE_SIGNAL');
      const frame = checkedFrame(Buffer.concat(chunks), request, code, pin);
      usage.native++;
      return observeWal({ cmd, env }, frame);
    } catch (cause) {
      const reason = 'CORTEX_NATIVE_MUTATING_CRASH_RECOVERY_REQUIRED';
      throw Object.assign(new Error(reason, { cause }), { code: reason });
    }
  }
  return { submit, close };
}

function checkedFrame(bytes, request, status, pin) {
  const response = decodeFrame(bytes, request, status);
  if (response.meta.protocolVersion !== pin.protocolVersion) throw new Error('CORTEX_NATIVE_PROTOCOL_MISMATCH');
  if (response.error === 'CORTEX_NATIVE_TIMEOUT') throw new Error(response.error);
  markUsed(pin.binPath);
  return response;
}

// The synchronous API shares verification and frame validation with exchange().
// A failed command may have already mutated the worktree. Only replay reads.
function runNativeCommandSync(options) {
  return observeWal(options, executeSync(options));
}

function retiredPathsScan({ paths, files, workspaceRoot, env, timeoutMs = 120_000, pinsPath, binDir }) {
  const frame = runNativeCommandSync({
    cmd: 'retired-paths-scan', checkCommand: true, payload: { paths, files },
    workspaceRoot, env, timeoutMs, pinsPath, binDir, jsFallback: () => null,
  });
  if (frame.meta.engine === 'js') return null;
  const result = nativeResult(frame);
  if (!frame.ok || !Array.isArray(result?.hits) || !Number.isSafeInteger(result.bytes) || result.bytes < 0) {
    throw Error('INVALID_SCAN_RESULT');
  }
  return result;
}

// Read-only. Old binaries and unsupported Git layouts return null only in
// auto mode. A malformed successful result must never become an empty scan.
function repoInventory(root, { includeUntracked = true, env, timeoutMs = 60_000, pinsPath, binDir } = {}) {
  const workspaceRoot = path.resolve(root);
  const frame = runNativeCommandSync({
    cmd: 'repo-inventory', checkCommand: true, workspaceRoot,
    payload: { root: workspaceRoot, includeUntracked },
    env, timeoutMs, pinsPath, binDir, jsFallback: () => null,
  });
  if (frame.meta.engine === 'js') return null;
  const result = nativeResult(frame);
  const valid = (names) => Array.isArray(names) && names.every((name, i) =>
    typeof name === 'string' && name.length > 0 && (!i || names[i - 1] < name) &&
    !/^\/|[\\:\x00-\x1f\x7f"]|(?:^|\/)(?:\.{1,2}|\.git)(?:\/|$)|\/\//i.test(name));
  if (!frame.ok || !valid(result?.tracked) || (includeUntracked && !valid(result.others))) {
    throw Error('INVALID_SCAN_RESULT');
  }
  return result;
}

// An explicit list always wins, including an empty one. Never send an
// omitted list to a binary that only knows the original protocol.
function docGraphScan({ root, files, autoInventory = false, env, timeoutMs = 120_000, pinsPath, binDir }) {
  const auto = autoInventory && files == null;
  const frame = runNativeCommandSync({
    cmd: 'doc-graph-scan', checkCommand: true,
    payload: auto ? { root, autoInventory: true } : { root, files },
    workspaceRoot: root, env, timeoutMs, pinsPath, binDir, jsFallback: () => null,
  });
  if (frame.meta.engine === 'js') return null;
  const result = nativeResult(frame);
  const lists = ['docs', 'derivedOf', 'broken', 'stale', 'staleHeld', 'unversioned', 'canonUnknown',
    'references', 'candidates', 'scanErrors', 'workingMapGaps'];
  if (!frame.ok || !result || lists.some((k) => !Array.isArray(result[k])) ||
      !Number.isSafeInteger(result.candidateDocuments) || typeof result.mapGaps?.noMap !== 'boolean' ||
      !Array.isArray(result.mapGaps.missing)) {
    throw Error('INVALID_SCAN_RESULT');
  }
  return result;
}

function reviewBundles({ root, cutoffMs, env, timeoutMs = 60_000, pinsPath, binDir }) {
  if (!Number.isFinite(cutoffMs)) {
    const code = 'CORTEX_NATIVE_REQUEST_INVALID';
    throw Object.assign(new Error(code), { code });
  }
  const workspaceRoot = path.resolve(root);
  const frame = runNativeCommandSync({
    cmd: 'review-bundles', checkCommand: true, workspaceRoot, payload: { root: workspaceRoot, cutoffMs },
    env, timeoutMs, pinsPath, binDir, jsFallback: () => null,
  });
  if (frame.meta.engine === 'js') return null;
  const result = nativeResult(frame);
  if (!frame.ok || !Array.isArray(result?.names) || result.names.some((name, i, names) =>
    typeof name !== 'string' || !name || name === '.' || name === '..' || name.includes('\0') ||
    path.basename(name) !== name || (i > 0 && names[i - 1] >= name))) {
    throw Error('INVALID_SCAN_RESULT');
  }
  return result;
}

function marketingScan({ root, mode, env, timeoutMs = 120_000, pinsPath, binDir }) {
  const posts = mode === 'post-perf-index';
  if (!posts && mode !== 'defect-ledger' && mode !== 'both') {
    const code = 'CORTEX_NATIVE_REQUEST_INVALID';
    throw Object.assign(new Error(code), { code });
  }
  const workspaceRoot = path.resolve(root);
  const run = () => runNativeCommandSync({
    cmd: 'marketing-scan', checkCommand: true, workspaceRoot, payload: { root: workspaceRoot, mode },
    env, timeoutMs, pinsPath, binDir, jsFallback: () => null,
  });
  // Older binaries advertise marketing-scan but reject "both". Never hand
  // back a partial pair. The individual calls enforce their own error rules.
  if (mode === 'both') {
    try {
      const frame = run();
      const raw = frame.result;
      if (!frame.ok || raw?.schemaVersion !== 1 || raw.mode !== mode || raw.root !== workspaceRoot ||
          !Array.isArray(raw.postPerfFolders) || !Array.isArray(raw.defectLedgerFolders)) return null;
      frame.result = {
        schemaVersion: raw.schemaVersion, mode, root: raw.root,
        postPerfFolders: decodeMarketingRows(raw.postPerfFolders, true),
        defectLedgerFolders: decodeMarketingRows(raw.defectLedgerFolders, false),
      };
      return nativeResult(frame);
    } catch {
      return null;
    }
  }
  const frame = run();
  if (frame.meta.engine === 'js') return null;
  const result = nativeResult(frame);
  try {
    decodeMarketingRows(frame.ok ? result?.folders : null, posts);
    return result;
  } catch (error) {
    if (parseNativeMode(env) === 'require') throw error;
    return null;
  }
}

function decodeMarketingRows(folders, posts) {
  const invalid = () => { throw Error('INVALID_SCAN_RESULT'); };
  if (!Array.isArray(folders)) invalid();
  const fields = posts ? ['prep', 'result'] : ['prep', 'finals', 'single', 'checks', 'legacy', 'blind', 'alternate'];
  const parse = (text) => { try { return JSON.parse(text); } catch { return null; } };
  for (const row of folders) {
    if (typeof row?.rel !== 'string' || path.isAbsolute(row.rel) || path.normalize(row.rel) !== row.rel ||
        (process.platform === 'win32' && row.rel.includes(':')) ||
        row.rel.split(path.sep).some((p) => !p || p === '.' || p === '..') ||
        fields.some((k) => !Object.hasOwn(row, k))) invalid();
    if (posts) {
      if (row.rel.includes(path.sep) || typeof row.hasPlan !== 'boolean' || typeof row.firstLine !== 'string' ||
          !Array.isArray(row.urls) || !row.urls.every((pair) => Array.isArray(pair) &&
            typeof pair[0] === 'string' && [1, 1.5, 2].includes(pair[1]))) invalid();
    } else if (typeof row.hasCuts !== 'boolean' || !row.legacy || typeof row.legacy !== 'object' ||
        Array.isArray(row.legacy) || ![row.finals, row.checks].every(v => v === null || Array.isArray(v))) invalid();
    // JSON.parse preserves lone UTF-16 surrogates. Only retry the inputs
    // serde_json could not represent, without re-reading any file.
    for (const [field, raw] of Object.entries(row.retry || {})) {
      if (!fields.includes(field)) invalid();
      if (field === 'finals' || field === 'checks') {
        const rows = row[field];
        if (!Array.isArray(raw) || !Array.isArray(rows)) invalid();
        for (const [index, line] of raw) {
          if (!Number.isSafeInteger(index) || index < 0 || index >= rows.length || typeof line !== 'string') invalid();
          rows[index] = parse(line);
        }
        row[field] = rows.filter(Boolean);
      } else {
        if (typeof raw !== 'string') invalid();
        const value = parse(raw);
        if (field === 'legacy') {
          // Keys can also contain a lone surrogate. Restore the original key
          // only for the size and timestamp verified under its sanitized name.
          const verified = row.legacy;
          row.legacy = Object.fromEntries(Object.entries(value || {}).filter(([key, entry]) => {
            const name = key.toWellFormed();
            return Object.hasOwn(verified, name) && entry?.결과 &&
              entry.바이트 === verified[name].바이트 && entry.수정 === verified[name].수정;
          }));
        } else {
          row[field] = value;
        }
      }
    }
    delete row.retry;
  }
  return folders;
}

function staleScan(payload, opts = {}) {
  const frame = runNativeCommandSync({
    jsFallback: () => null,
    timeoutMs: DEFAULT_TIMEOUT_MS, ...opts, cmd: 'stale-scan', checkCommand: true,
    workspaceRoot: payload.root, payload,
  });
  if (frame.meta.engine === 'rust' && !frame.error) {
    const { 읽히는, 물러남, 사라짐, 계획표 } = frame.result;
    // serde_json::Value may sort object keys. Keep JSON.stringify identical to JS.
    frame.result = {
      ...(payload.selectors ? { 읽히는 } : {}),
      물러남: 물러남.map(({ 경로, 줄, 글, 낱말, 까닭, 꼴, 문맥들 }) => ({ 경로, 줄, 글, 낱말, 까닭, 꼴, 문맥들 })),
      사라짐: 사라짐.map(({ 경로, 줄, 글, 길 }) => ({ 경로, 줄, 글, 길 })),
      계획표: 계획표.map(({ 경로, 줄, 머리 }) => ({ 경로, 줄, 머리 })),
    };
  }
  return nativeResult(frame);
}

// One synchronous commit in a disposable benchmark process. Allocate the
// numeric slots before the measurement. Do not install a callback in the WAL.
let nextWalTiming = null;
function timeNextWalCommit() {
  const timing = { begin: NaN, end: NaN, engineMs: NaN };
  nextWalTiming = timing;
  return () => timing;
}

function executeSync({
  cmd, payload = {}, workspaceRoot = process.cwd(), isMutating = false, timeoutMs = 15_000,
  jsFallback, env = process.env, pinsPath, binDir = defaultNativeBinDir({ env }), spawnImpl = spawnSync, onWarn, checkCommand = cmd === 'public-scan',
} = {}) {
  const mode = parseNativeMode(env);
  function useJs(reason) {
    if (reason !== 'mode_off') onWarn?.(reason);
    const output = jsFallback(payload);
    if (typeof output?.then === 'function') throw new TypeError('CORTEX_SYNC_FALLBACK_REQUIRED');
    return fallbackFrame(output, reason);
  }
  if (mode === 'off') return useJs('mode_off');
  const capability = cmd === 'doc-graph-scan' && payload.autoInventory && payload.files == null
    ? 'doc-graph-scan-auto' : cmd;
  const v = verifyForCommand(pinsPath, binDir, checkCommand && capability);
  if (!v.available) {
    if (mode === 'require') {
      const code = 'CORTEX_NATIVE_REQUIRED_UNAVAILABLE';
      throw Object.assign(new Error(code + ': ' + v.reason), { code, reason: v.reason });
    }
    return useJs(v.reason);
  }
  const timeout = Math.max(1, Math.floor(Number(timeoutMs) || 0));
  if (!Number.isSafeInteger(timeout)) throw new RangeError('CORTEX_NATIVE_TIMEOUT');
  const request = { requestId: randomUUID(), workspaceRoot, cmd, timeoutMs: timeout, payload };
  const input = JSON.stringify(request) + '\n';
  let child, response;
  try {
    const trace = cmd === 'wal-commit' && nextWalTiming;
    if (trace) nextWalTiming = null;
    const begin = trace ? nowMonotonicMs() : 0;
    child = spawnImpl(v.binPath, [cmd, '--stdio-json'], {
      env, input, windowsHide: true, shell: false, timeout, killSignal: 'SIGKILL',
      maxBuffer: 64 * 1024 * 1024, stdio: ['pipe', 'pipe', 'pipe'],
    });
    if (child.error) throw child.error;
    if (child.signal || child.status == null) throw new Error('CORTEX_NATIVE_SIGNAL');
    const end = trace ? nowMonotonicMs() : 0;
    response = checkedFrame(child.stdout, request, child.status, v);
    if (trace) {
      trace.begin = begin;
      trace.end = end;
      trace.engineMs = response.meta.elapsedMs;
    }
  } catch (cause) {
    if (!child?.pid && ['ENOENT', 'EACCES', 'ENOEXEC'].includes(cause.code)) {
      if (mode === 'require') throw cause;
      return useJs('native_start_failed');
    }
    if (isMutating || MUTATING_COMMANDS.has(cmd)) {
      const code = 'CORTEX_NATIVE_MUTATING_CRASH_RECOVERY_REQUIRED';
      throw Object.assign(new Error(code, { cause }), { code });
    }
    if (mode === 'require') throw cause;
    return useJs('native_runtime_fallback');
  }
  // A valid error frame is distinct from a failed launch. Retry only rules
  // needing JS semantics, never a rejected path or an oversized file.
  if (mode === 'auto' && (
    (cmd === 'stale-scan' && response.error === 'CORTEX_STALE_UNSUPPORTED_REGEX') ||
    (cmd === 'marketing-scan' && response.error === 'CORTEX_MARKETING_UNSAFE_PATH:NON_UTF8_FILENAME') ||
    ((cmd === 'repo-inventory' || (cmd === 'doc-graph-scan' && payload.autoInventory)) &&
      response.error === 'CORTEX_INVENTORY_FALLBACK_GIT')
  )) {
    return useJs(response.error);
  }
  usage.native++;
  return response;
}

async function runNativeCommand(options) {
  return observeWal(options, await executeAsync(options));
}

async function executeAsync({
  cmd, payload = {}, workspaceRoot = process.cwd(), isMutating = false, timeoutMs = DEFAULT_TIMEOUT_MS,
  jsFallback, env = process.env, pinsPath, binDir = defaultNativeBinDir({ env }), spawnImpl = spawn, onWarn, vaultStream, checkCommand = cmd === 'public-scan',
} = {}) {
  const mode = parseNativeMode(env);
  if (typeof timeoutMs === 'number' && timeoutMs <= 0) throw new RangeError('CORTEX_NATIVE_TIMEOUT_INVALID');
  // Node 타이머의 범위를 넘긴 값이 1ms로 바뀌지 않게 한다. 전송 값과 실제 타이머는 같은 정수를 쓴다.
  const budget = Number.isFinite(timeoutMs) && timeoutMs <= 0x7fffffff
    ? Math.max(1, Math.floor(timeoutMs)) : DEFAULT_TIMEOUT_MS;
  if (mode === 'off') return fallback(jsFallback, payload, 'mode_off');
  const v = verifyForCommand(pinsPath, binDir, checkCommand && cmd);
  if (!v.available) {
    if (mode === 'require') {
      const code = 'CORTEX_NATIVE_REQUIRED_UNAVAILABLE';
      throw Object.assign(new Error(`${code}: ${v.reason}`), { code, reason: v.reason });
    }
    onWarn?.(v.reason);
    return fallback(jsFallback, payload, v.reason);
  }

  const request = { requestId: randomUUID(), workspaceRoot, cmd, timeoutMs: budget, payload };
  const mutating = Boolean(isMutating || MUTATING_COMMANDS.has(cmd));
  const started = nowMonotonicMs();
  try {
    const resp = await exchange(v.binPath, request, spawnImpl, env, vaultStream);
    if (resp.meta?.protocolVersion !== v.protocolVersion) throw new Error('CORTEX_NATIVE_PROTOCOL_MISMATCH');
    if (resp.error === 'CORTEX_NATIVE_TIMEOUT') throw new Error(resp.error);
    usage.native++;
    return {
      ok: resp.ok,
      exitCode: resp.exitCode,
      meta: { engine: 'rust', protocolVersion: v.protocolVersion, elapsedMs: nowMonotonicMs() - started },
      result: resp.result ?? null, error: resp.error ?? null,
    };
  } catch (cause) {
    // 요청을 보낸 뒤에는 실제 변경 여부를 알 수 없다. 복구 전에 절대 재실행하지 않는다.
    if (cause instanceof NativeStartError) {
      if (mode === 'require') throw cause.cause;
      onWarn?.('native_start_failed');
      return fallback(jsFallback, payload, 'native_start_failed');
    }
    if (mutating) {
      const code = 'CORTEX_NATIVE_MUTATING_CRASH_RECOVERY_REQUIRED';
      throw Object.assign(new Error(code, { cause }), { code });
    }
    if (mode === 'require') throw cause;
    onWarn?.('native_runtime_fallback');
    return fallback(jsFallback, payload, 'native_runtime_fallback', cause);
  }
}

// Only the read-only Solio scanner may keep a CLI process. The caller awaits
// each reply before sending another request. A failed stream is never replayed.
function openIsolationStream({ env = process.env, pinsPath, binDir = defaultNativeBinDir({ env }),
  spawnImpl = spawn, timeoutMs = 60_000 } = {}) {
  if (parseNativeMode(env) === 'off') return null;
  const v = verifyForCommand(pinsPath, binDir, 'solio-isolation-stream');
  if (!v.available) return null; // Older pin or no CLI. The single-call bridge handles require/auto.
  const verify = () => {
    const pin = verifyPinnedBinary({ pinsPath, binDir });
    if (!pin.available || pin.sha256 !== v.sha256 || pin.protocolVersion !== v.protocolVersion) {
      throw new Error('CORTEX_NATIVE_PIN_CHANGED');
    }
  };
  verify();
  const child = spawnImpl(v.binPath, ['solio-isolation', '--stdio-json-stream'],
    { env, windowsHide: true, shell: false, stdio: ['pipe', 'pipe', 'ignore'] });
  let closing = false, stopped = false, failure, active;
  function stop(error) {
    failure ??= error;
    if (active) {
      clearTimeout(active.timer);
      active.reject(failure);
      active = undefined;
    }
    if (!stopped && !child.killed) child.kill('SIGKILL');
  }
  const closed = new Promise(resolve => child.once('close', (code, signal) => {
    stopped = true;
    if (!closing || active || code !== 0 || signal) stop(new Error('CORTEX_NATIVE_STREAM_EXIT'));
    resolve();
  }));
  for (const emitter of [child, child.stdin, child.stdout]) emitter.on('error', stop);
  child.stdout.on('data', chunk => {
    if (!active || (active.size += chunk.length) > 64 * 1024 * 1024) {
      stop(new Error('CORTEX_NATIVE_STREAM_INVALID'));
      return;
    }
    const end = chunk.indexOf(10);
    active.chunks.push(chunk);
    if (end < 0) return;
    try {
      if (end !== chunk.length - 1) throw new Error('CORTEX_NATIVE_STREAM_EXTRA');
      const response = decodeFrame(Buffer.concat(active.chunks, active.size), active.request, STREAM_REPLY);
      if (response.meta.protocolVersion !== v.protocolVersion) throw new Error('CORTEX_NATIVE_STREAM_INVALID');
      verify();
      if (!response.ok && response.result === null && typeof response.error === 'string' && response.error) {
        throw new Error(response.error);
      }
      if (response.error !== null || response.result?.repoRoot !== active.request.workspaceRoot) {
        throw new Error('CORTEX_NATIVE_STREAM_INVALID');
      }
      markUsed(v.binPath);
      usage.native++;
      clearTimeout(active.timer);
      active.resolve(response);
      active = undefined;
    } catch (error) { stop(error); }
  });

  return {
    scan(payload) {
      if (failure) throw failure;
      if (closing || active) throw new Error('CORTEX_NATIVE_STREAM_BUSY');
      try { verify(); } catch (error) { stop(error); throw error; }
      const request = { requestId: randomUUID(), cmd: 'solio-isolation', workspaceRoot: payload.repoRoot, timeoutMs, payload };
      const bytes = JSON.stringify(request) + '\n';
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => stop(new Error('CORTEX_NATIVE_TIMEOUT')), timeoutMs);
        active = { request, resolve, reject, timer, chunks: [], size: 0 };
        try { child.stdin.write(bytes); } catch (error) { stop(error); }
      });
    },
    async close() {
      closing = true;
      const timer = setTimeout(() => stop(new Error('CORTEX_NATIVE_STREAM_EXIT')), 5000);
      try {
        if (!stopped) child.stdin.end();
        await closed;
        if (failure) throw failure;
      } finally { clearTimeout(timer); }
    },
  };
}

module.exports = {
  timeNextWalCommit, staleScan, retiredPathsScan, docGraphScan, repoInventory, marketingScan, reviewBundles,
  openIsolationStream, getNativeUsageStats, verifyForCommand, resolveWalTelemetryDir, recordWalTelemetry,
  parseNativeMode, platformKey, defaultNativeBinDir, hashedBinaryName, verifyPinnedBinary,
  pruneOldNativeBinaries, prepareWalProcess, runNativeCommand, runNativeCommandSync, normalizeParityOutput, nativeResult,
};
