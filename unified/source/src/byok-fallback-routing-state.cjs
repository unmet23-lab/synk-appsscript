'use strict';

const {randomUUID} = require('node:crypto');
const {normalizeSubscriptionStatus} = require('./byok-fallback-status.cjs');

const RECOVERY_MS = 30_000;
const CIRCUIT_REASONS = new Set(['payment_required', 'invalid_key', 'insufficient_quota', 'meter_overrun']);
const blocked = reason => ({route: 'blocked', reason});
// paidAfter: an exhausted sample must be read after this time to authorize paid use.
const newTrack = paidAfter => ({
  active: false, windows: [], lastAt: -1, lastKind: 'unknown', healthySince: null, paidAfter
});

// Control rows contain only timestamps, fixed reasons and routing state. One breaker
// covers every subscription account using a particular member's key for this provider.
function createRoutingState({controlStore, readSubscription, now}) {
  const owner = randomUUID();
  const slot = ({memberId, provider}) => JSON.stringify([memberId, provider]);
  // Only completions not yet durably recorded live here. Admission always reaches disk first.
  const pending = new Map();
  function transact(scope, change) {
    return controlStore.transact(slot(scope), saved => {
      const state = saved === null ? {circuit: null, accounts: {}} : saved;
      if (!state || (state.circuit !== null && !CIRCUIT_REASONS.has(state.circuit)) || !state.accounts ||
          typeof state.accounts !== 'object' || Array.isArray(state.accounts)) {
        throw new Error('invalid_control_state');
      }
      const batch = state.dispatch;
      if (batch != null && (typeof batch.owner !== 'string' || !Array.isArray(batch.ids) || !batch.ids.length ||
          !batch.ids.every(id => typeof id === 'string'))) throw new Error('invalid_dispatch_state');
      return {state, result: change(state)};
    });
  }
  function flush(scope) {
    const id = slot(scope);
    const completed = pending.get(id);
    if (!completed) return false;
    const opened = transact(scope, state => {
      const batch = state.dispatch;
      if (batch?.owner === owner) {
        batch.ids = batch.ids.filter(token => !completed.ids.has(token));
        if (!batch.ids.length) delete state.dispatch;
      }
      if (!completed.reason || state.circuit !== null) return false;
      state.circuit = completed.reason;
      return true;
    });
    pending.delete(id);
    return opened;
  }
  function circuitReason(scope, state) {
    return state.circuit ?? pending.get(slot(scope))?.reason ??
      (state.dispatch && state.dispatch.owner !== owner ? 'interrupted_dispatch' : null);
  }
  function read(scope) {
    try { return readSubscription(scope); } catch { return null; }
  }
  function observe(scope, token = null, observation = read(scope)) {
    try { flush(scope); } catch { /* The durable dispatch marker remains. */ }
    const at = now();
    if (!Number.isSafeInteger(at) || at < 0) return blocked('clock_unavailable');
    const matches = observation?.memberId === scope.memberId && observation?.accountId === scope.accountId;
    const normalize = requiredWindows => normalizeSubscriptionStatus({
      provider: scope.provider, observation: matches ? observation : null, now: at,
      includeWindows: true, requiredWindows
    });

    return transact(scope, state => {
      const account = 'account/' + scope.accountId;
      const track = state.accounts[account] ??= newTrack(-1);
      // Rows saved before this rule waited for an old reset time; that wait no longer exists.
      delete track.resetAt;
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
      const sample = normalize([]);
      const kind = sample.kind;
      const stamp = kind === 'healthy' || kind === 'exhausted' ? sample.observedAt : at;
      if (stamp < track.lastAt || (kind === 'exhausted' && stamp <= (track.paidAfter ?? -1))) {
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
          if (normalize(track.windows).kind !== 'healthy') {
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
      if (circuitReason(scope, state)) return blocked('circuit_open');
      if (token) {
        const batch = state.dispatch ??= {owner, ids: []};
        batch.ids.push(token);
      }
      if (token || track.active) {
        track.active = true;
        track.windows = [...new Set([...track.windows, ...sample.exhaustedWindows])];
      }
      return {route: 'eligible'};
    });
  }
  return {
    observe,
    complete(scope, token, reason) {
      const id = slot(scope);
      let completed = pending.get(id);
      if (!completed) {
        completed = {ids: new Set(), reason: null};
        pending.set(id, completed);
      }
      const first = Boolean(reason && !completed.reason);
      completed.ids.add(token);
      completed.reason ??= reason;
      try { return flush(scope) && first; } catch { return first; }
    },
    acknowledge(scope) {
      flush(scope);
      return transact(scope, state => {
        if (!circuitReason(scope, state) || state.dispatch?.owner === owner) return false;
        state.circuit = null;
        delete state.dispatch;
        return true;
      });
    },
    circuit(scope) {
      const cached = pending.get(slot(scope))?.reason;
      try { flush(scope); } catch { if (cached) return cached; }
      return transact(scope, state => circuitReason(scope, state));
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

module.exports = {createRoutingState};
