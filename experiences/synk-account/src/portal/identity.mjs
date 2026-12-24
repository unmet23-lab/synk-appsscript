export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PREFIXED_UUID_PATTERN = /^[a-z0-9._-]+:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;
const CANONICAL_PREFIXED_UUID_PATTERN = /^(?:synk|account):([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

export function isPlainBindingRecord(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function extractUuidString(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (UUID_PATTERN.test(trimmed)) {
    return trimmed.toLowerCase();
  }
  const prefixed = PREFIXED_UUID_PATTERN.exec(trimmed);
  if (prefixed) {
    return prefixed[1].toLowerCase();
  }
  return null;
}

function decodeBase64UrlUtf8(segment) {
  if (typeof segment !== 'string' || !segment) return null;
  const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padLength = (4 - (normalized.length % 4)) % 4;
  const padded = normalized + '='.repeat(padLength);
  try {
    if (typeof globalThis.atob === 'function') {
      const binary = globalThis.atob(padded);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) {
        bytes[i] = binary.charCodeAt(i);
      }
      if (typeof TextDecoder === 'function') {
        return new TextDecoder().decode(bytes);
      }
      return binary;
    }
    if (typeof globalThis.Buffer?.from === 'function') {
      return globalThis.Buffer.from(padded, 'base64').toString('utf8');
    }
  } catch {
    return null;
  }
  return null;
}

function decodeJwtSubUuid(rawToken) {
  if (typeof rawToken !== 'string') return null;
  const parts = rawToken.trim().split('.');
  if (parts.length !== 3) return null;
  const jsonText = decodeBase64UrlUtf8(parts[1]);
  if (!jsonText) return null;
  try {
    const payload = JSON.parse(jsonText);
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null;
    return extractUuidString(payload.sub);
  } catch {
    return null;
  }
}

function extractCanonicalUuidString(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (UUID_PATTERN.test(trimmed)) {
    return trimmed.toLowerCase();
  }
  const prefixed = CANONICAL_PREFIXED_UUID_PATTERN.exec(trimmed);
  if (prefixed) {
    return prefixed[1].toLowerCase();
  }
  return null;
}

function collectConsistentUuid(candidates) {
  let found = null;
  for (const item of candidates) {
    const parsed = extractUuidString(item);
    if (!parsed) continue;
    if (found === null) {
      found = parsed;
    } else if (found !== parsed) {
      return { uuid: null, conflict: true };
    }
  }
  return { uuid: found, conflict: false };
}

function collectCanonicalSynkIdentity(candidates) {
  let token = null;
  let uuid = null;
  for (const item of candidates) {
    if (item === null || item === undefined) continue;
    if (typeof item !== 'string') {
      return { token: null, uuid: null, conflict: true };
    }
    const trimmed = item.trim();
    if (!trimmed) continue;
    const parsedUuid = extractCanonicalUuidString(trimmed);
    const normalizedToken = parsedUuid || trimmed;
    if (token === null) {
      token = normalizedToken;
      uuid = parsedUuid;
    } else if (token !== normalizedToken) {
      return { token: null, uuid: null, conflict: true };
    }
  }
  return { token, uuid, conflict: false };
}

function extractNormalizedEmail(value) {
  return typeof value === 'string' && value.trim() ? value.trim().toLowerCase() : '';
}

function hasNonEmptyTokenString(record, keys) {
  if (!isPlainBindingRecord(record)) return false;
  return keys.some(key => typeof record[key] === 'string' && record[key].trim().length > 0);
}

function hasMalformedExplicitAccessToken(record) {
  if (!isPlainBindingRecord(record)) return false;
  for (const key of ['access_token', 'accessToken']) {
    if (Object.prototype.hasOwnProperty.call(record, key) && record[key] !== undefined) {
      if (typeof record[key] !== 'string' || !record[key].trim()) {
        return true;
      }
    }
  }
  return false;
}

function hasValidStoredSessionShape(
  parsedSession,
  { hasCanonicalToken = false, hasAuthUuid = false } = {},
) {
  if (!isPlainBindingRecord(parsedSession)) return false;
  if (
    parsedSession.session !== undefined
    && parsedSession.session !== null
    && !isPlainBindingRecord(parsedSession.session)
  ) {
    return false;
  }
  if (
    parsedSession.user !== undefined
    && parsedSession.user !== null
    && !isPlainBindingRecord(parsedSession.user)
  ) {
    return false;
  }
  if (
    parsedSession.session?.user !== undefined
    && parsedSession.session?.user !== null
    && !isPlainBindingRecord(parsedSession.session.user)
  ) {
    return false;
  }
  if (
    hasMalformedExplicitAccessToken(parsedSession)
    || hasMalformedExplicitAccessToken(parsedSession.session)
  ) {
    return false;
  }
  const tokenKeys = ['access_token', 'accessToken', 'id_token', 'idToken'];
  const hasToken =
    hasNonEmptyTokenString(parsedSession, tokenKeys)
    || hasNonEmptyTokenString(parsedSession.session, tokenKeys);
  return hasToken || hasCanonicalToken || hasAuthUuid;
}

export function extractVerifiedSynkId({
  identity,
  rawSessionString = null,
  account = null,
  isAccountBound = null,
  storageError = false,
} = {}) {
  if (storageError === true) {
    return { synkId: null, mismatch: true };
  }
  if (!identity || typeof identity !== 'object' || Array.isArray(identity)) {
    return { synkId: null, mismatch: false };
  }
  if (identity.signedIn !== true || identity.status !== 'signed-in') {
    return { synkId: null, mismatch: false };
  }
  if (
    (identity.user !== undefined && identity.user !== null && !isPlainBindingRecord(identity.user))
    || (identity.account !== undefined && identity.account !== null && !isPlainBindingRecord(identity.account))
  ) {
    return { synkId: null, mismatch: true };
  }
  if (
    isAccountBound === false
    || (
      account !== null
      && account !== undefined
      && (
        typeof account !== 'object'
        || (
          account.isAccountBound !== undefined
          && account.isAccountBound !== null
          && typeof account.isAccountBound !== 'function'
        )
      )
    )
  ) {
    return { synkId: null, mismatch: true };
  }

  const identityCanonical = collectCanonicalSynkIdentity([
    identity.synkId,
    identity.synk_user_id,
    identity.accountId,
    identity.accountKey,
    identity.user?.synkId,
    identity.user?.synk_user_id,
    identity.user?.accountId,
    identity.account?.synk_user_id,
    identity.account?.synkId,
    identity.account?.accountId,
  ]);
  if (
    identityCanonical.conflict
    || !identityCanonical.token
    || identityCanonical.token === 'anonymous-local'
  ) {
    return { synkId: null, mismatch: true };
  }

  const boundCheckFn = typeof isAccountBound === 'function'
    ? isAccountBound
    : typeof account?.isAccountBound === 'function'
      ? id => account.isAccountBound(id)
      : null;

  let isProvenBound = false;
  if (boundCheckFn) {
    const rawAccountId = typeof identity.accountId === 'string' && identity.accountId.trim()
      ? identity.accountId.trim()
      : identityCanonical.token;
    let boundOk = false;
    try {
      boundOk = boundCheckFn(rawAccountId) === true;
    } catch {
      boundOk = false;
    }
    if (!boundOk) {
      return { synkId: null, mismatch: true };
    }
    isProvenBound = true;
  }

  const identityAuthScan = collectConsistentUuid([
    identity.userId,
    identity.sub,
    identity.user?.id,
    identity.user?.sub,
  ]);
  if (identityAuthScan.conflict) {
    return { synkId: null, mismatch: true };
  }
  if (
    !isProvenBound
    && identityAuthScan.uuid
    && (!identityCanonical.uuid || identityAuthScan.uuid !== identityCanonical.uuid)
  ) {
    return { synkId: null, mismatch: true };
  }

  if (rawSessionString === null || rawSessionString === undefined) {
    return { synkId: identityCanonical.uuid, mismatch: false };
  }

  if (typeof rawSessionString !== 'string' || !rawSessionString.trim()) {
    return { synkId: null, mismatch: true };
  }

  let parsedSession = null;
  try {
    parsedSession = JSON.parse(rawSessionString);
  } catch {
    return { synkId: null, mismatch: true };
  }

  if (!isPlainBindingRecord(parsedSession)) {
    return { synkId: null, mismatch: true };
  }

  const sessionCanonical = collectCanonicalSynkIdentity([
    parsedSession.synkId,
    parsedSession.synk_user_id,
    parsedSession.accountId,
    parsedSession.accountKey,
    parsedSession.user?.synkId,
    parsedSession.user?.synk_user_id,
    parsedSession.user?.accountId,
    parsedSession.session?.synkId,
    parsedSession.session?.synk_user_id,
    parsedSession.session?.accountId,
    parsedSession.session?.accountKey,
  ]);
  if (sessionCanonical.conflict) {
    return { synkId: null, mismatch: true };
  }
  if (sessionCanonical.token && sessionCanonical.token !== identityCanonical.token) {
    return { synkId: null, mismatch: true };
  }

  const sessionAuthScan = collectConsistentUuid([
    parsedSession.userId,
    parsedSession.sub,
    parsedSession.user?.id,
    parsedSession.user?.sub,
    parsedSession.session?.userId,
    parsedSession.session?.sub,
    parsedSession.session?.user?.id,
    parsedSession.session?.user?.sub,
    decodeJwtSubUuid(parsedSession.idToken),
    decodeJwtSubUuid(parsedSession.id_token),
    decodeJwtSubUuid(parsedSession.accessToken),
    decodeJwtSubUuid(parsedSession.access_token),
    decodeJwtSubUuid(parsedSession.session?.idToken),
    decodeJwtSubUuid(parsedSession.session?.id_token),
    decodeJwtSubUuid(parsedSession.session?.accessToken),
    decodeJwtSubUuid(parsedSession.session?.access_token),
  ]);
  if (sessionAuthScan.conflict) {
    return { synkId: null, mismatch: true };
  }
  if (
    identityAuthScan.uuid
    && sessionAuthScan.uuid
    && identityAuthScan.uuid !== sessionAuthScan.uuid
  ) {
    return { synkId: null, mismatch: true };
  }

  if (!hasValidStoredSessionShape(parsedSession, {
    hasCanonicalToken: Boolean(sessionCanonical.token),
    hasAuthUuid: Boolean(sessionAuthScan.uuid),
  })) {
    return { synkId: null, mismatch: true };
  }

  if (!isProvenBound) {
    if (
      sessionAuthScan.uuid
      && (!identityCanonical.uuid || sessionAuthScan.uuid !== identityCanonical.uuid)
    ) {
      return { synkId: null, mismatch: true };
    }

    const sessionEmail = extractNormalizedEmail(
      parsedSession.user?.email ?? parsedSession.email ?? parsedSession.session?.user?.email,
    );
    const liveEmail = extractNormalizedEmail(identity.email ?? identity.user?.email);
    if (sessionEmail && liveEmail && sessionEmail !== liveEmail) {
      return { synkId: null, mismatch: true };
    }

    if (!sessionCanonical.token && !sessionAuthScan.uuid) {
      return { synkId: null, mismatch: true };
    }
  }

  return {
    synkId: identityCanonical.uuid,
    mismatch: false,
  };
}

export function generateMemoryUuid(cryptoRef) {
  const targetCrypto = cryptoRef || globalThis.crypto;
  if (targetCrypto && typeof targetCrypto.randomUUID === 'function') {
    const generated = targetCrypto.randomUUID();
    if (typeof generated === 'string' && UUID_PATTERN.test(generated)) {
      return generated.toLowerCase();
    }
  }
  if (targetCrypto && typeof targetCrypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    targetCrypto.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }
  throw new Error('암호화 난수 생성기를 사용할 수 없어요.');
}
