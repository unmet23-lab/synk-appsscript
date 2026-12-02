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
  function transaction(action) {
    db.exec('BEGIN IMMEDIATE');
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
    transaction(() => {
      const id = db.prepare('PRAGMA application_id').get().application_id;
      const version = db.prepare('PRAGMA user_version').get().user_version;
      const tables = db.prepare('SELECT count(*) AS n FROM sqlite_schema').get().n;
      if (id === 0 && version === 0 && tables === 0) {
        db.exec('CREATE TABLE events (mail_id TEXT PRIMARY KEY, metadata TEXT NOT NULL) WITHOUT ROWID');
        db.exec('PRAGMA application_id = ' + APPLICATION_ID + '; PRAGMA user_version = 1');
      } else if (id !== APPLICATION_ID || version !== 1) {
        throw new Error('Unrecognized billing database or version');
      }
    });
    const insert = db.prepare('INSERT INTO events(mail_id, metadata) VALUES(?, ?) ON CONFLICT(mail_id) DO NOTHING');
    const existing = db.prepare('SELECT metadata FROM events WHERE mail_id = ?');
    const all = db.prepare('SELECT mail_id, metadata FROM events ORDER BY mail_id');

    // A row from before a field was added compares in its current normalized form.
    function stored(metadata) {
      try { return JSON.stringify(storedEvent(JSON.parse(metadata), true)); } catch { throw new Error('Damaged billing metadata'); }
    }

    function append(events) {
      if (!Array.isArray(events)) throw new TypeError('Expected an array of billing events');
      return transaction(() => {
        let inserted = 0;
        for (const event of events) {
          const safe = storedEvent(event);
          const metadata = JSON.stringify(safe);
          if (insert.run(safe.mailId, metadata).changes) inserted++;
          else if (stored(existing.get(safe.mailId).metadata) !== metadata) throw new Error('Conflicting metadata for the same billing mail');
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

    return {append, readEvents, close: () => db.close()};
  } catch (err) {
    db.close();
    throw err;
  }
}

module.exports = {openBillingStore};
