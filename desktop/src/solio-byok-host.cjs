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
  platform = process.platform, onEvent = () => {}, ensureSafeStorageReady, supportsSubscription = () => true}) {
  const stores = createFallbackStores(db);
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
  const engine = createFallbackEngine({vault, ledger, providers: guarded, now, ensurePaidReady: ensureReady, supportsSubscription, controlStore: stores.control,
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
  const api = {getPolicy, setPolicy, registerKey, removeKey, recordObservation, run, reconcile,
    getEnabledProviders: () => policy(savedPolicy(owner())).enabledProviders,
    getCircuit: input => engine.getCircuit(scope(input)),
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
