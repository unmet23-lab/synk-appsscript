'use strict';

const fs = require('./write-guard.cjs').fsp;
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const { threadId } = require('node:worker_threads');
const { DatabaseSync } = require('node:sqlite');
const { setTimeout: wait } = require('node:timers/promises');

const MAX_PACKET_BYTES = 12 * 1024;
const STATES = Object.freeze({
  idle: ['threshold_reached', 'failed_fallback'],
  threshold_reached: ['writing_handoff', 'failed_fallback'],
  writing_handoff: ['handoff_verified', 'failed_fallback'],
  handoff_verified: ['spawning_next', 'failed_fallback'],
  spawning_next: ['completed', 'failed_fallback'],
  completed: [],
  failed_fallback: ['idle', 'completed'], // Only a matching receipt can reconcile an ambiguous launch.
});
const CHILD = /^solio-next-([a-f0-9]{64})-([1-9][0-9]*)$/;
const SESSION = /^[a-zA-Z0-9_-]{1,128}$/;
const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const DIGEST = /^[a-f0-9]{64}$/;
const IN_FLIGHT = new Set(['writing_handoff', 'handoff_verified', 'spawning_next']);
const active = new Map();
const hash = value => createHash('sha256').update(value).digest('hex');
const size = value => Buffer.byteLength(JSON.stringify(value));
const natural = value => Number.isSafeInteger(value) && value >= 0;
const nonempty = value => typeof value === 'string' && value.trim().length > 0;
const fail = code => { throw Object.assign(new Error(code), { code }); };

/** Input counters refer to the current context, not a sum over the session's lifetime. */
function usageRatio(usage) {
  if (!usage || !natural(usage.contextWindow) || !usage.contextWindow) fail('CONTEXT_WINDOW');
  const { input, cacheRead = 0, output = 0 } = usage;
  const total = input + cacheRead + output;
  if (![input, cacheRead, output, total].every(natural)) fail('TOKEN_COUNT');
  return total / usage.contextWindow;
}

function transitionHandoffState(state, next) {
  if (!Object.hasOwn(STATES, state) || !STATES[state].includes(next)) fail('INVALID_TRANSITION');
  return next;
}

function packetLimit(maxBytes) {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1 || maxBytes > MAX_PACKET_BYTES) fail('PACKET_LIMIT');
  return maxBytes;
}

function entryAt(array, index) {
  if (!Object.hasOwn(array, index)) fail('INVALID_PACKET');
  return array[index];
}

function list(value, map) {
  if (!Array.isArray(value)) fail('INVALID_PACKET');
  const entries = [];
  for (let index = 0, length = value.length; index < length; index++) {
    entries.push(map(entryAt(value, index)));
  }
  return entries;
}

function line(value) {
  if (!nonempty(value)) fail('INVALID_PACKET');
  return value;
}

function changedFile(file) {
  if (typeof file === 'string') return line(file);
  if (!file || Object.keys(file).some(key => !['path', 'description'].includes(key))) fail('INVALID_PACKET');
  const entry = { path: line(file.path) };
  if (Object.hasOwn(file, 'description')) entry.description = line(file.description);
  return entry;
}

function logSuffix(logs, available) {
  if (!Array.isArray(logs)) fail('INVALID_PACKET');
  // Even a one-byte log costs three JSON bytes with its quotes, plus a
  // comma between entries. Validate everything and retain only candidates
  // that could fit in the newest contiguous suffix.
  const capacity = Math.floor((available + 1) / 4);
  const candidates = [];
  let next = 0;
  for (let index = 0, length = logs.length; index < length; index++) {
    const text = line(entryAt(logs, index));
    if (capacity === 0) continue;
    candidates[next++] = text;
    if (next === capacity) next = 0;
  }
  const retained = [];
  for (let left = candidates.length; left > 0; left--) {
    if (next === 0) next = candidates.length;
    const log = candidates[--next];
    const comma = retained.length ? 1 : 0;
    // A code unit takes at least one serialized byte. Skip JSON.stringify
    // for an entry that cannot fit even before escaping or UTF-8 encoding.
    if (log.length + 2 + comma > available) break;
    const cost = size(log) + comma;
    if (cost > available) break;
    retained.push(log);
    available -= cost;
  }
  return retained.reverse();
}

/** HandoffPacket v1. Only optional log history may be dropped, oldest first. */
function createHandoffPacket(input, { maxBytes = MAX_PACKET_BYTES } = {}) {
  packetLimit(maxBytes);
  if (!input || (input.version !== undefined && input.version !== 1)) fail('INVALID_PACKET');
  const packet = {
    version: 1, goal: line(input.goal), decisions: list(input.decisions, line),
    changedFiles: list(input.changedFiles, changedFile), remainingTasks: list(input.remainingTasks, line),
    firstCheckCommand: line(input.firstCheckCommand), cautions: list(input.cautions, line), logs: [],
  };
  const available = maxBytes - size(packet);
  if (available < 0) fail('PACKET_TOO_LARGE');
  const logs = input.logs;
  if (logs !== undefined) packet.logs = logSuffix(logs, available);
  return packet;
}

function validateHandoffPacket(packet, { maxBytes = MAX_PACKET_BYTES } = {}) {
  try {
    if (packet?.version !== 1 || !Array.isArray(packet.logs) || size(packet) > packetLimit(maxBytes)) return false;
    const canonical = createHandoffPacket(packet, { maxBytes });
    return Object.keys(packet).length === Object.keys(canonical).length &&
      Object.keys(canonical).every(key => Object.hasOwn(packet, key));
  } catch { return false; }
}

function checkId(id) {
  if (typeof id !== 'string' || !SESSION.test(id)) fail('SESSION_ID');
}

function chainKey(id) {
  checkId(id);
  return CHILD.exec(id)?.[1] || hash(id);
}

function childId(key, generation) {
  return 'solio-next-' + key + '-' + generation;
}

function sessionRecord(sessionId, provider, rootSessionId, generation, parentSessionId, cooldownUntil = 0) {
  return {
    sessionId, provider, launchedBy: 'solio', rootSessionId, generation, parentSessionId,
    nextSessionId: null, state: 'idle', ended: false, cooldownUntil, reason: null,
    retryable: false, operationId: null, ownerPid: null, deadline: null, packetHash: null,
  };
}

function checkLedger(ledger, key, revision) {
  if (!ledger || ledger.version !== 1 || ledger.revision !== revision ||
      !natural(ledger.maxGenerations) || !Array.isArray(ledger.sessions) || !ledger.sessions.length ||
      ledger.sessions.length > ledger.maxGenerations) fail('CORRUPT_HANDOFF_STORE');
  const root = ledger.sessions[0];
  if (!root || typeof root.sessionId !== 'string' || !SESSION.test(root.sessionId) ||
      root.sessionId.startsWith('solio-next-') || hash(root.sessionId) !== key ||
      !['claude', 'codex'].includes(root.provider)) fail('CORRUPT_HANDOFF_STORE');
  for (const [i, row] of ledger.sessions.entries()) {
    const child = childId(key, i + 2);
    if (!row || row.rootSessionId !== root.sessionId || row.provider !== root.provider ||
        row.sessionId !== (i ? childId(key, i + 1) : root.sessionId) ||
        row.generation !== i + 1 || row.parentSessionId !== (ledger.sessions[i - 1]?.sessionId ?? null) ||
        row.launchedBy !== 'solio' || !Object.hasOwn(STATES, row.state) ||
        typeof row.ended !== 'boolean' || typeof row.retryable !== 'boolean' || !natural(row.cooldownUntil) ||
        (row.nextSessionId !== null && row.nextSessionId !== child) ||
        (row.operationId !== null && !UUID.test(row.operationId)) ||
        (row.packetHash !== null && !DIGEST.test(row.packetHash)) ||
        ((row.state === 'completed') !== (i + 1 < ledger.sessions.length)) ||
        (row.state === 'completed' && row.nextSessionId !== child) ||
        (IN_FLIGHT.has(row.state) && (!row.operationId || !natural(row.ownerPid) || !natural(row.deadline))) ||
        (['handoff_verified', 'spawning_next', 'completed'].includes(row.state) && !row.packetHash)) {
      fail('CORRUPT_HANDOFF_STORE');
    }
  }
}

// An immutable JSON revision is the commit. A hard link publishes a closed, fsynced file
// only if its name is still absent (NTFS and POSIX). Concurrent writers to revision N+1
// cannot replace a winner, even across processes. A crashed writer leaves at most a temp.
function createStore(directory, io) {
  const folder = key => path.join(directory, 'chain-' + key);
  async function publish(key, name, body, beforeCommit) {
    const dir = folder(key);
    await io.mkdir(dir, { recursive: true, mode: 0o700 });
    const temporary = path.join(dir, '.' + randomUUID() + '.tmp');
    const handle = await io.open(temporary, 'wx', 0o600);
    try {
      try {
        await handle.writeFile(body);
        await handle.sync();
      } finally { await handle.close(); }
      beforeCommit?.();
      await io.link(temporary, path.join(dir, name));
      if (process.platform !== 'win32') {
        const parent = await io.open(dir, 'r');
        try { await parent.sync(); } finally { await parent.close(); }
      }
    } finally { await io.unlink(temporary).catch(() => {}); }
  }
  async function read(key) {
    let entries;
    try { entries = await io.readdir(folder(key)); }
    catch (error) { if (error.code === 'ENOENT') return null; throw error; }
    let name;
    // Revision numbers are zero-padded, so lexical order matches commit order.
    for (const entry of entries) {
      if ((name === undefined || entry > name) && /^state-[0-9]{16}\.json$/.test(entry)) name = entry;
    }
    if (!name) return null;
    const ledger = JSON.parse(await io.readFile(path.join(folder(key), name), 'utf8'));
    checkLedger(ledger, key, Number(name.slice(6, -5)));
    return ledger;
  }
  async function change(id, initialLimit, edit, beforeCommit) {
    const key = chainKey(id);
    for (;;) {
      const ledger = await read(key) || { version: 1, revision: 0, maxGenerations: initialLimit, sessions: [] };
      const row = ledger.sessions.find(item => item.sessionId === id) ?? null;
      if (!edit(ledger, row)) return row;
      ledger.revision++;
      checkLedger(ledger, key, ledger.revision);
      const name = 'state-' + String(ledger.revision).padStart(16, '0') + '.json';
      try { await publish(key, name, JSON.stringify(ledger), beforeCommit); }
      catch (error) { if (error.code === 'EEXIST') continue; throw error; }
      return ledger.sessions.find(item => item.sessionId === id);
    }
  }
  const packetName = operationId => 'packet-' + operationId + '.json';
  // SQLite's native file lock is exclusive across processes, workers and path aliases,
  // and disappears on process death. No session data is stored in this lock database.
  async function withDispatchLock(id, signal, work) {
    abortReason(signal);
    const db = new DatabaseSync(path.join(folder(chainKey(id)), 'dispatch.sqlite'), { timeout: 0 });
    try {
      for (;;) {
        abortReason(signal);
        try { db.exec('BEGIN IMMEDIATE'); break; }
        catch (error) {
          if (![5, 6].includes(error.errcode & 255)) throw error; // SQLITE_BUSY / SQLITE_LOCKED
          await wait(5);
        }
      }
      abortReason(signal);
      return await work();
    } finally { db.close(); } // Rolls back the empty transaction and releases the lock.
  }
  return {
    read, change, withDispatchLock,
    writePacket: (id, op, body) => publish(chainKey(id), packetName(op), body),
    readPacket: (id, op) => io.readFile(path.join(folder(chainKey(id)), packetName(op)), 'utf8'),
  };
}

function move(row, state, patch = {}) {
  row.state = transitionHandoffState(row.state, state);
  Object.assign(row, patch);
}

function fallback(row, reason, retryable, cooldownUntil) {
  move(row, 'failed_fallback', { reason, retryable, cooldownUntil, ownerPid: null, deadline: null });
}

function ownerIsLive(row, now) {
  if (now >= row.deadline) return false;
  if (row.ownerPid === process.pid && (row.ownerThreadId ?? 0) === threadId) return active.has(row.operationId);
  try { process.kill(row.ownerPid, 0); return true; }
  catch (error) { return error.code !== 'ESRCH'; }
}

function abortReason(signal) {
  if (signal.aborted) fail(signal.reason);
}

// Even a provider that ignores cancellation cannot unblock a later launch after a timeout.
// It may have processed the first request, so failures after dispatch are never retried.
async function invoke(callback, args, signal) {
  abortReason(signal);
  let onAbort;
  const aborted = new Promise((_, reject) => {
    onAbort = () => reject(Object.assign(new Error(signal.reason), { code: signal.reason }));
    signal.addEventListener('abort', onAbort, { once: true });
  });
  try { return await Promise.race([aborted, Promise.resolve().then(() => {
    abortReason(signal);
    return callback(args);
  })]); }
  finally { signal.removeEventListener('abort', onAbort); }
}

async function withinTimeout(timeoutMs, work) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort('HANDOFF_TIMEOUT'), timeoutMs);
  try { return await invoke(work, controller.signal, controller.signal); }
  finally { clearTimeout(timer); }
}

/**
 * Offline controller for Solio-owned launches. The trusted launcher calls register().
 * handleUsage(id, usage, source) is the normal automatic entry point. A source factory
 * should finish any pending tool call and capture a consistent snapshot at a task boundary.
 * observe() consumes one context snapshot; run() prepares the packet and hands exactly
 * one reserved logical child session ID to the injected spawnNext adapter. The adapter
 * must submit its idempotent launch (keyed by operationId) on entry, before yielding.
 * Prepare asynchronous prerequisites in the source factory. After submission the
 * adapter may await readiness, honor signal/isCurrent() and acknowledge {sessionId}
 * only when the child has received the packet. No callback is asked to end the source.
 * recover() reconciles an interrupted attempt without replaying a possibly sent launch.
 * For a lost acknowledgement, reconcile(parentId, lookupReceipt) queries only existing
 * provider receipts. A trusted adapter returns {received:true, sessionId, operationId,
 * packetHash} from the child that actually accepted that packet. It must never launch
 * a session or synthesize a receipt from the query. Missing evidence leaves the latch set.
 */
function createHandoffMachine({
  directory, threshold = 0.8, hysteresis = 0.05, cooldownMs = 60_000, maxGenerations = 10,
  timeoutMs = 30_000, maxBytes = MAX_PACKET_BYTES, now = Date.now, spawnNext, io = fs,
} = {}) {
  if (!nonempty(directory) || !Number.isFinite(threshold) || threshold < 0.6 || threshold > 0.9 ||
      !Number.isFinite(hysteresis) || hysteresis <= 0 || hysteresis >= threshold ||
      !natural(cooldownMs) || !natural(maxGenerations) || !maxGenerations ||
      !natural(timeoutMs) || !timeoutMs || timeoutMs > 2 ** 31 - 1 || typeof now !== 'function' ||
      (spawnNext !== undefined && typeof spawnNext !== 'function')) fail('HANDOFF_OPTIONS');
  packetLimit(maxBytes);
  const store = createStore(path.resolve(directory), io);
  const time = () => {
    const value = now();
    if (!natural(value)) fail('INVALID_CLOCK');
    return value;
  };
  const change = (id, edit, beforeCommit) => store.change(id, maxGenerations, edit, beforeCommit);
  const mustExist = row => { if (!row) fail('UNKNOWN_SESSION'); };
  async function get(id) {
    const ledger = await store.read(chainKey(id));
    return ledger?.sessions.find(row => row.sessionId === id) ?? null;
  }
  async function register({ sessionId, provider, launchedBy } = {}) {
    checkId(sessionId);
    if (sessionId.startsWith('solio-next-') || launchedBy !== 'solio' ||
        !['claude', 'codex'].includes(provider)) fail('UNMANAGED_SESSION');
    return change(sessionId, (ledger, row) => {
      if (row && row.provider !== provider) fail('SESSION_CONFLICT');
      if (row) return false;
      ledger.sessions.push(sessionRecord(sessionId, provider, sessionId, 1, null));
      return true;
    });
  }
  async function recordUsage(id, usage, ratio, beforeCommit) {
    const at = time();
    const result = await change(id, (ledger, row) => {
      mustExist(row);
      if (row.ended || at < row.cooldownUntil) return false;
      if (row.state === 'failed_fallback' && row.retryable && ratio <= threshold - hysteresis + Number.EPSILON) {
        move(row, 'idle', { reason: null, retryable: false, operationId: null, packetHash: null });
        return true;
      }
      if (row.state !== 'idle' || ratio < threshold) return false;
      row.triggerUsage = { input: usage.input, cacheRead: usage.cacheRead ?? 0, output: usage.output ?? 0,
        contextWindow: usage.contextWindow, ratio };
      if (row.generation >= Math.min(ledger.maxGenerations, maxGenerations)) {
        fallback(row, 'GENERATION_LIMIT', false, 0);
      } else move(row, 'threshold_reached', { triggerId: randomUUID() });
      return true;
    }, beforeCommit);
    if (IN_FLIGHT.has(result.state) && !ownerIsLive(result, at)) return recover(id, beforeCommit);
    return result;
  }
  const observe = async (id, usage) => recordUsage(id, usage, usageRatio(usage));
  async function end(id) {
    const row = await withinTimeout(timeoutMs, async signal => {
      mustExist(await get(id));
      return store.withDispatchLock(id, signal, () => change(id, (_, current) => {
        if (current.ended) return false;
        current.ended = true;
        if (IN_FLIGHT.has(current.state) || current.state === 'threshold_reached') fallback(current, 'ENDED', false, 0);
        return true;
      }, () => abortReason(signal)));
    });
    active.get(row.operationId)?.abort('ENDED');
    return row;
  }
  async function recover(id, beforeCommit) {
    return withinTimeout(timeoutMs, async signal => {
      const prior = await get(id);
      mustExist(prior);
      if (!IN_FLIGHT.has(prior.state) || ownerIsLive(prior, time())) return prior;
      return store.withDispatchLock(id, signal, () => change(id, (_, row) => {
        const at = time();
        if (!IN_FLIGHT.has(row.state) || ownerIsLive(row, at)) return false;
        fallback(row, 'INTERRUPTED', row.state !== 'spawning_next', at + cooldownMs);
        return true;
      }, () => { abortReason(signal); beforeCommit?.(); }));
    });
  }
  function completeWithChild(ledger, row) {
    move(row, 'completed', { reason: null, retryable: false, ownerPid: null, ownerThreadId: null, deadline: null });
    ledger.sessions.push(sessionRecord(row.nextSessionId, row.provider, row.rootSessionId,
      row.generation + 1, row.sessionId, time() + cooldownMs));
    return true;
  }
  async function reconcile(id, lookupReceipt) {
    if (lookupReceipt === undefined) return recover(id);
    if (typeof lookupReceipt !== 'function') fail('RECEIPT_LOOKUP');
    checkId(id);
    const controller = new AbortController();
    const { signal } = controller;
    const timer = setTimeout(() => controller.abort('HANDOFF_TIMEOUT'), timeoutMs);
    const guard = () => abortReason(signal);
    const bounded = action => invoke(action, undefined, signal);
    const awaitingReceipt = row => row && !row.ended && row.state === 'failed_fallback' &&
      !row.retryable && row.nextSessionId && row.operationId && row.packetHash;
    let prior;
    try {
      prior = await bounded(() => recover(id, guard));
      if (!awaitingReceipt(prior)) return prior;
      const { operationId, packetHash, nextSessionId } = prior;
      const stored = await bounded(() => store.readPacket(id, operationId));
      if (hash(stored) !== packetHash || !validateHandoffPacket(JSON.parse(stored))) return prior;
      const receipt = await invoke(lookupReceipt, { parentSessionId: id, provider: prior.provider,
        sessionId: nextSessionId, operationId, packetHash, signal }, signal);
      if (receipt?.received !== true || receipt.sessionId !== nextSessionId ||
          receipt.operationId !== operationId || receipt.packetHash !== packetHash) return prior;
      return await bounded(() => change(id, (ledger, row) => {
        if (!awaitingReceipt(row) || row.operationId !== operationId || row.nextSessionId !== nextSessionId ||
            row.packetHash !== packetHash) return false;
        return completeWithChild(ledger, row);
      }, guard));
    } catch (error) {
      if (!prior && error?.code === 'UNKNOWN_SESSION') throw error;
      return prior ?? { sessionId: id, state: 'failed_fallback', reason: 'HANDOFF_STORAGE', persisted: false };
    } finally { clearTimeout(timer); }
  }
  async function run(id, source) {
    checkId(id);
    let last = { sessionId: id };
    let triggerId;
    let claimedThreshold = false;
    let dispatched = false;
    const operationId = randomUUID();
    const controller = new AbortController();
    const { signal } = controller;
    const deadline = time() + timeoutMs;
    const timer = setTimeout(() => controller.abort('HANDOFF_TIMEOUT'), timeoutMs);
    active.set(operationId, controller);
    const bounded = action => invoke(action, undefined, signal);
    function checkDeadline() {
      if (!signal.aborted && time() >= deadline) controller.abort('HANDOFF_TIMEOUT');
      abortReason(signal);
    }
    async function advance(from, to, patch = {}) {
      last = await bounded(() => change(id, (ledger, row) => {
        checkDeadline();
        if (row.ended || row.state !== from || row.triggerId !== triggerId ||
            (from !== 'threshold_reached' && row.operationId !== operationId)) return false;
        if (row.generation >= Math.min(maxGenerations, ledger.maxGenerations)) {
          fallback(row, 'GENERATION_LIMIT', false, 0);
        } else move(row, to, patch);
        return true;
      }, checkDeadline));
      return last.operationId === operationId && last.state === to;
    }
    let reason = 'HANDOFF_STORAGE';
    try {
      last = await bounded(() => get(id));
      mustExist(last);
      if (last.state !== 'threshold_reached' || last.ended) return last;
      triggerId = last.triggerId;
      claimedThreshold = true; // Early v1 ledgers had no triggerId, but still have a usable threshold.
      reason = 'HANDOFF_WRITE';
      if (!await advance('threshold_reached', 'writing_handoff',
        { operationId, ownerPid: process.pid, ownerThreadId: threadId, deadline })) return last;
      reason = 'INVALID_PACKET';
      const input = typeof source === 'function' ? await invoke(source, { sessionId: id, signal }, signal) : source;
      const packet = createHandoffPacket(input, { maxBytes });
      const body = JSON.stringify(packet);
      reason = 'HANDOFF_WRITE';
      checkDeadline();
      await bounded(() => store.writePacket(id, operationId, body));
      reason = 'HANDOFF_VERIFY';
      const stored = await bounded(() => store.readPacket(id, operationId));
      const verified = JSON.parse(stored);
      const packetHash = hash(stored);
      if (packetHash !== hash(body) || !validateHandoffPacket(verified, { maxBytes })) fail(reason);
      if (!await advance('writing_handoff', 'handoff_verified', { packetHash })) return last;
      reason = 'NO_SPAWN_ADAPTER';
      if (!spawnNext) fail(reason);
      const nextSessionId = childId(chainKey(id), last.generation + 1);
      if (!await advance('handoff_verified', 'spawning_next', { nextSessionId })) return last;
      reason = 'SPAWN_UNCONFIRMED';
      const currentIntent = row => !row?.ended && row?.operationId === operationId && row?.state === 'spawning_next';
      const isCurrent = async () => currentIntent(await get(id)) && !signal.aborted && time() < deadline;
      // end()/recovery cannot commit between selection of the final revision and the
      // actual callback entry. Release immediately after entering the adapter; even
      // an adapter that awaits end() itself must not hold this lock until its receipt.
      const dispatch = await bounded(() => store.withDispatchLock(id, signal, async () => {
        last = await bounded(() => get(id));
        if (!currentIntent(last)) return null;
        checkDeadline();
        dispatched = true;
        const pending = Promise.resolve(spawnNext({ sessionId: nextSessionId, parentSessionId: id,
          provider: last.provider, packet: verified, packetHash: last.packetHash, operationId, signal, isCurrent }));
        pending.catch(() => {}); // The deadline can win before we attach the receipt waiter.
        return { pending };
      }));
      if (!dispatch) return last;
      const receipt = await bounded(() => dispatch.pending);
      if (receipt?.sessionId !== nextSessionId) fail(reason);
      return await bounded(() => change(id, (ledger, row) => {
        checkDeadline();
        if (row.ended || row.state !== 'spawning_next' || row.operationId !== operationId) return false;
        return completeWithChild(ledger, row);
      }, checkDeadline));
    } catch (error) {
      if (last === null && error?.code === 'UNKNOWN_SESSION') throw error;
      if (signal.aborted) reason = signal.reason;
      else if (['INVALID_PACKET', 'PACKET_TOO_LARGE'].includes(error?.code)) reason = error.code;
      const cooldownUntil = time() + cooldownMs;
      const cleanup = new AbortController();
      const cleanupTimer = setTimeout(() => cleanup.abort('STORE_UNAVAILABLE'), Math.min(timeoutMs, 1000));
      try {
        if (!claimedThreshold) return { ...last, state: 'failed_fallback', retryable: false, reason, persisted: false };
        return await invoke(() => change(id, (_, row) => {
          if (!row || row.triggerId !== triggerId || row.ended || (row.state !== 'threshold_reached' &&
              (!IN_FLIGHT.has(row.state) || row.operationId !== operationId))) return false;
          // This live owner knows whether the adapter was actually entered. A crash
          // has no such evidence, so recover() keeps an ambiguous reservation latched.
          if (!dispatched) row.nextSessionId = null;
          fallback(row, reason, !dispatched, cooldownUntil);
          return true;
        }, () => abortReason(cleanup.signal)), undefined, cleanup.signal);
      } catch {
        // Report the failure even on a full/unavailable disk. The durable intent, if present,
        // will be reconciled by recover() before another launch can be attempted.
        return { ...last, state: 'failed_fallback', retryable: false, reason, persisted: false };
      } finally { clearTimeout(cleanupTimer); }
    } finally {
      clearTimeout(timer);
      active.delete(operationId);
    }
  }
  async function handleUsage(id, usage, source) {
    checkId(id);
    const ratio = usageRatio(usage);
    const controller = new AbortController();
    const { signal } = controller;
    const timer = setTimeout(() => controller.abort('HANDOFF_TIMEOUT'), timeoutMs);
    let row;
    try {
      row = await invoke(() => recordUsage(id, usage, ratio, () => abortReason(signal)), undefined, signal);
    } catch (error) {
      if (error?.code === 'UNKNOWN_SESSION') throw error;
      return { sessionId: id, state: 'failed_fallback', reason: signal.reason ?? 'HANDOFF_STORAGE', persisted: false };
    } finally { clearTimeout(timer); }
    return row.state === 'threshold_reached' && !row.ended ? run(id, source) : row;
  }
  return { register, observe, run, handleUsage, get, end, recover, reconcile };
}

module.exports = {
  MAX_PACKET_BYTES, usageRatio, transitionHandoffState, createHandoffPacket, validateHandoffPacket, createHandoffMachine,
};
