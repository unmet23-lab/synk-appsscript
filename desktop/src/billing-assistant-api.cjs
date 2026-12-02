'use strict';

const {isDeepStrictEqual} = require('node:util');
const {parseBillingMail} = require('./billing-assistant-parser.cjs');
const {buildBillingLedger, readBillingLedger} = require('./billing-assistant-ledger.cjs');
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
 * recordConfirmedImport(event) is reserved for the native, user-confirmed .eml import.
 * close() releases the local database.
 *
 * Renderer contract: window.synkDesktop.billingAssistant, both calls asynchronous with no arguments.
 * snapshot()   -> {ok:true, subscriptions, totals, alerts} for the current login and local day.
 * importMail() -> {ok:true, inserted, duplicates, ignored, cancelled?} after the native dialogs.
 * Either call can return {ok:false, code}. On logout or account switch, discard any pending response.
 */
function openBillingAssistant(file) {
  const store = openBillingStore(file);
  let cached = null;
  function append(events) {
    const result = store.append(events);
    if (result.inserted) cached = null; // SQLite data_version tracks other connections only.
    return result;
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
    recordConfirmedImport(event) {
      if (event?.source !== 'manual') throw new TypeError('Expected a manually reviewed billing file');
      return append([event]);
    },
    snapshot({asOf, highRenewalMinor, absoluteIncreaseMinor, percentIncrease} = {}) {
      const options = {
        asOf, percentIncrease,
        highRenewalMinor: copyThresholds(highRenewalMinor),
        absoluteIncreaseMinor: copyThresholds(absoluteIncreaseMinor)
      };
      // Read the version before the rows. A concurrent commit can at worst
      // cause one extra replay, never tag older rows with a newer version.
      const version = store.dataVersion();
      if (!cached || cached.version !== version || !isDeepStrictEqual(cached.options, options)) {
        cached = {version, options, result: readBillingLedger(store, options)};
      }
      return structuredClone(cached.result);
    },
    close() {
      cached = null;
      store.close();
    }
  };
}

module.exports = {openBillingAssistant, parseBillingMail, buildBillingLedger};
