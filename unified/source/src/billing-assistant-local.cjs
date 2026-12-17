'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {createHash, randomUUID} = require('node:crypto');
const {setTimeout:delay} = require('node:timers/promises');
const {openBillingAssistant} = require('./billing-assistant-api.cjs');
const {parseManualCandidate} = require('./billing-assistant-parser.cjs');
const {MAX_BYTES} = require('./billing-assistant-mime.cjs');

const counts = {inserted:0, duplicates:0, ignored:0};
const fail = code => ({ok:false, code});
const cancelled = () => ({ok:true, ...counts, cancelled:true});
const fault = code => Object.assign(new Error(code), {billingCode:code});

function localDay() {
  const d = new Date();
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
}

function sameLogin(a, b) {
  return Boolean(a && b && a.id === b.id && a.generation === b.generation);
}

async function readSelectedFile(filename, checkLogin) {
  if (typeof filename !== 'string' || !path.isAbsolute(filename) || path.extname(filename).toLowerCase() !== '.eml') {
    throw fault('INVALID_FILE');
  }
  // The Windows picker can return an extended drive path for a local file.
  if (/^[\\/]{2}/.test(filename) && !(process.platform === 'win32' && /^\\\\\?\\[a-z]:\\/i.test(filename))) {
    throw fault('INVALID_FILE');
  }
  let file;
  try {
    file = await fs.promises.open(filename, fs.constants.O_RDONLY | fs.constants.O_NONBLOCK);
    checkLogin();
    const stat = await file.stat();
    checkLogin();
    if (!stat.isFile() || stat.size === 0) throw fault('INVALID_FILE');
    if (stat.size > MAX_BYTES) throw fault('FILE_TOO_LARGE');
    // A file can grow after stat. Read at most one extra byte from the same handle.
    const buffer = Buffer.allocUnsafe(stat.size + 1);
    let length = 0;
    while (length < buffer.length) {
      const {bytesRead} = await file.read(buffer, length, buffer.length - length, length);
      checkLogin();
      if (!bytesRead) break;
      length += bytesRead;
    }
    if (length !== stat.size) throw fault('FILE_CHANGED');
    return buffer.subarray(0, length);
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') throw fault('FILE_NOT_FOUND');
    if (error.code === 'EACCES' || error.code === 'EPERM') throw fault('PERMISSION_DENIED');
    if (error.code === 'EISDIR') throw fault('INVALID_FILE');
    throw error;
  } finally {
    await file?.close();
  }
}

function confirmationDetails(event) {
  const {source, service, senderDomain, kind, occurredOn, amountMinor, currency, cycle, nextBillingDate, cardLast4, partialRefund} = event;
  return {source, service, senderDomain, kind, occurredOn, amountMinor, currency, cycle, nextBillingDate, cardLast4, partialRefund};
}

// pick and confirm are main-process native dialogs. No path, authenticated flag,
// event or yes/no answer is accepted from the renderer.
function createLocalBilling({root, current, pick, confirm, today = localDay, onStoreChange, openReader}) {
  if (typeof root !== 'string' || !path.isAbsolute(root)) throw new TypeError('Expected an absolute billing directory');
  let active = null;
  let closed = false;
  let importing = false;

  function release() {
    const previous = active;
    active = null;
    const stopped = previous?.reader?.close();
    previous?.stopWatching?.();
    previous?.api?.close();
    return stopped;
  }

  function login() {
    const session = closed ? null : current();
    const id = session?.synk_user_id;
    const generation = session?.sessionGeneration;
    const valid = typeof id === 'string' && id.trim() && generation != null;
    const value = valid ? {id, generation} : null;
    if (active && !sameLogin(active.login, value)) release();
    return value;
  }

  function connectionFor(owner) {
    if (!active) {
      const scope = createHash('sha256').update(owner.id).digest('hex');
      const directory = path.join(root, scope);
      active = {login:owner, directory, file:path.join(directory, 'billing.sqlite'), session:randomUUID()};
    }
    return active;
  }

  function database(connection) {
    return connection.api ??= openBillingAssistant(connection.file);
  }

  function watchChanges(session, enabled) {
    if (!login()) return fail('SIGN_IN_REQUIRED');
    const connection = active;
    if (!connection || connection.session !== session) return fail('AUTH_CHANGED');
    if (!enabled) {
      connection.stopWatching?.();
      return {ok:true};
    }
    if (connection.stopWatching) return {ok:true};
    if (typeof onStoreChange !== 'function') return fail('BILLING_UNAVAILABLE');
    let timer = null;
    try {
      // SQLite also writes sidecar files. Their activity is only a hint: the
      // normal session-bound read checks data_version after the transaction.
      const watcher = fs.watch(connection.directory, {persistent:false}, (_event, name) => {
        if (connection.stopWatching !== stop) return;
        if (name && !['billing.sqlite','billing.sqlite-journal','billing.sqlite-wal'].includes(name)) return;
        if (timer !== null) return;
        timer = setTimeout(() => {
          timer = null;
          if (active === connection && connection.stopWatching === stop) onStoreChange(session);
        }, 12);
      });
      function stop() {
        if (connection.stopWatching !== stop) return;
        clearTimeout(timer);
        timer = null;
        connection.stopWatching = null;
        watcher.close();
      }
      connection.stopWatching = stop;
      watcher.once('error', () => {
        if (connection.stopWatching !== stop) return;
        stop();
        onStoreChange(session, false);
      });
      // Cover a commit between the first snapshot and installing the watcher.
      onStoreChange(session);
      return {ok:true};
    } catch {
      connection.stopWatching?.();
      return fail('BILLING_UNAVAILABLE');
    }
  }

  function read(cursor, expectedOwner) {
    let connection;
    function unavailable() {
      // A first read can fail before it returns any ledger. Allow the room to
      // retry only this login. Revision zero always requests a complete result.
      if (cursor === null && connection && active === connection) {
        return {...fail('BILLING_UNAVAILABLE'), retryCursor:{session:connection.session, revision:0}};
      }
      return fail('BILLING_UNAVAILABLE');
    }
    try {
      const owner = login();
      if (!owner) return fail('SIGN_IN_REQUIRED');
      // A room can still display the previous member while a sign-in event is in flight.
      // Only the authenticated owner determines which database to open.
      if (expectedOwner !== undefined && expectedOwner !== owner.id) return fail('AUTH_CHANGED');
      if (cursor !== null && (!active || cursor?.session !== active.session ||
          !Number.isSafeInteger(cursor?.revision) || cursor.revision < 0)) return fail('AUTH_CHANGED');
      connection = connectionFor(owner);
      const options = {asOf:today()};
      if (openReader) {
        connection.reader ??= openReader(connection.file);
        // The reply can cross a logout, a new generation of the same member,
        // or disposal. Recheck ownership before releasing any rows to IPC.
        const finish = (state, failed) => {
          if (!login()) return fail('SIGN_IN_REQUIRED');
          if (active !== connection) return fail('AUTH_CHANGED');
          return failed ? unavailable() : report(state, connection);
        };
        return connection.reader.read(options.asOf, cursor?.revision).then(state => finish(state, false), () => finish(null, true));
      }
      const api = database(connection);
      const state = cursor ? api.tryReadSnapshot(options, cursor.revision) : api.readSnapshot(options);
      return report(state, connection);
    } catch {
      return unavailable();
    }
  }

  function report(state, connection) {
    if (!state) return fail('BILLING_READ_BUSY');
    if (state.unchanged) return {ok:true, unchanged:true};
    return {ok:true, ...state.result, cursor:{session:connection.session, revision:state.revision}};
  }

  async function saveConfirmed(owner, event, checkLogin) {
    const deadline = process.hrtime.bigint() + 5_000_000_000n;
    for (;;) {
      checkLogin();
      const connection = connectionFor(owner);
      if (!openReader) return database(connection).recordConfirmedImport(event);
      connection.reader ??= openReader(connection.file);
      try {
        return await connection.reader.recordConfirmedImport(event, deadline);
      } catch (error) {
        if (error.billingCode !== 'BILLING_WRITE_BUSY') throw error;
        const remaining = Number(deadline - process.hrtime.bigint()) / 1e6;
        if (remaining <= 0) throw fault('IMPORT_FAILED');
        await delay(Math.min(50, remaining));
        if (process.hrtime.bigint() >= deadline) throw fault('IMPORT_FAILED');
      }
    }
  }

  async function importMail(expectedSession) {
    const owner = login();
    if (!owner) return fail('SIGN_IN_REQUIRED');
    // Direct main-process callers may start an import without an open room.
    // IPC supplies either the displayed room's session or null.
    if (expectedSession !== undefined && (!active || expectedSession !== active.session)) return fail('AUTH_CHANGED');
    if (importing) return fail('IMPORT_BUSY');
    importing = true;
    const checkLogin = () => {
      if (!sameLogin(owner, login())) throw fault('AUTH_CHANGED');
    };
    try {
      const filename = await pick();
      checkLogin();
      if (filename == null) return cancelled();
      const raw = await readSelectedFile(filename, checkLogin);
      checkLogin();
      const event = parseManualCandidate(raw);
      if (!event) return {ok:true, ...counts, ignored:1};
      const approved = await confirm(confirmationDetails(event));
      checkLogin();
      if (approved !== true) return cancelled();
      const saved = await saveConfirmed(owner, event, checkLogin);
      checkLogin();
      return {ok:true, ...saved, ignored:0};
    } catch (error) {
      if (!sameLogin(owner, login())) return fail('AUTH_CHANGED');
      if (error.message === 'Conflicting metadata for the same billing mail') return fail('IMPORT_CONFLICT');
      return fail(error.billingCode || 'IMPORT_FAILED');
    } finally {
      importing = false;
    }
  }

  return {snapshot:expectedOwner => read(null, expectedOwner), checkChanges:cursor => read(cursor ?? undefined), watchChanges,
    importMail, accountChanged() { login(); }, close() { closed = true; return release(); }};
}

module.exports = {createLocalBilling};
