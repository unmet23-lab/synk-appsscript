// 원장 사건을 읽는 공용 도구: 정렬, 라운드 묶기, 묘비 상태, 키별 민감 본문 파기.
// 원장(ledger), 예측(predict), 접기(profile)가 같은 규칙을 쓰도록 한곳에 둔다.

import { TASK_KEY_PATTERN, validateEvent } from './schema.mjs';

export { TASK_KEY_PATTERN };
import { cmp, fnv1a, hash64, normalizeFull, normalizeKey, oneLine } from './text.mjs';

/** seq 순(같으면 id 순)으로 정렬한 사본. 검증을 통과한 사건만 남긴다. */
export function orderedValidEvents(events) {
  const list = Array.isArray(events) ? events : [];
  const valid = [];
  const skipped = [];
  for (const e of list) {
    if (validateEvent(e).ok) valid.push(e);
    else skipped.push(e && typeof e === 'object' ? e.id ?? null : null);
  }
  valid.sort((a, b) => a.seq - b.seq || cmp(a.id, b.id));
  // 같은 id가 두 번 있으면 먼저 온 것만 쓴다.
  const seen = new Set();
  const unique = [];
  for (const e of valid) {
    if (seen.has(e.id)) continue;
    seen.add(e.id);
    unique.push(e);
  }
  return { events: unique, skipped };
}

export function memoryId(layer, key) {
  return `${layer}::${key}`;
}

// ─── 일회성 과제 키 ─────────────────────────────────────────────────

/**
 * 일회성 과제 키. 묘비에 주제 글이 남지 않도록 정규화한 주제 전체의 64비트 해시(16자리)를 쓴다.
 * 예전에는 앞 80자만 8자리로 해시해, 긴 서식 끝에 거래처 이름만 다른 두 과제가 같은 키로 합쳐졌다.
 */
export function taskKey(topic) {
  return `task:${hash64(normalizeFull(topic))}`;
}

/** 옛 판의 과제 키(정규화한 앞 80자의 8자리 해시). 옛 백업과 맞춰 보는 데만 쓴다. */
export function legacyTaskKey(topic) {
  return `task:${fnv1a(normalizeKey(topic))}`;
}

/** 주제 글이 이 과제 키(새 키 또는 옛 키)에 해당하는지. */
export function taskKeyMatches(topic, key) {
  if (!oneLine(topic) || typeof key !== 'string') return false;
  return key === taskKey(topic) || key === legacyTaskKey(topic);
}

/**
 * 옛 8자리 과제 키를 새 16자리 키로 바꾸는 함수. 원장에 남은 주제 글로 별칭표를 만든다
 * (이미 파기된 주제는 알 수 없으므로 그대로 둔다).
 */
export function taskKeyCanonicalizer(events) {
  const alias = new Map();
  for (const e of Array.isArray(events) ? events : []) {
    if (e?.type !== 'context.stated') continue;
    const topic = oneLine(e.payload?.topic);
    if (!topic) continue;
    const full = taskKey(topic);
    alias.set(full, full);
    const legacy = legacyTaskKey(topic);
    if (!alias.has(legacy)) alias.set(legacy, full);
  }
  return (key) => (typeof key === 'string' && alias.has(key) ? alias.get(key) : key);
}

export function roundKey(roundId) {
  return `round:${roundId}`;
}

/** 예측이 빗나갔는지(동점 예측은 빗나감이 아님). */
export function isPredictionMiss(presented, chosenId) {
  const pred = presented?.payload?.prediction;
  return Boolean(pred && pred.sealed === true && pred.pick !== 'tie' && pred.pick !== chosenId);
}

/**
 * roundId별로 제시와 첫 유효 선택, 빗나감 확인 답을 묶는다.
 * 같은 roundId의 두 번째 선택은 무시한다. 단, 예측이 빗나간 라운드에서
 * 같은 쪽을 다시 보내며 missFollowupNote만 덧붙인 사건은 확인 답으로 받는다.
 */
export function indexRounds(events) {
  const rounds = new Map();
  for (const e of events) {
    if (e.type === 'ab.presented') {
      if (!rounds.has(e.payload.roundId)) rounds.set(e.payload.roundId, { roundId: e.payload.roundId, presented: e, choice: null, followup: null });
    } else if (e.type === 'ab.chosen') {
      const r = rounds.get(e.payload.roundId);
      if (!r) continue;
      if (!r.choice) {
        r.choice = e;
      } else if (isFollowupAmendment(r, e)) {
        r.followup = e;
      }
    }
  }
  return rounds;
}

/** 이미 선택된 라운드에 이 사건이 빗나감 확인 답으로 붙을 수 있는지. */
export function isFollowupAmendment(round, event) {
  if (!round?.choice || round.followup) return false;
  if (event.type !== 'ab.chosen') return false;
  if (event.payload.chosenId !== round.choice.payload.chosenId) return false;
  if (!oneLine(event.payload.missFollowupNote)) return false;
  if (oneLine(round.choice.payload.missFollowupNote)) return false;
  return isPredictionMiss(round.presented, round.choice.payload.chosenId);
}

/** 빗나감 뒤 확인 질문에 답했는지 → corrected로 승격. */
export function followupNoteOf(round) {
  if (!round?.choice) return '';
  if (!isPredictionMiss(round.presented, round.choice.payload.chosenId)) return '';
  return oneLine(round.choice.payload.missFollowupNote) || oneLine(round.followup?.payload?.missFollowupNote) || '';
}

// ─── 묘비 ───────────────────────────────────────────────────────────

/**
 * 묘비 상태: 키마다 마지막 철회 seq(lastRetractSeq)와 그 뒤의 복구 seq.
 * canonKey를 주면 과제 키의 옛 꼴과 새 꼴을 하나로 모은다.
 * @returns {Map<string, { retractedSeq: number, revivedSeq: number|null }>}
 */
export function tombstoneState(events, canonKey = null) {
  const state = new Map();
  const keyOf = (p) => (canonKey && typeof p.canonicalKey === 'string' && p.canonicalKey.startsWith('task:') ? canonKey(p.canonicalKey) : p.canonicalKey);
  for (const e of events) {
    if (e.type === 'memory.retracted') {
      state.set(memoryId(e.payload.targetLayer, keyOf(e.payload)), { retractedSeq: e.seq, revivedSeq: null });
    } else if (e.type === 'memory.revived') {
      const id = memoryId(e.payload.targetLayer, keyOf(e.payload));
      const s = state.get(id);
      if (s && s.revivedSeq === null && e.seq > s.retractedSeq) state.set(id, { ...s, revivedSeq: e.seq });
    }
  }
  return state;
}

/**
 * 근거 사건 하나가 지금 쓰일 수 있는지.
 * 'active' = 반영, 'dropped' = 마지막 철회 앞이라 버림, 'pending' = 철회 뒤 새 근거라 승인 대기.
 * 복구를 승인해도 마지막 철회 앞의 옛 근거(옛 선택·축·사례)는 되살리지 않고, 철회 뒤에 새로 모인 근거만 쓴다.
 */
export function evidenceStatus(state, layer, key, seq) {
  const s = state.get(memoryId(layer, key));
  if (!s) return 'active';
  if (seq < s.retractedSeq) return 'dropped';
  return s.revivedSeq !== null ? 'active' : 'pending';
}

// ─── 파기 ───────────────────────────────────────────────────────────

function blank(obj, fields) {
  const out = { ...obj };
  for (const f of fields) if (typeof out[f] === 'string') out[f] = '';
  return out;
}

function markRedacted(event, payload, layer, key) {
  const keys = new Set(Array.isArray(event.redactedKeys) ? event.redactedKeys : []);
  keys.add(memoryId(layer, key));
  return { ...event, payload, redacted: true, redactedKeys: [...keys].sort() };
}

function squash(text) {
  return oneLine(text).toLowerCase().replace(/\s+/g, '');
}

const OVERRIDE_TEXT_FIELDS = Object.freeze(['ruleText', 'shortText', 'approvedExcerpt', 'rejectedExcerpt', 'reason', 'text']);
/** 블라인드 비교 사건의 민감 원문. */
const PROOF_TEXT_FIELDS = Object.freeze(['taskPrompt', 'summary']);

/**
 * 일회성 과제 키를 지울 때 함께 파기할 범위: 그 과제로 만든 라운드 id, 비교 과제 사건 id, 원래 주제 글.
 * 라운드와 비교는 taskKey(새 키나 옛 키)로 찾고, taskKey가 없던 옛 사건은 글에 주제가 그대로 들어 있는지로 찾는다.
 */
export function taskRedactionScope(events, key) {
  const topics = new Set();
  const keys = new Set([key]);
  for (const e of events) {
    if (e?.type === 'context.stated' && taskKeyMatches(e.payload?.topic, key)) {
      const t = squash(e.payload.topic);
      if ([...t].length >= 2) topics.add(t);
      keys.add(taskKey(e.payload.topic));
      keys.add(legacyTaskKey(e.payload.topic));
    }
  }
  const hasKeyOf = (k) => typeof k === 'string' && keys.has(k);
  const topicList = [...topics];
  const mentions = (value) => {
    if (typeof value !== 'string' || !value) return false;
    const t = squash(value);
    return topicList.some((topic) => t.includes(topic));
  };
  const roundIds = new Set();
  const proofIds = new Set();
  for (const e of events) {
    const p = e?.payload ?? {};
    if (e?.type === 'ab.presented') {
      if (hasKeyOf(p.taskKey) || (!p.taskKey && [p.optionA?.text, p.optionA?.excerpt, p.optionB?.text, p.optionB?.excerpt].some(mentions))) roundIds.add(p.roundId);
    } else if (e?.type === 'proof.judged') {
      if (hasKeyOf(p.taskKey) || PROOF_TEXT_FIELDS.some((f) => mentions(p[f]))) proofIds.add(e.id);
    }
  }
  return { key, keys, hasKeyOf, roundIds, proofIds, mentions };
}

/** 과제 철회 범위 안의 사건(그 과제의 라운드, 사례 수정, 과제에 걸린 정정, 비교 과제, 주제가 적힌 글)을 비운다. */
function redactTaskLinked(event, scope) {
  const p = event.payload;
  const tag = (payload) => markRedacted(event, payload, 'context', scope.key);
  switch (event.type) {
    case 'ab.presented':
      if (scope.roundIds.has(p.roundId)) {
        return tag({ ...p, optionA: blank(p.optionA, ['text', 'excerpt']), optionB: blank(p.optionB, ['text', 'excerpt']) });
      }
      break;
    case 'ab.chosen':
      if (scope.roundIds.has(p.roundId) || scope.mentions(p.note) || scope.mentions(p.missFollowupNote)) {
        return tag(blank(p, ['note', 'missFollowupNote']));
      }
      break;
    case 'feedback.corrected':
    case 'memory.edited': {
      const linkedRound = p.targetLayer === 'exemplars' && typeof p.canonicalKey === 'string'
        && p.canonicalKey.startsWith('round:') && scope.roundIds.has(p.canonicalKey.slice('round:'.length));
      const linkedTask = scope.hasKeyOf(p.taskKey) || (typeof p.proofEventId === 'string' && scope.proofIds.has(p.proofEventId));
      const mentionsTopic = OVERRIDE_TEXT_FIELDS.some((f) => scope.mentions(p[f]));
      if (linkedRound || linkedTask || mentionsTopic) return tag(blank(p, OVERRIDE_TEXT_FIELDS));
      break;
    }
    case 'proof.judged':
      if (scope.proofIds.has(event.id)) return tag(blank(p, PROOF_TEXT_FIELDS));
      break;
    case 'dilemma.answered':
      if (scope.mentions(p.note)) return tag(blank(p, ['note']));
      break;
    case 'tension.resolved':
      if (scope.mentions(p.conditionText) || scope.mentions(p.condition)) return tag(blank(p, ['conditionText', 'condition']));
      break;
    default:
      break;
  }
  return event;
}

/**
 * (층, 키)에 해당하는 이 사건의 민감 본문을 비운다. 해당 없으면 원래 사건을 돌려준다.
 * 일회성 과제 키(context::task:…)는 scope(taskRedactionScope 결과)를 주면 그 과제로 만든 라운드와 사례 원문까지 비운다.
 */
export function redactEventForKey(event, layer, key, scope = null) {
  const p = event.payload;
  if (!p) return event;
  if ((event.type === 'feedback.corrected' || event.type === 'memory.edited') && p.targetLayer === layer && p.canonicalKey === key) {
    return markRedacted(event, blank(p, OVERRIDE_TEXT_FIELDS), layer, key);
  }
  if (layer === 'exemplars' && key.startsWith('round:')) {
    const rid = key.slice('round:'.length);
    if (event.type === 'ab.presented' && p.roundId === rid) {
      return markRedacted(event, { ...p, optionA: blank(p.optionA, ['text', 'excerpt']), optionB: blank(p.optionB, ['text', 'excerpt']) }, layer, key);
    }
    if (event.type === 'ab.chosen' && p.roundId === rid) {
      return markRedacted(event, blank(p, ['note', 'missFollowupNote']), layer, key);
    }
  }
  if (layer === 'context' && event.type === 'context.stated') {
    if (key.startsWith('task:') && taskKeyMatches(p.topic, key)) {
      return markRedacted(event, blank(p, ['topic', 'frustration']), layer, key);
    }
    if (key === 'skill' && oneLine(p.skillLevel)) {
      return markRedacted(event, blank(p, ['skillLevel']), layer, key);
    }
  }
  if (key.startsWith('task:') && scope && scope.key === key) {
    const linked = redactTaskLinked(event, scope);
    if (linked !== event) return linked;
  }
  if (event.type === 'dilemma.answered' && key === `dilemma:${p.dilemmaId}`) {
    return markRedacted(event, blank(p, ['note']), layer, key);
  }
  if (event.type === 'tension.resolved' && p.tensionKey === key) {
    return markRedacted(event, blank(p, ['conditionText', 'condition']), layer, key);
  }
  return event;
}

/**
 * 사건 목록 전체에 (층, 키) 철회를 적용한다. 과제 키면 그 과제로 만든 라운드와 사례,
 * 그 과제에 걸린 정정과 블라인드 비교 원문까지 함께 비운다.
 * targetType: 'task'를 주면 층과 상관없이 과제 철회로 본다.
 */
export function redactEventsForKey(events, layer, key, { targetType } = {}) {
  const isTask = typeof key === 'string' && key.startsWith('task:') && (layer === 'context' || targetType === 'task');
  const scope = isTask ? taskRedactionScope(events, key) : null;
  const effectiveLayer = isTask ? 'context' : layer;
  return events.map((e) => redactEventForKey(e, effectiveLayer, key, scope));
}
