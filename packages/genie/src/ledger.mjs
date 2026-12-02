// 닫힌 사건 원장: 추가, 철회(본문 파기 + 묘비), 복구, 직접 수정, 모순 해소, JSON 내보내기와 복원.
// 원장은 바꾸지 않고 새 원장을 돌려준다. 시계와 난수를 쓰지 않는다(시각과 id는 호출한 쪽이 넣는다).

import { DEFAULT_SOURCE, SCHEMA_VERSION, validateEvent } from './schema.mjs';
import { indexRounds, isFollowupAmendment, redactEventsForKey } from './events.mjs';
import { cmp, fnv1a, stableStringify } from './text.mjs';

export const LEDGER_FORMAT = 'synk-genie-ledger';

export function createLedger(events = []) {
  return Object.freeze({ schemaVersion: SCHEMA_VERSION, events: Object.freeze([...events]) });
}

function lastSeq(ledger) {
  return ledger.events.reduce((m, e) => Math.max(m, e.seq), 0);
}

/** id가 없으면 내용으로 결정적 id를 만든다(기기 간 병합에서 겹치지 않게 내용 해시). */
export function deriveEventId(input) {
  return `evt-${fnv1a(stableStringify({ type: input.type, origin: input.origin, timestamp: input.timestamp, payload: input.payload }))}`;
}

/** 철회 사건 하나가 가리키는 범위로 앞선 사건들의 민감 본문을 비운다. */
function redactForRetraction(events, payload) {
  return redactEventsForKey(events, payload.targetLayer, payload.canonicalKey, { targetType: payload.targetType });
}

/**
 * 사건을 원장에 더한다. seq는 자동으로 하나씩 늘린다.
 * 같은 roundId의 두 번째 선택은 무시한다(빗나감 확인 답만 예외로 받는다).
 * memory.retracted는 이 함수로 직접 넣어도 retractMemory와 똑같이 앞선 원문을 파기한다.
 * @returns {{ ledger, event: object|null, accepted: boolean, reason: string|null }}
 */
export function appendEvent(ledger, input) {
  const base = ledger ?? createLedger();
  const event = {
    id: input.id ?? deriveEventId(input),
    seq: lastSeq(base) + 1,
    schemaVersion: SCHEMA_VERSION,
    origin: input.origin,
    timestamp: input.timestamp,
    type: input.type,
    source: input.source ?? DEFAULT_SOURCE[input.type],
    payload: input.payload ?? {},
  };
  const { ok, errors } = validateEvent(event);
  if (!ok) throw new TypeError(`지니 사건 검증 실패: ${errors.join(' / ')}`);
  if (base.events.some((e) => e.id === event.id)) {
    return { ledger: base, event: null, accepted: false, reason: 'duplicate_id' };
  }
  if (event.type === 'ab.chosen') {
    const rounds = indexRounds(base.events);
    const r = rounds.get(event.payload.roundId);
    if (!r) return { ledger: base, event: null, accepted: false, reason: 'unknown_round' };
    if (r.choice) {
      if (isFollowupAmendment(r, event)) {
        const amended = { ...event, source: 'corrected' };
        return { ledger: createLedger([...base.events, amended]), event: amended, accepted: true, reason: 'miss_followup' };
      }
      return { ledger: base, event: null, accepted: false, reason: 'duplicate_round_choice' };
    }
    if (event.payload.missFollowupNote && event.payload.missFollowupNote.trim()) event.source = 'corrected';
  }
  if (event.type === 'ab.presented' && indexRounds(base.events).has(event.payload.roundId)) {
    return { ledger: base, event: null, accepted: false, reason: 'duplicate_round' };
  }
  if (event.type === 'memory.retracted') {
    const redacted = redactForRetraction(base.events, event.payload);
    return { ledger: createLedger([...redacted, event]), event, accepted: true, reason: null };
  }
  return { ledger: createLedger([...base.events, event]), event, accepted: true, reason: null };
}

/** 예측이 빗나간 라운드에서 「저쪽에서 뭐가 더 끌렸어?」에 대한 답을 기록한다(corrected 승격). */
export function recordMissFollowup(ledger, { roundId, note, timestamp, origin, id }) {
  const r = indexRounds(ledger.events).get(roundId);
  if (!r?.choice) return { ledger, event: null, accepted: false, reason: 'unknown_round' };
  return appendEvent(ledger, {
    id,
    type: 'ab.chosen',
    origin: origin ?? r.choice.origin,
    timestamp,
    source: 'corrected',
    payload: { roundId, chosenId: r.choice.payload.chosenId, rejectTags: [], note: '', missFollowupNote: note },
  });
}

/** 사건 목록에서 각 철회 사건보다 앞선 해당 키의 민감 본문을 비운다. */
export function applyRedactions(events) {
  const out = [...events];
  for (let i = 0; i < out.length; i += 1) {
    const e = out[i];
    if (e.type !== 'memory.retracted') continue;
    const redacted = redactForRetraction(out.slice(0, i), e.payload);
    for (let j = 0; j < i; j += 1) out[j] = redacted[j];
  }
  return out;
}

/**
 * 기억 철회: (층, 정규화 키)에 묘비를 남기고, 원장 안의 이전 민감 본문을 파기한다.
 * 일회성 과제(context, task:…)를 지우면 그 과제로 만든 A/B 라운드 시안과 메모, 사례 수정,
 * 그 과제에 걸린 정정(taskKey · proofEventId)과 비교 과제 글도 함께 비운다.
 */
export function retractMemory(ledger, { targetLayer, canonicalKey, targetType, timestamp, origin = 'live', id }) {
  const payload = { targetLayer, canonicalKey };
  if (targetType !== undefined) payload.targetType = targetType;
  return appendEvent(ledger, { id, type: 'memory.retracted', source: 'retracted', origin, timestamp, payload });
}

/** 명시 복구(묘비 뒤에 쌓인 새 근거를 다시 반영한다). */
export function reviveMemory(ledger, { targetLayer, canonicalKey, timestamp, origin = 'live', id }) {
  return appendEvent(ledger, { id, type: 'memory.revived', origin, timestamp, payload: { targetLayer, canonicalKey } });
}

/** 기억 서랍에서 직접 수정. */
export function editMemory(ledger, { targetLayer, canonicalKey, ruleText, shortText, approvedExcerpt, rejectedExcerpt, reason, timestamp, origin = 'live', id }) {
  const payload = { targetLayer, canonicalKey };
  for (const [k, v] of Object.entries({ ruleText, shortText, approvedExcerpt, rejectedExcerpt, reason })) if (v !== undefined) payload[k] = v;
  return appendEvent(ledger, { id, type: 'memory.edited', origin, timestamp, payload });
}

/**
 * 모순 해소.
 * - keep_observed / keep_declared: 그 출처의 규칙이 실제로 있을 때만 해소된다.
 * - winnerRuleId / loserRuleId(「층::키」 또는 키): 실제로 있는 두 규칙 가운데 하나를 직접 고른다.
 * - contextual: condition(또는 conditionText)에 「초안은 짧게, 보고서는 자세하게」 같은 상황 조건을 적는다.
 */
export function resolveTension(ledger, { tensionKey, resolution, conditionText, condition, winnerRuleId, loserRuleId, timestamp, origin = 'live', id }) {
  const payload = { tensionKey, resolution, conditionText: conditionText ?? condition ?? '' };
  if (condition !== undefined) payload.condition = condition;
  if (winnerRuleId !== undefined) payload.winnerRuleId = winnerRuleId;
  if (loserRuleId !== undefined) payload.loserRuleId = loserRuleId;
  return appendEvent(ledger, { id, type: 'tension.resolved', origin, timestamp, payload });
}

/** 아직 선택이 오지 않은(봉투를 열지 않은) 라운드 id. */
function unsealedRoundIds(events) {
  const open = new Set();
  for (const r of indexRounds(events).values()) if (!r.choice) open.add(r.roundId);
  return open;
}

/**
 * JSON 내보내기(결정적: 같은 원장이면 같은 글).
 * options.redactUnsealed가 true면 선택 전인 라운드의 봉인 예측과 좌우 배치를 백업 사본에서 가린다.
 */
export function exportLedger(ledger, options = {}) {
  let events = [...ledger.events].sort((a, b) => a.seq - b.seq);
  if (options?.redactUnsealed === true) {
    const open = unsealedRoundIds(events);
    events = events.map((e) => {
      if (e.type !== 'ab.presented' || !open.has(e.payload.roundId)) return e;
      const { prediction, displayOrder, slotOrder, ...rest } = e.payload;
      if (prediction === undefined && displayOrder === undefined && slotOrder === undefined) return e;
      return { ...e, payload: { ...rest, predictionHidden: true } };
    });
  }
  return `${JSON.stringify({ format: LEDGER_FORMAT, schemaVersion: SCHEMA_VERSION, events }, null, 2)}\n`;
}

function parseIncoming(incoming) {
  let data = incoming;
  if (typeof incoming === 'string') {
    try {
      data = JSON.parse(incoming);
    } catch {
      throw new TypeError('백업 파일이 올바른 JSON이 아니다');
    }
  }
  if (Array.isArray(data)) return data;
  if (data && typeof data === 'object' && Array.isArray(data.events)) {
    if (data.format !== undefined && data.format !== LEDGER_FORMAT) throw new TypeError('지니 원장 백업 파일이 아니다');
    if (data.schemaVersion !== undefined && data.schemaVersion !== SCHEMA_VERSION) throw new TypeError(`지원하지 않는 원장 판 ${data.schemaVersion}`);
    return data.events;
  }
  throw new TypeError('백업 파일에 사건 목록이 없다');
}

/** 한 원장 안의 순서: 원래 seq 오름차순, 같으면 배열 순서. 시각 문자열로는 다시 줄 세우지 않는다. */
function inLedgerOrder(list) {
  return list.map((e, i) => ({ e, i })).sort((a, b) => a.e.seq - b.e.seq || a.i - b.i).map((x) => x.e);
}

/** 같은 id면 파기된 쪽을 남긴다(지운 본문이 되살아나지 않게). 둘 다 같으면 먼저 온 쪽. */
function preferRedacted(prev, next) {
  if (next.redacted === true && prev.redacted !== true) return next;
  return prev;
}

function dedupe(list) {
  const byId = new Map();
  const order = [];
  let dupes = 0;
  for (const e of list) {
    const prev = byId.get(e.id);
    if (prev) {
      dupes += 1;
      byId.set(e.id, preferRedacted(prev, e));
      continue;
    }
    byId.set(e.id, e);
    order.push(e.id);
  }
  return { list: order.map((id) => byId.get(id)), byId, dupes };
}

/**
 * 두 원장을 합친다. 각 원장 안의 상대 순서(철회 선후 포함)는 그대로 지키고,
 * 서로 다른 원장 사건 사이에서만 (timestamp, id)로 앞뒤를 정한다.
 * 어느 쪽을 기준으로 합치든 결과가 같다(위상 정렬 + 결정적 우선순위).
 */
function mergeChains(chains, byId) {
  const next = new Map();
  const indeg = new Map();
  for (const id of byId.keys()) {
    next.set(id, new Set());
    indeg.set(id, 0);
  }
  for (const chain of chains) {
    for (let i = 1; i < chain.length; i += 1) {
      const a = chain[i - 1].id;
      const b = chain[i].id;
      if (a === b || next.get(a).has(b)) continue;
      next.get(a).add(b);
      indeg.set(b, indeg.get(b) + 1);
    }
  }
  const prio = (id) => byId.get(id);
  const before = (x, y) => cmp(prio(x).timestamp, prio(y).timestamp) || cmp(x, y);
  const out = [];
  const done = new Set();
  const ready = [...byId.keys()].filter((id) => indeg.get(id) === 0);
  while (out.length < byId.size) {
    let pick = null;
    if (ready.length) {
      ready.sort(before);
      pick = ready.shift();
    } else {
      // 두 원장이 같은 사건을 서로 다른 순서로 가진 경우(순환): 남은 것 가운데 가장 이른 것부터 푼다.
      pick = [...byId.keys()].filter((id) => !done.has(id)).sort(before)[0];
    }
    if (done.has(pick)) continue;
    done.add(pick);
    out.push(byId.get(pick));
    for (const n of next.get(pick)) {
      indeg.set(n, indeg.get(n) - 1);
      if (indeg.get(n) === 0 && !done.has(n)) ready.push(n);
    }
  }
  return out;
}

/**
 * JSON 복원.
 * - replace: 들어온 원장으로 덮어쓴다. 원래 seq 순서를 지킨다(시계가 뒤로 간 기록도 선택이 제시 앞으로 가지 않는다).
 * - merge: 사건 id로 중복을 없애고, 각 원장 안의 순서를 지키며 합친 뒤 seq를 1부터 다시 매긴다.
 *   같은 id가 양쪽에 있으면 파기된 쪽을 남겨 지운 본문이 되살아나지 않게 한다.
 * 어느 쪽이든 철회 사건 앞의 민감 본문은 다시 파기한다.
 * 들어온 사건이 있는데 하나도 유효하지 않으면 원장을 건드리지 않고 aborted로 알린다.
 * @returns {{ ledger, report: { mode, incoming, added, duplicates, rejected, aborted? }, aborted?: true, reason?: string }}
 */
export function restoreLedger(current, incoming, { mode = 'replace' } = {}) {
  if (mode !== 'replace' && mode !== 'merge') throw new TypeError("mode는 'replace' 또는 'merge'여야 한다");
  const raw = parseIncoming(incoming);
  const valid = [];
  let rejected = 0;
  for (const e of raw) {
    if (validateEvent(e).ok) valid.push(e);
    else rejected += 1;
  }
  if (raw.length > 0 && valid.length === 0) {
    const reason = 'all_events_rejected';
    return {
      ledger: current ?? createLedger(),
      report: { mode, incoming: raw.length, added: 0, duplicates: 0, rejected, aborted: true, reason },
      aborted: true,
      reason,
    };
  }
  const incomingChain = dedupe(inLedgerOrder(valid));
  let ordered;
  let added;
  let duplicates = incomingChain.dupes;
  if (mode === 'replace') {
    ordered = incomingChain.list;
    added = ordered.length;
  } else {
    const currentChain = dedupe(inLedgerOrder([...(current?.events ?? [])]));
    const byId = new Map(currentChain.byId);
    added = 0;
    for (const e of incomingChain.list) {
      const prev = byId.get(e.id);
      if (prev) {
        duplicates += 1;
        byId.set(e.id, preferRedacted(prev, e));
      } else {
        byId.set(e.id, e);
        added += 1;
      }
    }
    ordered = mergeChains([currentChain.list, incomingChain.list], byId);
  }
  const events = applyRedactions(ordered.map((e, i) => ({ ...e, seq: i + 1 })));
  return {
    ledger: createLedger(events),
    report: { mode, incoming: raw.length, added, duplicates, rejected },
  };
}
