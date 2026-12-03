'use strict';

const {classifyProviderError} = require('./byok-fallback-vault.cjs');
const {normalizeSubscriptionStatus} = require('./byok-fallback-status.cjs');

const RECOVERY_MS = 30_000;
const CIRCUIT_REASONS = new Set(['payment_required', 'invalid_key', 'insufficient_quota', 'meter_overrun']);
const PROVIDERS = new Set(['claude', 'openai', 'gemini']);
const blocked = reason => ({route: 'blocked', reason});
// paidAfter: an exhausted sample must be read after this time to authorize paid use.
const newTrack = paidAfter => ({
  active: false, windows: [], lastAt: -1, lastKind: 'unknown', healthySince: null, paidAfter
});

function isId(id) {
  return typeof id === 'string' && id.length > 0 && id.length <= 256 &&
    id === id.trim() && !/[\x00-\x1f\x7f]/.test(id) && !/(?:^|[^A-Za-z0-9])(?:sk-|AIza)/i.test(id);
}

function isScope({memberId, accountId, provider}) {
  return isId(memberId) && isId(accountId) && PROVIDERS.has(provider);
}

function billingFailure(error, provider) {
  const {status, code} = classifyProviderError(error, provider);
  if (status === 402) return 'payment_required';
  if (code === 'insufficient_quota') return code;
  if (status === 401 || code === 'invalid_key' || code === 'invalid_api_key') return 'invalid_key';
  return null;
}

// Control rows contain only timestamps, fixed reasons and routing state. One breaker
// covers every subscription account using a particular member's key for this provider.
function createRoutingState({controlStore, readSubscription, now}) {
  const slot = ({memberId, provider}) => JSON.stringify([memberId, provider]);
  const pendingTrips = new Map();
  function transact(scope, change) {
    return controlStore.transact(slot(scope), saved => {
      const state = saved === null ? {circuit: null, accounts: {}} : saved;
      if (!state || (state.circuit !== null && !CIRCUIT_REASONS.has(state.circuit)) || !state.accounts ||
          typeof state.accounts !== 'object' || Array.isArray(state.accounts)) {
        throw new Error('invalid_control_state');
      }
      return {state, result: change(state)};
    });
  }
  function saveTrip(scope, reason) {
    return transact(scope, state => {
      if (state.circuit !== null) return false;
      state.circuit = reason;
      return true;
    });
  }
  function retryPendingTrip(scope) {
    const id = slot(scope);
    if (!pendingTrips.has(id)) return;
    try {
      saveTrip(scope, pendingTrips.get(id));
      pendingTrips.delete(id);
    } catch { /* Keep the local breaker latched until durable storage recovers. */ }
  }
  function observe(scope, admit = false) {
    retryPendingTrip(scope);
    const at = now();
    if (!Number.isSafeInteger(at) || at < 0) return blocked('clock_unavailable');
    let observation;
    try { observation = readSubscription(scope); } catch { /* invalidates recovery evidence */ }
    const matches = observation?.memberId === scope.memberId && observation?.accountId === scope.accountId;
    const read = requiredWindows => normalizeSubscriptionStatus({
      provider: scope.provider, observation: matches ? observation : null, now: at,
      includeWindows: true, requiredWindows
    });

    return transact(scope, state => {
      const account = 'account/' + scope.accountId;
      const track = state.accounts[account] ??= newTrack(-1);
      // Every stored time was at most the clock of its own call. A current clock below it
      // means the clock moved back, so those times can no longer order new samples and the
      // order starts over. A clock jump never relaxes paid use: an exhausted sample must
      // still be read after every time recorded before it, such as an earlier error.
      if (at < track.lastAt) {
        track.paidAfter = Math.max(track.paidAfter ?? -1, track.lastAt);
        track.lastAt = -1;
        track.lastKind = 'unknown';
        track.healthySince = null;
      }
      const sample = read([]);
      const kind = sample.kind;
      const stamp = kind === 'healthy' || kind === 'exhausted' ? sample.observedAt : at;
      if (stamp < track.lastAt || (kind === 'exhausted' && stamp <= track.paidAfter)) {
        track.healthySince = null;
        return blocked('stale_observation');
      }
      // Conflicting evidence in the same sample time cannot authorize spending.
      if (stamp === track.lastAt && track.lastKind !== kind) {
        track.lastKind = 'unknown';
        track.healthySince = null;
        return blocked('conflicting_observation');
      }
      track.lastAt = stamp;
      track.lastKind = kind;
      if (kind === 'healthy') {
        // The subscription costs nothing, so a healthy sample always routes to it, even
        // before the old reset time (an upgrade or early reset). Paid use waits for a new
        // exhausted sample. Recovery is confirmed by two healthy samples at least 30 s
        // apart that again report every window that was exhausted; any gap is fine.
        if (track.active) {
          if (read(track.windows).kind !== 'healthy') {
            track.healthySince = null;
            return {route: 'subscription', recovery: 'confirming_recovery'};
          }
          track.healthySince ??= stamp;
          if (stamp - track.healthySince < RECOVERY_MS) return {route: 'subscription', recovery: 'confirming_recovery'};
          track.active = false;
        }
        track.windows = [];
        track.healthySince = null;
        return {route: 'subscription'};
      }
      track.healthySince = null;
      if (kind !== 'exhausted') return blocked('subscription_' + kind);
      if (state.circuit !== null || pendingTrips.has(slot(scope))) return blocked('circuit_open');
      if (admit || track.active) {
        track.active = true;
        track.windows = [...new Set([...track.windows, ...sample.exhaustedWindows])];
      }
      return {route: 'eligible'};
    });
  }
  return {
    observe,
    trip(scope, reason) {
      const id = slot(scope);
      if (pendingTrips.has(id)) return false;
      pendingTrips.set(id, reason);
      try {
        const changed = saveTrip(scope, reason);
        pendingTrips.delete(id);
        return changed;
      } catch {
        return true;
      }
    },
    acknowledge(scope) {
      const id = slot(scope);
      const changed = transact(scope, state => {
        const changed = state.circuit !== null || pendingTrips.has(id);
        state.circuit = null;
        return changed;
      });
      pendingTrips.delete(id);
      return changed;
    },
    circuit(scope) {
      retryPendingTrip(scope);
      return pendingTrips.get(slot(scope)) ?? transact(scope, state => state.circuit);
    },
    // Forgets one account's observation history, including a paid-use floor left by a clock
    // jump, and reports whether there was any. The breaker and the ledger stay as they are,
    // and paid use needs an exhausted sample read after the reset, so a sample cached
    // before an error cannot authorize it again.
    reset(scope) {
      const at = now();
      if (!Number.isSafeInteger(at) || at < 0) return false;
      return transact(scope, state => {
        const account = 'account/' + scope.accountId;
        const track = state.accounts[account];
        if (!track) return false;
        state.accounts[account] = newTrack(at);
        return track.lastAt >= 0 || track.active === true || (track.paidAfter ?? -1) > at;
      });
    }
  };
}

function readConsent(readPolicy, {memberId, provider}) {
  const policy = readPolicy(memberId);
  if (!Array.isArray(policy?.enabledProviders) || !policy.enabledProviders.includes(provider)) return null;
  const {dailyMicros, monthlyMicros} = policy.limits ?? {};
  if (![dailyMicros, monthlyMicros].every(n => Number.isSafeInteger(n) && n > 0)) return null;
  return {dailyMicros, monthlyMicros};
}

function createFallbackEngine({vault, ledger, controlStore, readSubscription, readPolicy,
  providers, now = Date.now, notify = () => {}}) {
  const routing = createRoutingState({controlStore, readSubscription, now});
  function emit({memberId, provider}, detail) {
    try { Promise.resolve(notify(memberId, {provider, ...detail})).catch(() => {}); }
    catch { /* Notification delivery cannot undo a reservation or a breaker. */ }
  }

  async function run(options) {
    let reservation;
    let dispatched = false;
    let answered = false;
    let refusal;
    let failure;
    let result;
    let request;
    let adapter;
    let maxTokens;
    let limits;
    const {memberId, accountId, provider, requestId, payload} = options ?? {};
    const scope = Object.freeze({memberId, accountId, provider});
    if (!isScope(scope) || !isId(requestId)) return blocked('invalid_request');
    const ticket = {memberId, requestId};
    try {
      const decision = routing.observe(scope);
      if (decision.route !== 'eligible') return decision;
      limits = readConsent(readPolicy, scope);
      if (!limits) return blocked('consent_or_budget_missing');
      if (!vault.hasUsableKey(memberId, provider)) return blocked('key_unavailable');
      adapter = providers[provider];
      // prepare() is local and returns the actual bounded request, including model and output cap.
      const prepared = adapter.prepare(payload);
      request = structuredClone(prepared.request);
      maxTokens = Object.freeze({...prepared.maxTokens});
      reservation = await ledger.reserve({...ticket, limits, maxTokens, rates: {...prepared.rates}});
      if (!reservation.ok) {
        const code = ['daily_budget', 'monthly_budget', 'duplicate_request'].includes(reservation.reason)
          ? reservation.reason : 'reservation_refused';
        return blocked(code);
      }
      for (const period of reservation.warnings) {
        if (period === 'day' || period === 'month') emit(scope, {type: 'budget_warning', period});
      }
      result = await vault.withKey(memberId, provider, async key => {
        // A reservation can wait behind another request. Recheck the current account,
        // consent, limits, and persistent breaker immediately before invoking the provider.
        const current = readConsent(readPolicy, scope);
        if (!current || current.dailyMicros !== limits.dailyMicros || current.monthlyMicros !== limits.monthlyMicros) {
          refusal = blocked('policy_changed');
          return null;
        }
        if (!ledger.isCurrentDay(reservation.budgetDay)) {
          refusal = blocked('reservation_period_changed');
          return null;
        }
        const finalDecision = routing.observe(scope, true);
        if (finalDecision.route !== 'eligible') {
          refusal = finalDecision;
          return null;
        }
        if (!ledger.isCurrentDay(reservation.budgetDay)) {
          refusal = blocked('reservation_period_changed');
          return null;
        }
        dispatched = true;
        try {
          const reply = await adapter.execute({key, request, maxTokens});
          const usage = reply.usage;
          if (usage?.inputTokens > maxTokens.inputTokens || usage?.outputTokens > maxTokens.outputTokens) {
            // The adapter violated its enforceable quote. Stop more calls pending reconciliation.
            if (routing.trip(scope, 'meter_overrun')) emit(scope, {type: 'circuit_opened', reason: 'meter_overrun'});
            failure = {reason: 'meter_overrun', unbilled: false};
          }
          const answer = {value: reply.value, usage: usage ?? null};
          answered = true;
          return answer;
        } catch (error) {
          const reason = billingFailure(error, provider);
          if (reason) {
            const first = routing.trip(scope, reason);
            if (first) emit(scope, {type: 'circuit_opened', reason});
          }
          // Only a trusted adapter's explicit pre-billing rejection can release after dispatch.
          failure = {reason: reason ?? 'provider_failure', unbilled: error?.unbilled === true};
          return null;
        }
      });
    } catch {
      refusal ??= blocked(dispatched ? 'provider_outcome_unknown' : 'backend_unavailable');
    }
    if (!reservation?.ok) return refusal ?? blocked('reservation_refused');
    if (!dispatched || failure?.unbilled) {
      // Nothing was billed. If the release cannot be written the persisted hold keeps
      // counting, but resending cannot charge this request twice.
      let released;
      try { released = await ledger.release(ticket); } catch { /* keep the hold */ }
      if (released?.ok !== true) return blocked('release_pending');
      return failure ? blocked(failure.reason) : refusal ?? blocked('key_unavailable');
    }
    // The request reached the provider, which may already have billed the key owner.
    // Never drop a delivered answer: a host that saw only a refusal would resend and pay twice.
    let settled;
    try { settled = await ledger.commit({...ticket, usage: result?.usage ?? undefined}); }
    catch { /* Never release on an uncertain write; the persisted hold continues to count. */ }
    const pending = settled?.ok !== true;
    if (!answered) {
      if (pending) return {...blocked('settlement_pending_after_send'), settlementPending: true};
      return failure ? blocked(failure.reason) : refusal ?? blocked('provider_outcome_unknown');
    }
    const reply = {route: 'byok', value: result.value};
    if (pending) {
      Object.assign(reply, {settlementPending: true, reason: 'settlement_pending_after_send'});
    } else {
      reply.chargedMicros = settled.chargedMicros;
      if (settled.estimatedAtCeiling) reply.estimatedAtCeiling = true;
    }
    if (failure?.reason === 'meter_overrun') {
      // The breaker is already open; this answer was paid for and is still delivered once.
      reply.meterOverrun = true;
      reply.reason ??= 'meter_overrun_recorded';
    }
    return reply;
  }

  return {
    run,
    getCircuit(scope) {
      if (!scope || !isScope(scope)) return 'invalid_request';
      try { return routing.circuit(scope); } catch { return 'backend_unavailable'; }
    },
    // Trusted main-process command for an explicit user acknowledgement after fixing billing.
    acknowledgeBillingFix(scope) {
      if (!scope || !isScope(scope)) return false;
      try {
        return vault.hasUsableKey(scope.memberId, scope.provider) && routing.acknowledge(scope);
      } catch { return false; }
    },
    // Trusted main-process command: when the provider stopped reporting a window that was
    // exhausted, or after a confirmed clock correction so paid use need not wait for the
    // clock to pass the times recorded before it, start this account's observations over.
    resetRoutingState(scope) {
      if (!scope || !isScope(scope)) return false;
      try { return routing.reset(scope); } catch { return false; }
    }
  };
}

module.exports = {createFallbackEngine};
