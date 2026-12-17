'use strict';

const {isDeepStrictEqual} = require('node:util');
const {parseBillingMail} = require('./billing-assistant-parser.cjs');
const {buildBillingLedger, readBillingSnapshot} = require('./billing-assistant-ledger.cjs');
const {openBillingStore} = require('./billing-assistant-store.cjs');

// Capture the same enumerable currency entries the ledger reads. Keep invalid
// argument types intact so the ledger still rejects them on a cache miss.
function copyThresholds(value) {
  if (value && typeof value === 'object' && !Array.isArray(value)) return Object.fromEntries(Object.entries(value));
  return value;
}

/**
 * Main-process contract (synchronous, Node with node:sqlite).
 *
 * openBillingAssistant(absoluteDatabasePath) -> {ingest, recordConfirmedImport, snapshot, close}
 * ingest([{id, accountId?, mailboxId?, authenticated, receivedAt, from, subject, text?, html?}])
 *   -> {inserted, duplicates, ignored}. Alternatively pass {raw: Buffer, ...adapterMetadata}.
 *   The mailbox adapter owns authenticated (alignment with the actual From) and stable IDs.
 *   Raw MIME headers cannot establish authentication. Use a persistent opaque scope across scans.
 *   One ingest call is one SQLite transaction. Replaying the same mail does not append another event.
 * snapshot({asOf:'YYYY-MM-DD', highRenewalMinor?, absoluteIncreaseMinor?, percentIncrease?})
 *   -> {subscriptions, totals, alerts}. Supply asOf in the user's chosen calendar zone.
 *   Threshold maps and amounts use currency minor units. Currency totals stay separate.
 * recordConfirmedImport(event, beforeCommit?) is reserved for the native, user-confirmed .eml import.
 * A synchronous beforeCommit guard may throw to roll back when the login has changed.
 * close() releases the local database.
 *
 * Renderer contract: window.synkDesktop.billingAssistant. The three requests below return promises.
 * snapshot(displayedOwner) -> {ok:true, subscriptions, totals, alerts, cursor} for the current login and local day.
 * Pass the room's verified synk_user_id. A mismatch rejects the request before opening a database.
 * checkChanges(cursor) -> {ok:true, unchanged:true} or the new snapshot for the same login.
 * A failed initial read can return retryCursor with revision 0 for that login.
 * checkChanges(retryCursor) returns a full snapshot when its database is available.
 * If another process holds the write lock, the desktop retries for up to five seconds,
 * yielding between attempts and checking the active login again on every attempt.
 * importMail(cursor.session) -> {ok:true, inserted, duplicates, ignored, cancelled?} after the native dialogs.
 * A missing or stale renderer session is rejected before the file picker opens.
 * onChanged(cursor.session, onHint, onAvailability?) returns an unsubscribe function.
 * Each hint prompts checkChanges to read committed metadata. The optional callback receives only
 * a boolean reporting whether the file watcher is available. Until ready, use the short poll interval.
 * On error each method returns {ok:false, code}. Discard pending responses after an account switch.
 */
function openBillingAssistant(file, storeOptions) {
  const store = openBillingStore(file, storeOptions);
  let cached = null;
  let revision = 0;
  function append(events, beforeCommit) {
    const result = store.append(events, beforeCommit);
    if (result.inserted && cached) cached.version = null; // data_version tracks other connections only.
    return result;
  }
  function readSnapshot({asOf, highRenewalMinor, absoluteIncreaseMinor, percentIncrease} = {}, knownRevision) {
    const options = {
      asOf, percentIncrease,
      highRenewalMinor: copyThresholds(highRenewalMinor),
      absoluteIncreaseMinor: copyThresholds(absoluteIncreaseMinor)
    };
    // A commit after this observation can only cause an extra refresh.
    const version = store.dataVersion();
    const sameOptions = cached && isDeepStrictEqual(cached.options, options);
    if (!sameOptions || cached.version !== version) {
      cached = {version, options, ...readBillingSnapshot(store, options, sameOptions ? cached.services : undefined)};
      revision++;
    }
    if (knownRevision === revision) return {unchanged:true};
    return {revision, result:structuredClone(cached.result)};
  }
  return {
    ingest(mails) {
      if (!Array.isArray(mails)) throw new TypeError('Expected an array of mail messages');
      const events = [];
      for (const mail of mails) {
        const event = parseBillingMail(mail);
        if (event) events.push(event);
      }
      return {...append(events), ignored: mails.length - events.length};
    },
    // Main-process only; never expose this write method over IPC.
    recordConfirmedImport(event, beforeCommit) {
      if (event?.source !== 'manual') throw new TypeError('Expected a manually reviewed billing file');
      if (beforeCommit === undefined) return append([event]);
      if (typeof beforeCommit !== 'function') throw new TypeError('Expected a billing authorization guard');
      const prior = cached;
      try {
        return append([event], beforeCommit);
      } finally {
        // A guard may inspect a provisional snapshot. Force a fresh revision if
        // it populated the cache, including when it then revoked the write.
        if (cached !== prior) cached = null;
      }
    },
    snapshot(options) { return readSnapshot(options).result; },
    readSnapshot,
    tryReadSnapshot(options, knownRevision) {
      return store.tryRead(() => readSnapshot(options, knownRevision));
    },
    close() {
      cached = null;
      store.close();
    }
  };
}

module.exports = {openBillingAssistant, parseBillingMail, buildBillingLedger};
