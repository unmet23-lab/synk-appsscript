// SYNK Filter 저장 (WaveC v0.6 2.6절)
// - 기본은 순수 JavaScript 메모리. pagehide 때 즉시 0바이트로 비우고 localStorage는 1바이트도 쓰지 않는다.
// - Web Locks(navigator.locks)가 있는 브라우저에서만 「이 기기에 기록 남기기」 Opt-in(persistLocal: true)으로 localStorage를 켠다.
//   쓰기는 navigator.locks.request('synk.filter.v1.write', …) 안에서 단일 번들 읽기-수정-쓰기로 직렬화하고,
//   잠금 안에서 최신 meta를 다시 읽어 다른 탭이 끄거나 주체를 바꿨으면 쓰지 않는다.
// - 기기에 쓰는 번들은 민감 목표 · 민감 항목(과 그 결정 · 본 기록 · 피드백)을 뺀 사본(stripSensitiveForDisk). 민감 자료는 메모리에만.
// - 저장 전 재귀 닫힌 모양 검사(모르는 필드, lede · features · pastedText → VALUE)와 문자열마다 R3 평문 신원 번호 차단
// - 익명 → 로그인 3선택(메모리 모드 2선택), 명시적 로그아웃의 「이 기기 기록 함께 지우기」 vs 세션 만료 비삭제, 전환마다 wipeEpoch + 1
// - 지우기는 synk.filter.v1. 접두 열쇠만. 다른 체험의 열쇠는 건드리지 않는다(wipeAll만 접두로 걸러 열거한다).
// - report(code, numbers): 닫힌 코드와 숫자만. 문자열 인자는 VALUE.
// DOM 의존 없음(localStorage · locks · window를 주입받는다).

import { hasPlainIdNumber } from '../vendor/synk-pii-rules.mjs';
import { dayKeyOf } from './budget.mjs';
import { normalizeStoredMains } from './cap3-selector.mjs';
import { titleHash } from './dedupe.mjs';

export const STORE = Object.freeze({
  META_KEY: 'synk.filter.v1.meta',
  PREFIX: 'synk.filter.v1.',
  LOCK: 'synk.filter.v1.write',
  COMPARTMENT: 'personal',
  BUNDLE_FIELDS: Object.freeze(['rev', 'profile', 'ruleExceptions', 'rescuedPairs', 'days', 'seen', 'feedback']),
  META_FIELDS: Object.freeze(['subjectId', 'anonSubjectId', 'persistLocal', 'createdAt', 'wipeEpoch', 'activeCompartment']),
  FORBIDDEN_FIELDS: Object.freeze(['lede', 'features', 'pastedText', 'body', 'html']),
  DAYS_KEEP: 7, GOALS_MAX: 3, SEEN_MAX: 2000, FEEDBACK_MAX: 500, EXCEPTIONS_MAX: 50, PAIRS_MAX: 200, SEEN_DAYS: 14, FEEDBACK_DAYS: 180,
});
export const bundleKey = (subjectId) => `${STORE.PREFIX}${subjectId}.${STORE.COMPARTMENT}.bundle`;
const randHex = (rng, n) => Array.from({ length: n }, () => Math.floor(rng() * 16).toString(16)).join('');
const clone = (v) => JSON.parse(JSON.stringify(v));
const DAY_MS = 86400000;
/** dayKey를 n일 옮긴다(YYYY-MM-DD). */
export const shiftDays = (dayKey, n) => new Date(Date.parse(`${dayKey}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);

export const emptyBundle = () => ({ rev: 0, profile: { goals: [], pairBumps: {}, pairCounts: {}, mainLog: [], persistMetrics: false }, ruleExceptions: [], rescuedPairs: [], days: {}, seen: [], feedback: [] });

/** 번들 → 채점기 프로필(사건 로그 · 전용 예외 · 분리 쌍 배열을 합친 보기) */
export function profileOf(bundle) {
  const b = bundle || emptyBundle();
  return { ...(b.profile || {}), feedback: b.feedback || [], ruleExceptions: b.ruleExceptions || [], rescuedPairs: b.rescuedPairs || [] };
}
/** 채점기 프로필 → 번들 칸으로 나눠 넣는다. */
export function withProfile(bundle, profile) {
  const { feedback = [], ruleExceptions = [], rescuedPairs = [], ...rest } = profile || {};
  return { ...bundle, profile: rest, feedback, ruleExceptions, rescuedPairs };
}

// ── 재귀 닫힌 모양 ──
// 'p': 문자열 · 유한한 숫자 · 참거짓 · null, 'num': 유한한 숫자 · null. 모든 칸은 null을 허용하고, 빠진 칸은 괜찮다.
const obj = (fields) => ({ t: 'obj', fields });
const arr = (of, max = Infinity) => ({ t: 'arr', of, max });
const map = (of, keyRe = null) => ({ t: 'map', of, keyRe });
const P = 'p', STR = 'str';
const fieldsOf = (names, spec = P) => Object.fromEntries(names.map((n) => [n, spec]));
const DATE_HIT = obj(fieldsOf(['iso', 'daysDiff', 'kind']));
const STATS = obj({ ...fieldsOf(['chars', 'uniq3Ratio', 'fillerPer1k', 'hasByline', 'hasDate', 'citations', 'isAccessibleForFree', 'nosnippet']), promoFlags: obj(fieldsOf(['inTitle', 'inLead', 'inTail'])) });
const SCORE_TERMS = obj({
  terms: arr(obj({ term: P, zones: arr(P) })),
  signals: obj({ sentenceActionTerms: arr(obj({ kind: P, coTerms: arr(P) })), dateHit: DATE_HIT, has3Entities: P }),
  stats: STATS,
  ledeSimHash: P,
});
const DECISION = obj({
  ...fieldsOf(['itemId', 'decision', 'reasonCode', 'clusterRef', 'goalId', 'kind', 'userAction', 'pinnedByUser', 'wasMainToday',
    'itemKind', 'sourceKey', 'title', 'siteName', 'url', 'displayUrl', 'publishedAt', 'sensitivity', 'thirdParty', 'urlVerdict', 'fetchState', 'dayKey', 'enteredAt', 'diskSafe']),
  ruleIds: arr(P), sensitiveGoalIds: arr(STR),
  score: obj(fieldsOf(['S', 'G', 'G_base', 'A', 'U', 'N'])),
  explain: obj({ goalTerms: arr(P), actionTerms: arr(P), topTerms: arr(P), dateHit: DATE_HIT }),
  perGoal: map(P),
  scoreTerms: SCORE_TERMS,
  cardPreview: obj({ kind: P, facts: arr(P) }),
  n: 'num',
});
const GOAL = obj({ ...fieldsOf(['goalId', 'text', 'sensitivity', 'thirdParty', 'goalVersion', 'updatedAt', 'sensitive']), keywords: arr(P), excludeTerms: arr(P) });
const FEEDBACK = obj({
  ...fieldsOf(['eventId', 'ts', 'dayKey', 'kind', 'applied', 'reverted', 'itemId', 'goalId', 'goalVersion', 'sourceKey', 'cardKind', 'prevDecision', 'pairKey', 'skipReason', 'diskSafe']),
  terms: arr(P), newTerms: arr(P), ruleIds: arr(P), pairSources: arr(STR, 2),
});
export const BUNDLE_SHAPE = obj({
  rev: 'num',
  profile: obj({ goals: arr(GOAL), pairBumps: map(P), pairCounts: map(P), mainLog: arr(obj(fieldsOf(['dayKey', 'goalId', 'count', 'diskSafe']))), persistMetrics: P }),
  ruleExceptions: arr(obj(fieldsOf(['sourceKey', 'ruleId', 'ts', 'diskSafe']))),
  rescuedPairs: arr(obj({ ...fieldsOf(['pairKey', 'ts', 'until', 'diskSafe']), sources: arr(P) })),
  days: map(obj({ decisions: map(DECISION) }), /^\d{4}-\d{2}-\d{2}$/),
  seen: arr(obj(fieldsOf(['hash', 'dayKey', 'diskSafe']))),
  feedback: arr(FEEDBACK),
});

const isPlainObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
/** 재귀 닫힌 모양 검사 → null(통과) | 어긋난 경로 */
function checkShape(value, spec, path = '$', depth = 0) {
  if (depth > 12) return path;
  if (value === null) return null;
  if (spec === P) return (typeof value === 'string' || typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value))) ? null : path;
  if (spec === STR) return typeof value === 'string' ? null : path;
  if (spec === 'num') return typeof value === 'number' && Number.isFinite(value) ? null : path;
  if (spec.t === 'arr') {
    if (!Array.isArray(value) || value.length > spec.max) return path;
    for (let i = 0; i < value.length; i += 1) { const r = checkShape(value[i], spec.of, `${path}[${i}]`, depth + 1); if (r) return r; }
    return null;
  }
  if (!isPlainObject(value)) return path;
  for (const k of Object.keys(value)) {
    if (spec.t === 'obj' && !Object.hasOwn(spec.fields, k)) return `${path}.${k}`;
    if (spec.t === 'map' && spec.keyRe && !spec.keyRe.test(k)) return `${path}.${k}`;
    const r = checkShape(value[k], spec.t === 'obj' ? spec.fields[k] : spec.of, `${path}.${k}`, depth + 1);
    if (r) return r;
  }
  return null;
}

function findForbidden(value, path = '') {
  if (Array.isArray(value)) { for (let i = 0; i < value.length; i += 1) { const r = findForbidden(value[i], `${path}[${i}]`); if (r) return r; } return null; }
  if (value && typeof value === 'object') {
    for (const k of Object.keys(value)) {
      if (STORE.FORBIDDEN_FIELDS.includes(k) && value[k] !== '' && value[k] != null) return `${path}.${k}`;
      const r = findForbidden(value[k], `${path}.${k}`); if (r) return r;
    }
  }
  return null;
}

/** 모든 문자열(열쇠와 값)마다 평문 신원 번호 검사 */
function hasIdNumberDeep(value, depth = 0) {
  if (depth > 16) return true;
  if (typeof value === 'string') return hasPlainIdNumber(value);
  if (Array.isArray(value)) return value.some((v) => hasIdNumberDeep(v, depth + 1));
  if (value && typeof value === 'object') return Object.entries(value).some(([k, v]) => hasPlainIdNumber(k) || hasIdNumberDeep(v, depth + 1));
  return false;
}

/** 저장 전 재귀 닫힌 모양 + R3 검사 → null(통과) | 'VALUE' */
export function validateBundle(bundle) {
  if (!isPlainObject(bundle)) return 'VALUE';
  for (const k of Object.keys(bundle)) if (!STORE.BUNDLE_FIELDS.includes(k)) return 'VALUE';
  if (findForbidden(bundle)) return 'VALUE';
  if (checkShape(bundle, BUNDLE_SHAPE)) return 'VALUE';
  if (hasIdNumberDeep(bundle)) return 'VALUE';
  try { JSON.stringify(bundle); } catch { return 'VALUE'; }
  return null;
}
/** 같은 검사의 이름(GB4) */
export const validateBundleShape = validateBundle;
export function validateMeta(meta) {
  if (!isPlainObject(meta)) return 'VALUE';
  for (const k of Object.keys(meta)) if (!STORE.META_FIELDS.includes(k)) return 'VALUE';
  if (typeof meta.subjectId !== 'string' || !(meta.anonSubjectId === null || (typeof meta.anonSubjectId === 'string' && /^a-[a-z0-9_-]{4,64}$/i.test(meta.anonSubjectId))) || typeof meta.persistLocal !== 'boolean' || !Number.isInteger(meta.wipeEpoch) || meta.activeCompartment !== 'personal') return 'VALUE';
  return null;
}

// ── 민감 자료는 기기에 쓰지 않는다 ──
const SENSITIVE_ITEM = new Set(['sensitive_raw', 'sensitive_derived']);
// 민감 목표는 명시 민감(sensitive) 또는 sensitive_raw · sensitive_derived 뿐. work_strength(일반 업무 목표)는 Opt-in 시 기기에 저장한다.
export const isSensitiveGoal = (g) => !!g && (g.sensitive === true || SENSITIVE_ITEM.has(g.sensitivity));
export const isSensitiveDecision = (d, sensitiveGoalIds = new Set()) => !!d && (d.diskSafe === false || SENSITIVE_ITEM.has(d.sensitivity) || d.thirdParty === true || (d.goalId != null && sensitiveGoalIds.has(d.goalId)));

const LIST_KEYS = Object.freeze({ seen: (x) => `${x?.hash}|${x?.dayKey}`, feedback: (x) => x?.eventId, ruleExceptions: (x) => `${x?.sourceKey}|${x?.ruleId}`, rescuedPairs: (x) => x?.pairKey });
const mainKey = (r) => `${r?.dayKey}|${r?.goalId}`;
/**
 * 민감 목표 · 민감 항목에서 나온 기록에 diskSafe: false를 새긴다(받은 번들을 고친다). prev: 앞선 메모리 번들의 표시도 이어받는다.
 * 목표를 지우거나 7일 묶음이 정리되어 근거가 사라져도 표시가 남아, 그 기록은 끝까지 메모리에만 있다.
 * 민감하지 않은 결정의 perGoal에도 민감 목표 점수가 섞이므로, 그때의 민감 목표 번호를 sensitiveGoalIds로 함께 새긴다(번호가 다른 목표에 다시 쓰여도 점수가 새지 않게).
 */
function markSensitive(b, prev = null) {
  const goals = new Set((b.profile?.goals || []).filter(isSensitiveGoal).map((g) => g.goalId));
  const items = new Set(), hashes = new Set();
  const flag = (x) => { if (x && typeof x === 'object') x.diskSafe = false; };
  for (const [dk, day] of Object.entries(b.days || {})) for (const [id, d] of Object.entries(day?.decisions || {})) {
    if (isPlainObject(d?.perGoal)) {
      const old = [...(d.sensitiveGoalIds || []), ...(prev?.days?.[dk]?.decisions?.[id]?.sensitiveGoalIds || [])];
      const ids = [...new Set([...old, ...goals])].filter((g) => Object.hasOwn(d.perGoal, g));
      if (ids.length) d.sensitiveGoalIds = ids;
    }
    if (prev?.days?.[dk]?.decisions?.[id]?.diskSafe !== false && !isSensitiveDecision(d, goals)) continue;
    flag(d); items.add(id); if (d?.itemId) items.add(d.itemId);
    const h = d?.title ? titleHash(d.title, d) : null;
    if (h) hashes.add(h);
  }
  const marked = (list, keyFn) => new Set((list || []).filter((x) => x?.diskSafe === false).map(keyFn));
  for (const [name, keyFn] of Object.entries(LIST_KEYS)) { const old = marked(prev?.[name], keyFn); for (const x of b[name] || []) if (old.has(keyFn(x))) flag(x); }
  const oldMain = marked(prev?.profile?.mainLog, mainKey);
  for (const r of b.profile?.mainLog || []) if (goals.has(r?.goalId) || oldMain.has(mainKey(r))) flag(r);
  for (const s of b.seen || []) if (hashes.has(s?.hash)) flag(s);
  const safeRules = new Set(), badRules = new Set();
  for (const e of b.feedback || []) {
    if (items.has(e?.itemId) || goals.has(e?.goalId)) flag(e);
    if (e?.diskSafe === false) items.add(e.itemId);
    for (const r of e?.ruleIds || []) (e.diskSafe === false ? badRules : safeRules).add(`${e.sourceKey}|${r}`);
  }
  for (const x of b.ruleExceptions || []) { const k = LIST_KEYS.ruleExceptions(x); if (badRules.has(k) && !safeRules.has(k)) flag(x); }
  for (const p of b.rescuedPairs || []) if (String(p?.pairKey || '').split('|').some((id) => items.has(id))) flag(p);
  return goals;
}

/** 출처 쌍 횟수와 가산을 유효한 「같은 소식」 살리기 사건에서 센다(채점기 rescueState와 같은 셈: 쌍마다 서로 다른 pairKey 수, 3쌍부터 0.10) */
function pairStats(feedback) {
  const pairs = new Map();
  for (const e of feedback) {
    if (e?.kind !== 'rescue' || e.prevDecision !== 'duplicate' || e.applied !== true || e.reverted === true || !e.pairKey || !e.pairSources?.length) continue;
    const k = [...e.pairSources].sort().join('|');
    if (!pairs.has(k)) pairs.set(k, new Set());
    pairs.get(k).add(e.pairKey);
  }
  const pairCounts = {}, pairBumps = {};
  for (const [k, set] of pairs) { pairCounts[k] = set.size; if (set.size >= 3) pairBumps[k] = 0.10; }
  return { pairCounts, pairBumps };
}

/** 기기(localStorage)에 쓸 사본: 민감 목표와, diskSafe: false인 결정 · 본 기록 · 피드백 · 예외 · 분리 쌍 · 메인 기록을 뺀다. 출처 쌍 횟수는 남은 피드백으로만 다시 센다. 원본은 건드리지 않는다. */
export function stripSensitiveForDisk(bundle) {
  const b = clone(bundle || emptyBundle());
  markSensitive(b);
  const safe = (list) => list.filter((x) => x?.diskSafe !== false);
  if (b.profile) Object.assign(b.profile, pairStats(safe(b.feedback || [])));
  for (const name of Object.keys(LIST_KEYS)) if (Array.isArray(b[name])) b[name] = safe(b[name]);
  if (b.profile) {
    b.profile.goals = (b.profile.goals || []).filter((g) => !isSensitiveGoal(g));
    if (Array.isArray(b.profile.mainLog)) b.profile.mainLog = safe(b.profile.mainLog);
  }
  // 점수는 기기에 남는 목표의 것만 둔다(지운 민감 목표의 점수, 번호만 같은 새 목표에 얹힌 옛 점수까지 뺀다)
  const diskGoals = new Set((b.profile?.goals || []).map((g) => g.goalId));
  for (const day of Object.values(b.days || {})) for (const [id, d] of Object.entries(day?.decisions || {})) {
    if (d?.diskSafe === false) { delete day.decisions[id]; continue; }
    if (isPlainObject(d?.perGoal)) for (const g of Object.keys(d.perGoal)) if (!diskGoals.has(g) || d.sensitiveGoalIds?.includes(g)) delete d.perGoal[g];
    if (d) delete d.sensitiveGoalIds;
  }
  return b;
}

const keyOfJson = (x) => JSON.stringify(x);
/** 다른 탭이 쓴 기기 번들(민감 자료 없음) 위에 이 탭 메모리의 민감 자료만 되살린다. */
function restoreSensitive(base, full) {
  const out = clone(base);
  const stripped = stripSensitiveForDisk(full);
  const onlyIn = (a = [], b = []) => { const s = new Set(b.map(keyOfJson)); return a.filter((x) => !s.has(keyOfJson(x))); };
  const addUniq = (list = [], extra = [], keyFn = keyOfJson) => { const s = new Set(list.map(keyFn)); return [...list, ...extra.filter((x) => !s.has(keyFn(x)))]; };
  out.profile = out.profile || emptyBundle().profile;
  out.profile.goals = addUniq(out.profile.goals || [], onlyIn(full.profile?.goals, stripped.profile?.goals), (g) => g?.goalId);
  out.profile.mainLog = addUniq(out.profile.mainLog || [], onlyIn(full.profile?.mainLog, stripped.profile?.mainLog));
  out.days = out.days || {};
  for (const [dk, day] of Object.entries(full.days || {})) {
    const kept = stripped.days?.[dk]?.decisions || {};
    for (const [id, d] of Object.entries(day?.decisions || {})) {
      if (Object.hasOwn(kept, id)) continue;
      out.days[dk] = out.days[dk] || { decisions: {} };
      out.days[dk].decisions = out.days[dk].decisions || {};
      if (!Object.hasOwn(out.days[dk].decisions, id)) out.days[dk].decisions[id] = d;
    }
  }
  out.seen = addUniq(out.seen || [], onlyIn(full.seen, stripped.seen));
  out.feedback = addUniq(out.feedback || [], onlyIn(full.feedback, stripped.feedback), (e) => e?.eventId || keyOfJson(e));
  out.ruleExceptions = addUniq(out.ruleExceptions || [], onlyIn(full.ruleExceptions, stripped.ruleExceptions), LIST_KEYS.ruleExceptions);
  out.rescuedPairs = addUniq(out.rescuedPairs || [], onlyIn(full.rescuedPairs, stripped.rescuedPairs), (p) => p?.pairKey);
  return out;
}

/**
 * incoming의 목표를 existing 뒤에 잇는다(모두 g1~g3 최대 3개): 내용이 같으면 그 번호로, 번호가 겹치면 빈 번호로 옮기고 결정 · 피드백 · 메인 기록의 goalId도 함께 옮긴다.
 * 자리가 없어 빠진 목표의 기록은 남의 목표 번호와 섞이지 않는 옛 번호(old-…)로 옮긴다. 민감 표시(diskSafe: false)는 부르기 전 markSensitive가 기록마다 새겨 두어 그대로 남는다.
 */
function joinGoals(existing, b) {
  const goals = existing.slice(0, STORE.GOALS_MAX), ids = new Map(), left = new Set();
  const same = (x, y) => x.text === y.text && x.goalVersion === y.goalVersion && x.sensitivity === y.sensitivity && isSensitiveGoal(x) === isSensitiveGoal(y) && x.thirdParty === y.thirdParty;
  for (const g of b.profile?.goals || []) {
    const hit = goals.find((x) => same(x, g));
    if (!hit && goals.length >= STORE.GOALS_MAX) { const old = `old-${g.goalVersion || 'x'}-${g.goalId}`; ids.set(g.goalId, old); left.add(old); continue; }
    let id = hit ? hit.goalId : g.goalId;
    for (let n = 1; !hit && goals.some((x) => x.goalId === id); n += 1) id = `g${n}`;
    ids.set(g.goalId, id);
    if (!hit) goals.push({ ...g, goalId: id });
  }
  const move = (x) => { if (x && ids.has(x.goalId)) x.goalId = ids.get(x.goalId); };
  for (const day of Object.values(b.days || {})) for (const d of Object.values(day?.decisions || {})) {
    move(d);
    if (isPlainObject(d?.perGoal)) d.perGoal = Object.fromEntries(Object.entries(d.perGoal).map(([k, v]) => [ids.get(k) || k, v]).filter(([k]) => !left.has(k)));
    if (d?.sensitiveGoalIds) d.sensitiveGoalIds = d.sensitiveGoalIds.map((k) => ids.get(k) || k).filter((k) => !left.has(k));
  }
  for (const x of [...(b.feedback || []), ...(b.profile?.mainLog || [])]) move(x);
  return goals;
}

/** 이미 있는 계정 번들(existing)과 가져올 익명 번들(incoming)을 합친다. 겹치면 계정 쪽이 이기고, 양쪽 목표와 민감 표시는 모두 지킨다. */
export function mergeBundles(existing, incoming) {
  const a = clone(existing || emptyBundle()), b = clone(incoming || emptyBundle());
  markSensitive(a); markSensitive(b);
  const goals = joinGoals(a.profile?.goals || [], b);
  const uniq = (list, keyFn) => { const s = new Set(); return list.filter((x) => { const k = keyFn(x); if (s.has(k)) return false; s.add(k); return true; }); };
  const ap = a.profile || {}, bp = b.profile || {};
  const counts = { ...(bp.pairCounts || {}) };
  for (const [k, v] of Object.entries(ap.pairCounts || {})) counts[k] = Math.max(v, counts[k] || 0);
  const days = { ...(b.days || {}) };
  for (const [dk, day] of Object.entries(a.days || {})) days[dk] = { ...(days[dk] || {}), ...day, decisions: { ...(days[dk]?.decisions || {}), ...(day?.decisions || {}) } };
  return {
    rev: Math.max(a.rev || 0, b.rev || 0),
    profile: {
      goals,
      pairBumps: { ...(bp.pairBumps || {}), ...(ap.pairBumps || {}) },
      pairCounts: counts,
      mainLog: uniq([...(ap.mainLog || []), ...(bp.mainLog || [])], (r) => `${r?.dayKey}|${r?.goalId}`),
      persistMetrics: ap.persistMetrics ?? bp.persistMetrics ?? false,
    },
    ruleExceptions: uniq([...(a.ruleExceptions || []), ...(b.ruleExceptions || [])], (x) => `${x?.sourceKey}|${x?.ruleId}`),
    rescuedPairs: uniq([...(a.rescuedPairs || []), ...(b.rescuedPairs || [])], (p) => p?.pairKey),
    days,
    seen: uniq([...(a.seen || []), ...(b.seen || [])], (s) => `${s?.hash}|${s?.dayKey}`),
    feedback: uniq([...(a.feedback || []), ...(b.feedback || [])], (e) => e?.eventId || keyOfJson(e)).sort((x, y) => (x?.ts || 0) - (y?.ts || 0)),
  };
}

/** 7일 묶음(오늘 포함 최근 7개 dayKey) · 14일 고리 · 상한 정리 */
export function pruneBundle(bundle, now = Date.now()) {
  const today = dayKeyOf(now);
  const from = shiftDays(today, -(STORE.DAYS_KEEP - 1));
  const keepDays = Object.keys(bundle.days || {}).sort().filter((d) => d >= from && d <= today);
  const days = {};
  for (const d of keepDays) {
    const day = bundle.days[d];
    days[d] = { ...day, decisions: day?.decisions ? normalizeStoredMains(day.decisions) : {} };
  }
  const cutoff = shiftDays(today, -STORE.SEEN_DAYS);
  return {
    ...bundle,
    days,
    seen: (bundle.seen || []).filter((s) => s.dayKey >= cutoff).slice(-STORE.SEEN_MAX),
    feedback: (bundle.feedback || []).filter((e) => !(now - e?.ts > STORE.FEEDBACK_DAYS * DAY_MS)).slice(-STORE.FEEDBACK_MAX),
    ruleExceptions: (bundle.ruleExceptions || []).slice(-STORE.EXCEPTIONS_MAX),
    rescuedPairs: (bundle.rescuedPairs || []).slice(-STORE.PAIRS_MAX),
  };
}

/**
 * createStorage({ localStorage, locks, win, now, rng })
 * localStorage · locks는 Opt-in 때만 쓴다(기록 모두 지우기는 예외: 접두 열쇠를 찾아 지운다).
 * 잠김(STORAGE_LOCKED)이면 save · enablePersist · login · logout은 { ok: false, code: 'STORAGE_LOCKED' }로 거절하고 wipeAll만 푼다.
 */
export function createStorage({ localStorage = null, locks = null, win = null, now = () => Date.now(), rng = Math.random, onWipeHandoff = null } = {}) {
  const freshAnon = () => `a-${randHex(rng, 16)}`;
  let meta = { subjectId: freshAnon(), anonSubjectId: null, persistLocal: false, createdAt: new Date(now()).toISOString(), wipeEpoch: 0, activeCompartment: 'personal' };
  let memory = new Map();
  let locked = false;
  let pagehideBound = null;
  const LOCKED = () => ({ ok: false, code: 'STORAGE_LOCKED' });
  const STALE = () => ({ ok: false, code: 'STALE_META' });
  /** 손상을 보았다: 원본은 그대로 두고 읽기 전용으로 잠근다 */
  const lockDown = () => { locked = true; return LOCKED(); };
  const genNow = () => ({ subjectId: meta.subjectId, wipeEpoch: meta.wipeEpoch });
  const sameGen = (m, at) => !!m && m.subjectId === at.subjectId && m.wipeEpoch === at.wipeEpoch;
  /** 기기 meta 읽기 → { disk: meta | null } 또는 { bad: true } */
  function readMeta() {
    try {
      const raw = localStorage.getItem(STORE.META_KEY), disk = raw == null ? null : JSON.parse(raw);
      return raw != null && validateMeta(disk) ? { bad: true } : { disk };
    } catch { return { bad: true }; }
  }

  /** 다른 탭이 기록 남기기를 껐다: 이 탭도 메모리 모드로 돌리고 앞선 기록을 비운다 */
  const dropStale = () => { meta = { ...meta, persistLocal: false, anonSubjectId: null }; memory = new Map(); return STALE(); };
  const persistOn = () => meta.persistLocal && !!localStorage && !!locks;
  const withLock = (fn) => (locks ? locks.request(STORE.LOCK, fn) : fn());

  function bindPagehide() {
    if (!win || pagehideBound) return;
    pagehideBound = () => { if (!meta.persistLocal) memory = new Map(); };
    win.addEventListener('pagehide', pagehideBound);
  }
  bindPagehide();

  /** 기기 번들 읽기 → { bundle, exists, locked }. 손상 · 모르는 필드면 값은 버리고 locked: true */
  function readLocalBundle(subjectId) {
    let raw = null;
    try { raw = localStorage.getItem(bundleKey(subjectId)); } catch { return { bundle: emptyBundle(), exists: true, locked: true }; }
    if (raw == null) return { bundle: emptyBundle(), exists: false, locked: false };
    try {
      const b = JSON.parse(raw);
      if (validateBundle(b)) return { bundle: emptyBundle(), exists: true, locked: true };
      return { bundle: b, exists: true, locked: false };
    } catch { return { bundle: emptyBundle(), exists: true, locked: true }; }
  }
  const writeLocalBundle = (subjectId, bundle) => localStorage.setItem(bundleKey(subjectId), JSON.stringify(stripSensitiveForDisk(bundle)));
  /** meta를 바꾼다. 기록 남기기가 켜져 있으면 기기에 먼저 쓰고, 성공한 뒤에만 메모리를 바꾼다. */
  const writeMeta = (next) => { if (next.persistLocal && localStorage && locks) localStorage.setItem(STORE.META_KEY, JSON.stringify(next)); meta = next; };

  /** 지금 주체의 번들(메모리가 기기와 같은 판이면 민감 자료가 있는 메모리, 다른 탭이 썼으면 기기 + 메모리의 민감 자료) */
  function currentOf(subjectId) {
    const mem = memory.get(subjectId) || null;
    if (!persistOn()) return { bundle: mem || emptyBundle(), exists: !!mem, locked: false };
    const r = readLocalBundle(subjectId);
    if (r.locked) return r;
    if (!r.exists) return { bundle: mem || emptyBundle(), exists: !!mem, locked: false };
    if (!mem) return r;
    return { bundle: (mem.rev || 0) === (r.bundle.rev || 0) ? mem : restoreSensitive(r.bundle, mem), exists: true, locked: false };
  }

  /**
   * 잠금 안에서 기기의 최신 meta를 다시 읽는다(GB3). at(부른 때의 주체 · 세대)이 메모리 · 기기 meta와 모두 같을 때만 쓴다.
   * 다른 탭이 기록 남기기를 껐거나 주체 · 세대를 바꿨으면 이 탭 메모리의 앞선 기록도 바로 비운다. → null(계속) | { ok: false, code }
   */
  function guardMeta(at) {
    const { disk, bad } = readMeta();
    if (bad) return lockDown();
    if (!sameGen(meta, at)) return STALE();
    if (!disk || disk.persistLocal !== true) return dropStale();
    if (sameGen(disk, at)) return null;
    memory = new Map(); // 이 탭의 주체는 낡았다. 기록 남기기 표시는 두어 뒤의 쓰기도 계속 거절한다
    return STALE();
  }

  /** 연 김에 정리된 것(180일 지난 피드백, 7일 지난 하루치)을 기기에도 반영한다. 읽은 뒤 다른 탭이 썼으면 건드리지 않고, 실패해도 열기는 이어 간다(다음 저장이 다시 정리한다). */
  function syncPruned(subjectId, before, pruned) {
    if (JSON.stringify(before) === JSON.stringify(pruned) || validateBundle(pruned)) return;
    try { if (localStorage.getItem(bundleKey(subjectId)) === JSON.stringify(before)) writeLocalBundle(subjectId, pruned); } catch { /* 자리 부족 등 */ }
  }

  /**
   * 시작(뒤로 가기로 돌아왔을 때도 다시 부른다): Opt-in 기록이 있으면 기기 사본을 읽는다. 다시 열면 이 탭 메모리에만 있던 민감 자료는 남지 않는다.
   * 손상 · 모르는 필드면 덮어쓰지 않고 읽기 전용(STORAGE_LOCKED), 손상 값은 메모리에 넣지 않는다.
   */
  function open() {
    if (!localStorage || !locks) return { meta: { ...meta }, persistLocal: false };
    let raw = null;
    try { raw = localStorage.getItem(STORE.META_KEY); } catch { raw = null; }
    if (meta.persistLocal) { if (raw == null) dropStale(); else memory = new Map(); }
    if (raw == null) return { meta: { ...meta }, persistLocal: false };
    try {
      const m = JSON.parse(raw);
      if (validateMeta(m)) { locked = true; return { meta: { ...meta }, locked: true, code: 'STORAGE_LOCKED' }; }
      meta = m;
      const r = readLocalBundle(meta.subjectId);
      locked = r.locked;
      if (!r.locked) {
        const pruned = pruneBundle(r.bundle, now());
        memory.set(meta.subjectId, pruned);
        if (meta.persistLocal && r.exists) syncPruned(meta.subjectId, r.bundle, pruned);
      }
      return { meta: { ...meta }, persistLocal: meta.persistLocal, locked, code: locked ? 'STORAGE_LOCKED' : null };
    } catch { locked = true; return { meta: { ...meta }, locked: true, code: 'STORAGE_LOCKED' }; }
  }

  /** 이 세션 메모리의 번들(민감 자료 포함) 사본 */
  function load() {
    if (persistOn()) {
      const { disk, bad } = readMeta();
      if (bad) locked = true;
      // 다른 탭이 지우거나 주체를 바꿨으면 이 탭에 남은 앞선 세대의 기록도 비운다
      else if (!disk || disk.persistLocal !== true) dropStale();
      else if (!sameGen(disk, genNow())) memory = new Map();
    }
    return clone(memory.get(meta.subjectId) || emptyBundle());
  }

  /** mutator(bundle) → 새 번들. 검사를 통과해야만 쓴다. */
  async function save(mutator) {
    if (locked) return LOCKED();
    const at = genNow();
    const run = async () => {
      if (locked) return LOCKED();
      const persist = persistOn();
      if (persist) { const g = guardMeta(at); if (g) return g; } else if (!sameGen(meta, at)) return STALE();
      const cur = currentOf(meta.subjectId);
      if (cur.locked) return lockDown();
      const current = cur.bundle;
      let mutated;
      try { mutated = mutator(clone(current)); } catch { return { ok: false, code: 'VALUE' }; }
      if (!isPlainObject(mutated)) return { ok: false, code: 'VALUE' };
      const next = clone(pruneBundle({ ...mutated, rev: (current.rev || 0) + 1 }, now()));
      const bad = validateBundle(next);
      if (bad) return { ok: false, code: bad };
      markSensitive(next, current);
      if (persist) {
        writeLocalBundle(meta.subjectId, next);
        writeMeta(meta);
      }
      memory.set(meta.subjectId, next);
      return { ok: true, rev: next.rev };
    };
    return persistOn() ? withLock(run) : run();
  }

  /** 「이 기기에 기록 남기기」 켜기. Web Locks가 없으면 켜지 않는다(임시 모드 안내). 기기에는 민감 자료를 뺀 사본만 쓴다. */
  async function enablePersist() {
    if (locked) return LOCKED();
    if (!localStorage || !locks || typeof locks.request !== 'function') return { ok: false, code: 'NO_LOCKS' };
    const at = genNow();
    return withLock(async () => {
      if (locked) return LOCKED();
      const { disk, bad } = readMeta();
      if (bad) return lockDown();
      // 이 탭은 켜진 줄 알지만 다른 탭이 껐다: 낡은 메모리 사본을 기기에 되살리지 않는다
      if (meta.persistLocal && (!disk || disk.persistLocal !== true)) return dropStale();
      if (!sameGen(meta, at) || (disk && !sameGen(disk, at))) return STALE();
      const mem = memory.get(at.subjectId) || emptyBundle(), r = readLocalBundle(at.subjectId);
      if (r.locked) return lockDown();
      // 기기에 이미 있는 기록은 덮지 않고 합친다
      const next = !r.exists ? mem : meta.persistLocal ? currentOf(at.subjectId).bundle : { ...mergeBundles(r.bundle, mem), rev: Math.max(r.bundle.rev || 0, mem.rev || 0) + 1 };
      if (validateBundle(next)) return { ok: false, code: 'VALUE' };
      writeLocalBundle(at.subjectId, next);
      writeMeta({ ...meta, persistLocal: true });
      memory.set(at.subjectId, next);
      return { ok: true };
    });
  }
  /** 끄기: 이 기기 기록을 지우고 메모리 모드로 돌아간다. 다른 탭이 주체 · 세대를 바꿨으면 아무것도 지우지 않는다. */
  async function disablePersist() {
    if (locked) return LOCKED();
    const at = genNow();
    const off = () => { meta = { ...meta, persistLocal: false, anonSubjectId: null }; return { ok: true }; };
    if (!persistOn()) return off();
    return withLock(async () => {
      if (locked) return LOCKED();
      const { disk, bad } = readMeta();
      if (bad) return lockDown();
      if (!sameGen(meta, at) || (disk && !sameGen(disk, at))) return STALE();
      localStorage.removeItem(bundleKey(at.subjectId));
      if (meta.anonSubjectId) localStorage.removeItem(bundleKey(meta.anonSubjectId));
      localStorage.removeItem(STORE.META_KEY);
      return off();
    });
  }

  /** 지금 세대 (subjectId, wipeEpoch, dayKey) */
  const generation = () => ({ subjectId: meta.subjectId, wipeEpoch: meta.wipeEpoch, dayKey: dayKeyOf(now()) });

  /** 로그인 선택지: Opt-in이면 3개, 메모리 모드면 2개 */
  const loginChoices = () => (meta.persistLocal ? ['import', 'keep', 'wipe'] : ['import', 'wipe']);

  /**
   * login(memberHash, choice): import(가져오기) | keep(그대로 두고 새로 시작, Opt-in 전용) | wipe(익명 기록 지우고 시작)
   * - 이미 같은 계정이면 아무것도 지우지 않는다(same: true).
   * - 익명(a-…)에서 들어올 때만 가져오기 · 지우기가 익명 기록에 작용한다. 다른 계정(m-…)에서 바로 바꾸면 기기 기록은 옮기거나 지우지 않고, 앞 계정의 메모리 번들(민감 자료 포함)만 바로 비운다.
   * - import: 기기에 계정 번들이 이미 있으면 덮어쓰지 않고 합친다. 계정 번들이 손상이면 STORAGE_LOCKED로 거절한다.
   */
  async function login(memberHash, choice) {
    if (locked) return LOCKED();
    if (!/^[0-9a-f]{8,64}$/.test(String(memberHash))) return { ok: false, code: 'VALUE' };
    if (!loginChoices().includes(choice)) return { ok: false, code: 'VALUE' };
    const target = `m-${memberHash}`;
    const at = genNow();
    const run = async () => {
      if (locked) return LOCKED();
      if (persistOn()) { const g = guardMeta(at); if (g) return g; }
      const anon = meta.subjectId;
      if (target === anon) return { ok: true, same: true, meta: { ...meta } };
      const fromAnon = anon.startsWith('a-');
      // 어느 갈래든 양쪽 기록이 멀쩡한지 먼저 본다. 손상이면 아무것도 바꾸지 않고 잠근다
      const tgt = currentOf(target), src = currentOf(anon);
      if (tgt.locked || src.locked) return lockDown();
      let next = tgt.bundle;
      if (fromAnon && choice === 'import') {
        next = tgt.exists ? pruneBundle({ ...mergeBundles(tgt.bundle, src.bundle), rev: Math.max(tgt.bundle.rev || 0, src.bundle.rev || 0) + 1 }, now()) : src.bundle;
        if (validateBundle(next)) return { ok: false, code: 'VALUE' };
        if (persistOn()) writeLocalBundle(target, next);
      }
      writeMeta({ ...meta, subjectId: target, anonSubjectId: !fromAnon ? meta.anonSubjectId : choice === 'keep' ? anon : null, wipeEpoch: meta.wipeEpoch + 1 });
      memory.set(target, next);
      // 익명 원본은 계정 쪽 저장이 끝난 뒤에만 지운다
      if (!fromAnon) memory.delete(anon);
      else if (choice !== 'keep') { memory.delete(anon); if (persistOn()) localStorage.removeItem(bundleKey(anon)); }
      return { ok: true, meta: { ...meta } };
    };
    return persistOn() ? withLock(run) : run();
  }

  /**
   * logout({ explicit, wipeDevice })
   * - 세션 만료(explicit: false): 아무것도 지우지 않지만, 곧바로 익명 주체(보존된 익명 또는 새 a-…)로 바꾸고 wipeEpoch + 1 해 계정 기록과 갈라 놓는다.
   * - 명시적 로그아웃: wipeEpoch + 1, Opt-in이면 체크박스(기본 체크)에 따라 계정 번들 삭제. 보존된 익명 기록이 있으면 그리로 돌아간다.
   */
  async function logout({ explicit = true, wipeDevice = true } = {}) {
    if (locked) return LOCKED();
    const account = meta.subjectId;
    if (!explicit && !account.startsWith('m-')) return { ok: true, wiped: false, restoredAnon: false, meta: { ...meta } };
    const at = genNow();
    const run = async () => {
      if (locked) return LOCKED();
      if (persistOn()) { const g = guardMeta(at); if (g) return g; }
      const wipe = explicit && wipeDevice;
      const back = meta.anonSubjectId, nextId = back || freshAnon();
      const cur = currentOf(nextId);
      if (cur.locked || currentOf(account).locked) return lockDown();
      // 세대를 먼저 올려, 넘김 칸 청소 뒤에 앞선 세대의 쓰기가 끼어들지 못하게 한다
      writeMeta({ ...meta, subjectId: nextId, anonSubjectId: null, wipeEpoch: meta.wipeEpoch + 1 });
      memory.set(nextId, cur.bundle);
      if (explicit) {
        memory.delete(account);
        if (persistOn() && wipeDevice) localStorage.removeItem(bundleKey(account));
        if (onWipeHandoff) await onWipeHandoff(account);
      }
      return { ok: true, wiped: wipe, restoredAnon: !!back, meta: { ...meta } };
    };
    return persistOn() ? withLock(run) : run();
  }

  /** 기기에 있는 synk.filter.v1. 접두 열쇠 전부(표준 length · key(i), 없으면 Object.keys). 열거가 실패하면 null */
  function listFilterKeys() {
    const found = new Set();
    const add = (k) => { if (typeof k === 'string' && k.startsWith(STORE.PREFIX)) found.add(k); };
    try {
      if (typeof localStorage.key === 'function' && Number.isInteger(localStorage.length)) for (let i = localStorage.length - 1; i >= 0; i -= 1) add(localStorage.key(i));
      else for (const k of Object.keys(localStorage)) add(k);
    } catch { return null; }
    return found;
  }

  /**
   * 기록 모두 지우기: Filter 메모리, 이 기기의 synk.filter.v1. 접두 열쇠 전부(includeAnon: false면 보존된 익명 번들은 남김),
   * 넘김 칸의 내 항목. 주체와 세대는 잠금 안에서 기기의 최신 meta를 다시 읽어 정한다(기다리는 사이 끝난 로그인을 옛 주체로 되돌리지 않는다). 로그인한 탭(m-…)이 부르면 회원 번호는 그대로 두고 기록만 지우고, 익명 탭이거나 잠김을 푸는 때, 또는 다른 탭이 이미 로그아웃하거나 계정을 바꾼 때면 새 익명 주체로 시작한다. wipeEpoch + 1. 잠김(STORAGE_LOCKED)이나 기록 남기기 꺼짐 상태에서도 동작하고, 접두 열쇠가 모두 지워진 것을 확인한 뒤에만 잠김을 푼다(하나라도 실패하면 STORAGE_LOCKED).
   */
  async function wipeAll({ includeAnon = true } = {}) {
    const asked = meta.subjectId;
    const run = async () => {
      const { disk = null, bad = false } = localStorage ? readMeta() : {};
      const wasLocked = locked || bad;
      const subjects = new Set([asked, meta.subjectId, ...(disk ? [disk.subjectId] : [])]);
      const anonId = disk ? disk.anonSubjectId : meta.anonSubjectId;
      memory = new Map();
      const nextSubject = !wasLocked && meta.subjectId.startsWith('m-') && (!disk || disk.subjectId === meta.subjectId) ? meta.subjectId : freshAnon();
      let next = { ...meta, subjectId: nextSubject, anonSubjectId: includeAnon ? null : anonId, wipeEpoch: Math.max(meta.wipeEpoch, disk?.wipeEpoch ?? 0) + 1 };
      // 다른 탭이 그사이 기록 남기기를 껐으면 다시 켜지 않는다
      if (wasLocked || (localStorage && !disk)) next = { ...next, persistLocal: false };
      if (wasLocked) next = { ...next, anonSubjectId: null };
      if (localStorage) {
        const keepAnon = !includeAnon && anonId ? bundleKey(anonId) : null;
        const keys = listFilterKeys();
        let clean = !!keys;
        for (const k of new Set([...(keys || []), ...[...subjects].map(bundleKey), STORE.META_KEY, ...(anonId ? [bundleKey(anonId)] : [])])) {
          if (k === keepAnon) continue;
          try { localStorage.removeItem(k); if (localStorage.getItem(k) != null) clean = false; } catch { clean = false; }
        }
        const left = listFilterKeys();
        if (!clean || !left || [...left].some((k) => k !== keepAnon)) { meta = { ...next, persistLocal: meta.persistLocal }; return lockDown(); }
      }
      writeMeta(next);
      if (onWipeHandoff) for (const s of subjects) await onWipeHandoff(s);
      locked = false;
      return { ok: true, meta: { ...meta } };
    };
    return localStorage && locks ? withLock(run) : run();
  }

  /** 지금 기기에 기록을 남기는 중인가(아니면 순수 메모리 모드) */
  const isPersisting = () => persistOn();

  return { open, load, save, isPersisting, enablePersist, disablePersist, generation, login, logout, wipeAll, loginChoices, get meta() { return { ...meta }; }, get locked() { return locked; }, _memorySize: () => memory.size };
}

// ── 비식별 로그 ──
/** 서버 METRIC_CODES와 정확히 같은 닫힌 목록 */
export const REPORT_CODES = Object.freeze(['session_summary', 'card_useful', 'card_discard', 'rescue', 'brief_open', 'refine_used']);
export const REPORT_LIMITS = Object.freeze({ batch: 20, queueMax: 200 });
/**
 * createReporter({ enabled, send, rng }) → { report(code, numbers), flush(), size }
 * 문자열 · 객체 인자는 VALUE로 거절한다. session_summary는 totalItems · keptCards 중 하나가 있어야 한다. 꺼져 있으면(기본) 아무것도 보내지 않는다.
 * flush는 send가 던지지 않고 { ok: false }가 아닐 때만 큐에서 뺀다. 큐는 queueMax를 넘으면 오래된 것부터 버린다.
 */
export function createReporter({ enabled = () => false, send = async () => {}, rng = Math.random } = {}) {
  const queue = [];
  let inflight = false;
  function report(code, numbers = {}) {
    if (!REPORT_CODES.includes(code)) return { ok: false, code: 'VALUE' };
    if (!isPlainObject(numbers)) return { ok: false, code: 'VALUE' };
    for (const [k, v] of Object.entries(numbers)) if (!/^[a-z][a-zA-Z0-9]{0,23}$/.test(k) || typeof v !== 'number' || !Number.isFinite(v)) return { ok: false, code: 'VALUE' };
    if (code === 'session_summary' && !Object.hasOwn(numbers, 'totalItems') && !Object.hasOwn(numbers, 'keptCards')) return { ok: false, code: 'VALUE' };
    if (!enabled()) return { ok: true, queued: false };
    queue.push({ eventId: `mv_${randHex(rng, 16)}`, eventCode: code, numbers: { ...numbers } });
    if (queue.length > REPORT_LIMITS.queueMax) queue.splice(0, queue.length - REPORT_LIMITS.queueMax);
    return { ok: true, queued: true };
  }
  async function flush() {
    if (!enabled() || !queue.length) return { ok: true, sent: 0 };
    if (inflight) return { ok: true, sent: 0, busy: true };
    inflight = true;
    const batch = queue.slice(0, REPORT_LIMITS.batch);
    try {
      let res;
      try { res = await send(batch); } catch { return { ok: false, sent: 0, code: 'SEND_FAILED' }; }
      if (res && typeof res === 'object' && res.ok === false) return { ok: false, sent: 0, code: 'SEND_FAILED' };
      const sentIds = new Set(batch.map((e) => e.eventId));
      for (let i = queue.length - 1; i >= 0; i -= 1) if (sentIds.has(queue[i].eventId)) queue.splice(i, 1);
      return { ok: true, sent: batch.length };
    } finally { inflight = false; }
  }
  return { report, flush, get size() { return queue.length; } };
}
