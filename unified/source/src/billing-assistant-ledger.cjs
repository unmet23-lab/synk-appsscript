'use strict';

const { createHash } = require('node:crypto');
const { isMarketplace } = require('./billing-assistant-catalog.cjs');

const currencies = ['KRW', 'USD', 'EUR', 'JPY'];
const periods = { monthly: 12, quarterly: 4, yearly: 1 };
const highDefaults = { KRW: 100000, USD: 10000, EUR: 10000, JPY: 10000 };
const increaseDefaults = { KRW: 5000, USD: 500, EUR: 500, JPY: 500 };
// With only a calendar day available, a settled receipt supersedes a failed attempt,
// and a confirmed termination wins over other evidence on the same day.
const kindOrder = ['trial_end', 'payment_failed', 'renewal', 'receipt', 'price_increase', 'refund', 'cancellation'];
const dayMs = 86400000;
const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0;
const live = status => status === 'active' || status === 'past_due' || status === 'trial';

function isDay(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function daysBetween(earlier, later) {
  return (Date.parse(later) - Date.parse(earlier)) / dayMs;
}

// Advance only a single confirmed billing period, clamping Jan 31 and leap days.
function projectedDue(day, cycle) {
  if (!Object.hasOwn(periods, cycle)) return null;
  const date = new Date(day + 'T00:00:00Z');
  const originalDay = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + 12 / periods[cycle] + 1, 0);
  date.setUTCDate(Math.min(originalDay, date.getUTCDate()));
  return date.getUTCFullYear() > 9999 ? null : date.toISOString().slice(0, 10);
}

function thresholds(defaults, overrides) {
  const result = { ...defaults };
  if (overrides === undefined) return result;
  if (!overrides || typeof overrides !== 'object' || Array.isArray(overrides)) {
    throw new TypeError('Thresholds must be currency amounts in minor units');
  }
  for (const [currency, amount] of Object.entries(overrides)) {
    if (!currencies.includes(currency) || !Number.isSafeInteger(amount) || amount < 1) {
      throw new RangeError('Invalid currency threshold');
    }
    result[currency] = amount;
  }
  return result;
}

function settings({ asOf, highRenewalMinor, absoluteIncreaseMinor, percentIncrease = 5 }) {
  if (!isDay(asOf)) throw new TypeError('asOf must be a valid YYYY-MM-DD');
  const bps = Math.round(percentIncrease * 100);
  if (typeof percentIncrease !== 'number' || !Number.isSafeInteger(bps) || bps < 0 || bps / 100 !== percentIncrease) {
    throw new RangeError('percentIncrease must be nonnegative with at most two decimal places');
  }
  return {
    asOf, bps: BigInt(bps),
    high: thresholds(highDefaults, highRenewalMinor),
    increase: thresholds(increaseDefaults, absoluteIncreaseMinor),
  };
}

function eventSignature(e) {
  return JSON.stringify([e.service, e.kind, e.occurredOn, e.nextBillingDate, e.amountMinor, e.currency,
    e.cycle, e.cardLast4, e.invoiceId, e.partialRefund, e.scopeKey, e.itemKey]);
}

function compareEvents(a, b) {
  return compare(a.occurredOn, b.occurredOn) || kindOrder.indexOf(a.kind) - kindOrder.indexOf(b.kind)
    || compare(a.mailId, b.mailId);
}

function orderedEvents(events, asOf) {
  if (!Array.isArray(events)) throw new TypeError('events must be an array');
  const sorted = [];
  const seen = new Map();
  for (const e of events) {
    if (!e || !isDay(e.occurredOn) || !kindOrder.includes(e.kind) || typeof e.mailId !== 'string' || !e.mailId ||
        typeof e.service !== 'string' || !e.service || (e.accountKey != null && typeof e.accountKey !== 'string') ||
        (e.scopeKey != null && typeof e.scopeKey !== 'string') || (e.itemKey != null && typeof e.itemKey !== 'string') ||
        (e.nextBillingDate != null && !isDay(e.nextBillingDate)) ||
        (e.currency != null && !currencies.includes(e.currency)) ||
        (e.amountMinor != null && (!Number.isSafeInteger(e.amountMinor) || e.amountMinor < 0 || !e.currency)) ||
        (e.cycle != null && e.cycle !== 'once' && !Object.hasOwn(periods, e.cycle)) ||
        (e.cardLast4 != null && !/^\d{4}$/.test(e.cardLast4))) {
      throw new TypeError('Invalid normalized billing event');
    }
    if (e.occurredOn > asOf) continue;
    const account = e.accountKey ?? null;
    let mailbox = seen.get(account);
    if (!mailbox) {
      mailbox = new Map();
      seen.set(account, mailbox);
    }
    const previous = mailbox.get(e.mailId);
    if (previous) {
      if (eventSignature(previous) !== eventSignature(e)) throw new Error('Conflicting copies of a billing message');
      continue;
    }
    mailbox.set(e.mailId, e);
    sorted.push(e);
  }
  return sorted.sort(compareEvents);
}

// Unlabelled store plans at different prices keep separate rows. Each row's first
// receipt tells their alerts apart, since they share service, account and item.
const rowSlots = new WeakMap();

function alert(type, row, date, identity, fields = {}) {
  // Two products in one store account raise separate candidates on the same day.
  const slot = rowSlots.get(row);
  const parts = [type, row.service, row.accountKey, identity, ...(row.itemKey ? [row.itemKey] : []), ...(slot ? [slot] : [])];
  const id = createHash('sha256').update(JSON.stringify(parts)).digest('hex');
  return { id, type, service: row.service, accountKey: row.accountKey, ...(row.itemKey ? { itemKey: row.itemKey } : {}),
    date, ...fields };
}

function rowFor(service, accountKey, itemKey = null) {
  return {
    service, accountKey, itemKey, status: null, cycle: null, amountMinor: null, currency: null, cardLast4: null,
    nextBillingDate: null, nextBillingDateSource: null, nextAmountMinor: null, nextCurrency: null,
    lastEventOn: null,
  };
}

function reset(group) {
  Object.assign(group.row, rowFor(group.service, group.accountKey, group.itemKey));
}

// The plan's price as paid now or as quoted for its next charge.
function samePrice(row, e) {
  return e.amountMinor != null && e.currency != null &&
    ((row.amountMinor === e.amountMinor && row.currency === e.currency) ||
     (row.nextAmountMinor === e.amountMinor && row.nextCurrency === e.currency));
}

// A receipt that states its next charge date shows its own billing period.
function cycleFromDue(e) {
  if (!e.nextBillingDate) return null;
  return Object.keys(periods).find(cycle => {
    const due = projectedDue(e.occurredOn, cycle);
    return due && Math.abs(daysBetween(due, e.nextBillingDate)) <= 3;
  }) ?? null;
}

// Receipts from one store account without a product line may be different products.
// Their amounts are not one price history.
const comparable = group => !(isMarketplace(group.service) && !group.itemKey);

function retriesFailedCharge(group, receipt) {
  const failed = group.failedAttempt;
  if (group.row.status !== 'past_due' || !failed || receipt.cycle === 'once' || !(receipt.amountMinor > 0)) return false;
  if (failed.invoiceId && receipt.invoiceId) return failed.invoiceId === receipt.invoiceId;
  // Without a shared invoice, a matching price from a later month could be a separate purchase.
  return daysBetween(failed.occurredOn, receipt.occurredOn) <= 3 &&
    Object.hasOwn(periods, group.row.cycle ?? failed.cycle) &&
    (!isMarketplace(group.service) || (receipt.itemKey && receipt.itemKey === group.itemKey)) &&
    (failed.amountMinor == null ? samePrice(group.row, receipt) :
      failed.amountMinor === receipt.amountMinor && failed.currency === receipt.currency);
}

// Besides a retry, a past-due plan resumes with any later bill at its recorded price, such
// as a payment after a card change or the next period's charge, unless the declined attempt
// stated another price. A plan known only from its failure has no price to match.
function resumesAtPlanPrice(group, receipt) {
  const failed = group.failedAttempt;
  return samePrice(group.row, receipt) && (failed?.amountMinor == null ||
    (failed.amountMinor === receipt.amountMinor && failed.currency === receipt.currency));
}

function nearRenewal(due, paidOn) {
  const days = daysBetween(due, paidOn);
  return days >= -1 && days <= 3;
}

function notice(row, e) {
  return alert('price_increase', row, e.occurredOn, e.mailId, {
    source: e.kind, mailId: e.mailId, priorMailId: null, priorAmountMinor: null,
    amountMinor: e.amountMinor, currency: e.currency, deltaMinor: null,
  });
}

function clearUpcoming(row) {
  row.nextBillingDate = row.nextBillingDateSource = row.nextAmountMinor = row.nextCurrency = null;
}

function quote(row, e, due, source) {
  if (!due || due < e.occurredOn) {
    clearUpcoming(row);
    return;
  }
  row.nextBillingDate = due;
  row.nextBillingDateSource = source;
  row.nextAmountMinor = e.amountMinor ?? row.amountMinor;
  row.nextCurrency = e.amountMinor != null ? e.currency : row.currency;
}

function priceAlert(row, e, previous, cycle, options) {
  if (!previous || previous.currency !== e.currency || previous.cycle !== cycle || e.amountMinor == null) return null;
  const delta = e.amountMinor - previous.amountMinor;
  if (delta <= 0) return null;
  const percentReached = previous.amountMinor > 0 &&
    BigInt(delta) * 10000n >= BigInt(previous.amountMinor) * options.bps;
  if (!percentReached && delta < options.increase[e.currency]) return null;
  return alert('price_increase', row, e.occurredOn, e.mailId, {
    source: e.kind, mailId: e.mailId, priorMailId: previous.mailId, priorAmountMinor: previous.amountMinor,
    amountMinor: e.amountMinor, currency: e.currency, deltaMinor: delta,
  });
}

// A zero-amount period receipt starts a free trial. It sets no price, so the first
// paid charge after it is not a price increase. During a paid plan it changes nothing.
function startTrial(group, e, cycle, continuing) {
  const { row } = group;
  if (continuing && row.status !== 'trial') return;
  if (!continuing) reset(group);
  row.status = 'trial';
  row.cycle = cycle ?? row.cycle;
  row.lastEventOn = e.occurredOn;
  row.cardLast4 = e.cardLast4 ?? row.cardLast4;
  group.lastCharge = null;
  if (e.nextBillingDate) {
    quote(row, { ...e, amountMinor: null }, e.nextBillingDate, 'mail');
    group.forecastInvoiceId = null;
  }
}

function settle(group, e, alerts, options) {
  const { row, invoices, recentCharges } = group;
  if (e.invoiceId && invoices.has(e.invoiceId)) return; // A resend is one charge, even after cancellation.
  if (e.invoiceId) invoices.set(e.invoiceId, e);
  const continuing = live(row.status);
  const retry = retriesFailedCharge(group, e);
  const samePlan = row.status === 'past_due' ? retry || resumesAtPlanPrice(group, e) : continuing &&
    (samePrice(row, e) || (comparable(group) && (row.status === 'trial' || row.cycle == null)));
  const inheritedCycle = row.cycle ?? (retry ? group.failedAttempt.cycle : null);
  const cycle = e.cycle ?? cycleFromDue(e) ?? (samePlan ? inheritedCycle : null);

  // Two separate invoices are evidence of two charges. Two mail IDs alone are not.
  if (e.invoiceId && e.amountMinor > 0) {
    const key = JSON.stringify([cycle, e.currency, e.amountMinor, e.cardLast4]);
    const prior = recentCharges.get(key);
    const windowDays = Object.hasOwn(periods, cycle) ? 1 : 0;
    // One-off orders can legitimately repeat. Require the same masked card for those.
    if (prior && (windowDays || e.cardLast4) && daysBetween(prior.occurredOn, e.occurredOn) <= windowDays) {
      alerts.push(alert('double_charge', row, e.occurredOn, [prior.mailId, e.mailId], {
        mailIds: [prior.mailId, e.mailId], invoiceIds: [prior.invoiceId, e.invoiceId],
        currency: e.currency, amountMinor: e.amountMinor,
      }));
    }
    recentCharges.set(key, e);
  }
  if (cycle === 'once' || (!cycle && !e.nextBillingDate && !samePlan)) return;
  if (e.amountMinor === 0) return startTrial(group, e, cycle, continuing);
  group.failedAttempt = null;
  group.paidThroughAfterRefund = null;
  if (!continuing) reset(group);
  const previous = group.lastCharge;
  const increase = comparable(group) ? priceAlert(row, e, previous, cycle, options) : null;
  if (increase) alerts.push(increase);
  row.status = 'active';
  row.lastEventOn = e.occurredOn;
  row.cardLast4 = e.cardLast4 ?? row.cardLast4;
  // No quote or amount from an incompatible plan may be carried across a cycle change.
  const changedPlan = (row.cycle != null && cycle !== row.cycle) ||
    (row.currency && e.currency && row.currency !== e.currency);
  if (changedPlan) {
    clearUpcoming(row);
    row.amountMinor = row.currency = null;
  }
  row.cycle = cycle;
  if (e.amountMinor != null) {
    row.amountMinor = e.amountMinor;
    row.currency = e.currency;
  }
  // No numeric comparison can skip across an intervening charge with unknown price.
  group.lastCharge = e.amountMinor == null ? null : { ...e, cycle };
  const openQuote = row.nextBillingDateSource === 'mail' && row.nextBillingDate > e.occurredOn;
  // An unnamed app-store plan can renew the day before its stated due date.
  // An explicitly numbered forecast can only be consumed by its own receipt.
  const paysForecast = openQuote && (group.forecastInvoiceId
    ? group.forecastInvoiceId === e.invoiceId
    : isMarketplace(group.service) && !group.itemKey && !e.itemKey &&
      Object.hasOwn(periods, cycle) && nearRenewal(row.nextBillingDate, e.occurredOn));
  const nextAnchor = paysForecast ? row.nextBillingDate : e.occurredOn;
  const paidUntil = e.nextBillingDate ?? projectedDue(nextAnchor, cycle);
  group.charges.push({ invoiceId: e.invoiceId ?? null, amountMinor: e.amountMinor, currency: e.currency,
    until: paidUntil, refunded: false });
  if (e.nextBillingDate) quote(row, e, e.nextBillingDate, 'mail');
  else if (!openQuote || paysForecast) quote(row, e, paidUntil, 'projected');
  if (e.nextBillingDate || !openQuote || paysForecast) group.forecastInvoiceId = null;
}

function end(group, e) {
  const { row } = group;
  row.status = 'ended';
  row.lastEventOn = e.occurredOn;
  clearUpcoming(row);
  group.lastCharge = null;
  group.failedAttempt = null;
  group.recentCharges.clear();
  group.charges = [];
  group.forecastInvoiceId = null;
  group.paidThroughAfterRefund = null;
}

function expireRefundedRenewal(group, day) {
  if (group.paidThroughAfterRefund && group.paidThroughAfterRefund <= day) {
    end(group, {occurredOn:group.paidThroughAfterRefund});
  }
}

// A refund ends the plan only when it returns a whole charge and no other charge
// still pays for the current period. A refunded duplicate charge leaves the plan paid.
function refund(group, e, alerts) {
  const { row } = group;
  if (e.partialRefund || e.cycle === 'once' || !row.status) return;
  let target = null;
  if (e.invoiceId && group.invoices.has(e.invoiceId)) {
    target = group.charges.find(c => c.invoiceId === e.invoiceId);
    // The refunded order was a one-off purchase or paid for an earlier, ended plan.
    if (!target || target.refunded) return;
  } else if (e.invoiceId && e.invoiceId === group.forecastInvoiceId) {
    // A refund can arrive without a receipt for the quoted renewal. Compare
    // its quoted amount, which can differ from the price of the previous period.
    if (row.nextAmountMinor != null && e.amountMinor != null &&
        (e.currency !== row.nextCurrency || e.amountMinor < row.nextAmountMinor)) return;
    group.invoices.set(e.invoiceId, e);
    group.forecastInvoiceId = null;
    clearUpcoming(row);
    let paidThrough = null;
    for (const charge of group.charges) {
      if (!charge.refunded && charge.until > e.occurredOn && (!paidThrough || charge.until > paidThrough)) paidThrough = charge.until;
    }
    if (paidThrough) {
      group.paidThroughAfterRefund = paidThrough;
      row.lastEventOn = e.occurredOn;
    } else end(group, e);
    return;
  } else if (e.invoiceId && group.charges.length) {
    // A stated invoice cannot refund a different numbered charge. Some older
    // receipts omit the number; match one only when its currency and amount agree.
    const candidates = group.charges.filter(c => !c.refunded && !c.invoiceId &&
      e.amountMinor != null && c.amountMinor === e.amountMinor && c.currency === e.currency);
    if (candidates.length !== 1) {
      // Equal monthly amounts alone cannot tell a late refund from a refund of the current period.
      if (candidates.length > 1) {
        group.unresolvedRefunds ??= new Set();
        if (!group.unresolvedRefunds.has(e.invoiceId)) {
          group.unresolvedRefunds.add(e.invoiceId);
          alerts.push(alert('refund_review', row, e.occurredOn, e.invoiceId, {
            mailId:e.mailId, amountMinor:e.amountMinor, currency:e.currency
          }));
        }
      }
      return;
    }
    target = candidates[0];
    target.invoiceId = e.invoiceId;
    group.invoices.set(e.invoiceId, e);
  } else {
    if (e.invoiceId) return;
    target = group.charges.findLast(c => !c.refunded) ?? null;
  }
  // Less than the original charge in the same currency is a partial refund, as after a downgrade.
  const paid = target ?? (row.amountMinor != null ? { amountMinor: row.amountMinor, currency: row.currency } : null);
  if (paid?.amountMinor != null && e.amountMinor != null && e.currency === paid.currency &&
      e.amountMinor < paid.amountMinor) return;
  if (target) {
    target.refunded = true;
    for (const [key, charge] of group.recentCharges) {
      if (target.invoiceId && charge.invoiceId === target.invoiceId) group.recentCharges.delete(key);
    }
    if (group.charges.some(c => !c.refunded && c.until && c.until > e.occurredOn)) return;
  }
  end(group, e);
}

function update(group, e, alerts, options) {
  const { row } = group;
  if (e.kind === 'receipt') return settle(group, e, alerts, options);
  if (e.kind === 'refund') return refund(group, e, alerts);
  if (e.kind === 'cancellation') return end(group, e);
  if (e.kind === 'payment_failed' && e.invoiceId && group.invoices.has(e.invoiceId)) return;
  if (e.kind === 'renewal' && e.invoiceId && group.invoices.get(e.invoiceId)?.kind === 'refund') return;
  if (e.cycle === 'once' || (row.status === 'ended' && e.kind !== 'trial_end')) return;
  if (e.kind === 'trial_end' && group.lastCharge) return;
  if (e.kind === 'trial_end' && row.status === 'ended') reset(group);
  row.lastEventOn = e.occurredOn;
  if (e.kind === 'payment_failed') {
    // A declined attempt does not establish the price or a new charge.
    if (row.status === 'trial') row.amountMinor = row.currency = null;
    row.status = 'past_due';
    group.failedAttempt = e;
    clearUpcoming(row);
    return;
  }
  if (e.kind === 'price_increase') {
    const increase = comparable(group) ? priceAlert(row, e, group.lastCharge, e.cycle ?? row.cycle, options) : null;
    if (increase) alerts.push(increase);
    else if (!group.lastCharge || e.amountMinor == null || !comparable(group)) alerts.push(notice(row, e));
  }
  row.status ??= e.kind === 'trial_end' ? 'trial' : 'active';
  row.cardLast4 = e.cardLast4 ?? row.cardLast4;
  // Current fixed cost remains at the paid rate. Upcoming amounts belong to the forecast.
  if (!group.lastCharge) {
    row.cycle = e.cycle ?? row.cycle;
    if (e.amountMinor != null && e.kind !== 'price_increase') {
      row.currency = e.currency;
      row.amountMinor = e.amountMinor;
    }
  }
  const due = e.nextBillingDate ?? row.nextBillingDate;
  if (due) {
    const event = e.amountMinor == null && row.nextAmountMinor != null
      ? { ...e, amountMinor: row.nextAmountMinor, currency: row.nextCurrency } : e;
    quote(row, event, due, e.nextBillingDate ? 'mail' : row.nextBillingDateSource);
    if (e.nextBillingDate) group.forecastInvoiceId = e.invoiceId ?? null;
    if (e.kind === 'renewal' && e.nextBillingDate && row.nextBillingDate) group.paidThroughAfterRefund = null;
  }
}

function upcoming(row, options, alerts) {
  if (row.status === 'ended' || row.status === 'past_due' || !row.nextBillingDate) return;
  const daysUntil = daysBetween(options.asOf, row.nextBillingDate);
  const fields = { daysUntil, dueDate: row.nextBillingDate, dateSource: row.nextBillingDateSource };
  if (row.status === 'trial' && [7, 3, 1].includes(daysUntil)) {
    alerts.push(alert('trial_ending', row, row.nextBillingDate, [row.nextBillingDate, daysUntil], fields));
  }
  if (daysUntil >= 0 && daysUntil <= 7 && row.nextCurrency && row.nextAmountMinor >= options.high[row.nextCurrency]) {
    alerts.push(alert('high_renewal', row, row.nextBillingDate, row.nextBillingDate, {
      ...fields, amountMinor: row.nextAmountMinor, currency: row.nextCurrency,
    }));
  }
}

function exactNumber(amount) {
  if (amount > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError('Aggregate exceeds safe integer range');
  return Number(amount);
}

function rates(annual) {
  return { monthlyMinor: exactNumber((annual + 6n) / 12n), yearlyMinor: exactNumber(annual) };
}

function totalsByCurrency(annualByCurrency) {
  const totals = [];
  for (const currency of currencies) {
    const serviceAmounts = annualByCurrency.get(currency);
    if (!serviceAmounts) continue;
    let total = 0n;
    const byService = [...serviceAmounts].sort(([a], [b]) => compare(a, b)).map(([service, annual]) => {
      total += annual;
      return { service, ...rates(annual) };
    });
    totals.push({ currency, ...rates(total), byService });
  }
  return totals;
}

/**
 * Replay normalized events through the supplied ISO calendar date. No wall clock or exchange rate.
 * Amounts/thresholds are integer minor units. Monthly amounts round half up after summing annual rates.
 * Alerts are candidates. Stable IDs let the UI acknowledge a candidate across repeated snapshots.
 */
function buildBillingLedger(events, options = {}) {
  const config = settings(options);
  return replay(orderedEvents(events, config.asOf), config);
}

// readEvents validates every persisted row (including future rows) and verifies
// its ID against the unique SQLite primary key. Only cutoff and ordering remain.
function readBillingLedger(store, options) {
  const config = settings(options);
  const events = store.readEvents().filter(e => e.occurredOn <= config.asOf);
  return replay(events.sort(compareEvents), config);
}

// Accounts, invoice matching and duplicate alerts all belong to one service.
// The store supplies validated events in primary-key order and reuses an event
// identity only after checking its ID and content. A changed history (including
// a deletion) must be replayed from its beginning, even for a backdated receipt.
function readBillingSnapshot(store, options, previous) {
  const config = settings(options);
  const {events, cacheable} = store.readLedgerEvents();
  if (!cacheable) {
    return {result:replay(events.filter(e => e.occurredOn <= config.asOf).sort(compareEvents), config)};
  }
  const histories = new Map();
  for (const event of events) {
    if (event.occurredOn > config.asOf) continue;
    if (!histories.has(event.service)) histories.set(event.service, []);
    histories.get(event.service).push(event);
  }
  const services = new Map();
  const subscriptions = [], alerts = [], annual = new Map();
  for (const service of [...histories.keys()].sort(compare)) {
    const history = histories.get(service);
    let entry = previous?.get(service);
    if (!entry || entry.history.length !== history.length || !history.every((event, i) => event === entry.history[i])) {
      entry = {history, result:replay([...history].sort(compareEvents), config)};
    }
    services.set(service, entry);
    for (const row of entry.result.subscriptions) subscriptions.push(row);
    for (const alert of entry.result.alerts) alerts.push(alert);
    for (const total of entry.result.totals) {
      if (!annual.has(total.currency)) annual.set(total.currency, new Map());
      annual.get(total.currency).set(service, BigInt(total.yearlyMinor));
    }
  }
  alerts.sort(compareAlerts);
  return {services, result:{subscriptions, totals:totalsByCurrency(annual), alerts}};
}

function compareAlerts(a, b) {
  return compare(a.date, b.date) || compare(a.service, b.service) || compare(a.id, b.id);
}

function replay(events, config) {
  const groups = new Map();
  const accountsByService = new Map();
  const labelledOwners = new Map();
  const ambiguous = Symbol('multiple accounts');
  const alerts = [];
  const keyOf = (service, accountKey, itemKey, slot = null) =>
    JSON.stringify([service, accountKey, itemKey, ...(slot ? [slot] : [])]);

  function groupAt(e, accountKey, itemKey, slot = null) {
    const key = keyOf(e.service, accountKey, itemKey, slot);
    if (!groups.has(key)) {
      // Events without scopeKey predate account labels and are never reassigned.
      const scopeKey = e.scopeKey === undefined ? undefined : e.scopeKey ?? null;
      const group = {
        service: e.service, accountKey, itemKey, scopeKey, labeled: scopeKey !== undefined && accountKey !== scopeKey,
        row: rowFor(e.service, accountKey, itemKey), invoices: new Map(), recentCharges: new Map(), charges: [],
        lastCharge: null, failedAttempt: null, forecastInvoiceId: null,
      };
      groups.set(key, group);
      if (slot) rowSlots.set(group.row, slot);
      if (!accountsByService.has(e.service)) accountsByService.set(e.service, new Map());
      const accounts = accountsByService.get(e.service);
      if (!accounts.has(accountKey)) accounts.set(accountKey, []);
      accounts.get(accountKey).push(group);
    }
    return groups.get(key);
  }

  // A plan with any status, including an ended plan, remains evidence of account
  // ownership. Record the first such event for notices with and without a product.
  function indexLabel(group) {
    const items = group.itemKey ? [null, group.itemKey] : [null];
    for (const item of items) {
      const key = keyOf(group.service, group.scopeKey, item);
      if (!labelledOwners.has(key)) labelledOwners.set(key, group.accountKey);
      else if (labelledOwners.get(key) !== group.accountKey) labelledOwners.set(key, ambiguous);
    }
  }

  // Returns the plan a message belongs to, or no group when it could mean several plans.
  function resolve(e) {
    const accounts = accountsByService.get(e.service);
    let accountKey = e.accountKey ?? null;
    const scopeKey = e.scopeKey === undefined ? undefined : e.scopeKey ?? null;
    // Reminders and cancellations often omit the account label their receipts carried.
    // With exactly one labelled account in this mailbox they belong to it.
    if (e.kind !== 'receipt' && scopeKey !== undefined && accountKey === scopeKey &&
        !accounts?.get(accountKey)?.some(g => g.row.status && (!e.itemKey || g.itemKey === e.itemKey))) {
      const owner = labelledOwners.get(keyOf(e.service, scopeKey, e.itemKey || null));
      if (owner !== undefined && owner !== ambiguous) accountKey = owner;
    }
    if (!isMarketplace(e.service)) return { group: groupAt(e, accountKey, e.itemKey ?? null), accountKey };

    const siblings = accounts?.get(accountKey) ?? [];
    const named = e.itemKey && groups.get(keyOf(e.service, accountKey, e.itemKey));
    // A paid plan is still eligible on its last day after a refunded renewal.
    const isCurrent = g => live(g.row.status) &&
      (!g.paidThroughAfterRefund || g.paidThroughAfterRefund >= e.occurredOn);
    if (e.invoiceId) {
      let retryOwner = null;
      let retryCount = 0;
      for (const group of siblings) {
        if (group.invoices.has(e.invoiceId)) return {group, accountKey};
        if (e.kind === 'receipt' && group.failedAttempt?.invoiceId === e.invoiceId &&
            isCurrent(group) && retriesFailedCharge(group, e)) {
          retryOwner = group;
          retryCount++;
        }
      }
      // A settled invoice takes priority. An outstanding invoice must have exactly one owner.
      if (retryCount) {
        if (retryCount !== 1 || (named && named !== retryOwner) ||
            (e.itemKey && retryOwner.itemKey && retryOwner.itemKey !== e.itemKey)) return {group:null, accountKey};
        if (e.itemKey && !retryOwner.itemKey) {
          // The settled invoice supplies a product for the first time. Move the same
          // history to its named key so later bills for the product cannot create a second row.
          groups.delete(keyOf(e.service, accountKey, null, rowSlots.get(retryOwner.row)));
          rowSlots.delete(retryOwner.row);
          retryOwner.itemKey = retryOwner.row.itemKey = e.itemKey;
          groups.set(keyOf(e.service, accountKey, e.itemKey), retryOwner);
          if (retryOwner.labeled) indexLabel(retryOwner);
        }
        return {group:retryOwner, accountKey};
      }
    }
    if (e.kind === 'refund' && e.invoiceId) {
      const quotes = siblings.filter(g => isCurrent(g) && g.forecastInvoiceId === e.invoiceId);
      if (quotes.length) {
        const [quote] = quotes;
        const matchesItem = (!named || named === quote) &&
          (!e.itemKey || !quote.itemKey || e.itemKey === quote.itemKey);
        return { group: quotes.length === 1 && matchesItem ? quote : null, accountKey };
      }
    }

    if (e.itemKey && (named || ['receipt', 'renewal', 'trial_end'].includes(e.kind))) {
      return { group: named || groupAt(e, accountKey, e.itemKey), accountKey };
    }
    // Without a known product line, attach the message only to the one plan it can mean.
    // A message naming a product we have not seen may still mean a plan whose receipts
    // named none, but never another named product in the same account.
    const current = siblings.filter(g => isCurrent(g) && (!e.itemKey || !g.itemKey));
    if (e.kind === 'receipt') {
      const matches = current.filter(g => samePrice(g.row, e));
      if (matches.length === 1) return { group: matches[0], accountKey };
      const opensPlan = e.cycle !== 'once' && (e.cycle != null || e.nextBillingDate != null);
      // A paid periodic receipt on the due date of exactly one unlabelled plan renews that
      // plan at a new price, as after an iCloud+ plan change. A plan already paid in this
      // window is due a whole cycle later, so another app's receipt a day apart never matches.
      const cycle = e.cycle ?? cycleFromDue(e);
      const due = !matches.length && opensPlan && cycle && e.amountMinor > 0
        ? current.filter(g => !g.itemKey && g.row.currency === e.currency && (!g.row.cycle || g.row.cycle === cycle) &&
          g.row.nextBillingDate && nearRenewal(g.row.nextBillingDate, e.occurredOn))
        : [];
      if (due.length === 1) return { group: due[0], accountKey };
      // Any other periodic receipt at another price is another app's plan and gets its own
      // row instead of overwriting the live one. A one-off purchase only records its charge.
      const base = groups.get(keyOf(e.service, accountKey, null));
      const slot = base && isCurrent(base) && !matches.includes(base) && opensPlan ? e.mailId : null;
      return { group: groupAt(e, accountKey, null, slot), accountKey };
    }
    const candidates = e.kind === 'trial_end' ? current.filter(g => g.row.status === 'trial') : current;
    if (candidates.length === 1) return { group: candidates[0], accountKey };
    if (!candidates.length) return { group: groupAt(e, accountKey, e.itemKey ?? null), accountKey };
    return { group: null, accountKey };
  }

  for (const e of events) {
    const { group, accountKey } = resolve(e);
    if (group) {
      // A normal receipt on the renewal day may omit its cycle. Let it use
      // the paid plan's price before expiring that plan at the end of the day.
      if (group.paidThroughAfterRefund < e.occurredOn) expireRefundedRenewal(group, e.occurredOn);
      const needsLabel = group.labeled && !group.row.status;
      update(group, e, alerts, config);
      if (needsLabel && group.row.status) indexLabel(group);
    }
    // A price notice that could mean several store plans still informs, without a comparison.
    else if (e.kind === 'price_increase') alerts.push(notice(rowFor(e.service, accountKey), e));
  }

  const subscriptions = [];
  const activeAccounts = new Map();
  const annualByCurrency = new Map();
  for (const group of groups.values()) {
    expireRefundedRenewal(group, config.asOf);
    const {row} = group;
    if (!row.status) continue;
    if (row.status === 'trial' && row.nextBillingDate && row.nextBillingDate < config.asOf) row.status = 'trial_expired';
    row.monthlyMinor = row.yearlyMinor = null;
    if (['active', 'past_due'].includes(row.status) && row.amountMinor != null && Object.hasOwn(periods, row.cycle)) {
      const annual = BigInt(row.amountMinor) * BigInt(periods[row.cycle]);
      Object.assign(row, rates(annual));
      if (!annualByCurrency.has(row.currency)) annualByCurrency.set(row.currency, new Map());
      const byService = annualByCurrency.get(row.currency);
      byService.set(row.service, (byService.get(row.service) ?? 0n) + annual);
    }
    if (row.accountKey && (row.status === 'active' || row.status === 'trial' ||
        (row.status === 'past_due' && row.amountMinor != null))) {
      // Several products in one store account are still one account.
      if (!activeAccounts.has(row.service)) activeAccounts.set(row.service, new Set());
      activeAccounts.get(row.service).add(row.accountKey);
    }
    subscriptions.push(row);
    upcoming(row, config, alerts);
  }
  for (const [service, keys] of activeAccounts) {
    if (keys.size < 2) continue;
    const accountKeys = [...keys].sort();
    alerts.push(alert('duplicate_accounts', { service, accountKey: null }, config.asOf, accountKeys, { accountKeys }));
  }
  subscriptions.sort((a, b) => compare(a.service, b.service) || compare(a.accountKey ?? '', b.accountKey ?? '') ||
    compare(a.itemKey ?? '', b.itemKey ?? ''));
  alerts.sort(compareAlerts);
  return { subscriptions, totals: totalsByCurrency(annualByCurrency), alerts };
}

module.exports = { buildBillingLedger, readBillingLedger, readBillingSnapshot };
