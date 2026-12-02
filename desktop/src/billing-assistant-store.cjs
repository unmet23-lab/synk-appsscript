'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {DatabaseSync} = require('node:sqlite');
const {storedEvent} = require('./billing-assistant-schema.cjs');

const APPLICATION_ID = 0x53424131; // SBA1
// The row cache keeps roughly 5 MiB for 10,000 typical normalized events.
const MAX_CACHED_ROWS = 10_000;

// file is selected by the desktop main process under the current user's app data.
function openBillingStore(file) {
  if (typeof file !== 'string' || !path.isAbsolute(file)) throw new TypeError('Expected an absolute billing database path');
  fs.mkdirSync(path.dirname(file), {recursive: true, mode: 0o700});
  try {
    fs.closeSync(fs.openSync(file, 'wx', 0o600));
  } catch (err) {
    if (err.code !== 'EEXIST') throw err;
  }
  // The Windows namespace lets SQLite open the same long paths as node:fs.
  const db = new DatabaseSync(path.toNamespacedPath(file));
  function transaction(begin, action) {
    db.exec(begin);
    try {
      const result = action();
      db.exec('COMMIT');
      return result;
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }
  try {
    db.exec('PRAGMA busy_timeout = 5000; PRAGMA synchronous = FULL; PRAGMA trusted_schema = OFF');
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
    const version = db.prepare('PRAGMA data_version');
    const dataVersion = () => version.get().data_version;
    let rowCache = null;

    // A row from before a field was added compares in its current normalized form.
    function stored(metadata) {
      try { return JSON.stringify(storedEvent(JSON.parse(metadata), true)); } catch { throw new Error('Damaged billing metadata'); }
    }

    function append(events) {
      if (!Array.isArray(events)) throw new TypeError('Expected an array of billing events');
      if (events.length === 0 && db.isOpen) return {inserted: 0, duplicates: 0};
      const capacity = rowCache ? MAX_CACHED_ROWS - rowCache.rows.length : 0;
      const added = capacity > 0 ? [] : null;
      const result = transaction('BEGIN IMMEDIATE', () => {
        let inserted = 0;
        for (const event of events) {
          const safe = storedEvent(event);
          const metadata = JSON.stringify(safe);
          if (insert.run(safe.mailId, metadata).changes) {
            if (inserted < capacity) added.push(safe);
            inserted++;
          } else {
            const prior = existing.get(safe.mailId).metadata;
            if (prior !== metadata && stored(prior) !== metadata) throw new Error('Conflicting metadata for the same billing mail');
          }
        }
        return {inserted, duplicates: events.length - inserted};
      });
      if (result.inserted > capacity) rowCache = null;
      else if (added?.length) {
        // Advance this connection's rows after commit, keeping the old version tag.
        // If another connection wrote anything, the next read discards this cache.
        for (const event of added) rowCache.rows.push(event);
        rowCache.rows.sort((a, b) => a.mailId < b.mailId ? -1 : a.mailId > b.mailId ? 1 : 0);
      }
      return result;
    }

    function decodeRow(row) {
      let event;
      try { event = storedEvent(JSON.parse(row.metadata), true); } catch { throw new Error('Damaged billing metadata'); }
      if (event.mailId !== row.mail_id) throw new Error('Damaged billing mail ID');
      return event;
    }

    function readStoredEvents(previous) {
      const rows = all.all();
      if (!previous?.length || rows.length > MAX_CACHED_ROWS) return rows.map(decodeRow);

      // Both sequences are in primary-key order. Reuse an already validated
      // event only when the ID and the entire stored JSON match its canonical form.
      let index = 0;
      return rows.map(row => {
        while (index < previous.length && previous[index].mailId < row.mail_id) index++;
        const prior = previous[index];
        if (prior && prior.mailId === row.mail_id && JSON.stringify(prior) === row.metadata) return prior;
        return decodeRow(row);
      });
    }

    function readEvents() {
      if (db.isTransaction) return readStoredEvents();
      // Read the version first, so rows cannot be cached under a newer commit.
      const observed = dataVersion();
      if (rowCache?.version !== observed) {
        const previous = rowCache?.rows;
        rowCache = null;
        const rows = readStoredEvents(previous);
        if (rows.length > MAX_CACHED_ROWS) return rows;
        rowCache = {version: observed, rows};
      }
      return rowCache.rows.map(event => ({...event}));
    }

    function close() {
      rowCache = null;
      db.close();
    }

    // A visible room can retry a conditional read without blocking Electron's
    // main loop behind a writer. Keep the normal timeout for imports and snapshots.
    function tryRead(action) {
      db.exec('PRAGMA busy_timeout = 0');
      try { return action(); }
      catch (err) {
        if (err.code === 'ERR_SQLITE_ERROR' && (err.errcode & 255) === 5) return null; // SQLITE_BUSY
        throw err;
      } finally { db.exec('PRAGMA busy_timeout = 5000'); }
    }

    return {append, readEvents, dataVersion, tryRead, close};
  } catch (err) {
    db.close();
    throw err;
  }
}

module.exports = {openBillingStore};
