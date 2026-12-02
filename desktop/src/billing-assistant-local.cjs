'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {createHash, randomUUID} = require('node:crypto');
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
function createLocalBilling({root, current, pick, confirm, today = localDay, onStoreChange}) {
  if (typeof root !== 'string' || !path.isAbsolute(root)) throw new TypeError('Expected an absolute billing directory');
  let active = null;
  let closed = false;
  let importing = false;

  function release() {
    const previous = active;
    active = null;
    previous?.stopWatching?.();
    previous?.api.close();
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

  function database(owner) {
    if (!active) {
      const scope = createHash('sha256').update(owner.id).digest('hex');
      const directory = path.join(root, scope);
      active = {login:owner, directory, session:randomUUID(), api:openBillingAssistant(path.join(directory, 'billing.sqlite'))};
    }
    return active.api;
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

  function read(cursor) {
    try {
      const owner = login();
      if (!owner) return fail('SIGN_IN_REQUIRED');
      if (cursor !== null && (!active || cursor?.session !== active.session ||
          !Number.isSafeInteger(cursor?.revision) || cursor.revision < 1)) return fail('AUTH_CHANGED');
      const api = database(owner);
      const options = {asOf:today()};
      const state = cursor ? api.tryReadSnapshot(options, cursor.revision) : api.readSnapshot(options);
      if (!state) return fail('BILLING_READ_BUSY');
      if (state.unchanged) return {ok:true, unchanged:true};
      return {ok:true, ...state.result, cursor:{session:active.session, revision:state.revision}};
    } catch {
      return fail('BILLING_UNAVAILABLE');
    }
  }

  async function importMail() {
    const owner = login();
    if (!owner) return fail('SIGN_IN_REQUIRED');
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
      return {ok:true, ...database(owner).recordConfirmedImport(event), ignored:0};
    } catch (error) {
      if (!sameLogin(owner, login())) return fail('AUTH_CHANGED');
      if (error.message === 'Conflicting metadata for the same billing mail') return fail('IMPORT_CONFLICT');
      return fail(error.billingCode || 'IMPORT_FAILED');
    } finally {
      importing = false;
    }
  }

  return {snapshot:() => read(null), checkChanges:cursor => read(cursor ?? undefined), watchChanges,
    importMail, accountChanged() { login(); }, close() { closed = true; release(); }};
}

module.exports = {createLocalBilling};
