'use strict';

const {createHash, randomUUID} = require('node:crypto');
const {AsyncLocalStorage} = require('node:async_hooks');
const {createFallbackEngine} = require('./byok-fallback-router.cjs');
const {createBudgetLedger} = require('./byok-fallback-ledger.cjs');
const {createKeyVault, maskDiagnostics} = require('./byok-fallback-vault.cjs');
const {createFallbackStores} = require('./byok-fallback-store.cjs');

const names = ['claude', 'openai', 'gemini'];
const observedFields = ['service', 'state', 'stateAt', 'source', 'loginUntil', 'live', 'error', 'code',
  'status', 'statusCode', 'httpStatus', 'transportOk', 'geminiGroups', 'codexSnapshot'];
class HostError extends Error {
  constructor(code) { super(code); this.code = code; }
}
const fail = code => { throw new HostError(code); };
const blocked = reason => ({route: 'blocked', reason});
// 디자인 어댑터의 준비 단계 거절 가운데 부른 쪽이 고칠 수 있는 것은 그 이름 그대로 알린다(GA6 · GA9 · GA10 · GB4)
const PREPARE_REFUSALS = new Set(['invalid_max_tokens', 'invalid_timeout', 'invalid_schema', 'invalid_size']);
const DESIGN_CIRCUIT_REASONS = new Set(['payment_required', 'invalid_key', 'insufficient_quota', 'meter_overrun']);
const validId = id => typeof id === 'string' && id.length > 0 && id.length <= 256 && id === id.trim()
  && !/[\x00-\x1f\x7f]/.test(id) && !/(?:^|[^A-Za-z0-9])(?:sk-|AIza)/i.test(id);

function providerBit(provider) {
  const index = names.indexOf(provider);
  if (index < 0) fail('invalid_provider');
  return 1 << index;
}

// The host receives a dedicated main-process DatabaseSync connection and trusted
// provider adapters. Neither a renderer nor provider payload can pick a member.
function createSolioByokHost({db, safeStorage, getMemberId, providers, now = Date.now, timeZone = 'UTC',
  platform = process.platform, onEvent = () => {}, ensureSafeStorageReady, supportsSubscription = () => true, designProviders = null}) {
  const stores = createFallbackStores(db);
  // r7 GA3 · r8 GA3: 제어 DB 쓰기가 실패한 디자인 차단 사유를 DB 복구 시 단일 트랜잭션으로 합치고, DB 오류 중에는 임시 객체로 위장하지 않는다
  const pendingCircuits = new Map();
  const sharedControl = {
    transact(key, fn) {
      const held = pendingCircuits.get(key) ?? null;
      const result = stores.control.transact(key, saved => {
        if (!held) return fn(saved);
        const base = saved === null ? {circuit: null, accounts: {}} : saved;
        if (base && typeof base === 'object' && !Array.isArray(base) && base.circuit === null) base.circuit = held;
        return fn(base);
      });
      if (held) pendingCircuits.delete(key);
      return result;
    },
  };
  const ledger = createBudgetLedger({store: stores.budget, now, timeZone});
  db.exec(`CREATE TABLE IF NOT EXISTS solio_byok_policy (
    member TEXT PRIMARY KEY, enabled INTEGER NOT NULL CHECK(typeof(enabled)='integer' AND enabled BETWEEN 0 AND 7),
    daily INTEGER NOT NULL CHECK(typeof(daily)='integer' AND daily BETWEEN 0 AND 9007199254740991),
    monthly INTEGER NOT NULL CHECK(typeof(monthly)='integer' AND monthly BETWEEN 0 AND 9007199254740991)
  ) WITHOUT ROWID;
  CREATE TABLE IF NOT EXISTS solio_byok_registration (
    member TEXT NOT NULL, provider TEXT NOT NULL, fingerprint TEXT, attempt TEXT,
    PRIMARY KEY(member,provider)
  ) WITHOUT ROWID`);
  const policyRow = db.prepare('SELECT enabled,daily,monthly FROM solio_byok_policy WHERE member=?');
  const previousBudget = db.prepare(`SELECT 1 FROM solio_byok_receipt WHERE slot=? UNION ALL
    SELECT 1 FROM solio_byok_v1 WHERE bucket='budget' AND slot=? AND json_extract(value,'$.version') IS NOT 2 LIMIT 1`);
  const writePolicy = db.prepare(`INSERT INTO solio_byok_policy(member,enabled,daily,monthly) VALUES(?,?,?,?)
    ON CONFLICT(member) DO UPDATE SET enabled=excluded.enabled, daily=excluded.daily, monthly=excluded.monthly`);
  const registration = db.prepare('SELECT fingerprint,attempt FROM solio_byok_registration WHERE member=? AND provider=?');
  const start = db.prepare(`INSERT INTO solio_byok_registration(member,provider,attempt) VALUES(?,?,?)
    ON CONFLICT(member,provider) DO UPDATE SET attempt=excluded.attempt`);
  const finish = db.prepare('UPDATE solio_byok_registration SET fingerprint=?,attempt=NULL WHERE member=? AND provider=? AND attempt=?');
  const cancel = db.prepare('UPDATE solio_byok_registration SET attempt=NULL WHERE member=? AND provider=? AND attempt=?');
  const forget = db.prepare('DELETE FROM solio_byok_registration WHERE member=? AND provider=?');
  const observations = new Map();
  const requests = new AsyncLocalStorage();
  let cacheOwner;

  function current() {
    let id;
    try { id = getMemberId(); } catch { fail('authentication_unavailable'); }
    if (id != null && !validId(id)) fail('authentication_unavailable');
    if (cacheOwner !== id) { observations.clear(); cacheOwner = id; }
    return id ?? null;
  }
  const owner = () => current() ?? fail('authentication_required');
  function transaction(work) {
    db.exec('BEGIN IMMEDIATE');
    try { const result = work(); db.exec('COMMIT'); return result; }
    catch (error) { db.exec('ROLLBACK'); throw error; }
  }
  function policy(row) {
    return {enabledProviders: names.filter(p => (row?.enabled ?? 0) & providerBit(p)),
      limits: {dailyMicros: row?.daily ?? 0, monthlyMicros: row?.monthly ?? 0}};
  }
  function savedPolicy(id) {
    const row = policyRow.get(id);
    if (row && (!Number.isInteger(row.enabled) || row.enabled < 0 || row.enabled > 7 ||
        ![row.daily, row.monthly].every(n => Number.isSafeInteger(n) && n >= (row.enabled ? 1 : 0)))) fail('invalid_policy_state');
    return row;
  }
  const vault = createKeyVault({safeStorage, platform, store: stores.ciphertext,
    isKeyVerified: ({memberId, provider, fingerprint}) =>
      current() === memberId && registration.get(memberId, provider)?.fingerprint === fingerprint});
  const observationKey = (provider, accountId) => JSON.stringify([provider, accountId]);
  async function ensureReady() {
    if (!ensureSafeStorageReady && platform !== 'win32') return;
    try {
      if (typeof ensureSafeStorageReady !== 'function' || await ensureSafeStorageReady() !== true) fail('secure_storage_not_ready');
    } catch { fail('secure_storage_not_ready'); }
  }
  const guarded = Object.fromEntries(names.map(provider => [provider, {
    prepare: payload => providers[provider].prepare(payload),
    execute(input) {
      const binding = requests.getStore();
      if (!binding || current() !== binding.id || binding.valid() !== true) {
        throw Object.assign(new HostError('account_changed'), {unbilled: true});
      }
      binding.sent = true;
      return providers[provider].execute(input);
    },
  }]));
  const engine = createFallbackEngine({vault, ledger, providers: guarded, now, ensurePaidReady: ensureReady, supportsSubscription, controlStore: sharedControl,
    readSubscription: ({memberId, provider, accountId}) =>
      current() === memberId ? observations.get(observationKey(provider, accountId))?.sample : null,
    readPolicy: memberId => current() === memberId ? policy(savedPolicy(memberId)) : null,
    notify: (memberId, event) => { if (current() === memberId) return onEvent(memberId, maskDiagnostics(event)); }});

  function getPolicy() {
    const id = owner();
    return {...policy(savedPolicy(id)), registeredProviders: names.filter(p => vault.hasUsableKey(id, p))};
  }
  function setPolicy({enabledProviders, limits} = {}) {
    const id = owner();
    if (!Array.isArray(enabledProviders) || enabledProviders.length > names.length ||
        new Set(enabledProviders).size !== enabledProviders.length) fail('invalid_policy');
    const {dailyMicros, monthlyMicros} = limits ?? {};
    if (![dailyMicros, monthlyMicros].every(n => Number.isSafeInteger(n) && n >= (enabledProviders.length ? 1 : 0))) {
      fail('invalid_policy');
    }
    const bits = enabledProviders.reduce((mask, p) => mask | providerBit(p), 0);
    writePolicy.run(id, bits, dailyMicros, monthlyMicros);
    return getPolicy();
  }

  async function registerKey(provider, key, isCurrent = () => true) {
    const id = owner();
    if (typeof isCurrent !== 'function' || isCurrent() !== true) fail('account_changed');
    providerBit(provider);
    if (typeof providers?.[provider]?.verifyKey !== 'function') fail('key_verification_unavailable');
    // Stage only ciphertext using the vault's provider-specific checks. A failed
    // verification leaves the last usable key intact, even across app instances.
    let slot, encrypted;
    const staging = createKeyVault({safeStorage, platform, store: {
      get() {}, delete() {}, set(name, bytes) { slot = name; encrypted = bytes; },
    }});
    try { staging.saveKey(id, provider, key); }
    catch (error) {
      if (error.code === 'INVALID_KEY_FORMAT') fail('invalid_key_format');
      fail('secure_storage_unavailable');
    }
    const attempt = randomUUID();
    start.run(id, provider, attempt);
    try {
      await ensureReady();
      if (current() !== id || isCurrent() !== true) fail('account_changed');
      if (registration.get(id, provider)?.attempt !== attempt) fail('registration_superseded');
      let verified;
      try { verified = await providers[provider].verifyKey(key); } catch { fail('key_verification_failed'); }
      if (verified !== true) fail('key_verification_failed');
      await ensureReady();
      if (current() !== id || isCurrent() !== true) fail('account_changed');
      const fingerprint = createHash('sha256').update(key, 'utf8').digest('hex');
      transaction(() => {
        if (finish.run(fingerprint, id, provider, attempt).changes !== 1) fail('registration_superseded');
        stores.ciphertext.set(slot, encrypted);
      });
      return {ok: true};
    } finally {
      encrypted.fill(0);
      cancel.run(id, provider, attempt);
    }
  }
  function removeKey(provider) {
    const id = owner();
    const bit = providerBit(provider);
    transaction(() => {
      forget.run(id, provider);
      vault.removeKey(id, provider);
      const row = savedPolicy(id);
      if (row && (row.enabled & bit)) writePolicy.run(id, row.enabled & ~bit, row.daily, row.monthly);
    });
    return {ok: true};
  }
  function scope({provider, accountId, memberId} = {}) {
    const id = owner();
    providerBit(provider);
    if (!validId(accountId) || (memberId !== undefined && id !== memberId)) fail('invalid_account_scope');
    return {provider, accountId, memberId: id};
  }
  function recordObservation(input) {
    let bound;
    try { bound = scope(input); } catch { return false; }
    const {provider, accountId, memberId} = bound;
    const observation = input.observation;
    if ((observation?.memberId !== undefined && observation.memberId !== memberId) ||
        (observation?.accountId !== undefined && observation.accountId !== accountId)) return false;
    const key = observationKey(provider, accountId);
    const sample = {memberId, accountId};
    for (const field of observedFields) {
      if (observation && Object.hasOwn(observation, field)) sample[field] = maskDiagnostics(observation[field]);
    }
    const at = now();
    const stamp = sample.state === 'ok' && sample.transportOk === true ? sample.live?.readAt : sample.stateAt;
    const received = Number.isSafeInteger(stamp) && stamp >= 0 && stamp <= at ? stamp : at;
    if (received < (observations.get(key)?.received ?? -1)) return false;
    observations.delete(key);
    if (observations.size >= 256) observations.delete(observations.keys().next().value);
    observations.set(key, {received, sample});
    if (engine.recordObservation(bound, sample)) return true;
    observations.delete(key);
    return false;
  }

  async function run(input = {}) {
    let id;
    try {
      id = current();
      const {provider, accountId, requestId, payload} = input;
      const valid = input.isCurrent ?? (() => true);
      const selected = input.isAccountCurrent ?? (() => true);
      const canDispatch = () => valid() === true && selected() === true;
      if (typeof valid !== 'function' || typeof selected !== 'function' || !canDispatch()) return blocked('account_changed');
      if (input.memberId !== undefined && input.memberId !== id) return blocked('account_changed');
      if (!validId(accountId) || !validId(requestId) || !names.includes(provider)) return blocked('invalid_request');
      const row = id === null ? null : savedPolicy(id);
      if (!((row?.enabled ?? 0) & providerBit(provider))) {
        if (!supportsSubscription(provider)) return blocked('SUBSCRIPTION_UNVERIFIED');
        if (!row && (id === null || !previousBudget.get(id, id))) return {route: 'subscription', bypass: true};
        const claim = await ledger.claimSubscription({memberId: id, requestId});
        if (current() !== id || !canDispatch()) return blocked('account_changed');
        return claim.ok ? {route: 'subscription', bypass: true} : blocked('duplicate_request');
      }
      const binding = {id, valid:canDispatch, sent:false};
      const decision = await requests.run(binding, () => engine.run({provider, accountId, requestId, payload, memberId: id}));
      if (current() !== id || valid() !== true) return blocked('account_changed');
      // A changed row can stop a send. Its billing outcome belongs to this member once sent,
      // and a hold that could not be released must stay visible instead of a plain account change.
      const keepsHold = decision?.reason === 'release_pending' || decision?.settlementPending === true;
      return binding.sent || keepsHold || selected() === true ? decision : blocked('account_changed');
    } catch { return blocked('backend_unavailable'); }
  }

  // 디자인실(2026-12-08 설계 2.2 (4), A2 · CA1): 본체 안에서만 부른다. 평문 키는 이 함수 밖으로 나가지 않는다.
  // 구독 관측(routing)은 거치지 않는다. 회원이 BYOK 실행을 골랐거나 구독 도구가 없을 때만 디자인실이 부른다.
  // 동의 · 예산 · 금고 · 저장소 준비 · 키 확인 · 예약 · 전송 직전 계정 재확인 · 정산은 질문 경로와 같은 원장 위에서 한다.
  function designConsent(id, provider) {
    const p = policy(savedPolicy(id));
    if (!p.enabledProviders.includes(provider)) return null;
    const {dailyMicros, monthlyMicros} = p.limits;
    return [dailyMicros, monthlyMicros].every(n => Number.isSafeInteger(n) && n > 0) ? {dailyMicros, monthlyMicros} : null;
  }
  /* GA1 · r6 GA5 · r7 GA3 · r8 GA10: 일반 BYOK 보류 차단(routing-state pending)과 디자인 보류 차단(pendingCircuits)을 모두 함께 읽는다 */
  function readDesignCircuit(id, provider) {
    const key = JSON.stringify([id, provider]);
    const reason = engine.getCircuit({memberId: id, accountId: 'design', provider});
    if (reason === 'backend_unavailable') return pendingCircuits.get(key) ?? 'control_unavailable';
    return reason || null;
  }
  function openDesignCircuit(id, provider, reason) {
    if (!DESIGN_CIRCUIT_REASONS.has(reason)) return true;
    const key = JSON.stringify([id, provider]);
    try {
      stores.control.transact(key, saved => {
        const state = saved === null ? {circuit: null, accounts: {}} : saved;
        if (!state || typeof state !== 'object' || Array.isArray(state) || (state.circuit !== null && !DESIGN_CIRCUIT_REASONS.has(state.circuit))) {
          throw new Error('invalid_control_state');
        }
        if (state.circuit === null) state.circuit = reason;
        return {state, result: true};
      });
      pendingCircuits.delete(key);
      return true;
    } catch {
      pendingCircuits.set(key, reason);
      return false;
    }
  }
  async function runDesignTask(input = {}) {
    // maxTokens는 생략했을 때만 어댑터가 기본값을 쓴다(GA6). schema · timeoutMs · signal은 GA9 · GA10
    const {provider, kind = 'text', prompt, maxTokens, size = '1024x1024', outputFormat, requestId, schema, timeoutMs, signal} = input;
    const valid = input.isCurrent ?? (() => true);
    let id;
    try {
      id = current();
      if (id === null) return blocked('authentication_required');
      if (typeof valid !== 'function' || valid() !== true) return blocked('account_changed');
      if (!validId(requestId) || !names.includes(provider) || !['text', 'image'].includes(kind)) return blocked('invalid_request');
      if ((schema !== undefined && kind !== 'text') || (signal !== undefined && !(signal instanceof AbortSignal))) return blocked('invalid_request');
      const adapter = designProviders?.[provider]?.[kind];
      if (!adapter || typeof adapter.prepare !== 'function' || typeof adapter.execute !== 'function') return blocked('unsupported_provider');
      const limits = designConsent(id, provider);
      if (!limits) return blocked('consent_or_budget_missing');
      const circuitBefore = readDesignCircuit(id, provider);
      if (circuitBefore) return blocked(circuitBefore);
      try { await ensureReady(); } catch { return blocked('secure_storage_not_ready'); }
      if (current() !== id || valid() !== true) return blocked('account_changed');
      if (!vault.hasUsableKey(id, provider)) return blocked('key_unavailable');
      // GA2: 이미 취소된 신호는 예약을 잡기 전에 바로 거절한다
      if (signal?.aborted) return blocked('CANCELLED');
      let prepared;
      try {
        prepared = adapter.prepare(kind === 'text' ? {prompt, maxTokens, timeoutMs, ...(schema !== undefined ? {schema} : {})} : {prompt, size, timeoutMs, ...(outputFormat !== undefined ? {outputFormat} : {})});
      } catch (e) { return blocked(PREPARE_REFUSALS.has(e?.code) ? e.code : 'invalid_request'); }
      const request = structuredClone(prepared.request);
      const caps = Object.freeze({...prepared.maxTokens});
      const ticket = {memberId: id, requestId};
      const reservation = await ledger.reserve({...ticket, limits, maxTokens: caps, rates: {...prepared.rates}});
      if (!reservation.ok) {
        return blocked(['daily_budget', 'monthly_budget', 'duplicate_request'].includes(reservation.reason) ? reservation.reason : 'reservation_refused');
      }
      for (const period of reservation.warnings || []) {
        if ((period === 'day' || period === 'month') && current() === id) {
          try { Promise.resolve(onEvent(id, {provider, type: 'budget_warning', period})).catch(() => {}); } catch { /* notice only */ }
        }
      }
      // GA3 · GA7: 전송 표시가 예외이거나 ok:false이면 예약을 방치하지 않는다. 아직 보내지 않았으니 풀어 보고, 못 풀면 복구 대기로 알린다
      let dispatch;
      try { dispatch = await ledger.beginDispatch(ticket); } catch { dispatch = null; }
      if (!dispatch?.ok) {
        let released;
        try { released = await ledger.release(ticket); } catch { /* keep the hold visible */ }
        return released?.ok === true ? blocked('reservation_unavailable') : {...blocked('release_pending'), settlementPending: true, requestId};
      }
      ticket.dispatchToken = dispatch.dispatchToken;
      let dispatched = false, answered = false, failure = null, refusal = null, reply = null, maskedReply = null, binary = null, mime = null;
      const binding = {id, valid, sent: false};
      try {
        // r6 GA3: 텍스트 응답은 금고(withKey)가 자격증명을 가린 반환값에서만 가져온다
        maskedReply = await requests.run(binding, () => vault.withKey(id, provider, async key => {
          const held = requests.getStore();
          // 예약을 기다리는 사이 바뀐 계정 · 동의 · 회로 · 날짜 · 취소 신호를 보내기 바로 앞에서 다시 본다(GA1 · GA2)
          if (!held || current() !== held.id || held.valid() !== true) { refusal = blocked('account_changed'); return null; }
          if (signal?.aborted) { refusal = blocked('CANCELLED'); return null; }
          const circuitNow = readDesignCircuit(id, provider);
          if (circuitNow) { refusal = blocked(circuitNow); return null; }
          const now2 = designConsent(id, provider);
          if (!now2 || now2.dailyMicros !== limits.dailyMicros || now2.monthlyMicros !== limits.monthlyMicros) { refusal = blocked('policy_changed'); return null; }
          if (!ledger.isCurrentDay(reservation.budgetDay)) { refusal = blocked('reservation_period_changed'); return null; }
          dispatched = true;
          held.sent = true;
          try {
            const out = await adapter.execute({key, request, maxTokens: caps, ...(signal ? {signal} : {})});
            if (Buffer.isBuffer(out?.binary)) { binary = out.binary; mime = typeof out.mime === 'string' ? out.mime : null; }
            reply = {usage: out?.usage ?? null};
            if (reply.usage?.inputTokens > caps.inputTokens || reply.usage?.outputTokens > caps.outputTokens) failure = {reason: 'meter_overrun', unbilled: false};
            answered = true;
            return {value: typeof out?.value === 'string' ? out.value : ''};
          } catch (error) {
            const code = error?.status === 402 ? 'payment_required' : error?.code === 'insufficient_quota' ? 'insufficient_quota'
              : (error?.status === 401 || error?.code === 'invalid_key' || error?.code === 'invalid_api_key') ? 'invalid_key'
              : (error?.code === 'CANCELLED' || error?.name === 'AbortError' || signal?.aborted) ? 'CANCELLED'
              : error?.code === 'TIMEOUT' ? 'TIMEOUT' : error?.code === 'AI_TRUNCATED' ? 'AI_TRUNCATED' : error?.code === 'AI_FORMAT' ? 'AI_FORMAT' : 'provider_failure';
            failure = {reason: code, unbilled: error?.unbilled === true};
            // 형식이 틀린 답(GA9)처럼 공급자가 사용량을 알린 실패는 그 사용량으로 정산한다
            if (!failure.unbilled && error?.usage) reply = {usage: error.usage};
            return null;
          }
        }));
      } catch { refusal ??= blocked(dispatched ? 'provider_outcome_unknown' : 'backend_unavailable'); }
      try {
        let circuitPersistFailed = false;
        if (failure && DESIGN_CIRCUIT_REASONS.has(failure.reason) && !openDesignCircuit(id, provider, failure.reason)) circuitPersistFailed = true;
        if (!dispatched || failure?.unbilled) {
          let released;
          try { released = await ledger.release(ticket); } catch { /* keep the hold */ }
          // GA4: 예약 해제 실패도 settlementPending과 requestId를 돌려 예산 점유 요청을 식별할 수 있게 한다
          if (released?.ok !== true) return {...blocked('release_pending'), settlementPending: true, requestId, ...(circuitPersistFailed ? {circuitPersistFailed: true} : {})};
          const outErr = failure ? blocked(failure.reason) : refusal ?? blocked('key_unavailable');
          return circuitPersistFailed ? {...outErr, circuitPersistFailed: true} : outErr;
        }
        let settled;
        try { settled = await ledger.commit({...ticket, usage: reply?.usage ?? undefined}); } catch { /* the hold keeps counting */ }
        const pending = settled?.ok !== true;
        if (settled?.meterOverrun && !openDesignCircuit(id, provider, 'meter_overrun')) circuitPersistFailed = true;
        if (!answered) {
          if (pending) return {...blocked('settlement_pending_after_send'), settlementPending: true, requestId, ...(circuitPersistFailed ? {circuitPersistFailed: true} : {})};
          // GA4: 답을 못 받았어도 이미 정산(과금)된 사실과 요청 번호를 남겨 부른 쪽이 같은 일을 다시 사지 않게 한다
          const base = failure ? blocked(failure.reason) : refusal ?? blocked('provider_outcome_unknown');
          return {...base, chargedMicros: settled.chargedMicros, settlementEstimated: settled.estimatedAtCeiling === true || !reply?.usage, requestId,
            ...(settled.meterOverrun ? {meterOverrun: true} : {}), ...(circuitPersistFailed ? {circuitPersistFailed: true} : {})};
        }
        const safeText = typeof maskedReply?.value === 'string' ? maskedReply.value : '';
        const out = {route: 'byok', kind, provider, model: typeof prepared.model === 'string' ? prepared.model : null, value: safeText, requestId};
        if (binary) Object.assign(out, {binary, mime});
        if (pending) Object.assign(out, {settlementPending: true, reason: 'settlement_pending_after_send'});
        else { out.chargedMicros = settled.chargedMicros; if (settled.estimatedAtCeiling) out.estimatedAtCeiling = true; }
        if (failure?.reason === 'meter_overrun') out.meterOverrun = true;
        if (circuitPersistFailed) out.circuitPersistFailed = true;
        // 결과를 돌려주기 전에도 같은 계정인지 본다. 보낸 뒤라 비용은 이 회원의 원장에 남는다
        if (current() !== id) return {...blocked('account_changed'), chargedMicros: out.chargedMicros, requestId};
        return out;
      } finally { ledger.endDispatch(ticket.dispatchToken); }
    } catch { return blocked('backend_unavailable'); }
  }
  const designReady = provider => {
    try {
      const id = current();
      const hasAdapter = !!(designProviders?.[provider]?.text || designProviders?.[provider]?.image);
      return !!id && names.includes(provider) && hasAdapter && !!designConsent(id, provider) && !readDesignCircuit(id, provider) && vault.hasUsableKey(id, provider);
    } catch { return false; }
  };

  async function scopedResult(action) {
    const id = owner();
    const result = await action(id);
    if (current() !== id) fail('account_changed');
    return result;
  }
  function reconcile({receiptId, unbilled, usage} = {}) {
    if (unbilled !== undefined || usage !== undefined) fail('invalid_recovery_action');
    return scopedResult(id => ledger.reconcile({memberId: id, receiptId}));
  }
  const api = {getPolicy, setPolicy, registerKey, removeKey, recordObservation, run, reconcile, runDesignTask, designReady,
    getEnabledProviders: () => policy(savedPolicy(owner())).enabledProviders,
    getCircuit: input => {
      const s = scope(input);
      const reason = engine.getCircuit(s);
      return reason === 'backend_unavailable' ? (pendingCircuits.get(JSON.stringify([s.memberId, s.provider])) ?? reason) : reason;
    },
    acknowledgeBillingFix: input => engine.acknowledgeBillingFix(scope(input)),
    snapshot: () => scopedResult(id => ledger.snapshot({memberId: id})),
    listPending: ({after, limit} = {}) => scopedResult(id => ledger.listPending({memberId: id, after, limit})),
  };
  // SQLite/native exceptions may contain caller input or a profile path. All
  // public failures use fixed codes, including async adapter rejections.
  const rethrow = error => { throw error instanceof HostError ? error : new HostError('byok_host_unavailable'); };
  return Object.freeze(Object.fromEntries(Object.entries(api).map(([name, method]) => [name, (...args) => {
    try {
      const result = method(...args);
      return result instanceof Promise ? result.catch(rethrow) : result;
    } catch (error) { return rethrow(error); }
  }])));
}

module.exports = {createSolioByokHost};
