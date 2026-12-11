const AXES = [
  'analytical_depth', 'brevity_density', 'directness_push', 'energy', 'humor',
  'structure_accountability', 'warmth',
];
const FORBIDDEN_KEYS = new Set([
  'text', 'raw', 'rawtext', 'freetext', 'inputtext', 'usertext', 'chattext', 'conversation', 'history',
  'message', 'messages', 'prompt', 'prompts', 'memo', 'memos', 'note', 'notes', 'transcript', 'email',
  'phone', 'phonenumber', 'name', 'fullname', 'firstname', 'lastname', 'username', 'displayname',
  'address', 'content', 'comment', 'comments', 'description', 'utterance', 'body', 'password', 'secret',
  'userid', 'accountid', 'studentid', 'sessionid', 'birthday', 'birthdate', 'ssn',
]);
const FIELD_KEY = /^[\p{L}\p{N}_.:/-]{1,160}$/u;
const STATE_ID = /^[a-z0-9][a-z0-9_.:/-]{0,159}$/i;
const stateError = code => Object.assign(new Error(code), { code });

function numericSnapshot(value, ancestors) {
  if (typeof value === 'string') {
    if (value.length > 160) throw stateError('STATE_RAW_TEXT_FORBIDDEN');
    return undefined;
  }
  if (value === null || typeof value === 'boolean' || Number.isFinite(value)) return value;
  if (value === undefined) return undefined;
  if (typeof value !== 'object' || ancestors.has(value)) throw stateError('INVALID_STATE_VALUE');
  if (ancestors.size >= 64) throw stateError('INVALID_STATE_VALUE');
  const isArray = Array.isArray(value);
  const prototype = Object.getPrototypeOf(value);
  if (!isArray && prototype !== Object.prototype && prototype !== null) throw stateError('INVALID_STATE_VALUE');
  ancestors.add(value);
  const fields = [];
  for (const [key, descriptor] of Object.entries(Object.getOwnPropertyDescriptors(value)).sort(([a], [b]) => a < b ? -1 : Number(a > b))) {
    if (!descriptor.enumerable) continue;
    if (!FIELD_KEY.test(key) || FORBIDDEN_KEYS.has(key.replace(/[^a-z0-9]/gi, '').toLowerCase())) {
      throw stateError('STATE_RAW_TEXT_FORBIDDEN');
    }
    if (!Object.hasOwn(descriptor, 'value')) throw stateError('INVALID_STATE_VALUE');
    const cleaned = numericSnapshot(descriptor.value, ancestors);
    if (cleaned !== undefined) fields.push([key, cleaned]);
  }
  ancestors.delete(value);
  return isArray ? fields.sort(([a], [b]) => Number(a) - Number(b)).map(([, entry]) => entry) : Object.fromEntries(fields);
}

export function compileCortexState(input = {}) {
  const { atlas, motif, context } = numericSnapshot(input, new Set());
  // Domain and surface are code identifiers. Free-form strings cannot enter any snapshot.
  const ids = {};
  for (const key of ['domain', 'surface']) {
    const value = Object.getOwnPropertyDescriptor(input, key)?.value;
    if (value != null && (typeof value !== 'string' || !STATE_ID.test(value))) {
      throw stateError('STATE_RAW_TEXT_FORBIDDEN');
    }
    ids[key] = value ?? null;
  }
  const axes = {};
  for (const axis of AXES) {
    const value = motif?.[axis];
    if (Number.isFinite(value)) axes[axis] = Math.round(Math.min(1, Math.max(0, value)) * 10_000) / 10_000;
  }
  const state = {
    atlas: atlas ?? null,
    context: context ?? null,
    domain: ids.domain,
    motif: motif == null ? null : axes,
    schema: 'synk-cortex-state/v1',
    surface: ids.surface,
  };
  if (new TextEncoder().encode(JSON.stringify(state)).length > 8192) {
    throw stateError('STATE_VECTOR_TOO_LARGE');
  }
  return state;
}
