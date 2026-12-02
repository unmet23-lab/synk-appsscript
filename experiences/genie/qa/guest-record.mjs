/** Runs inside Playwright's page.evaluate / waitForFunction. Works on both the static and module hosts. */
export function guestRecord({ field, expected } = {}) {
  return new Promise((resolve, reject) => {
    const key = 'synk-genie:v1';
    const opening = indexedDB.open('synk-genie', 1);
    // A probe must never create a database ahead of the app's schema initialization.
    opening.onupgradeneeded = () => opening.transaction.abort();
    opening.onerror = () => opening.error.name === 'AbortError' && field === 'matchesCount'
      ? resolve(false) : reject(opening.error);
    opening.onsuccess = () => {
      const db = opening.result;
      const tx = db.transaction('snapshots', field === 'advanceRev' ? 'readwrite' : 'readonly');
      const store = tx.objectStore('snapshots');
      const read = store.get(key);
      let result;
      read.onsuccess = () => {
        const snapshot = read.result;
        const value = snapshot?.values[key];
        const record = value == null ? null : JSON.parse(value);
        switch (field) {
          case 'matchesCount': result = record?.events.length === expected; break;
          case 'events': result = record?.events ?? []; break;
          case 'version': result = snapshot?.version; break;
          case 'advanceRev':
            if (!record) { tx.abort(); return; }
            record.rev += 5;
            snapshot.version++;
            snapshot.values[key] = JSON.stringify(record);
            // Intentionally omit the other-tab notification to exercise a stale view.
            store.put(snapshot, key);
            break;
          default: tx.abort();
        }
      };
      tx.oncomplete = () => { db.close(); resolve(result); };
      tx.onabort = () => { db.close(); reject(tx.error ?? new Error('Guest ledger probe aborted')); };
    };
  });
}
