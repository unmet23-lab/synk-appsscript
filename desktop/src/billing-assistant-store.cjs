'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {DatabaseSync} = require('node:sqlite');
const {storedEvent} = require('./billing-assistant-schema.cjs');

const APPLICATION_ID = 0x53424131; // SBA1

// file is selected by the desktop main process under the current user's app data.
function openBillingStore(file) {
  if (typeof file !== 'string' || !path.isAbsolute(file)) throw new TypeError('Expected an absolute billing database path');
  fs.mkdirSync(path.dirname(file), {recursive: true, mode: 0o700});
  try {
    fs.closeSync(fs.openSync(file, 'wx', 0o600));
  } catch (err) {
    if (err.code !== 'EEXIST') throw err;
  }
  const db = new DatabaseSync(file);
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

    // A row from before a field was added compares in its current normalized form.
    function stored(metadata) {
      try { return JSON.stringify(storedEvent(JSON.parse(metadata), true)); } catch { throw new Error('Damaged billing metadata'); }
    }

    function append(events) {
      if (!Array.isArray(events)) throw new TypeError('Expected an array of billing events');
      if (events.length === 0 && db.isOpen) return {inserted: 0, duplicates: 0};
      return transaction('BEGIN IMMEDIATE', () => {
        let inserted = 0;
        for (const event of events) {
          const safe = storedEvent(event);
          const metadata = JSON.stringify(safe);
          if (insert.run(safe.mailId, metadata).changes) {
            inserted++;
          } else {
            const prior = existing.get(safe.mailId).metadata;
            if (prior !== metadata && stored(prior) !== metadata) throw new Error('Conflicting metadata for the same billing mail');
          }
        }
        return {inserted, duplicates: events.length - inserted};
      });
    }

    function readEvents() {
      return all.all().map(row => {
        let event;
        try { event = storedEvent(JSON.parse(row.metadata), true); } catch { throw new Error('Damaged billing metadata'); }
        if (event.mailId !== row.mail_id) throw new Error('Damaged billing mail ID');
        return event;
      });
    }

    return {append, readEvents, dataVersion: () => version.get().data_version, close: () => db.close()};
  } catch (err) {
    db.close();
    throw err;
  }
}

module.exports = {openBillingStore};
