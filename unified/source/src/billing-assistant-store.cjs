'use strict';

const fs = require('./write-guard.cjs').fs;
const path = require('node:path');
const {DatabaseSync} = require('node:sqlite');
const {storedEvent} = require('./billing-assistant-schema.cjs');

const APPLICATION_ID = 0x53424131; // SBA1
// Keep at most this many validated events and their canonical JSON per connection.
const MAX_CACHED_ROWS = 10_000;

// file is selected by the desktop main process under the current user's app data.
function openBillingStore(file, {busyTimeoutMs = 5000, nonBlockingWrites = false} = {}) {
  if (typeof file !== 'string' || !path.isAbsolute(file)) throw new TypeError('Expected an absolute billing database path');
  if (!Number.isInteger(busyTimeoutMs) || busyTimeoutMs < 0 || busyTimeoutMs > 0x7fffffff) {
    throw new RangeError('Expected a nonnegative SQLite busy timeout in milliseconds');
  }
  fs.mkdirSync(path.dirname(file), {recursive: true, mode: 0o700});
  try {
    fs.closeSync(fs.openSync(file, 'wx', 0o600));
  } catch (err) {
    if (err.code !== 'EEXIST') throw err;
  }
  // The Windows namespace lets SQLite open the same long paths as node:fs.
  const db = new DatabaseSync(path.toNamespacedPath(file));
  let inTransaction = false;
  function transaction(begin, action) {
    db.exec(begin);
    inTransaction = true;
    try {
      const result = action();
      db.exec('COMMIT');
      return result;
    } catch (err) {
      // Older node:sqlite does not expose isTransaction. Always roll back
      // there, preserving the original error if SQLite already rolled back.
      if (db.isTransaction !== false) {
        try { db.exec('ROLLBACK'); }
        catch (rollbackError) {
          if (!rollbackError.message.includes('no transaction is active')) throw rollbackError;
        }
      }
      throw err;
    } finally {
      inTransaction = false;
    }
  }
  try {
    const busyTimeout = 'PRAGMA busy_timeout = ' + busyTimeoutMs;
    db.exec(busyTimeout + '; PRAGMA synchronous = FULL; PRAGMA trusted_schema = OFF');
    function isInitialized() {
      const id = db.prepare('PRAGMA application_id').get().application_id;
      const version = db.prepare('PRAGMA user_version').get().user_version;
      if (id === APPLICATION_ID && version === 1) return true;
      if (id === 0 && version === 0 && !db.prepare('SELECT 1 FROM sqlite_schema LIMIT 1').get()) return false;
      throw new Error('Unrecognized billing database or version');
    }

    // Read both header fields in one snapshot. Only a new database needs a writer.
    if (!transaction('BEGIN', isInitialized)) {
      transaction('BEGIN IMMEDIATE', () => {
        // Another opener may have created the schema after our read transaction ended.
        if (isInitialized()) return;
        db.exec('CREATE TABLE events (mail_id TEXT PRIMARY KEY, metadata TEXT NOT NULL) WITHOUT ROWID');
        db.exec('PRAGMA application_id = ' + APPLICATION_ID + '; PRAGMA user_version = 1');
      });
    }
    const insert = db.prepare('INSERT INTO events(mail_id, metadata) VALUES(?, ?) ON CONFLICT(mail_id) DO NOTHING');
    const existing = db.prepare('SELECT metadata FROM events WHERE mail_id = ?');
    const all = db.prepare('SELECT mail_id, metadata FROM events ORDER BY mail_id');
    // Recent node:sqlite can skip constructing a named object for every row.
    const arrayRows = typeof all.setReturnArrays === 'function';
    if (arrayRows) all.setReturnArrays(true);
    const idColumn = arrayRows ? 0 : 'mail_id';
    const metadataColumn = arrayRows ? 1 : 'metadata';
    const version = db.prepare('PRAGMA data_version');
    const dataVersion = () => version.get().data_version;
    let rowCache = null;
    let closed = false;

    // A row from before a field was added compares in its current normalized form.
    function stored(metadata) {
      try { return JSON.stringify(storedEvent(JSON.parse(metadata), true)); } catch { throw new Error('Damaged billing metadata'); }
    }

    function append(events, beforeCommit) {
      if (!Array.isArray(events)) throw new TypeError('Expected an array of billing events');
      if (events.length === 0 && !closed) return {inserted: 0, duplicates: 0};
      const capacity = rowCache ? MAX_CACHED_ROWS - rowCache.rows.length : 0;
      const added = capacity > 0 ? [] : null;
      const result = transaction('BEGIN IMMEDIATE', () => {
        let inserted = 0;
        for (const event of events) {
          const safe = storedEvent(event);
          const metadata = JSON.stringify(safe);
          if (insert.run(safe.mailId, metadata).changes) {
            if (inserted < capacity) added.push({event:Object.freeze(safe), metadata});
            inserted++;
          } else {
            const prior = existing.get(safe.mailId).metadata;
            if (prior !== metadata && stored(prior) !== metadata) throw new Error('Conflicting metadata for the same billing mail');
          }
        }
        // A desktop import can lose its login while the worker waits on SQLite.
        // An authorization failure here rolls the complete transaction back.
        const authorization = beforeCommit?.();
        if (authorization && typeof authorization.then === 'function') {
          Promise.resolve(authorization).catch(() => {});
          throw new TypeError('Billing commit authorization must be synchronous');
        }
        return {inserted, duplicates: events.length - inserted};
      });
      if (result.inserted > capacity) rowCache = null;
      else if (added?.length) {
        // Advance this connection's rows after commit, keeping the old version tag.
        // The next read reconciles changed rows if another connection also wrote.
        for (const entry of added) rowCache.rows.push(entry);
        rowCache.rows.sort((a, b) => a.event.mailId < b.event.mailId ? -1 : a.event.mailId > b.event.mailId ? 1 : 0);
      }
      return result;
    }

    function decodeRow(row) {
      let event;
      try { event = storedEvent(JSON.parse(row[metadataColumn]), true); } catch { throw new Error('Damaged billing metadata'); }
      if (event.mailId !== row[idColumn]) throw new Error('Damaged billing mail ID');
      return event;
    }

    function reconcile(rows, previous) {
      // Both sequences are in primary-key order. For a row loaded from disk,
      // keep its canonical JSON only once a later commit needs that comparison.
      let index = 0;
      return rows.map(row => {
        const id = row[idColumn];
        while (index < previous.length && previous[index].event.mailId < id) index++;
        const prior = previous[index];
        if (prior && prior.event.mailId === id) {
          prior.metadata ??= JSON.stringify(prior.event);
          if (prior.metadata === row[metadataColumn]) return prior;
        }
        // Raw disk text can contain unknown fields. Only retain the projection.
        return {event:Object.freeze(decodeRow(row)), metadata:null};
      });
    }

    function readRows(mutable) {
      if (inTransaction) return {events:all.all().map(decodeRow), cacheable:false};
      // Read the version first, so rows cannot be cached under a newer commit.
      const observed = dataVersion();
      if (rowCache?.version !== observed) {
        const rows = all.all();
        if (rows.length > MAX_CACHED_ROWS) {
          rowCache = null;
          return {events:rows.map(decodeRow), cacheable:false};
        }
        rowCache = {version:observed, rows:reconcile(rows, rowCache?.rows ?? [])};
      }
      // Validated fields are scalars. Stable, frozen events can be reused by the
      // ledger without exposing the cache to callers of the mutable public read.
      const events = mutable ? rowCache.rows.map(({event}) => ({...event})) : rowCache.rows.map(({event}) => event);
      return {events, cacheable:true};
    }

    function readEvents() {
      return readRows(true).events;
    }

    function close() {
      rowCache = null;
      db.close();
      closed = true;
    }

    // Worker imports and conditional reads retry in the main process. Full
    // snapshots keep the normal SQLite wait, including after a busy COMMIT.
    let busyWaitDisabled = busyTimeoutMs === 0;
    function withoutBusyWait(action) {
      if (busyWaitDisabled) return action();
      db.exec('PRAGMA busy_timeout = 0');
      busyWaitDisabled = true;
      try { return action(); }
      finally {
        db.exec(busyTimeout);
        busyWaitDisabled = false;
      }
    }

    function tryRead(action) {
      try { return withoutBusyWait(action); }
      catch (err) {
        if (err.code === 'ERR_SQLITE_ERROR' && (err.errcode & 255) === 5) return null; // SQLITE_BUSY
        throw err;
      }
    }

    return {
      append: nonBlockingWrites ? (events, beforeCommit) => withoutBusyWait(() => append(events, beforeCommit)) : append,
      readEvents, readLedgerEvents:() => readRows(false), dataVersion, tryRead, close
    };
  } catch (err) {
    db.close();
    throw err;
  }
}

module.exports = {openBillingStore};
