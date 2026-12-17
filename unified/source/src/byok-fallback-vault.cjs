'use strict';

const {createHash} = require('node:crypto');
const {isPromise} = require('node:util/types');

const GEMINI_AQ_SOURCE = String.raw`AQ\.[A-Za-z0-9._-]{20,}`;
// These are local format checks, not remote verification of ownership or credit.
const formats = new Map([
  ['claude', /^sk-ant-[A-Za-z0-9_-]{10,}$/u],
  ['openai', /^sk-(?!ant-)[A-Za-z0-9_-]{10,}$/u],
  ['gemini', new RegExp(String.raw`^(?:AIza[A-Za-z0-9_-]{35}|${GEMINI_AQ_SOURCE})$`, 'u')],
]);
const protectedLinuxBackends = new Set(['gnome_libsecret', 'kwallet', 'kwallet5', 'kwallet6']);
const mask = '[REDACTED]';
// Diagnostics mask every field with one of these names. A provider answer keeps them,
// because model output uses key, token, password or cookie as ordinary data.
const sensitiveField = /^(?:.*(?:apikey|privatekey|secretkey|accesstoken|refreshtoken|authtoken|sessiontoken|idtoken|password|secret|fingerprint)|key|token|authorization|proxyauthorization|cookie|setcookie|credentials?)$/iu;
// Issued credentials. These names never hold prose, so an answer masks them as well.
const issuedCredentialField = /^.*(?:accesstoken|refreshtoken|authtoken|sessiontoken|idtoken)$/iu;

// Provider key shapes, case-sensitive. A key must start a token (or follow a percent
// escape such as %3D), so words like "risk-adjusted-return" and base64 runs stay intact.
const keyStart = String.raw`(?:(?<![A-Za-z0-9])|(?<=%[0-9A-Fa-f]{2}))`;
const GEMINI_AQ_PATTERN = new RegExp(String.raw`${keyStart}${GEMINI_AQ_SOURCE}`, 'u');
const keyShape = String.raw`sk-(?:ant|proj|svcacct|admin|live|test)-[A-Za-z0-9_-]{10,}` +
  String.raw`|sk-[A-Za-z0-9]{20,}[A-Za-z0-9_-]*|AIza[0-9A-Za-z_-]{35}|${GEMINI_AQ_SOURCE}`;
const keyPattern = new RegExp(String.raw`${keyStart}(?:${keyShape})`, 'gu');
// Logs also mask every sk- key the vault accepts (see formats), and distinct key prefixes
// glued to a preceding word. Over-masking a log line is harmless.
const logKeyPattern = new RegExp(String.raw`${keyStart}sk-[A-Za-z0-9_-]{10,}` +
  String.raw`|sk-(?:ant|proj|svcacct|admin)-[A-Za-z0-9_-]{10,}|AIza[0-9A-Za-z_-]{35}|${GEMINI_AQ_SOURCE}`, 'gu');
// An answer may discuss "Bearer authentication"; only a credential-length token is masked.
const answerBearer = /(?<![A-Za-z0-9])Bearer\s+[A-Za-z0-9._~+/-]{20,}=*/gu;
const logBearer = /\bBearer\s+[^\s"',;]+/giu;
// Serialized SDK headers in a log line, such as {"Authorization":"Basic ..."} or x-auth-token: ...
const logAuthHeader = /(\b(?:proxy-)?authorization["']?\s*[:=]\s*["']?(?:bearer|basic))\s+[^\s"',;]+/giu;
const logKeyHeader = /(\b(?:x-(?:goog-)?api-key|x-auth-token)["']?\s*[:=]\s*["']?)[^\s"',;&]+/giu;

function maskedText(text, {secrets = [], diagnostics = false} = {}) {
  let clean = text;
  // The vault's own key is replaced verbatim wherever it appears, even inside a word.
  for (const secret of secrets) clean = clean.split(secret).join(mask);
  clean = clean.replace(keyPattern, mask);
  if (!diagnostics) return clean.replace(answerBearer, 'Bearer ' + mask);
  return clean.replace(logKeyPattern, mask).replace(logAuthHeader, '$1 ' + mask)
    .replace(logKeyHeader, '$1' + mask).replace(logBearer, 'Bearer ' + mask);
}

// A header container in an SDK result is transport data, not model output. Its credential
// fields lose every value but keep the scheme or cookie name, e.g. "Bearer [REDACTED]".
function maskedHeader(normalized, value) {
  if (typeof value !== 'string') return mask;
  if (normalized === 'authorization' || normalized === 'proxyauthorization') {
    const scheme = /^([A-Za-z][A-Za-z0-9-]*)\s+\S/u.exec(value);
    return scheme ? scheme[1] + ' ' + mask : mask;
  }
  if (normalized === 'cookie' || normalized === 'setcookie') {
    const names = value.split(';').map(part => /^\s*([A-Za-z0-9_.-]{1,64})=/u.exec(part)?.[1]);
    return names.every(Boolean) ? names.map(name => name + '=' + mask).join('; ') : mask;
  }
  return mask;
}

function safeError(code) {
  const error = new Error(code);
  error.code = code;
  // Third-party error stacks and causes can contain the authorization header.
  error.stack = 'Error: ' + code;
  return error;
}

function dataField(value, name) {
  if (value == null || typeof value !== 'object') return undefined;
  try { return Object.getOwnPropertyDescriptor(value, name)?.value; }
  catch { return undefined; }
}

// A fetch-based SDK can attach an actual Response. Read only the built-in
// brand-checked getter: arbitrary objects' status getters remain untrusted.
function responseStatus(value) {
  const direct = dataField(value, 'status');
  if (direct !== undefined) return direct;
  try {
    if (typeof Response === 'function' && value instanceof Response) {
      return Object.getOwnPropertyDescriptor(Response.prototype, 'status').get.call(value);
    }
  } catch {}
  return undefined;
}

// Keep only the classification needed by the circuit breaker. Never forward the
// original error, response, request config or exception thrown by an accessor.
function classifyProviderError(original, provider) {
  const error = safeError('PROVIDER_FAILED');
  const response = dataField(original, 'response');
  const data = dataField(response, 'data');
  const body = dataField(original, 'body');
  const providerBody = dataField(original, 'error');
  const layers = [original, response, data, body, providerBody, dataField(data, 'error'),
    dataField(body, 'error'), dataField(providerBody, 'error')];
  const statuses = new Set();
  const reasons = new Set();
  let http400 = false;
  let creditBalanceExhausted = false;
  let claudeLowBalance = false;
  for (const layer of layers) {
    for (const name of ['status', 'statusCode', 'code']) {
      const raw = name === 'status' ? responseStatus(layer) : dataField(layer, name);
      const status = typeof raw === 'string' && /^[45]\d{2}$/u.test(raw) ? Number(raw) : raw;
      if (Number.isInteger(status) && status >= 400 && status <= 599) statuses.add(status);
      if (name !== 'code' && status === 400) http400 = true;
    }
    const code = dataField(layer, 'code');
    const type = dataField(layer, 'type');
    reasons.add(code);
    reasons.add(type);
    if (code === 'credit_balance_exhausted') creditBalanceExhausted = true;
    if (provider === 'claude' && type === 'invalid_request_error') {
      const message = dataField(layer, 'message');
      if (typeof message === 'string' && /^Your credit balance is too low\b/u.test(message)) claudeLowBalance = true;
    }
    try {
      const details = dataField(layer, 'details');
      if (Array.isArray(details)) {
        for (const index of Object.keys(details)) reasons.add(dataField(dataField(details, index), 'reason'));
      }
    } catch { /* Opaque nested data contributes no classification. */ }
  }
  if (statuses.size) {
    const priority = [402, 401].find(status => statuses.has(status));
    error.status = priority ?? statuses.values().next().value;
  }
  if (reasons.has('insufficient_quota') || creditBalanceExhausted ||
      (error.status === 400 && http400 && claudeLowBalance)) error.code = 'insufficient_quota';
  else if (reasons.has('invalid_api_key')) error.code = 'invalid_api_key';
  else if (['invalid_key', 'API_KEY_INVALID', 'authentication_error'].some(reason => reasons.has(reason))) {
    error.code = 'invalid_key';
  }
  return error;
}

// Diagnostic sinks and JSON-only adapter results receive a detached copy.
// Binary data, custom inspectors, getters, stack traces and cycles never cross.
// Diagnostics also mask credential-named fields; a provider answer keeps its own
// data structure and loses only key material, issued credentials and header credentials.
function detachedCopy(value, options) {
  const ancestors = new Set();
  function copy(item, credentialContainer = false) {
    if (typeof item === 'string') return maskedText(item, options);
    if (item == null || typeof item === 'boolean' || Number.isFinite(item)) return item;
    if (typeof item !== 'object' || ancestors.has(item) || ancestors.size >= 40) return mask;
    if (item instanceof Error) {
      const {code, status} = classifyProviderError(item);
      return status === undefined ? {code} : {code, status};
    }
    const array = Array.isArray(item);
    const prototype = Object.getPrototypeOf(item);
    if (!array && prototype !== Object.prototype && prototype !== null) return mask;
    ancestors.add(item);
    const result = array ? [] : {};
    for (const name of Object.keys(item)) {
      if (array && !/^(0|[1-9]\d*)$/u.test(name)) continue;
      if (name === '__proto__' || name === 'constructor' || name === 'prototype') continue;
      const field = Object.getOwnPropertyDescriptor(item, name);
      const normalized = name.replace(/[^a-z0-9]/giu, '').toLowerCase();
      const sensitive = sensitiveField.test(normalized);
      const nested = credentialContainer || normalized === 'headers' || normalized === 'auth';
      let clean;
      if (!field || !Object.hasOwn(field, 'value')) clean = mask;
      else if (options.diagnostics ? sensitive : issuedCredentialField.test(normalized)) clean = mask;
      else if (!options.diagnostics && credentialContainer && sensitive) clean = maskedHeader(normalized, field.value);
      else clean = copy(field.value, nested);
      Object.defineProperty(result, maskedText(name, options), {value: clean, enumerable: true, configurable: true, writable: true});
    }
    ancestors.delete(item);
    return result;
  }
  try { return copy(value); } catch { return mask; }
}

function maskDiagnostics(value) {
  return detachedCopy(value, {diagnostics: true});
}

// A provider answer returned to the member. `secrets` are key originals known to the vault.
function maskProviderResult(value, secrets = []) {
  return detachedCopy(value, {diagnostics: false, secrets: secrets.filter(s => typeof s === 'string' && s)});
}

function vaultSlot(memberId, provider) {
  if (typeof memberId !== 'string' || !memberId || memberId.length > 256 ||
      memberId !== memberId.trim() || /[\x00-\x1f\x7f]/u.test(memberId) || !formats.has(provider)) {
    throw safeError('INVALID_KEY_SCOPE');
  }
  return 'solio-byok-v1-' + createHash('sha256').update(JSON.stringify([memberId, provider])).digest('hex');
}

function validKey(provider, key) {
  // RegExp's end anchor can match before a terminal newline.
  return typeof key === 'string' && key.length <= 512 && key === key.trim() && formats.get(provider).test(key);
}

// Main process only. store.get/set/delete are synchronous; set atomically
// replaces one slot or throws. The store only handles opaque binary ciphertext.
// isKeyVerified is a synchronous lookup of the host's prior provider acceptance
// of this member's explicitly registered key. Saving a key confers no approval.
function createKeyVault({safeStorage, store, isKeyVerified, platform = process.platform}) {
  if (!store || ['get', 'set', 'delete'].some(method => typeof store[method] !== 'function')) {
    throw safeError('INVALID_CIPHERTEXT_STORE');
  }
  function requireProtection() {
    let ready = false;
    try {
      ready = safeStorage?.isEncryptionAvailable() === true &&
        (platform === 'win32' || platform === 'darwin' ||
        (platform === 'linux' && protectedLinuxBackends.has(safeStorage.getSelectedStorageBackend())));
    } catch { /* The keyring may have been locked or disconnected. */ }
    if (!ready) throw safeError('SECURE_STORAGE_UNAVAILABLE');
  }
  function saveKey(memberId, provider, key) {
    const slot = vaultSlot(memberId, provider);
    if (!validKey(provider, key)) throw safeError('INVALID_KEY_FORMAT');
    requireProtection();
    try {
      const ciphertext = safeStorage.encryptString(JSON.stringify({version: 1, slot, key}));
      if (!Buffer.isBuffer(ciphertext) || !ciphertext.length || ciphertext.length > 65536) throw Error();
      store.set(slot, ciphertext);
    } catch { throw safeError('KEY_WRITE_FAILED'); }
  }
  function load(memberId, provider) {
    const slot = vaultSlot(memberId, provider);
    if (typeof isKeyVerified !== 'function') throw safeError('KEY_UNAVAILABLE');
    requireProtection();
    try {
      const ciphertext = store.get(slot);
      if (!Buffer.isBuffer(ciphertext) || !ciphertext.length || ciphertext.length > 65536) throw Error();
      const saved = JSON.parse(safeStorage.decryptString(ciphertext));
      if (saved?.version !== 1 || saved.slot !== slot || !validKey(provider, saved.key)) throw Error();
      const fingerprint = createHash('sha256').update(saved.key, 'utf8').digest('hex');
      const verified = isKeyVerified({memberId, provider, fingerprint});
      // An accidentally async lookup is never authority, even when it resolves true.
      if (isPromise(verified)) verified.catch(() => {});
      if (verified !== true) throw Error();
      return saved.key;
    } catch { throw safeError('KEY_UNAVAILABLE'); }
  }
  function hasUsableKey(memberId, provider) {
    try { load(memberId, provider); return true; } catch { return false; }
  }
  async function withKey(memberId, provider, invoke) {
    const key = load(memberId, provider);
    try { return maskProviderResult(await invoke(key), [key]); }
    catch (error) { throw classifyProviderError(error, provider); }
  }
  function removeKey(memberId, provider) {
    const slot = vaultSlot(memberId, provider);
    try { store.delete(slot); } catch { throw safeError('KEY_DELETE_FAILED'); }
  }
  return Object.freeze({saveKey, hasUsableKey, withKey, removeKey});
}

module.exports = {createKeyVault, maskDiagnostics, maskProviderResult, classifyProviderError, GEMINI_AQ_PATTERN};
