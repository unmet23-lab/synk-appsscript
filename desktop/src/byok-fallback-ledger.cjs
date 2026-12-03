'use strict';

const {createHash} = require('node:crypto');

class BudgetError extends Error {}
const invalid = () => { throw new BudgetError('invalid_budget_input'); };
const corrupt = () => { throw new BudgetError('invalid_budget_state'); };
const natural = value => Number.isSafeInteger(value) && value >= 0;
const M = 1_000_000n;

function safeId(value) {
  if (typeof value !== 'string' || !value.trim() || value.length > 256 || /[\x00-\x1f\x7f]/u.test(value)) invalid();
  return value;
}

function requestKey(id) {
  // No caller-controlled field name or raw request identifier in the journal.
  return createHash('sha256').update(safeId(id)).digest('hex');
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
  if (!entry || !validDay(entry.day)
      || !natural(entry.reservedMicros) || entry.reservedMicros === 0) corrupt();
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
      return await store.transact(memberId, saved => {
        const state = saved === null ? initialState(zone) : saved;
        checkState(state, zone);
        return operation(state);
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

    return update(memberId, state => {
      if (Object.hasOwn(state.entries, key)) return {state, result: {ok: false, reason: 'duplicate_request'}};
      const period = periods(formatter, now());
      const {daily, monthly} = totals(state, period);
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
      state.entries[key] = {day: period.day, status: 'reserved', reservedMicros, rates: price, maxTokens: caps};
      return {state, result: {ok: true, budgetDay: period.day, reservedMicros, warnings}};
    });
  }

  async function settle({memberId, requestId, usage} = {}, status) {
    const key = requestKey(requestId);
    const tokens = validTokens(usage) ? {inputTokens: usage.inputTokens, outputTokens: usage.outputTokens} : null;
    return update(memberId, state => {
      const entry = state.entries[key];
      if (!Object.hasOwn(state.entries, key)) return {state, result: {ok: false, reason: 'unknown_request'}};
      checkEntry(entry);
      const outcome = ({chargedMicros, estimatedAtCeiling, meterOverrun}) =>
        ({chargedMicros, estimatedAtCeiling, ...(meterOverrun === true ? {meterOverrun: true} : {})});
      if (entry.status !== 'reserved') {
        if (entry.status !== status) return {state, result: {ok: false, reason: 'already_settled'}};
        return {state, result: {ok: true, ...outcome(entry)}};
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
      state.entries[key] = {day: entry.day, status, reservedMicros: entry.reservedMicros, ...settled};
      return {state, result: {ok: true, ...settled}};
    });
  }

  async function snapshot({memberId} = {}) {
    return update(memberId, state => ({state, result: totals(state, periods(formatter, now()))}));
  }

  // Check synchronously at dispatch. A queued reservation can cross local midnight.
  function isCurrentDay(budgetDay) {
    try { return validDay(budgetDay) && periods(formatter, now()).day === budgetDay; }
    catch { return false; }
  }

  return {reserve, commit: request => settle(request, 'committed'), release: request => settle(request, 'released'),
    snapshot, isCurrentDay};
}

module.exports = {createBudgetLedger};
