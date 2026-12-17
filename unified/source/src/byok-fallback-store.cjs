'use strict';

const {prepareBudgetJournal} = require('./byok-fallback-sqlite-ledger.cjs');

// Another connection's short write must not fail a settlement immediately. A failed
// commit keeps the whole reservation held until someone reconciles it by hand.
const BUSY_TIMEOUT_MS = 3000;

// The main process owns the DatabaseSync connection (a private local file in production).
// Separate buckets let the same opaque member ID appear in each contract without collisions.
function createFallbackStores(db) {
  // Keep a longer wait the host may already have configured on this connection.
  if (!(db.prepare('PRAGMA busy_timeout').get()?.timeout >= BUSY_TIMEOUT_MS)) {
    db.exec(`PRAGMA busy_timeout = ${BUSY_TIMEOUT_MS}`);
  }
  db.exec(`CREATE TABLE IF NOT EXISTS solio_byok_v1 (
    bucket TEXT NOT NULL, slot TEXT NOT NULL, value BLOB NOT NULL,
    PRIMARY KEY (bucket, slot)
  ) WITHOUT ROWID`);
  const select = db.prepare('SELECT value FROM solio_byok_v1 WHERE bucket = ? AND slot = ?');
  const put = db.prepare(`INSERT INTO solio_byok_v1(bucket, slot, value) VALUES(?, ?, ?)
    ON CONFLICT(bucket, slot) DO UPDATE SET value = excluded.value`);
  const remove = db.prepare('DELETE FROM solio_byok_v1 WHERE bucket = ? AND slot = ?');

  function transactional(bucket) {
    return {
      transact(slot, mutate) {
        // Take the write lock before checking the budget, including across connections.
        db.exec('BEGIN IMMEDIATE');
        try {
          const row = select.get(bucket, slot);
          const previous = row ? JSON.parse(row.value) : null;
          if (row && (!previous || typeof previous !== 'object' || Array.isArray(previous))) {
            throw new Error('invalid_stored_state');
          }
          const {state, result} = mutate(previous);
          if (state !== null) {
            const encoded = JSON.stringify(state);
            if (encoded !== row?.value) put.run(bucket, slot, encoded);
          }
          db.exec('COMMIT');
          return result;
        } catch (error) {
          db.exec('ROLLBACK');
          throw error;
        }
      }
    };
  }

  const journalFor = prepareBudgetJournal(db);
  const budget = transactional('budget');
  budget.withJournal = (slot, mutate) => budget.transact(slot, previous => mutate(previous, journalFor(slot)));
  return {
    budget,
    control: transactional('control'),
    ciphertext: {
      get(slot) {
        const row = select.get('ciphertext', slot);
        return row && Buffer.from(row.value);
      },
      set(slot, encrypted) {
        if (!Buffer.isBuffer(encrypted)) throw new Error('invalid_ciphertext');
        put.run('ciphertext', slot, encrypted);
      },
      delete(slot) {
        remove.run('ciphertext', slot);
      }
    }
  };
}

module.exports = {createFallbackStores};
