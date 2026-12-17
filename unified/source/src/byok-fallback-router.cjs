'use strict';

const {classifyProviderError} = require('./byok-fallback-vault.cjs');
const {randomUUID} = require('node:crypto');
const {createRoutingState} = require('./byok-fallback-routing-state.cjs');

const PROVIDERS = new Set(['claude', 'openai', 'gemini']);
const blocked = reason => ({route: 'blocked', reason});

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

function readConsent(readPolicy, {memberId, provider}) {
  const policy = readPolicy(memberId);
  if (!Array.isArray(policy?.enabledProviders) || !policy.enabledProviders.includes(provider)) return null;
  const {dailyMicros, monthlyMicros} = policy.limits ?? {};
  if (![dailyMicros, monthlyMicros].every(n => Number.isSafeInteger(n) && n > 0)) return null;
  return {dailyMicros, monthlyMicros};
}

function createFallbackEngine({vault, ledger, controlStore, readSubscription, readPolicy,
  providers, now = Date.now, notify = () => {}, ensurePaidReady, supportsSubscription = () => true}) {
  const routing = createRoutingState({controlStore, readSubscription, now});
  function route(scope, token) {
    const decision = routing.observe(scope, token);
    return decision.route === 'subscription' && !supportsSubscription(scope.provider)
      ? blocked('SUBSCRIPTION_UNVERIFIED') : decision;
  }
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
      const decision = route(scope);
      if (decision.route === 'subscription') {
        const claim = await ledger.claimSubscription(ticket);
        return claim.ok ? decision : blocked('duplicate_request');
      }
      if (decision.route !== 'eligible') return decision;
      limits = readConsent(readPolicy, scope);
      if (!limits) return blocked('consent_or_budget_missing');
      if (ensurePaidReady) {
        try { await ensurePaidReady(scope); } catch { return blocked('secure_storage_not_ready'); }
        const current = readConsent(readPolicy, scope);
        if (!current || current.dailyMicros !== limits.dailyMicros || current.monthlyMicros !== limits.monthlyMicros) {
          return blocked('policy_changed');
        }
      }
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
      // A recovery operation may have settled this hold while reserve() was waiting.
      const dispatch = await ledger.beginDispatch(ticket);
      if (!dispatch.ok) return blocked('reservation_unavailable');
      ticket.dispatchToken = dispatch.dispatchToken;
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
        const token = randomUUID();
        const finalDecision = route(scope, token);
        if (finalDecision.route !== 'eligible') {
          refusal = finalDecision;
          return null;
        }
        let circuit = null;
        try {
          if (!ledger.isCurrentDay(reservation.budgetDay)) {
            refusal = blocked('reservation_period_changed');
            return null;
          }
          dispatched = true;
          const reply = await adapter.execute({key, request, maxTokens});
          const usage = reply.usage;
          if (usage?.inputTokens > maxTokens.inputTokens || usage?.outputTokens > maxTokens.outputTokens) {
            circuit = 'meter_overrun';
            failure = {reason: circuit, unbilled: false};
          }
          const answer = {value: reply.value, usage: usage ?? null};
          answered = true;
          return answer;
        } catch (error) {
          circuit = billingFailure(error, provider);
          failure = {reason: circuit ?? 'provider_failure', unbilled: error?.unbilled === true};
          return null;
        } finally {
          // Clear the durable marker and record the outcome in one transaction.
          if (routing.complete(scope, token, circuit) && circuit) {
            emit(scope, {type: 'circuit_opened', reason: circuit});
          }
        }
      });
    } catch {
      refusal ??= blocked(dispatched ? 'provider_outcome_unknown' : 'backend_unavailable');
    }
    if (!reservation?.ok) return refusal ?? blocked('reservation_refused');
    try {
      return await settle(ticket, {dispatched, answered, refusal, failure, result});
    } finally {
      if (ticket.dispatchToken) ledger.endDispatch(ticket.dispatchToken);
    }
  }

  async function settle(ticket, {dispatched, answered, refusal, failure, result}) {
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
    // Call for every completed subscription probe, including between user requests.
    recordObservation(scope, observation) {
      if (!scope || !isScope(scope)) return false;
      try { routing.observe(scope, null, observation ?? null); return true; } catch { return false; }
    },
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
