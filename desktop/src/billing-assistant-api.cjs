'use strict';

const {parseBillingMail} = require('./billing-assistant-parser.cjs');
const {buildBillingLedger} = require('./billing-assistant-ledger.cjs');
const {openBillingStore} = require('./billing-assistant-store.cjs');

/**
 * Main-process contract (synchronous, Node with node:sqlite).
 *
 * openBillingAssistant(absoluteDatabasePath) -> {ingest, snapshot, close}
 * ingest([{id, accountId?, mailboxId?, authenticated, receivedAt, from, subject, text?, html?}])
 *   -> {inserted, duplicates, ignored}. Alternatively pass {raw: Buffer, ...adapterMetadata}.
 *   The mailbox adapter owns authenticated (alignment with the actual From) and stable IDs.
 *   Raw MIME headers cannot establish authentication. Use a persistent opaque scope across scans.
 *   One ingest call is one SQLite transaction. Replaying the same mail does not append another event.
 * snapshot({asOf:'YYYY-MM-DD', highRenewalMinor?, absoluteIncreaseMinor?, percentIncrease?})
 *   -> {subscriptions, totals, alerts}. Supply asOf in the user's chosen calendar zone.
 *   Threshold maps and amounts use currency minor units. Currency totals stay separate.
 * close() releases the local database. The renderer only needs ingest counts and snapshot data.
 */
function openBillingAssistant(file) {
  const store = openBillingStore(file);
  return {
    ingest(mails) {
      if (!Array.isArray(mails)) throw new TypeError('Expected an array of mail messages');
      const events = [];
      for (const mail of mails) {
        const event = parseBillingMail(mail);
        if (event) events.push(event);
      }
      return {...store.append(events), ignored: mails.length - events.length};
    },
    snapshot(options) {
      return buildBillingLedger(store.readEvents(), options);
    },
    close: store.close
  };
}

module.exports = {openBillingAssistant, parseBillingMail, buildBillingLedger};
