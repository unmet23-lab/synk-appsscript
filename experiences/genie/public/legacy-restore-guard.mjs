import { LEDGER_FORMAT, SCHEMA_VERSION } from '../../../packages/genie/src/index.mjs';

export const STORAGE_KEY = 'synk-genie:v1';
export const guestClaim = 'synk-genie:guest-claim:v1';
export const legacyMarker = JSON.stringify({events:[], rev:Number.MAX_SAFE_INTEGER, migrated:'indexeddb'});
// The v1 importer reads this key under a Web Lock. A claim without an owner matches no account.
export const legacyImportMarker = JSON.stringify({migrated:'indexeddb'});

/** Remove only a nonempty v1 snapshot written over the completed migration marker.
 * An empty v1 reset at this same revision must reach BrowserLedger for reconciliation. */
export function guardLegacyRestore(store) {
  const raw = store.getItem(STORAGE_KEY);
  if (!raw) return;
  if (raw !== legacyMarker) {
    let old;
    try { old = JSON.parse(raw); } catch { return; }
    if (old?.rev !== Number.MAX_SAFE_INTEGER + 1 || old.format !== LEDGER_FORMAT ||
        old.schemaVersion !== SCHEMA_VERSION || !Array.isArray(old.events)) return;
    if (store.getItem(STORAGE_KEY) !== raw) return;
    if (old.events.length) store.setItem(STORAGE_KEY, legacyMarker);
  }
  // Preserve a genuine pre-migration reservation until the locked transfer.
  // A v1 claim at 2^53 can only belong to a write made over the migration marker.
  const claim = store.getItem(guestClaim);
  if (claim === legacyImportMarker) return;
  if (claim !== null) {
    try { if (JSON.parse(claim)?.guest_rev !== Number.MAX_SAFE_INTEGER + 1) return; }
    catch { return; }
  }
  if (store.getItem(guestClaim) === claim) store.setItem(guestClaim, legacyImportMarker);
}

// ESM runs once per page. The static host imports this before requesting its account config.
if (typeof window !== 'undefined') {
  const check = () => {
    try { guardLegacyRestore(window.localStorage); } catch { /* Retry when storage becomes accessible. */ }
  };
  window.addEventListener('storage', event => {
    if ((event.key === STORAGE_KEY || event.key === guestClaim || event.key === null) &&
        event.storageArea === window.localStorage) check();
  });
  window.addEventListener('focus', check);
  window.addEventListener('pageshow', check);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
  check();
}
