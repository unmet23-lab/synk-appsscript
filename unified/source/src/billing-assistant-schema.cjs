'use strict';

const {createHash} = require('node:crypto');
const {isKnownService, isTrustedSender} = require('./billing-assistant-catalog.cjs');
const kinds = new Set(['receipt', 'renewal', 'trial_end', 'price_increase', 'payment_failed', 'refund', 'cancellation']);
const currencies = new Set(['KRW', 'USD', 'EUR', 'JPY']);
const cycles = new Set(['monthly', 'yearly', 'quarterly', 'once']);
const hashShape = /^[a-f0-9]{64}$/;
const invoiceHashShape = /^invh:[a-f0-9]{64}$/;
const fields = ['mailId', 'accountKey', 'senderDomain', 'service', 'kind', 'occurredOn', 'nextBillingDate',
  'amountMinor', 'currency', 'cycle', 'cardLast4', 'invoiceId', 'partialRefund', 'scopeKey', 'itemKey'];
// Added after the first stored rows. A row written before them reads them as unknown.
const laterFields = new Set(['scopeKey', 'itemKey']);
const optionalHash = value => value === null || (typeof value === 'string' && hashShape.test(value));

function digest(type, ...parts) {
  return createHash('sha256').update(JSON.stringify([type, ...parts])).digest('hex');
}

function validDate(value) {
  if (typeof value !== 'string' || !/^[1-9]\d{3}-\d\d-\d\d$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function identifier(value) {
  return typeof value === 'string' && value.length <= 4096 && value.trim().length > 0;
}

function validMetadata(e) {
  return isTrustedSender(e.senderDomain) && isKnownService(e.service) && kinds.has(e.kind) &&
    validDate(e.occurredOn) && (e.nextBillingDate === null || validDate(e.nextBillingDate)) &&
    (e.currency === null || currencies.has(e.currency)) && (e.cycle === null || cycles.has(e.cycle)) &&
    (e.amountMinor === null || (Number.isSafeInteger(e.amountMinor) && e.amountMinor >= 0 && currencies.has(e.currency))) &&
    (e.cardLast4 === null || (typeof e.cardLast4 === 'string' && /^[0-9]{4}$/.test(e.cardLast4))) &&
    typeof e.partialRefund === 'boolean' && (!e.partialRefund || e.kind === 'refund');
}

function normalizeParsedEvent(input) {
  if (!input || !identifier(input.mailId) ||
      (input.accountKey != null && !identifier(input.accountKey)) ||
      (input.scope != null && !identifier(input.scope)) ||
      (input.item != null && (!identifier(input.item) || input.item.length > 120)) ||
      (input.mailboxKey != null && !identifier(input.mailboxKey))) return null;
  const event = Object.fromEntries(fields.map(k => [k, laterFields.has(k) ? null : input[k] ?? null]));
  event.partialRefund = input.partialRefund ?? false;
  if (!validMetadata(event)) return null;
  event.accountKey = input.accountKey == null ? null : digest('account', input.accountKey);
  // Same digest as an unlabelled account in this scope, so equality means "no account label".
  event.scopeKey = input.scope == null ? null : digest('account', input.scope);
  event.itemKey = input.item == null ? null : digest('item', event.service, input.item.trim().toLowerCase());
  event.mailId = digest('mail', input.mailboxKey ?? input.accountKey ?? null, input.mailId);
  // The parser can display a labeled provider invoice ID in memory. Persist only its digest.
  if (event.invoiceId !== null) {
    if (!identifier(event.invoiceId)) return null;
    const raw = event.invoiceId;
    const marketplaceId = /^GPA\.\d{4}-\d{4}-\d{4}-\d{5}(?:\.\.\d{1,3})?$/i.test(raw);
    const simple = /^[a-z0-9][a-z0-9_.-]{0,95}$/i.test(raw);
    const sensitive = /(?:sk[-_]|token|secret|bearer|eyJ|(?:\d[ .-]*){13,19})/i.test(raw);
    if (!marketplaceId && (!simple || sensitive)) event.invoiceId = 'invh:' + digest('invoice', raw);
  }
  return event;
}

// Used on both sides of the database boundary. Extra keys never reach SQLite.
function storedEvent(input, fromDisk = false) {
  function invalid() { throw new TypeError('Invalid normalized billing event'); }
  if (!input) invalid();
  const e = {};
  for (const field of fields) {
    if (laterFields.has(field)) e[field] = input[field] ?? null;
    else if (Object.hasOwn(input, field)) e[field] = input[field];
    else invalid();
  }
  // Legacy and connector rows carry no manual marker. Arbitrary source text
  // (including values embedded in an imported file) cannot be persisted.
  if (Object.hasOwn(input, 'source')) {
    if (input.source !== 'manual') invalid();
    e.source = 'manual';
  }
  if (!validMetadata(e) || typeof e.mailId !== 'string' || !hashShape.test(e.mailId) ||
      !optionalHash(e.accountKey) || !optionalHash(e.scopeKey) || !optionalHash(e.itemKey)) invalid();
  if (e.invoiceId !== null && !(typeof e.invoiceId === 'string' && invoiceHashShape.test(e.invoiceId))) {
    if (fromDisk || !identifier(e.invoiceId)) invalid();
    e.invoiceId = 'invh:' + digest('invoice', e.invoiceId);
  }
  return e;
}

module.exports = {normalizeParsedEvent, storedEvent, validDate};
