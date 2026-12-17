'use strict';

const {createHash, randomUUID} = require('node:crypto');
const {threadId} = require('node:worker_threads');

class BudgetError extends Error {}
const invalid = () => { throw new BudgetError('invalid_budget_input'); };
const corrupt = () => { throw new BudgetError('invalid_budget_state'); };
const natural = value => Number.isSafeInteger(value) && value >= 0;
const M = 1_000_000n;
// All module instances within the main JS realm must agree about live sends.
const dispatches = globalThis[Symbol.for('solio.byok.activeDispatches')] ??= new Set();
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;

function dispatchInProgress(entry) {
  if (!entry.dispatchToken) return false;
  if (entry.dispatchPid === process.pid) {
    return (entry.dispatchThread ?? 0) !== threadId || dispatches.has(entry.dispatchToken);
  }
  try { process.kill(entry.dispatchPid, 0); return true; }
  catch (error) { return error.code !== 'ESRCH'; }
}

function safeId(value) {
  if (typeof value !== 'string' || !value.trim() || value.length > 256 || /[\x00-\x1f\x7f]/u.test(value)) invalid();
  return value;
}

function requestKey(id) {
  // No caller-controlled field name or raw request identifier in the journal.
  return createHash('sha256').update(safeId(id)).digest('hex');
}

function receiptFor(memberId, key) {
  const scope = createHash('sha256').update(JSON.stringify([memberId, key])).digest('hex');
  return key + '.' + scope;
}

function receiptKey(memberId, receiptId) {
  if (typeof receiptId !== 'string' || !/^[a-f0-9]{64}\.[a-f0-9]{64}$/.test(receiptId)) return null;
  const key = receiptId.slice(0, 64);
  return receiptFor(memberId, key) === receiptId ? key : null;
}

function validRates(rates) {
  return natural(rates?.inputMicrosPerMillion) && rates.inputMicrosPerMillion > 0
    && natural(rates?.outputMicrosPerMillion) && rates.outputMicrosPerMillion > 0;
}

function validTokens(tokens) {
  return natural(tokens?.inputTokens) && natural(tokens?.outputTokens);
}

function costMicros(rates, tokens) {
  // Round up once, after summing both directions. All products are exact.
  const amount = BigInt(rates.inputMicrosPerMillion) * BigInt(tokens.inputTokens)
    + BigInt(rates.outputMicrosPerMillion) * BigInt(tokens.outputTokens);
  const micros = (amount + M - 1n) / M;
  if (micros > BigInt(Number.MAX_SAFE_INTEGER)) invalid();
  return Number(micros);
}

function validDay(day) {
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  // Date.parse normalizes February 30 to March. Round-trip before assigning a bucket.
  const millis = Date.parse(day + 'T00:00:00.000Z');
  return Number.isFinite(millis) && new Date(millis).toISOString().slice(0, 10) === day;
}

function periods(formatter, timestamp) {
  if (!Number.isSafeInteger(timestamp) || !Number.isFinite(new Date(timestamp).getTime())) invalid();
  const parts = Object.fromEntries(formatter.formatToParts(timestamp).map(part => [part.type, part.value]));
  const month = parts.year.padStart(4, '0') + '-' + parts.month;
  const day = month + '-' + parts.day;
  if (!validDay(day)) invalid();
  return {month, day};
}

function initialState(timeZone) {
  return {version: 1, timeZone, entries: {}, warnedDay: null, warnedMonth: null};
}

function checkState(state, zone) {
  if (!state || state.version !== 1 || state.entries === null || typeof state.entries !== 'object'
      || Array.isArray(state.entries)) corrupt();
  if (state.timeZone !== zone) throw new BudgetError('budget_timezone_mismatch');
}

function checkEntry(entry) {
  if (!entry || !validDay(entry.day) || !natural(entry.reservedMicros)) corrupt();
  if (Object.hasOwn(entry, 'dispatchToken') || Object.hasOwn(entry, 'dispatchPid')) {
    if (entry.status !== 'reserved' || typeof entry.dispatchToken !== 'string' || !uuid.test(entry.dispatchToken) ||
        !Number.isInteger(entry.dispatchPid) || entry.dispatchPid < 1 || entry.dispatchPid > 2147483647) corrupt();
    if (entry.dispatchThread !== undefined && !natural(entry.dispatchThread)) corrupt();
  }
  if (entry.status === 'subscription') {
    if (entry.reservedMicros !== 0 || entry.chargedMicros !== 0) corrupt();
    return;
  }
  if (entry.reservedMicros === 0) corrupt();
  // Only a committed charge can carry the overrun mark that lets it exceed its hold.
  if (Object.hasOwn(entry, 'meterOverrun') && (entry.meterOverrun !== true || entry.status !== 'committed')) corrupt();
  switch (entry.status) {
    case 'reserved':
      if (!validRates(entry.rates) || !validTokens(entry.maxTokens)
          || costMicros(entry.rates, entry.maxTokens) !== entry.reservedMicros) corrupt();
      break;
    case 'committed':
      // Only a recorded meter overrun may exceed its reservation, and never charge less than it.
      if (!natural(entry.chargedMicros) || (entry.meterOverrun === true
        ? entry.chargedMicros < entry.reservedMicros
        : entry.chargedMicros > entry.reservedMicros)) corrupt();
      break;
    case 'released':
      if (entry.chargedMicros !== 0) corrupt();
      break;
    default:
      corrupt();
  }
}

function totals(state, period) {
  const daily = {spentMicros: 0, reservedMicros: 0};
  const monthly = {spentMicros: 0, reservedMicros: 0};
  for (const entry of Object.values(state.entries)) {
    checkEntry(entry);
    if (entry.status === 'released' || entry.day.slice(0, 7) !== period.month) continue;
    const pending = entry.status === 'reserved';
    const field = pending ? 'reservedMicros' : 'spentMicros';
    const amount = pending ? entry.reservedMicros : entry.chargedMicros;
    monthly[field] += amount;
    if (entry.day === period.day) daily[field] += amount;
  }
  if (!natural(monthly.reservedMicros + monthly.spentMicros)) corrupt();
  return {...period, daily, monthly};
}

function legacyJournal(state) {
  return {
    get(key) {
      if (!Object.hasOwn(state.entries, key)) return null;
      checkEntry(state.entries[key]);
      return state.entries[key];
    },
    set: (key, entry) => { state.entries[key] = entry; },
    totals: period => totals(state, period),
    pending(after, limit) {
      return Object.entries(state.entries).filter(([key, entry]) => {
        checkEntry(entry);
        return key > after && entry.status === 'reserved';
      }).sort(([a], [b]) => a < b ? -1 : 1).slice(0, limit);
    },
  };
}

// Run once, inside the same SQLite transaction that replaces the old slot.
function indexedState(saved, zone, journal) {
  if (saved?.version === 2) {
    if (saved.timeZone !== zone) throw new BudgetError('budget_timezone_mismatch');
    return saved;
  }
  if (!journal.empty()) corrupt();
  const state = saved ?? initialState(zone);
  checkState(state, zone);
  for (const [key, entry] of Object.entries(state.entries)) {
    if (!/^[0-9a-f]{64}$/.test(key)) corrupt();
    checkEntry(entry);
    journal.set(key, entry);
  }
  return {version: 2, timeZone: zone, warnedDay: state.warnedDay, warnedMonth: state.warnedMonth};
}

/**
 * store.transact(memberId, mutate) serializes all processes using this member's
 * ledger namespace. mutate(private state or null) synchronously returns
 * {state, result}. Commit the state durably before resolving with result. On
 * failure roll back and reject. Never expire unsettled reservations on restart.
 * Store one instance per member across ALL providers. Clocks return epoch ms.
 */
function createBudgetLedger({store, now = Date.now, timeZone = 'UTC'} = {}) {
  if (typeof store?.transact !== 'function' || typeof now !== 'function'
      || typeof timeZone !== 'string' || !timeZone) invalid();
  let formatter;
  try {
    formatter = new Intl.DateTimeFormat('en-US', {timeZone, calendar: 'iso8601',
      numberingSystem: 'latn', year: 'numeric', month: '2-digit', day: '2-digit'});
  } catch { invalid(); }
  const zone = formatter.resolvedOptions().timeZone;

  async function update(memberId, operation) {
    safeId(memberId);
    try {
      if (store.withJournal) {
        return await store.withJournal(memberId, (saved, journal) => {
          const state = indexedState(saved, zone, journal);
          return operation(state, journal);
        });
      }
      return await store.transact(memberId, saved => {
        const state = saved === null ? initialState(zone) : saved;
        checkState(state, zone);
        return operation(state, legacyJournal(state));
      });
    } catch (error) {
      if (error instanceof BudgetError) throw error;
      // An adapter exception can contain filesystem details or credentials.
      throw new BudgetError('budget_store_unavailable');
    }
  }

  async function reserve({memberId, requestId, limits, rates, maxTokens} = {}) {
    const key = requestKey(requestId);
    // Snapshot arguments before any asynchronous transaction wait.
    const dailyLimit = limits?.dailyMicros;
    const monthlyLimit = limits?.monthlyMicros;
    if (!natural(dailyLimit) || !natural(monthlyLimit) || !validRates(rates) || !validTokens(maxTokens)) invalid();
    const price = {inputMicrosPerMillion: rates.inputMicrosPerMillion, outputMicrosPerMillion: rates.outputMicrosPerMillion};
    const caps = {inputTokens: maxTokens.inputTokens, outputTokens: maxTokens.outputTokens};
    const reservedMicros = costMicros(price, caps);
    if (!reservedMicros) invalid();

    return update(memberId, (state, journal) => {
      if (journal.get(key) !== null) return {state, result: {ok: false, reason: 'duplicate_request'}};
      const period = periods(formatter, now());
      const {daily, monthly} = journal.totals(period);
      const dayUse = daily.spentMicros + daily.reservedMicros;
      const monthUse = monthly.spentMicros + monthly.reservedMicros;
      if (reservedMicros > dailyLimit - dayUse) return {state, result: {ok: false, reason: 'daily_budget'}};
      if (reservedMicros > monthlyLimit - monthUse) return {state, result: {ok: false, reason: 'monthly_budget'}};

      const warnings = [];
      const nearLimit = (used, limit) => BigInt(used + reservedMicros) * 5n >= BigInt(limit) * 4n;
      if (state.warnedDay !== period.day && nearLimit(dayUse, dailyLimit)) {
        state.warnedDay = period.day;
        warnings.push('day');
      }
      if (state.warnedMonth !== period.month && nearLimit(monthUse, monthlyLimit)) {
        state.warnedMonth = period.month;
        warnings.push('month');
      }
      journal.set(key, {day: period.day, status: 'reserved', reservedMicros, rates: price, maxTokens: caps});
      return {state, result: {ok: true, budgetDay: period.day, reservedMicros, warnings}};
    });
  }

  async function settle(memberId, key, usage, status, dispatchToken) {
    const tokens = validTokens(usage) ? {inputTokens: usage.inputTokens, outputTokens: usage.outputTokens} : null;
    return update(memberId, (state, journal) => {
      const entry = journal.get(key);
      if (entry === null) return {state, result: {ok: false, reason: 'unknown_request'}};
      checkEntry(entry);
      const outcome = ({chargedMicros, estimatedAtCeiling, meterOverrun}) =>
        ({chargedMicros, estimatedAtCeiling, ...(meterOverrun === true ? {meterOverrun: true} : {})});
      if (entry.status !== 'reserved') {
        if (entry.status !== status) return {state, result: {ok: false, reason: 'already_settled'}};
        return {state, result: {ok: true, ...outcome(entry)}};
      }
      if (dispatchToken !== undefined && dispatchToken !== entry.dispatchToken) {
        return {state, result: {ok: false, reason: 'invalid_dispatch_token'}};
      }
      if (dispatchToken === undefined && dispatchInProgress(entry)) {
        return {state, result: {ok: false, reason: 'dispatch_in_progress'}};
      }
      let chargedMicros = 0;
      let estimatedAtCeiling = false;
      let meterOverrun = false;
      if (status === 'committed') {
        // Missing/invalid meter reports never free reserved credit.
        estimatedAtCeiling = !tokens;
        // A report above the quoted maximum means the adapter broke its quote. The key
        // owner pays the real amount, so the caps must count all of it, never less than held.
        meterOverrun = !estimatedAtCeiling && (tokens.inputTokens > entry.maxTokens.inputTokens
          || tokens.outputTokens > entry.maxTokens.outputTokens);
        chargedMicros = estimatedAtCeiling ? entry.reservedMicros : costMicros(entry.rates, tokens);
        if (meterOverrun) chargedMicros = Math.max(chargedMicros, entry.reservedMicros);
      }
      const settled = outcome({chargedMicros, estimatedAtCeiling, meterOverrun});
      journal.set(key, {day: entry.day, status, reservedMicros: entry.reservedMicros, ...settled});
      return {state, result: {ok: true, ...settled}};
    });
  }

  async function snapshot({memberId} = {}) {
    return update(memberId, (state, journal) => ({state, result: journal.totals(periods(formatter, now()))}));
  }

  // A free subscription dispatch and a paid reservation must race on the same
  // unique identity, even if two provider accounts produced different routes.
  async function claimSubscription({memberId, requestId} = {}) {
    const key = requestKey(requestId);
    return update(memberId, (state, journal) => {
      if (journal.get(key) !== null) return {state, result: {ok: false, reason: 'duplicate_request'}};
      const {day} = periods(formatter, now());
      journal.set(key, {day, status: 'subscription', reservedMicros: 0, chargedMicros: 0});
      return {state, result: {ok: true}};
    });
  }

  // Claim sending once, atomically with respect to recovery/cancellation. A
  // previously started receipt may be reconciled after a crash, never dispatched again.
  async function beginDispatch({memberId, requestId} = {}) {
    const key = requestKey(requestId);
    const dispatchToken = randomUUID();
    dispatches.add(dispatchToken);
    try {
      const decision = await update(memberId, (state, journal) => {
        const entry = journal.get(key);
        if (!entry) return {state, result: {ok: false, reason: 'unknown_request'}};
        checkEntry(entry);
        if (entry.status !== 'reserved') return {state, result: {ok: false, reason: 'reservation_inactive'}};
        if (entry.dispatchToken) return {state, result: {ok: false, reason: 'dispatch_already_started'}};
        journal.set(key, {...entry, dispatchToken, dispatchPid: process.pid, dispatchThread: threadId});
        return {state, result: {ok: true, dispatchToken}};
      });
      if (!decision.ok) dispatches.delete(dispatchToken);
      return decision;
    } catch (error) {
      dispatches.delete(dispatchToken);
      throw error;
    }
  }

  async function listPending({memberId, after, limit = 50} = {}) {
    safeId(memberId);
    const cursor = after == null ? '' : receiptKey(memberId, after);
    if (cursor === null || !Number.isSafeInteger(limit) || limit < 1 || limit > 100) invalid();
    return update(memberId, (state, journal) => {
      if (cursor && !journal.get(cursor)) invalid();
      const result = journal.pending(cursor, limit).map(([key, entry]) => {
        checkEntry(entry);
        if (entry.status !== 'reserved') corrupt();
        return {receiptId: receiptFor(memberId, key), day: entry.day, reservedMicros: entry.reservedMicros};
      });
      return {state, result};
    });
  }

  async function reconcile({memberId, receiptId, usage, unbilled} = {}) {
    safeId(memberId);
    const key = receiptKey(memberId, receiptId);
    if (key === null) return {ok: false, reason: 'unknown_request'};
    // Conflicting evidence must not release a possible charge.
    if (unbilled === true && usage != null &&
        (!validTokens(usage) || usage.inputTokens !== 0 || usage.outputTokens !== 0)) invalid();
    return settle(memberId, key, usage, unbilled === true ? 'released' : 'committed');
  }

  async function commit({memberId, requestId, usage, dispatchToken} = {}) {
    return settle(memberId, requestKey(requestId), usage, 'committed', dispatchToken);
  }

  async function release({memberId, requestId, dispatchToken} = {}) {
    return settle(memberId, requestKey(requestId), null, 'released', dispatchToken);
  }

  // Check synchronously at dispatch. A queued reservation can cross local midnight.
  function isCurrentDay(budgetDay) {
    try { return validDay(budgetDay) && periods(formatter, now()).day === budgetDay; }
    catch { return false; }
  }

  return {reserve, commit, release, snapshot, isCurrentDay, claimSubscription, listPending, reconcile,
    beginDispatch, endDispatch: token => dispatches.delete(token)};
}

module.exports = {createBudgetLedger};
