'use strict';

const path = require('node:path');
const {randomUUID} = require('node:crypto');
const {createSolioByokHost} = require('./solio-byok-host.cjs');
const {createSafeStorageReadiness} = require('./solio-byok-storage-ready.cjs');
const actions = new Set(['state', 'policy', 'register', 'remove', 'ask', 'ack', 'reconcile']);
const providers = new Set(['openai', 'claude', 'gemini']);
const failed = code => ({ok:false, code});
const publicErrors = new Set((
  'invalid_provider invalid_policy key_verification_unavailable invalid_key_format secure_storage_unavailable secure_storage_not_ready ' +
  'key_verification_failed account_changed registration_superseded invalid_account_scope invalid_request ' +
  'authentication_unavailable authentication_required byok_host_unavailable backend_unavailable byok_unavailable ' +
  'consent_or_budget_missing key_unavailable daily_budget monthly_budget duplicate_request reservation_refused ' +
  'reservation_unavailable policy_changed reservation_period_changed subscription_auth subscription_transient ' +
  'subscription_unknown stale_observation conflicting_observation awaiting_reset confirming_recovery circuit_open ' +
  'provider_failure provider_outcome_unknown invalid_key insufficient_quota payment_required meter_overrun ' +
  'settlement_pending settlement_pending_after_send release_pending clock_unavailable interrupted_dispatch ' +
  'unknown_request dispatch_in_progress acknowledgement_refused AUTH_CHANGED LOGIN LIMIT CANCELLED ' +
  'NO_CLI FEATURE_EXTRA_USAGE SUBSCRIPTION_UNVERIFIED SUBSCRIPTION_FAILED SUBSCRIPTION_TIMEOUT unsupported_provider ' +
  'SUBSCRIPTION_BILLING_UNVERIFIED INVALID_REQUEST TIMEOUT AI_FORMAT AI_TRUNCATED control_unavailable invalid_max_tokens invalid_timeout invalid_schema'
).split(' '));
const publicCode = code => publicErrors.has(code) ? code : 'byok_unavailable';
// A refusal after a paid send keeps only the facts the member needs to avoid paying twice.
function refusal(result) {
  const reply = failed(publicCode(result.code || result.reason));
  if (result.settlementPending === true) reply.settlementPending = true;
  if (Number.isSafeInteger(result.chargedMicros) && result.chargedMicros >= 0) reply.chargedMicros = result.chargedMicros;
  return reply;
}

// The signed-in session and its generation come exclusively from the Electron main process.
// A renderer stamp expires on account changes and process restart.
function createSolioByokApp({directory, sessionDataPath, safeStorage, accountStatus, subscriptions, adapters, designAdapters = null,
  now = Date.now, onEvent = () => {}, readObservation, runSubscription}) {
  let db, host, binding;
  function context() {
    const s = accountStatus();
    const id = s?.signedIn === true && s.account?.synk_user_id;
    if (typeof id !== 'string' || !id || !Number.isSafeInteger(s.sessionGeneration)) {
      binding = null;
      return null;
    }
    if (binding?.id !== id || binding.generation !== s.sessionGeneration) {
      binding = {id, generation:s.sessionGeneration, stamp:randomUUID()};
    }
    return binding;
  }
  function backend() {
    if (!host) {
      // node:sqlite loads only when a signed-in member first opens the feature.
      const {DatabaseSync} = require('node:sqlite');
      db ||= new DatabaseSync(path.join(directory, 'solio-byok.sqlite'));
      db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA busy_timeout=5000');
      const ensureSafeStorageReady = createSafeStorageReadiness({safeStorage,sessionDataPath});
      // The subscription-text module pulls in the office runtimes, so it also waits for first use.
      const {supportsNativeSubscriptionText} = require('./byok-fallback-subscription-text.cjs');
      host = createSolioByokHost({db, safeStorage, now, timeZone:'UTC',ensureSafeStorageReady,
        supportsSubscription:provider => typeof runSubscription === 'function' || supportsNativeSubscriptionText(provider),
        getMemberId:() => context()?.id ?? null, providers:adapters, designProviders:designAdapters,
        onEvent:(owner,event) => { if (context()?.id === owner) onEvent(event); }});
    }
    return host;
  }
  function getByokContext({optedInOnly = false} = {}) {
    const held = context();
    if (!held) return null;
    let enabledProviders;
    if (optedInOnly) {
      try { enabledProviders = backend().getEnabledProviders(); if (!enabledProviders.length) return null; }
      catch { return null; }
    }
    const isCurrent = () => context() === held;
    return {memberId:held.id, isCurrent, tracksProvider:p => !enabledProviders || enabledProviders.includes(p),
      recordObservation:(scope,observation) =>
      isCurrent() && backend().recordObservation({...scope,memberId:held.id,observation})};
  }
  async function call(action, input) {
    try {
      if (!actions.has(action) || !input || !providers.has(input.provider) ||
          typeof input.accountId !== 'string' || !input.accountId.trim() || input.accountId.length > 128) {
        return failed('invalid_request');
      }
      const held = context();
      if (!held) return failed('authentication_required');
      const isCurrent = () => context() === held;
      if ((action !== 'state' || input.stamp !== undefined) && input.stamp !== held.stamp) return failed('account_changed');
      const {provider, accountId} = input;
      const scope = {provider, accountId};
      const h = backend();
      let result;
      switch (action) {
        case 'state':
          result = {ok:true, stamp:held.stamp, policy:h.getPolicy(), budget:await h.snapshot(),
            pending:await h.listPending(), circuit:h.getCircuit(scope)};
          break;
        case 'policy': {
          if (typeof input.enabled !== 'boolean') return failed('invalid_policy');
          const selected = new Set(h.getEnabledProviders());
          if (input.enabled) selected.add(provider);
          else selected.delete(provider);
          h.setPolicy({enabledProviders:[...selected], limits:{dailyMicros:input.dailyMicros, monthlyMicros:input.monthlyMicros}});
          result = {ok:true};
          break;
        }
        case 'register':
          result = await h.registerKey(provider,input.key,isCurrent);
          break;
        case 'remove':
          result = h.removeKey(provider);
          break;
        case 'ask':
          if (typeof input.text !== 'string' || !input.text.trim() || Buffer.byteLength(input.text) > 32768 ||
              typeof input.requestId !== 'string' || !/^[a-z\d-]{1,80}$/i.test(input.requestId)) return failed('invalid_request');
          result = await subscriptions().askText({...scope, text:input.text, requestId:input.requestId}, {
            ...getByokContext(), runFallback:opts => h.run({...opts, memberId:held.id, isCurrent}),
            ...(readObservation ? {readObservation} : {}), ...(runSubscription ? {runSubscription} : {})
          });
          break;
        case 'ack':
          result = {ok:input.confirmed === true && h.acknowledgeBillingFix(scope)};
          if (!result.ok) return failed('acknowledgement_refused');
          break;
        case 'reconcile':
          if (input.confirmed !== true || typeof input.receiptId !== 'string' || input.receiptId.length > 1024) return failed('invalid_request');
          result = await h.reconcile({receiptId:input.receiptId});
          break;
      }
      if (!isCurrent()) return failed('account_changed');
      return result?.ok === false ? refusal(result) : result;
    } catch (e) { return failed(publicCode(e?.code)); }
  }
  // 디자인실 전용(본체 안에서만 부른다, 렌더러 IPC가 아니다). 평문 키는 host 밖으로 나오지 않는다.
  // isCurrent는 부른 쪽의 로그인 세대 확인이고, 이 앱의 로그인 묶음(context)도 함께 본다.
  async function runDesignTask(input = {}) {
    try {
      const held = context();
      if (!held) return failed('authentication_required');
      const outer = typeof input.isCurrent === 'function' ? input.isCurrent : () => true;
      const isCurrent = () => context() === held && outer() === true;
      if (!isCurrent()) return failed('account_changed');
      // GA5: 생략했을 때만 새 번호를 만든다. 틀린 번호를 새 번호로 바꾸면 같은 요청을 두 번 살 수 있으므로 예약 전에 거절한다
      if (input.requestId !== undefined && (typeof input.requestId !== 'string' || !/^[a-z\d-]{1,80}$/i.test(input.requestId))) return failed('invalid_request');
      const requestId = input.requestId === undefined ? randomUUID() : input.requestId;
      const kind = input.kind ?? 'text';
      // GA9 · GA10: 스키마는 글 요청에만, 취소 신호는 AbortSignal만 받는다
      if (input.schema !== undefined && (kind !== 'text' || !input.schema || typeof input.schema !== 'object' || Array.isArray(input.schema))) return failed('invalid_request');
      if (input.signal !== undefined && !(input.signal instanceof AbortSignal)) return failed('invalid_request');
      const result = await backend().runDesignTask({provider:input.provider, kind, prompt:input.prompt,
        maxTokens:input.maxTokens, size:input.size ?? '1024x1024', requestId, isCurrent,
        ...(input.outputFormat !== undefined ? {outputFormat:input.outputFormat} : {}),
        ...(input.schema !== undefined ? {schema:input.schema} : {}), ...(input.timeoutMs !== undefined ? {timeoutMs:input.timeoutMs} : {}),
        ...(input.signal !== undefined ? {signal:input.signal} : {})});
      // GA1: 응답 직전의 세션 검사는 성공 · 실패 분기 모두보다 앞에서 실행해 전환된 타인에게 정산액과 요청 번호가 새지 않게 한다
      if (!isCurrent()) return failed('account_changed');
      if (result?.route === 'byok') {
        const out = {ok:true, provider:result.provider, model:result.model, kind:result.kind, value:result.value, requestId};
        if (result.binary) Object.assign(out, {binary:result.binary, mime:result.mime});
        for (const k of ['chargedMicros', 'settlementPending', 'estimatedAtCeiling', 'meterOverrun', 'circuitPersistFailed']) if (result[k] !== undefined) out[k] = result[k];
        return out;
      }
      // GA4 · GA5: 이미 과금된 실패는 정산액 · 추정 여부 · 초과 여부(meterOverrun) · 요청 번호를 함께 돌려 부른 쪽이 중복 재전송하지 않게 한다
      const reply = refusal({code:result?.reason, settlementPending:result?.settlementPending, chargedMicros:result?.chargedMicros});
      if (reply.chargedMicros !== undefined || reply.settlementPending) {
        reply.requestId = requestId;
        if (result?.settlementEstimated === true) reply.settlementEstimated = true;
      }
      if (result?.meterOverrun === true) reply.meterOverrun = true;
      if (result?.circuitPersistFailed === true) reply.circuitPersistFailed = true;
      return reply;
    } catch (e) { return failed(publicCode(e?.code)); }
  }
  /* 디자인 실행에 쓸 수 있는 BYOK 공급자(동의 · 예산 · 확인된 키가 모두 있음). 키는 보지 않는다 */
  function designProviders() {
    try { if (!context()) return []; const h = backend(); return [...providers].filter(p => h.designReady(p)); }
    catch { return []; }
  }
  function close() { db?.close(); db = null; host = null; binding = null; }
  return {call, getByokContext, close, runDesignTask, designProviders};
}

module.exports = {createSolioByokApp};
