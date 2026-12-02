import { LEDGER_FORMAT, SCHEMA_VERSION, createLedger, retractMemory, restoreLedger } from '../../../packages/genie/src/index.mjs';
import { STORAGE_KEY, guestClaim, legacyMarker, legacyImportMarker } from './legacy-restore-guard.mjs';

export { STORAGE_KEY, guestClaim, legacyMarker } from './legacy-restore-guard.mjs';
export const guestVisit = 'synk-genie:guest-visit:v1';
export const noticeKey = 'synk-genie:changed:v1';
let writing = false;

// Only synchronous reads and writes belong here. Network and user confirmation run outside.
export async function withGuestLock(locks, action, guest) {
  const run = () => {
    writing = true;
    try { return action(); }
    finally { writing = false; }
  };
  // Every persistent browser write goes through the SAME IndexedDB transaction domain.
  if (guest?.transact) return guest.transact(run);
  return locks.request(guestClaim, run);
}

export class LocalStorageAdapter {
  constructor(key = STORAGE_KEY, store = globalThis.localStorage) {
    this.key = key;
    this.store = store;
  }
  load() {
    try {
      let raw = this.store.getItem(this.key);
      if (raw === null || raw === undefined) return {events: [], settings: {}, rev: 0, resetRev: 0, privacyRev: 0};
      // A read-only fallback can still see the retired key if setItem is blocked.
      // The durable v1 claim marks that key as ineligible for display and import.
      if (this.key === STORAGE_KEY && raw !== legacyMarker && this.store.getItem(guestClaim) === legacyImportMarker) {
        raw = legacyMarker;
      }
      const data = JSON.parse(raw);
      if (!Array.isArray(data?.events)) throw new Error('invalid ledger');
      const rev = data?.rev ?? 0;
      const resetRev = data.resetRev ?? 0;
      const privacyRev = data.privacyRev ?? ((!data.events.length || data.events.some(e => e?.redacted || e?.type === 'memory.retracted')) ? rev : 0);
      if (![rev, resetRev, privacyRev].every(n => Number.isSafeInteger(n) && n >= 0)
          || resetRev > privacyRev || privacyRev > rev) throw new Error('invalid ledger');
      return {events: data.events, settings: data.settings && typeof data.settings === 'object' ? data.settings : {},
        rev, resetRev, privacyRev};
    } catch { return {events: [], settings: {}, rev: 0, corrupt: true}; }
  }
  peekRev() { const record = this.load(); return record.corrupt ? -1 : record.rev; }
  save({events, settings}, baseRev = 0, {force = false, reset = false} = {}) {
    if (!writing && !this.active) return {ok: false, lockRequired: true};
    try {
      const record = this.load();
      if (record.rev !== baseRev || (record.corrupt && !force)) return {ok: false, conflict: true, rev: record.rev};
      const rev = baseRev + 1;
      const previous = new Set(record.events.filter(e => e?.type === 'memory.retracted').map(e => e.id));
      const retracted = events.some(e => e.type === 'memory.retracted' && !previous.has(e.id));
      const resetRev = reset ? rev : record.resetRev ?? 0;
      const privacyRev = reset || retracted ? rev : record.privacyRev ?? 0;
      this.store.setItem(this.key, JSON.stringify({format: LEDGER_FORMAT, schemaVersion: SCHEMA_VERSION,
        rev, resetRev, privacyRev, events, settings}));
      return {ok: true, rev, resetRev, privacyRev};
    } catch (error) { return {ok: false, error}; }
  }
  reset(baseRev) { return this.save({events: [], settings: {}}, baseRev, {force: true, reset: true}); }
}

/** Synchronous snapshots for the engine, one authoritative readwrite transaction per change.
 * The prior localStorage payload is replaced with a content-free sentinel after migration. */
export class BrowserLedger extends LocalStorageAdapter {
  constructor(legacy, idb, key = STORAGE_KEY) {
    super(key, legacy);
    this.legacy = legacy;
    this.idb = idb;
    this.cache = {version:-1, values:{}};
  }
  async open() {
    const request = this.idb.open('synk-genie', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('snapshots');
    this.db = await new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    this.db.onversionchange = () => this.db.close();
    const snapshotStore = {
      getItem: key => (this.active ?? this.cache).values[key] ?? null,
      setItem: (key, value) => {
        if (!this.active) throw new Error('Transaction required');
        this.active.values[key] = value;
        this.dirty = true;
      },
      removeItem: key => {
        if (!this.active) throw new Error('Transaction required');
        delete this.active.values[key];
        this.dirty = true;
      },
    };
    this.store = snapshotStore;
    const migrate = async () => {
      const keys = this.key === STORAGE_KEY ? [this.key, guestClaim, guestVisit] : [this.key];
      await this.transact(() => {
        this.initialMigration = this.active.version < 0 || this.active.legacyPending === true;
        if (this.active.version >= 0) return;
        // If IndexedDB alone was cleared, neither the v1 import marker nor data
        // left by the retired client belongs to a new guest.
        if (this.key === STORAGE_KEY && this.legacy.getItem(guestClaim) === legacyImportMarker) {
          const raw = this.legacy.getItem(this.key);
          // A crash during migration, followed by eviction of IndexedDB, can leave
          // an unconfirmed pre-marker revision as the only recoverable copy.
          if (raw && raw !== legacyMarker) this.active.legacyBackupRequired = true;
          this.dirty = true;
          return;
        }
        for (const key of keys) {
          const value = this.legacy.getItem(key);
          if (key === STORAGE_KEY && value) {
            // Old clients based on the sentinel may still force an explicit restore. Do not
            // treat that obsolete snapshot as a pre-migration ledger, even if IDB was cleared.
            try { if (JSON.parse(value)?.rev >= Number.MAX_SAFE_INTEGER) continue; } catch { /* Preserve damaged backups. */ }
          }
          if (value !== null) snapshotStore.setItem(key, value);
        }
        const migrated = this.load();
        if (!migrated.corrupt && migrated.events.length) {
          this.active.legacyBaseRev = migrated.rev;
          this.active.legacyPending = true;
        }
        this.dirty = true;
      });
      // Install before exposing the empty ledger marker. A cached v1 page will
      // decline to import even if it is the only tab left when it force-restores.
      if (this.key === STORAGE_KEY && this.legacy.getItem(guestClaim) !== legacyImportMarker) {
        try { this.legacy.setItem(guestClaim, legacyImportMarker); }
        catch (error) {
          // Once the committed ledger replaces a large v1 value, the fence may fit.
          if (error?.name !== 'QuotaExceededError') throw error;
        }
      }
      for (let attempt = 0; attempt < 4; attempt++) {
        this.migrationOutcome = await this.protectLegacy();
        if (this.key !== STORAGE_KEY || this.migrationOutcome === 'conflict' || this.legacy.getItem(this.key) === legacyMarker) break;
      }
      if (this.key === STORAGE_KEY && this.legacy.getItem(this.key) !== legacyMarker) this.migrationOutcome = 'conflict';
      if (this.key === STORAGE_KEY && this.legacy.getItem(guestClaim) !== legacyImportMarker) {
        this.legacy.setItem(guestClaim, legacyImportMarker);
      }
      if (this.key === STORAGE_KEY && this.legacy.getItem(guestVisit) !== null) this.legacy.removeItem(guestVisit);
    };
    try {
      const locks = globalThis.navigator?.locks;
      // Old clients hold this lock for their entire import. Finish their claim
      // before transferring ownership of the legacy keys to IndexedDB.
      if (this.key === STORAGE_KEY && locks && this.legacy.getItem(guestClaim) !== legacyImportMarker) {
        await locks.request(guestClaim, migrate);
      } else await migrate();
    } catch (error) {
      this.db.close();
      this.db = null;
      this.store = this.legacy;
      throw error;
    }
    return this;
  }
  async protectLegacy(observed, previous, duringOpen = false) {
    if (this.key !== STORAGE_KEY || !this.db) return null;
    const raw = observed === undefined ? this.legacy.getItem(this.key) : observed;
    let old, previousRev;
    try { old = JSON.parse(raw); } catch { /* Obsolete content is never imported again. */ }
    try { previousRev = JSON.parse(previous)?.rev; } catch { /* No storage event was supplied. */ }
    const former = old?.format === LEDGER_FORMAT && old.schemaVersion === SCHEMA_VERSION && Array.isArray(old.events);
    if (this.cache.legacyBackupRequired && raw && raw !== legacyMarker &&
        !(former && old.rev === Number.MAX_SAFE_INTEGER + 1)) return 'conflict';
    const oldReset = former && !old.events.length && old.settings && typeof old.settings === 'object' &&
      !Array.isArray(old.settings) && !Object.keys(old.settings).length &&
      Object.keys(old).length === 5;
    let applied = false;
    if (former && (oldReset || old.rev < Number.MAX_SAFE_INTEGER)) {
      const outcome = await this.transact(() => {
        const current = this.load();
        if (current.corrupt || current.rev !== this.active.legacyBaseRev || this.store.getItem(guestClaim)) return null;
        const sourceRev = this.active.legacySourceRev ?? current.rev;
        const preMarker = Number.isSafeInteger(old.rev) && old.rev > 0 && old.rev < Number.MAX_SAFE_INTEGER &&
          (this.active.legacyPending || (duringOpen && this.initialMigration && Number.isSafeInteger(previousRev) && previousRev < old.rev));
        if (!preMarker && !(oldReset && old.rev === Number.MAX_SAFE_INTEGER + 1)) return null;
        if (preMarker && old.rev < sourceRev) return null;
        if (preMarker && old.rev === sourceRev) {
          if (raw === this.store.getItem(this.key) || oldReset) return null;
          // Two old writers could have used the same revision. Only verified tombstones
          // absent from our current snapshot can safely be replayed in that case.
          const priorById = new Map(current.events.map(e => [e.id,e]));
          const disputedText = old.events.some(e => {
            if (e?.type === 'memory.retracted') return false;
            const prior = priorById.get(e?.id);
            return !prior || (!prior.redacted && !e?.redacted && JSON.stringify(prior.payload) !== JSON.stringify(e?.payload));
          });
          let ledger = createLedger(current.events);
          for (const e of old.events) {
            if (e?.type === 'memory.retracted' && !ledger.events.some(prior => prior.id === e.id)) {
              ledger = retractMemory(ledger, {...e.payload,id:e.id,timestamp:e.timestamp,origin:e.origin}).ledger;
            }
          }
          if (ledger.events.length === current.events.length) return disputedText ? 'conflict' : null;
          const written = this.save({events:ledger.events,settings:current.settings}, current.rev);
          if (written.ok) this.active.legacyBaseRev = written.rev;
          return written.ok && !disputedText ? 'erased' : 'conflict';
        }
        let written;
        if (oldReset) written = this.reset(current.rev);
        else {
          // Within the first migration window, reconcile the whole last v1 snapshot.
          // Keep old and new tombstones and the most heavily redacted version of duplicate IDs.
          const ids = new Set(old.events.map(e => e?.id));
          const retained = current.events.filter(e => ids.has(e.id) || e.type === 'memory.retracted');
          const merged = restoreLedger(createLedger(retained), old, {mode:'merge'});
          if (merged.aborted || merged.report.rejected) return 'conflict';
          written = this.save({events:merged.ledger.events, settings:old.settings}, current.rev,
            {reset:retained.length !== current.events.length});
        }
        if (!written.ok) return 'conflict';
        if (oldReset) {
          // An old tab still holding the erased history can never rebase its next snapshot.
          delete this.active.legacyBaseRev;
          delete this.active.legacyPending;
        } else this.active.legacyBaseRev = written.rev;
        this.active.legacySourceRev = old.rev;
        return 'erased';
      });
      if (outcome === 'conflict') return 'conflict';
      applied = Boolean(outcome);
    }
    if (raw !== legacyMarker && this.legacy.getItem(this.key) === raw) this.legacy.setItem(this.key, legacyMarker);
    if ((this.cache.legacyPending || this.cache.legacyBackupRequired) && this.legacy.getItem(this.key) === legacyMarker) {
      await this.transact(() => {
        if (this.active.legacyPending || this.active.legacyBackupRequired) {
          delete this.active.legacyPending;
          delete this.active.legacyBackupRequired;
          this.dirty = true;
        }
      });
    }
    return applied ? 'erased' : raw === legacyMarker ? null : 'obsolete';
  }
  async reload() {
    if (!this.db) return;
    const req = this.db.transaction('snapshots').objectStore('snapshots').get(this.key);
    await new Promise((resolve, reject) => {
      req.onsuccess = () => {
        if (req.result && req.result.version >= this.cache.version) this.cache = req.result;
        resolve();
      };
      req.onerror = () => reject(req.error);
    });
  }
  transact(action) {
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction('snapshots', 'readwrite', {durability:'strict'});
      const records = tx.objectStore('snapshots');
      const read = records.get(this.key);
      let draft, changed = false, value, failure;
      read.onsuccess = () => {
        draft = read.result ?? {version:-1, values:{}};
        this.active = draft;
        this.dirty = false;
        try {
          value = action();
          if (value && typeof value.then === 'function') throw new Error('Ledger edits must be synchronous');
          changed = this.dirty;
          if (changed) {
            draft.version++;
            records.put(draft, this.key);
          }
        } catch (error) { failure = error; tx.abort(); }
        finally { this.active = null; }
      };
      tx.onabort = () => reject(failure ?? tx.error ?? new Error('Ledger transaction aborted'));
      tx.oncomplete = () => {
        if (draft.version >= this.cache.version) this.cache = draft;
        if (changed) {
          try { this.legacy.setItem(noticeKey, String(draft.version)); } catch { /* focus and pageshow also refresh */ }
        }
        resolve(value);
      };
    });
  }
}

// Capture the user's revision before waiting. A pending import reserves the snapshot even
// while its HTTP request is in flight or its response has been lost.
export async function editGuestLedger(guest, locks, baseRev, action, {force = false, discard = false} = {}) {
  let invoked = false;
  try {
    return await withGuestLock(locks, () => {
      const current = guest.load();
      const rawClaim = guest.store.getItem(guestClaim);
      if (rawClaim) {
        let denied = false;
        try { denied = JSON.parse(rawClaim)?.denied === true; } catch { /* An unreadable reservation stays protected. */ }
        if (!discard || !denied) return {ok:false, claimed:true, discardable:denied};
      }
      if (current.rev !== baseRev || (current.corrupt && !force)) return {ok: false, conflict: true};
      invoked = true;
      const value = action();
      if (discard && value?.ok) {
        guest.store.removeItem(guestClaim);
        guest.store.removeItem(guestVisit);
      }
      return {ok: true, value};
    }, guest);
  } catch (error) {
    if (invoked && !guest.transact) throw error;
    return {ok: false, unavailable: true};
  }
}
