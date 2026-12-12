import Contract from '../../../atlas/member-understanding-contract.js';
import Statement from './member-statement-contract.cjs';
import { PERSONA_AXES, PACKET_INTENTS, COMPARTMENTS, SENSITIVITY_TAGS } from '../../../packages/motif/src/constants.mjs';

// Explicit member confirmations/corrections only. Observed app/learning data and
// the older member-insight document remain independently authorized resources.
export const MEMBER_UNDERSTANDING_LIMITS = Object.freeze({ reviews: 50, overrides: 50, statements: 20, note: 200, maxBytes: 64 * 1024 });
const invalid = () => { throw Object.assign(new TypeError('확인·수정한 성향 정보의 형식을 확인해 주세요.'), { code: 'INVALID_PERSONAL_STATE' }); };
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value)
  && [Object.prototype, null].includes(Object.getPrototypeOf(value));
const exact = (value, keys) => object(value) && Reflect.ownKeys(value).length === keys.length
  && keys.every(key => Object.hasOwn(value, key) && Object.getOwnPropertyDescriptor(value, key).enumerable
    && Object.hasOwn(Object.getOwnPropertyDescriptor(value, key), 'value'));
const list = (value, max) => Array.isArray(value) && value.length <= max && Reflect.ownKeys(value).length === value.length + 1
  && Object.keys(value).length === value.length && Object.keys(value).every((key, index) => key === String(index)
    && Object.hasOwn(Object.getOwnPropertyDescriptor(value, key), 'value'));
const uuid = value => typeof value === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(value);
const iso = value => typeof value === 'string' && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
const validNote = value => typeof value === 'string' && [...value].length <= MEMBER_UNDERSTANDING_LIMITS.note
  && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]|[\uD800-\uDFFF]/u.test(value);
function clock(value) { if (iso(value)) return Date.parse(value);if (Number.isSafeInteger(value) && Math.abs(value) <= 8640000000000000) return value;invalid(); }
function facet(id) { try { if (!Contract.understandingFacet(id)) invalid(); } catch { invalid(); }return id; }
export function emptyMemberUnderstanding() { return { version: 1, reviews: [], overrides: [] }; }
const emptyFor = version => version >= 2 ? { version, reviews: [], overrides: [], statements: [] } : emptyMemberUnderstanding();

export function validateMemberUnderstanding(value, { now = Date.now(), enforceTime = false } = {}) {
  const version = object(value) && Object.getOwnPropertyDescriptor(value, 'version')?.value;
  if (![1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14].includes(version) || !exact(value, version >= 2 ? ['version', 'reviews', 'overrides', 'statements'] : ['version', 'reviews', 'overrides'])
    || !list(value.reviews, MEMBER_UNDERSTANDING_LIMITS.reviews) || !list(value.overrides, MEMBER_UNDERSTANDING_LIMITS.overrides)
    || version >= 2 && !list(value.statements, MEMBER_UNDERSTANDING_LIMITS.statements)) invalid();
  const ids = new Set(), cutoff = enforceTime ? clock(now) : null;
  const rows = (items, kind) => {
    const facets = new Set();
    return items.map(row => {
      const fields = kind === 'review' ? ['id', 'facetId', 'verdict', 'claim', 'note', 'at'] : ['id', 'facetId', 'values', 'note', 'at'];
      if (!exact(row, fields) || !uuid(row.id) || ids.has(row.id.toLowerCase()) || !iso(row.at)
        || enforceTime && Date.parse(row.at) > cutoff || !validNote(row.note) || facets.has(row.facetId)) invalid();
      facet(row.facetId);ids.add(row.id.toLowerCase());facets.add(row.facetId);
      let checked;
      try {
        if (kind === 'review') {
          if (!['agree', 'disagree', 'contextual'].includes(row.verdict)) invalid();
          const claim = Contract.validateUnderstandingClaim(row.claim, { facetId: row.facetId });
          // A review cannot predate the bounded evidence it explicitly reviews.
          if (Date.parse(claim.to) > Date.parse(row.at)) invalid();
          checked = { verdict: row.verdict, claim };
        } else {
          if (!list(row.values, 5)) invalid();
          checked = { values: Contract.validateUnderstandingValues(row.facetId, row.values) };
        }
      } catch { invalid(); }
      // Notes are preserved literally for escaped display only. They never
      // become a rule, inferred topic, original observation, or LLM instruction.
      return { id: row.id.toLowerCase(), facetId: row.facetId, ...checked, note: row.note, at: row.at };
    });
  };
  const result = { version, reviews: rows(value.reviews, 'review'), overrides: rows(value.overrides, 'override') };
  if (version >= 2) result.statements = value.statements.map(row => {
    let checked;try { checked = Statement.validateMemberStatement(row, { now, enforceTime }); } catch { invalid(); }
    if (Number(checked.parserVersion.split('-').at(-1)) + 1 > version) invalid();
    if (!uuid(checked.id) || ids.has(checked.id.toLowerCase())) invalid();
    ids.add(checked.id.toLowerCase());return { ...checked, id: checked.id.toLowerCase() };
  });
  if (new TextEncoder().encode(JSON.stringify(result)).length > MEMBER_UNDERSTANDING_LIMITS.maxBytes) invalid();
  return result;
}

export function updateMemberUnderstanding(value, action, now = Date.now()) {
  const current = validateMemberUnderstanding(value);
  if (!object(action)) invalid();
  if (action.type === 'clear') { if (!exact(action, ['type'])) invalid();return emptyFor(current.version); }
  if (action.type === 'remove-statement') {
    if (!exact(action, ['type', 'id']) || !uuid(action.id)) invalid();
    return current.version >= 2 ? { ...current, statements: current.statements.filter(row => row.id !== action.id.toLowerCase()) } : current;
  }
  if (action.type === 'statement') {
    if (!exact(action, ['type', 'value', 'replaceId']) || action.replaceId !== null && !uuid(action.replaceId)) invalid();
    const row = validateMemberUnderstanding({ ...emptyFor(14), statements: [action.value] }, { now, enforceTime: true }).statements[0];
    const replaceId = action.replaceId?.toLowerCase() || null, statements = current.statements || [];
    if (replaceId === row.id) invalid();
    const existing = [...current.reviews, ...current.overrides, ...statements].find(item => item.id === row.id);
    if (existing) {
      if (JSON.stringify(existing) !== JSON.stringify(row) || replaceId && statements.some(item => item.id === replaceId)) invalid();
      return current;
    }
    if (replaceId && !statements.some(item => item.id === replaceId)) invalid();
    const version = Math.max(current.version, { 'member-statement-ko-1': 2, 'member-statement-ko-2': 3, 'member-statement-ko-3': 4, 'member-statement-ko-4': 5, 'member-statement-ko-5': 6, 'member-statement-ko-6': 7, 'member-statement-ko-7': 8, 'member-statement-ko-8': 9, 'member-statement-ko-9': 10, 'member-statement-ko-10': 11, 'member-statement-ko-11': 12, 'member-statement-ko-12': 13, 'member-statement-ko-13': 14 }[row.parserVersion]);
    return validateMemberUnderstanding({ ...current, version, statements: [...statements.filter(item => item.id !== replaceId), row]
      .sort((a, b) => a.confirmedAt.localeCompare(b.confirmedAt) || a.id.localeCompare(b.id, 'en')) }, { now, enforceTime: true });
  }
  if (['remove-review', 'remove-override'].includes(action.type)) {
    if (!exact(action, ['type', 'facetId'])) invalid();facet(action.facetId);
    const key = action.type === 'remove-review' ? 'reviews' : 'overrides';
    return { ...current, [key]: current[key].filter(row => row.facetId !== action.facetId) };
  }
  if (!['review', 'override'].includes(action.type) || !exact(action, ['type', 'value'])) invalid();
  const key = action.type === 'review' ? 'reviews' : 'overrides';
  const row = validateMemberUnderstanding({ ...emptyMemberUnderstanding(), [key]: [action.value] }, { now, enforceTime: true })[key][0];
  const existing = [...current.reviews, ...current.overrides].find(item => item.id === row.id);
  if (existing) { if (JSON.stringify(existing) !== JSON.stringify(row)) invalid();return current; }
  return validateMemberUnderstanding({ ...current, [key]: [...current[key].filter(item => item.facetId !== row.facetId), row]
    .sort((a, b) => a.facetId.localeCompare(b.facetId, 'en')) }, { now, enforceTime: true });
}
// ---------- packages/motif bridge (synk-cortex-motif-bridge/v1) ----------
// The web member-understanding store stays the source of explicit member
// confirmations. These adapters only project validated rows onto the motif
// vocabulary (PERSONA_AXES, PACKET_INTENTS, COMPARTMENTS) so both sides read one
// schema. Notes and statement text/quotes are never copied into a signal: they
// stay display-only and can never become a rule, topic or model instruction.
export const MEMBER_MOTIF_SCHEMA_VERSION = 'synk-cortex-motif-bridge/v1';
// Explicit interest/support confirmations are everyday taste, never sensitive raw data.
const BRIDGE_SENSITIVITY = SENSITIVITY_TAGS.includes('daily_taste') ? 'daily_taste' : invalid();
const MOTIF_SUBJECT = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/;
const TOPIC_INTENTS = Object.freeze({
  'travel-planning': 'routine_life', 'travel-food': 'routine_life', 'travel-stay': 'routine_life',
  'career-interview': 'work_biz', 'career-planning': 'work_biz', 'content-video': 'writing_shortform',
  'content-design': 'writing_shortform', 'ai-tools': 'work_biz', 'work-collaboration': 'work_biz',
  'reading-books': 'study', music: 'routine_life', exercise: 'routine_life', cooking: 'routine_life',
  photography: 'routine_life', games: 'routine_life', nature: 'routine_life',
});
const STATEMENT_FIELD_INTENTS = Object.freeze({
  support: 'study', explanation: 'study', 'explanation-detail': 'study', 'practice-mode': 'study',
  topic: 'routine_life', communication: 'relation_philosophy', decision: 'relation_philosophy', 'work-style': 'work_biz',
});
const FACET_INTENTS = Object.freeze({
  'usage-repeat': 'routine_life', 'practice-mode': 'study', 'practice-response': 'study',
  'learning-topic': 'study', support: 'study', explanation: 'study',
});
// Majority vote with PACKET_INTENTS order as the deterministic tie-break.
function pickIntent(intents, fallback) {
  const counts = new Map();
  for (const intent of intents) if (PACKET_INTENTS.includes(intent)) counts.set(intent, (counts.get(intent) || 0) + 1);
  let best = null;
  for (const intent of PACKET_INTENTS) if (counts.has(intent) && (best === null || counts.get(intent) > counts.get(best))) best = intent;
  return best || fallback;
}
function facetIntent(facetId, values) {
  if (facetId === 'topics') return pickIntent(values.map(value => TOPIC_INTENTS[value]), 'routine_life');
  return FACET_INTENTS[facetId.startsWith('learning-topic:') ? 'learning-topic' : facetId] || 'study';
}
function bridgeCompartment(compartmentId) {
  if (!COMPARTMENTS.includes(compartmentId)) invalid();
  return compartmentId;
}
const bySignal = (a, b) => a.sourceKind.localeCompare(b.sourceKind, 'en') || a.facetId.localeCompare(b.facetId, 'en') || a.id.localeCompare(b.id, 'en');

export function memberUnderstandingToMotifBridge(understanding, { subjectId = 'local-subject', compartmentId = 'personal' } = {}) {
  if (typeof subjectId !== 'string' || !MOTIF_SUBJECT.test(subjectId)) invalid();
  const compartment = bridgeCompartment(compartmentId);
  const current = validateMemberUnderstanding(understanding);
  const signals = [
    ...current.reviews.map(row => ({
      id: row.id, sourceKind: 'review', facetId: row.facetId,
      intent: facetIntent(row.facetId, [row.claim.reference]),
      // Keep both the reviewed reference and its value so motif consumers do not lose the detail (empty values dropped, duplicates removed).
      values: [...new Set([row.claim.reference, row.claim.value].filter(v => v !== undefined && v !== null && v !== '').map(String))],
      verdict: row.verdict, confirmedAt: row.at,
    })),
    ...current.overrides.map(row => ({
      id: row.id, sourceKind: 'override', facetId: row.facetId,
      intent: facetIntent(row.facetId, row.values),
      values: [...row.values], verdict: 'override', confirmedAt: row.at,
    })),
    ...(current.statements || []).map(row => {
      // Only the parsed, closed-vocabulary meaning survives. text and evidence quotes stay behind.
      const values = row.meanings.map(m => `${m.field}=${m.value}:${m.polarity}${m.condition ? `@${m.condition}` : ''}`).sort();
      return {
        id: row.id, sourceKind: 'statement', facetId: `statement:${row.parserVersion}`,
        intent: pickIntent(row.meanings.map(m => STATEMENT_FIELD_INTENTS[m.field]), 'study'),
        values, verdict: 'confirmed', confirmedAt: row.confirmedAt,
      };
    }),
  ].sort(bySignal);
  return {
    schema: MEMBER_MOTIF_SCHEMA_VERSION, sourceVersion: current.version, subjectId, compartmentId: compartment,
    sensitivityTag: BRIDGE_SENSITIVITY, supportedAxes: [...PERSONA_AXES], supportedIntents: [...PACKET_INTENTS], signals,
  };
}

const finiteAxis = value => typeof value === 'number' && Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : null;
export function projectMotifFoldToUnderstandingSummary(foldedMotif, understanding = emptyMemberUnderstanding()) {
  if (!object(foldedMotif)) invalid();
  const current = validateMemberUnderstanding(understanding);
  // foldLedger() state uses snake_case (persona.p_core, compartment_id, blocked_topics); a pre-projected
  // { axes, activeCategory, blockedTopics, compartmentId } view is accepted as well.
  const persona = object(foldedMotif.persona) ? foldedMotif.persona : {};
  const rawAxes = object(foldedMotif.axes) ? foldedMotif.axes : object(persona.p_core) ? persona.p_core : {};
  const axes = {};
  for (const axis of PERSONA_AXES) { const value = finiteAxis(Object.hasOwn(rawAxes, axis) ? rawAxes[axis] : null); if (value !== null) axes[axis] = value; }
  const category = foldedMotif.activeCategory ?? persona.active_chat_category_id ?? null;
  const rawBlocked = Array.isArray(foldedMotif.blockedTopics) ? foldedMotif.blockedTopics
    : object(foldedMotif.blocked_topics) ? Object.keys(foldedMotif.blocked_topics) : [];
  const blockedTopics = [...new Set(rawBlocked.filter(topic => typeof topic === 'string' && topic.trim()).map(topic => topic.trim()))].sort();
  return {
    schema: MEMBER_MOTIF_SCHEMA_VERSION,
    compartmentId: bridgeCompartment(foldedMotif.compartmentId ?? foldedMotif.compartment_id ?? 'personal'),
    axes, activeCategory: typeof category === 'string' && category ? category : null, blockedTopics,
    confirmedCounts: { reviews: current.reviews.length, overrides: current.overrides.length, statements: (current.statements || []).length },
  };
}
