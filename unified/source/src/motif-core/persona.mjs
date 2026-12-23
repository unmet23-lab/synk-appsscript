// SYNK 모티프 7축 적응형 성격 진화 엔진(Core x Vellum):
// - P_seed_domain(active_cat, d) x P_core 명시 Prior Decay alpha(n_d)
// - 일상 방향 피드백(정확히 +-0.20 Step Shift + 반대 방향 가드 해제, 잠금 축 보호: GD7, GD8, CD1, CD3)
// - 장기 자동 학습(비대상 축 무오염, 신호 방향 유지, 세션/주간 상한 엄수: GD4)
// - 주간 변화 카드는 오직 자동 학습 누적분(auto_deltas)만 감지(GD5, GD6, CD4)
// - 개별 삭제 시 대기 신호 제거, 전환/복원 후 기여 내역 동기화, 체크포인트 정밀 갱신(GD1, GD2, GD3, CD2, CD5)

import {
  ALL_CATEGORY_IDS,
  DEFAULT_P_CORE,
  PERSONA_AXES,
  PERSONA_AXIS_META,
  PERSONA_DOMAINS,
  PERSONA_LIMITS,
  P_SEED_DOMAIN,
  allowedCategoriesForCompartment,
  clamp01,
  clampRange,
} from './constants.mjs';

const zeroVec = () => Object.fromEntries(PERSONA_AXES.map(a => [a, 0]));
const cloneVec = v => Object.fromEntries(PERSONA_AXES.map(a => [a, clamp01(v?.[a] ?? 0.5)]));
const cloneDeltaVec = v => Object.fromEntries(PERSONA_AXES.map(a => [a, Number.isFinite(Number(v?.[a])) ? Math.round(Number(v[a]) * 10000) / 10000 : 0]));

function cloneDomainMap(src, fn) {
  const out = {};
  for (const d of PERSONA_DOMAINS) out[d] = fn(src?.[d]);
  return out;
}

function defaultGuards() {
  const floor = {};
  const ceil = {};
  for (const d of PERSONA_DOMAINS) {
    floor[d] = Object.fromEntries(PERSONA_AXES.map(a => [a, 0]));
    ceil[d] = Object.fromEntries(PERSONA_AXES.map(a => [a, 1]));
  }
  return { floor, ceil };
}

function defaultLocks() {
  const locked = { global: {} };
  const declared = { global: {} };
  for (const d of PERSONA_DOMAINS) {
    locked[d] = {};
    declared[d] = {};
  }
  return { locked, declared };
}

function makeSeedMap(categoryId, seedOverride = null) {
  const cat = ALL_CATEGORY_IDS.includes(categoryId) ? categoryId : 'neutral_default';
  const base = P_SEED_DOMAIN[cat] || P_SEED_DOMAIN.neutral_default;
  const out = {};
  for (const d of PERSONA_DOMAINS) {
    out[d] = cloneVec(base[d]);
    if (seedOverride && typeof seedOverride === 'object') {
      for (const a of PERSONA_AXES) {
        if (Number.isFinite(Number(seedOverride[a]))) {
          const blended = base[d][a] * 0.4 + clampRange(seedOverride[a], PERSONA_LIMITS.directSeedMin, PERSONA_LIMITS.directSeedMax) * 0.6;
          out[d][a] = clampRange(blended, PERSONA_LIMITS.directSeedMin, PERSONA_LIMITS.directSeedMax);
        }
      }
    }
  }
  return out;
}

// sync8 GA7: 체크포인트 ID에 사건 ID 전체를 반영하는 결정론적 순수 JS 해시(끝 24자가 같은 두 사건도 서로 다른 ID를 받는다)
export function checkpointEventHash(id) {
  const s = String(id ?? '');
  let h1 = 0x811c9dc5, h2 = 0x01000193 ^ 0x9e3779b9;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ c, 0x01000193) >>> 0;
  }
  return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
}

// srv8-r2: 잠금(l) · 자동 학습(d) 재발급 카드 ID. 정제한 사건 ID가 24자 이하이면 구판 형식을 그대로 쓰고, 24자를 넘어 절단 충돌 위험이 있을 때만 전체 해시를 쓴다.
// 같은 발급 사건의 다른 표기(구판 24자 절단 · 해시)는 별칭으로 함께 싣고, 확인 · 되돌리기 CAS에서 인정해 구판 원장의 confirm_seq가 떨어지지 않게 한다.
function reissueCardCheckpoint(next, tag, rawId) {
  const prefix = `ckpt-${next.wipe_epoch}-${next.confirm_seq}-${tag}`;
  const cleanId = String(rawId ?? '').replace(/[^A-Za-z0-9_-]/g, '');
  const hashed = `${prefix}${checkpointEventHash(rawId)}`;
  const legacy = `${prefix}${cleanId.slice(-24)}`;
  // sync9 GA4 · srv9 GA4: 이전 카드 ID와 그 별칭에 겹치는 표기는 새 카드의 별칭으로 받지 않는다
  const prevIds = new Set([next.card_checkpoint_id, ...(Array.isArray(next.card_checkpoint_aliases?.ids) ? next.card_checkpoint_aliases.ids : [])]);
  const reissued = cleanId && cleanId.length <= 24 && !prevIds.has(legacy) ? legacy : hashed;
  next.card_checkpoint_id = reissued;
  if (next.last_confirmed_checkpoint) next.last_confirmed_checkpoint.card_checkpoint_id = reissued;
  next.card_checkpoint_aliases = { card_checkpoint_id: reissued, ids: [hashed, ...(cleanId ? [legacy] : [])].filter(id => id !== reissued && !prevIds.has(id)) };
}


// 현재 카드 ID이거나, 바로 그 카드를 발급한 같은 사건의 다른 표기(구판 절단 · 해시)인지 확인한다(카드가 다시 바뀌면 별칭도 효력을 잃는다)
export function matchesCardCheckpoint(state, cardCheckpointId) {
  if (typeof cardCheckpointId !== 'string' || !cardCheckpointId) return false;
  if (cardCheckpointId === state?.card_checkpoint_id) return true;
  const aliases = state?.card_checkpoint_aliases;
  return Boolean(aliases) && aliases.card_checkpoint_id === state.card_checkpoint_id && Array.isArray(aliases.ids) && aliases.ids.includes(cardCheckpointId);
}

export function computePriorDecay(effectiveInteractions = 0) {
  const n = Math.max(0, Number(effectiveInteractions) || 0);
  return Math.round((1 / (1 + n / 6)) * 10000) / 10000;
}

// srv11 C1: 확인 당시 alpha와 지금 alpha의 차이. p_core가 x만큼 움직이면 두 시점의 p_base 변동은 이 값 * x만큼 다르다
function checkpointAlphaGap(state, d) {
  const ckptN = state.last_confirmed_checkpoint?.domain_interactions?.[d];
  if (!Number.isFinite(Number(ckptN))) return 0;
  return computePriorDecay(ckptN) - computePriorDecay(state.domain_interactions?.[d] || 0);
}

function snapshotPLong(state) {
  const out = {};
  for (const d of PERSONA_DOMAINS) {
    out[d] = computeEffectivePersona(state, { domainId: d }).p_long;
  }
  return out;
}

export function createInitialPersonaState({
  subjectId = 'local-subject',
  compartmentId = 'personal',
  categoryId = null,
  seedOverride = null,
  pCore = null,
  wipeEpoch = 0,
  now = new Date().toISOString(),
  idGen = null,
} = {}) {
  const allowed = allowedCategoriesForCompartment(compartmentId);
  const defaultCat = compartmentId === 'company' ? 'work_chief' : 'neutral_default';
  const resolvedCat = categoryId && allowed.includes(categoryId) ? categoryId : defaultCat;
  const genId = typeof idGen === 'function' ? idGen : tag => `${tag}-${wipeEpoch}-0`;
  const guards = defaultGuards();
  const locks = defaultLocks();
  const deltas = cloneDomainMap(null, zeroVec);
  const autoDeltas = cloneDomainMap(null, zeroVec);
  const interactions = Object.fromEntries(PERSONA_DOMAINS.map(d => [d, 0]));
  const cardId = genId('ckpt');

  const initial = {
    subject_id: subjectId,
    compartment_id: compartmentId,
    active_chat_category_id: resolvedCat,
    category_chosen: categoryId !== null && allowed.includes(categoryId),
    seed_domain: makeSeedMap(resolvedCat, seedOverride),
    p_core: cloneVec(pCore || DEFAULT_P_CORE),
    p_core_anchor: cloneVec(pCore || DEFAULT_P_CORE),
    domain_interactions: interactions,
    deltas,
    // 자동 학습으로만 누적된 실효 이동량(주간 변화 카드 트리거와 「원래대로」의 정확한 기준: GD6, CD4)
    auto_deltas: autoDeltas,
    guards,
    locked: locks.locked,
    declared: locks.declared,
    honorific: 'polite',
    sycophancy_frozen: false,
    challenge_floor_boosted: false,
    wipe_epoch: wipeEpoch,
    confirm_seq: 0,
    card_checkpoint_id: cardId,
    last_confirmed_checkpoint: null,
    pre_switch_checkpoint: null,
    delta_contributions: [], // [{ event_id, source_event_ids[], domain_id, axis, delta, kind, confirmed_at_seq? }]
    pending_signals: {}, // `${domain}:${axis}` -> [{ day_key, sign, magnitude, event_id }]
    session_delta_used: {},
    weekly_delta_used: {},
    sensitivity_tag: 'daily_taste',
  };
  initial.last_confirmed_checkpoint = {
    card_checkpoint_id: cardId,
    confirm_seq: 0,
    wipe_epoch: wipeEpoch,
    category_id: resolvedCat,
    deltas: cloneDomainMap(deltas, cloneDeltaVec),
    auto_deltas: cloneDomainMap(autoDeltas, cloneDeltaVec),
    domain_interactions: { ...interactions },
    p_long_snapshot: snapshotPLong(initial),
    source_event_ids: [],
    created_at: now,
  };
  return initial;
}

export function clonePersonaState(state) {
  return JSON.parse(JSON.stringify(state));
}

function applyCharacterEnvelope(val, axis, characterEnvelope) {
  if (!characterEnvelope || typeof characterEnvelope !== 'object') return clamp01(val);
  const band = characterEnvelope[axis] || characterEnvelope.default || null;
  if (!band || !Array.isArray(band) || band.length !== 2) return clamp01(val);
  return clampRange(val, band[0], band[1]);
}

export function computeEffectivePersona(
  state,
  { domainId = 'work', sessionOffset = null, characterEnvelope = null } = {},
) {
  const d = PERSONA_DOMAINS.includes(domainId) ? domainId : 'work';
  const alpha = computePriorDecay(state.domain_interactions?.[d] || 0);
  const pBase = {};
  const pLong = {};
  const pEff = {};

  for (const axis of PERSONA_AXES) {
    const seedVal = state.seed_domain?.[d]?.[axis] ?? 0.5;
    const coreVal = state.p_core?.[axis] ?? 0.5;
    const rawBase = alpha * seedVal + (1 - alpha) * coreVal;
    pBase[axis] = applyCharacterEnvelope(rawBase, axis, characterEnvelope);

    if (state.locked?.[d]?.[axis] === true && Number.isFinite(Number(state.declared?.[d]?.[axis]))) {
      pLong[axis] = applyCharacterEnvelope(state.declared[d][axis], axis, characterEnvelope);
    } else if (state.locked?.global?.[axis] === true && Number.isFinite(Number(state.declared?.global?.[axis]))) {
      pLong[axis] = applyCharacterEnvelope(state.declared.global[axis], axis, characterEnvelope);
    } else {
      const floor = state.guards?.floor?.[d]?.[axis] ?? 0;
      const ceil = state.guards?.ceil?.[d]?.[axis] ?? 1;
      const delta = state.deltas?.[d]?.[axis] ?? 0;
      pLong[axis] = applyCharacterEnvelope(clampRange(pBase[axis] + delta, floor, ceil), axis, characterEnvelope);
    }

    // A8: 비유한(NaN 등) sessionOffset은 최솟값(-0.15)이 아니라 중립 0으로 처리한다
    const rawOffset = sessionOffset?.[axis];
    const numOffset = rawOffset === null || rawOffset === undefined || rawOffset === '' ? 0 : Number(rawOffset);
    const l5 = Number.isFinite(numOffset) ? clampRange(numOffset, -PERSONA_LIMITS.sessionMaxOffset, PERSONA_LIMITS.sessionMaxOffset) : 0;
    pEff[axis] = applyCharacterEnvelope(clamp01(pLong[axis] + l5), axis, characterEnvelope);
  }

  return {
    domain_id: d,
    alpha,
    honorific: state.honorific === 'casual' ? 'casual' : 'polite',
    sycophancy_frozen: !!state.sycophancy_frozen,
    challenge_floor_boosted: !!state.challenge_floor_boosted,
    p_base: pBase,
    p_long: pLong,
    p_eff: pEff,
  };
}

/**
 * 일상 대화 방향 피드백(GD7, GD8, CD1, CD3 수정):
 * - global 잠긴 축은 p_core도 건드리지 않고 거부.
 * - p_core 이동 전에 도메인별 before를 스냅샷해 정확히 +-0.20 Step Shift 적용.
 * - 반대 방향 가드(ceil/floor)는 새 목표 방향에 막히지 않도록 즉시 해제!
 * - 사용자 직접 피드백은 자동 학습 주간 카드(auto_deltas)에 섞지 않는다.
 */
export function applyDirectionalFeedback(
  state,
  { axis, direction = 'up', scope = 'global', eventId = null } = {},
) {
  if (!PERSONA_AXES.includes(axis)) return { ok: false, code: 'INVALID_AXIS', state };
  const dir = direction === 'down' ? -1 : 1;
  const targets = scope === 'global' ? PERSONA_DOMAINS : (PERSONA_DOMAINS.includes(scope) ? [scope] : []);
  if (!targets.length) return { ok: false, code: 'INVALID_SCOPE', state };
  if (scope === 'global' && state.locked?.global?.[axis]) {
    return { ok: false, code: 'AXIS_LOCKED', state };
  }
  if (scope !== 'global' && (state.locked?.[scope]?.[axis] || state.locked?.global?.[axis])) {
    return { ok: false, code: 'AXIS_LOCKED', state };
  }

  const next = clonePersonaState(state);

  // 1) p_core 변경 전에 각 도메인 현재 실효값을 스냅샷(GD8/CD3 이중 이동 차단!)
  const beforeByDomain = {};
  for (const d of targets) {
    beforeByDomain[d] = computeEffectivePersona(next, { domainId: d }).p_long[axis];
  }

  // sync8 GA5: p_core_anchor가 없는 구버전 상태라면 첫 전역 피드백을 적용하기 전에 현재 p_core에서 이미 기록된 전역 이동분을 뺀 값을 앵커로 저장해, 이 피드백만 지워도 기본값이 아닌 원래 값으로 돌아가게 한다
  if (scope === 'global' && (!next.p_core_anchor || !Number.isFinite(Number(next.p_core_anchor[axis])))) {
    const recordedShift = new Map();
    for (const c of next.delta_contributions || []) {
      if ((c.kind === 'directional_feedback' || c.kind === 'p_core_shift_only') && c.scope === 'global' && c.event_id && typeof c.p_core_shift === 'number' && c.p_core_shift !== 0) {
        recordedShift.set(c.axis, (recordedShift.get(c.axis) || 0) + c.p_core_shift);
      }
    }
    const anchorOf = a => clamp01((next.p_core?.[a] ?? 0.5) - (recordedShift.get(a) || 0));
    if (!next.p_core_anchor) {
      next.p_core_anchor = Object.fromEntries(PERSONA_AXES.map(a => [a, anchorOf(a)]));
    } else {
      next.p_core_anchor[axis] = anchorOf(axis);
    }
  }
  const prevPCore = scope === 'global' ? (next.p_core[axis] ?? 0.5) : null;
  if (scope === 'global') {
    next.p_core[axis] = clamp01((next.p_core[axis] ?? 0.5) + dir * PERSONA_LIMITS.stepShift);
  }
  const pCoreShift = scope === 'global' ? Math.round((next.p_core[axis] - prevPCore) * 10000) / 10000 : 0;
  const rawPCoreStep = scope === 'global' ? Math.round(dir * PERSONA_LIMITS.stepShift * 10000) / 10000 : 0;
  let pCoreShiftRecorded = false;

  for (const d of targets) {
    if (next.locked[d]?.[axis] || next.locked.global?.[axis]) continue;
    const before = beforeByDomain[d];
    const targetVal = clamp01(before + dir * PERSONA_LIMITS.stepShift);
    const pBaseNow = computeEffectivePersona(next, { domainId: d }).p_base[axis];
    const prevGuard = { floor: next.guards.floor[d][axis], ceil: next.guards.ceil[d][axis] };

    // GD7/CD1: 새 목표 방향으로 이동할 때 이전 반대 방향 가드가 목표를 막지 않도록 즉시 해제!
    if (dir > 0) {
      next.guards.ceil[d][axis] = 1;
      next.guards.floor[d][axis] = Math.min(targetVal, 0.55);
    } else {
      next.guards.floor[d][axis] = 0;
      next.guards.ceil[d][axis] = Math.max(targetVal, 0.45);
    }

    const newDelta = Math.round((targetVal - pBaseNow) * 10000) / 10000;
    const oldDelta = next.deltas[d][axis] || 0;
    next.deltas[d][axis] = newDelta;
    // 사용자 직접 피드백은 자동 학습 오프셋을 변경하지 않고 기준 체크포인트에도 직접 반영해 주간 카드 오탐을 막는다(CD4)
    if (next.last_confirmed_checkpoint?.deltas?.[d]) {
      // srv11 C1: 체크포인트 deltas는 확인 당시 alpha 기준이므로 p_core 이동분의 alpha 차이를 함께 보정한다
      next.last_confirmed_checkpoint.deltas[d][axis] = Math.round(
        ((next.last_confirmed_checkpoint.deltas[d][axis] || 0) + (newDelta - oldDelta) + checkpointAlphaGap(next, d) * pCoreShift) * 10000,
      ) / 10000;
      next.last_confirmed_checkpoint.p_long_snapshot = snapshotPLong(next);
    }
    if (eventId) {
      // A3 · A4 · srv5 GA9: 직접 피드백 삭제 시 체크포인트 · 단방향 가드 · p_core(클램프 무관 원래 단계 포함)까지 정확히 되돌릴 수 있게 기록한다
      const assignedPCoreShift = (!pCoreShiftRecorded && (pCoreShift !== 0 || rawPCoreStep !== 0)) ? pCoreShift : 0;
      const assignedRawStep = (!pCoreShiftRecorded && rawPCoreStep !== 0) ? rawPCoreStep : 0;
      if (assignedPCoreShift !== 0 || assignedRawStep !== 0) pCoreShiftRecorded = true;
      next.delta_contributions.push({
        event_id: eventId,
        source_event_ids: [eventId],
        domain_id: d,
        axis,
        dir,
        applied_alpha: computePriorDecay(next.domain_interactions?.[d] || 0),
        delta: Math.round((newDelta - oldDelta) * 10000) / 10000,
        kind: 'directional_feedback',
        confirmed_at_seq: next.confirm_seq,
        scope,
        p_core_shift: assignedPCoreShift,
        ...(assignedRawStep !== 0 ? { raw_p_core_step: assignedRawStep } : {}),
        prev_guard: prevGuard,
      });
    }
  }
  // srv5 GA11: 4개 도메인이 모두 개별 잠겨 있어 루프에서 기록되지 않았더라도 전역 p_core 이동 내역은 p_core_shift_only로 남겨 삭제 원복을 보장한다
  if (eventId && scope === 'global' && !pCoreShiftRecorded && (pCoreShift !== 0 || rawPCoreStep !== 0)) {
    next.delta_contributions.push({
      event_id: eventId,
      source_event_ids: [eventId],
      domain_id: null,
      axis,
      delta: 0,
      kind: 'p_core_shift_only',
      scope: 'global',
      p_core_shift: pCoreShift,
      ...(rawPCoreStep !== 0 ? { raw_p_core_step: rawPCoreStep } : {}),
      preserve_domain_base: true,
    });
  }

  return {
    ok: true,
    state: next,
    sync_core_patch: scope === 'global' ? { axis, value: next.p_core[axis] } : null,
  };
}

function driftKeyOf(st) {
  return checkWeeklyDriftCard(st).drifts
    .map(x => `${x.domain_id}:${x.axis}:${x.diff >= 0 ? '+' : '-'}`)
    .sort()
    .join(',');
}

export function setAxisHardLock(state, { scope = 'global', axis, value, locked = true, eventId = null } = {}) {
  if (!PERSONA_AXES.includes(axis)) return { ok: false, code: 'INVALID_AXIS', state };
  if (scope !== 'global' && !PERSONA_DOMAINS.includes(scope)) return { ok: false, code: 'INVALID_SCOPE', state };
  const beforeDriftKey = driftKeyOf(state);
  const next = clonePersonaState(state);
  const targets = scope === 'global' ? PERSONA_DOMAINS : [scope];

  const pruneContributionsForDomains = (domainsToPrune) => {
    const kept = [];
    const orphanedShifts = new Map();
    const orphanedRawSteps = new Map();
    for (const c of next.delta_contributions || []) {
      // srv5 GA7: 전역 핀 · 전역 슬라이더로 p_core를 덮어쓸 때는 이전 전역 피드백의 p_core_shift_only 잔여 항목도 함께 정리한다
      if (scope === 'global' && c.kind === 'p_core_shift_only' && c.axis === axis) {
        continue;
      }
      if (domainsToPrune.includes(c.domain_id) && c.axis === axis) {
        if (c.kind === 'directional_feedback' && c.scope === 'global' && c.event_id) {
          if (typeof c.p_core_shift === 'number' && c.p_core_shift !== 0) {
            orphanedShifts.set(c.event_id, (orphanedShifts.get(c.event_id) || 0) + c.p_core_shift);
          }
          if (typeof c.raw_p_core_step === 'number' && c.raw_p_core_step !== 0 && !orphanedRawSteps.has(c.event_id)) {
            orphanedRawSteps.set(c.event_id, c.raw_p_core_step);
          }
        } else if (c.kind === 'slow_learning' || c.kind === 'slow_interaction_only') {
          // srv5 GA10: 핀·슬라이더로 축 delta가 정리된 뒤에도 과거 slow_learning 사건 삭제 시 domain_interactions 감소분을 회수할 수 있게 경량 표식을 보존한다
          kept.push({
            event_id: c.event_id,
            source_event_ids: Array.isArray(c.source_event_ids) ? [...c.source_event_ids] : (c.event_id ? [c.event_id] : []),
            domain_id: c.domain_id,
            axis: c.axis,
            delta: 0,
            kind: 'slow_interaction_only',
            ...(c.confirmed_at_seq !== undefined ? { confirmed_at_seq: c.confirmed_at_seq } : {}),
          });
        }
      } else {
        // srv5 GA8: 옵션 A 전환 뒤 개별 도메인 슬라이더로 덮어쓴 도메인은 기존 p_core_shift_only의 preserved_domains에 표시해 삭제 시 슬라이더 값을 보호한다
        if (scope !== 'global' && c.kind === 'p_core_shift_only' && c.axis === axis) {
          const prevList = Array.isArray(c.preserved_domains) ? c.preserved_domains : [];
          const merged = [...new Set([...prevList, ...domainsToPrune])];
          kept.push({ ...c, preserved_domains: merged });
        } else {
          kept.push(c);
        }
      }
    }
    // A4 · sync3 Carbon A5: 부분 도메인 핀/슬라이더 조정으로 제거된 항목의 p_core_shift는 형제 도메인으로 이관하고, 전 도메인이 제거된 경우 별도 p_core_shift_only 항목으로 보존한다
    if ((orphanedShifts.size || orphanedRawSteps.size) && scope !== 'global') {
      const evIds = new Set([...orphanedShifts.keys(), ...orphanedRawSteps.keys()]);
      for (const c of kept) {
        if (c.kind === 'directional_feedback' && c.axis === axis && c.event_id && evIds.has(c.event_id)) {
          if (orphanedShifts.has(c.event_id)) {
            c.p_core_shift = Math.round(((c.p_core_shift || 0) + orphanedShifts.get(c.event_id)) * 10000) / 10000;
            orphanedShifts.delete(c.event_id);
          }
          if (orphanedRawSteps.has(c.event_id) && typeof c.raw_p_core_step !== 'number') {
            c.raw_p_core_step = orphanedRawSteps.get(c.event_id);
            orphanedRawSteps.delete(c.event_id);
          }
          evIds.delete(c.event_id);
        }
      }
      for (const evId of evIds) {
        const shift = orphanedShifts.get(evId) || 0;
        const rawStep = orphanedRawSteps.get(evId) || 0;
        if (Math.abs(shift) > 1e-9 || Math.abs(rawStep) > 1e-9) {
          kept.push({
            event_id: evId,
            domain_id: null,
            axis,
            delta: 0,
            kind: 'p_core_shift_only',
            scope: 'global',
            p_core_shift: Math.round(shift * 10000) / 10000,
            ...(rawStep !== 0 ? { raw_p_core_step: rawStep } : {}),
            preserved_domains: [...PERSONA_DOMAINS],
          });
        }
      }
    }
    next.delta_contributions = kept;
  };

  const isValidAxisNum = v => v !== null && v !== undefined && typeof v !== 'boolean' && String(v).trim() !== '' && Number.isFinite(Number(v));

  if (locked) {
    // A6: 핀 고정 시 유효하지 않은 값(''/null/false)이 0으로 강제 변환되지 않게 거절하고, 과거 단방향 가드(floor/ceil)도 초기화한다
    if (!isValidAxisNum(value)) return { ok: false, code: 'INVALID_VALUE', state };
    const v = clamp01(value);
    next.locked[scope][axis] = true;
    next.declared[scope][axis] = v;
    if (scope === 'global') {
      next.p_core[axis] = v;
      if (!next.p_core_anchor) next.p_core_anchor = {};
      next.p_core_anchor[axis] = v;
    }
    for (const d of targets) {
      next.deltas[d][axis] = 0;
      next.auto_deltas[d][axis] = 0;
      if (next.guards?.floor?.[d]) next.guards.floor[d][axis] = 0;
      if (next.guards?.ceil?.[d]) next.guards.ceil[d][axis] = 1;
      // D5/GD8: 핀 고정 시 확인 체크포인트의 기준 auto_deltas/deltas도 함께 0으로 맞춰 추후 핀 해제 시 허위 주간 카드 방지!
      if (next.last_confirmed_checkpoint?.deltas?.[d]) next.last_confirmed_checkpoint.deltas[d][axis] = 0;
      if (next.last_confirmed_checkpoint?.auto_deltas?.[d]) next.last_confirmed_checkpoint.auto_deltas[d][axis] = 0;
      if (next.pending_signals) delete next.pending_signals[`${d}:${axis}`];
    }
    // A5 · CA3 · A4: 핀으로 덮어쓴 축의 과거 기여 내역 · 대기 신호를 정리하고 부분 도메인 잠금 시 p_core_shift를 남은 도메인으로 이관한다
    pruneContributionsForDomains(targets);
  } else {
    delete next.locked[scope][axis];
    delete next.declared[scope][axis];
    // GB12/A1/CA1/A6: 핀 없이 슬라이더 값을 조절한 경우(locked: false + 유한한 숫자 value, ''/false/null 제외) 즉시 비잠금 선호로 반영!
    if (isValidAxisNum(value)) {
      const targetVal = clamp01(value);
      if (scope === 'global') {
        next.p_core[axis] = targetVal;
        if (!next.p_core_anchor) next.p_core_anchor = {};
        next.p_core_anchor[axis] = targetVal;
      }
      const updatedDomains = [];
      for (const d of targets) {
        if (next.locked[d]?.[axis] || next.locked.global?.[axis]) continue;
        const alpha = computePriorDecay(next.domain_interactions[d] || 0);
        const pBase = alpha * (next.seed_domain[d]?.[axis] ?? 0.5) + (1 - alpha) * (next.p_core[axis] ?? 0.5);
        if (next.guards.floor[d][axis] > targetVal) next.guards.floor[d][axis] = 0;
        if (next.guards.ceil[d][axis] < targetVal) next.guards.ceil[d][axis] = 1;
        const newDelta = Math.round((targetVal - pBase) * 10000) / 10000;
        next.deltas[d][axis] = newDelta;
        // GB14 · A2: 사용자가 핀 없이 슬라이더로 직접 정한 값은 미확인 자동 학습분을 대체하므로 auto_deltas는 기준선으로, 확인 deltas는 직접 지정값(newDelta)으로 맞춘다
        next.auto_deltas[d][axis] = next.last_confirmed_checkpoint?.auto_deltas?.[d]?.[axis] ?? 0;
        if (next.last_confirmed_checkpoint?.deltas?.[d]) {
          next.last_confirmed_checkpoint.deltas[d][axis] = newDelta;
        }
        if (next.pending_signals) delete next.pending_signals[`${d}:${axis}`];
        updatedDomains.push(d);
      }
      if (updatedDomains.length || scope === 'global') {
        pruneContributionsForDomains(updatedDomains);
      }
    } else if (scope !== 'global' && Array.isArray(next.delta_contributions)) {
      // sync6 B4: 숫자 지정 없이 핀만 단순 해제해 기본선으로 돌아갈 때는 p_core_shift_only의 preserved_domains에서 해당 도메인을 제거한다
      next.delta_contributions = next.delta_contributions.map(c => {
        if (c.kind === 'p_core_shift_only' && c.axis === axis && c.preserve_domain_base !== true && Array.isArray(c.preserved_domains) && c.preserved_domains.includes(scope)) {
          return { ...c, preserved_domains: c.preserved_domains.filter(d => d !== scope) };
        }
        return c;
      });
    }
  }
  if (next.last_confirmed_checkpoint) {
    next.last_confirmed_checkpoint.p_long_snapshot = snapshotPLong(next);
  }
  const afterDriftKey = driftKeyOf(next);
  const prevShownKey = next.last_shown_drift_key || beforeDriftKey || '';
  // sync5 GA1: 원장 사건(eventId 있음) 기반 잠금·슬라이더 변경은 직전 학습 상태와 무관하게 결정론적 체크포인트 ID를 발급해, 잠긴 축의 과거 신호를 지워도 다른 축의 확정 확인(weekly_confirmed)이 풀리지 않게 한다
  // sync8 GA7 · srv8-r2: 24자를 넘는 사건 ID는 절단 대신 전체 해시로 만들어 끝이 같은 두 사건도 서로 다른 체크포인트를 받는다(짧은 ID는 구판 형식 유지)
  if (eventId || (prevShownKey && prevShownKey !== afterDriftKey)) {
    reissueCardCheckpoint(next, 'l', eventId || `${scope}_${axis}`);
  }
  next.last_shown_drift_key = afterDriftKey || null;
  return { ok: true, state: next };
}

export function setHonorific(state, { mode = 'polite', explicitUserRequest = false } = {}) {
  if (mode !== 'polite' && mode !== 'casual') return { ok: false, code: 'INVALID_MODE', state };
  if (mode === 'casual' && explicitUserRequest !== true) {
    return { ok: false, code: 'EXPLICIT_REQUEST_REQUIRED', state };
  }
  const next = clonePersonaState(state);
  next.honorific = mode;
  return { ok: true, state: next };
}

/**
 * 장기 자동 학습 신호(Slow Layer — GD1, GD4, GD6 완벽 수정):
 * - n_d 증가로 인한 P_base 변화가 신호 없는 타 축을 움직이지 않도록 비대상 축 Δ를 자동 보정(GD4).
 * - 대상 축은 반드시 요청된 신호 방향(sign)으로, remaining 상한 이내로만 이동(GD4).
 * - 참여한 모든 날짜의 event_id를 기여 내역에 함께 기록(GD1).
 */
export function applySlowLearningSignal(
  state,
  {
    domainId = 'work',
    axis,
    rawToneDelta = 0,
    baselineLength = 40,
    turnLength = null,
    isPostProbeTurn = false,
    isTopicDeltaTurn = false,
    isDwellOrRechatOnly = false,
    isOutcomeSignal = false,
    isRelationSubtopic = false,
    ageStatus = 'unknown',
    sensitiveConsent = false,
    dayKey = '2026-12-07',
    weekKey = '2026-W50',
    sessionId = 's1',
    eventId = null,
    minDistinctDays = 2,
  } = {},
) {
  if (!PERSONA_DOMAINS.includes(domainId) || !PERSONA_AXES.includes(axis)) {
    return { ok: false, applied: false, reason: 'INVALID_ARGS', state };
  }
  if (state.sycophancy_frozen) {
    return { ok: true, applied: false, reason: 'SYCOPHANCY_FROZEN', state };
  }
  if (isPostProbeTurn || isTopicDeltaTurn || isDwellOrRechatOnly) {
    return { ok: true, applied: false, reason: 'EXCLUDED_TURN', state };
  }
  if (state.locked?.[domainId]?.[axis] || state.locked?.global?.[axis]) {
    return { ok: true, applied: false, reason: 'AXIS_LOCKED', state };
  }
  if (domainId === 'daily_social' && isRelationSubtopic && (ageStatus !== 'adult' || sensitiveConsent !== true)) {
    return { ok: true, applied: false, reason: 'ADULT_CONSENT_REQUIRED', state };
  }

  let normalizedSignal = Number(rawToneDelta) || 0;
  if (turnLength !== null && Number.isFinite(Number(turnLength)) && Number(baselineLength) > 0) {
    const ratio = (Number(turnLength) - Number(baselineLength)) / Math.max(10, Number(baselineLength));
    if (Math.abs(ratio) < 0.25 && !isOutcomeSignal && Math.abs(normalizedSignal) < 0.05) {
      normalizedSignal = 0;
    }
  }
  if (Math.abs(normalizedSignal) < 0.005) {
    return { ok: true, applied: false, reason: 'ZERO_SIGNAL', state };
  }

  const next = clonePersonaState(state);
  const key = `${domainId}:${axis}`;
  const sign = normalizedSignal > 0 ? 1 : -1;
  const bucket = Array.isArray(next.pending_signals[key]) ? next.pending_signals[key] : [];
  bucket.push({ day_key: String(dayKey), sign, magnitude: Math.abs(normalizedSignal), event_id: eventId });
  const requiredDays = Math.max(2, Math.min(3, Number(minDistinctDays) || 2));
  // srv8 GA9: 최근 12건으로 자르기 전에 방향(sign)별로 가장 최근 고유 날짜 requiredDays일분의 대표 신호를 남겨, 하루에 몰린 반복 신호가 앞선 날의 기록을 밀어내지 않게 한다
  const keepIdx = new Set();
  for (let i = Math.max(0, bucket.length - 12); i < bucket.length; i++) keepIdx.add(i);
  const repDaysBySign = new Map();
  for (let i = bucket.length - 1; i >= 0; i--) {
    const s = bucket[i];
    if (!repDaysBySign.has(s.sign)) repDaysBySign.set(s.sign, new Set());
    const days = repDaysBySign.get(s.sign);
    if (days.has(s.day_key) || days.size >= requiredDays) continue;
    days.add(s.day_key);
    keepIdx.add(i);
  }
  const trimmedBucket = bucket.filter((_, i) => keepIdx.has(i));
  next.pending_signals[key] = trimmedBucket;

  const matchingSignals = trimmedBucket.filter(s => s.sign === sign);
  const sameSignDays = new Set(matchingSignals.map(s => s.day_key));
  if (sameSignDays.size < requiredDays) {
    return { ok: true, applied: false, reason: 'AWAITING_MULTI_DAY_CONSISTENCY', distinctDays: sameSignDays.size, state: next };
  }

  const isDailySocial = domainId === 'daily_social';
  const sessionCap = isDailySocial ? PERSONA_LIMITS.dailySocialSessionCap : PERSONA_LIMITS.normalSessionCap;
  const weeklyCap = isDailySocial ? PERSONA_LIMITS.dailySocialWeeklyCap : PERSONA_LIMITS.normalWeeklyCap;
  const sKey = `${sessionId}:${domainId}:${axis}`;
  const wKey = `${weekKey}:${domainId}:${axis}`;
  const usedSession = next.session_delta_used[sKey] || 0;
  const usedWeekly = next.weekly_delta_used[wKey] || 0;
  const remaining = Math.max(0, Math.min(sessionCap - usedSession, weeklyCap - usedWeekly));

  if (remaining <= 0.0001) {
    return { ok: true, applied: false, reason: 'RATE_CAPPED', state: next };
  }

  // GD4: n_d 증가 전 도메인 전체 축의 실효 P_long과 P_base를 스냅샷!
  const beforeEff = computeEffectivePersona(next, { domainId });
  const beforeLong = beforeEff.p_long[axis];
  const step = Math.min(remaining, Math.max(0.01, Math.min(sessionCap, Math.abs(normalizedSignal) * 0.25)));
  const floor = next.guards?.floor?.[domainId]?.[axis] ?? 0;
  const ceil = next.guards?.ceil?.[domainId]?.[axis] ?? 1;
  const desiredLong = clampRange(beforeLong + sign * step, floor, ceil);
  const actualMove = Math.round((desiredLong - beforeLong) * 10000) / 10000;

  // 요청 방향과 반대이거나 가드에 막혀 이동 0이면 적용하지 않고 n_d도 건드리지 않음
  if (Math.abs(actualMove) < 0.0001 || Math.sign(actualMove) !== sign) {
    return { ok: true, applied: false, reason: 'GUARD_CLAMPED', state: next };
  }

  // n_d 증가 후:
  // 1) 신호 없는 타 축들은 P_base 변화분만큼 Δ를 상쇄 보정해 실효 이동 0 유지(GD4!)
  // 2) 대상 축은 정확히 desiredLong이 되도록 Δ를 설정해 신호 방향과 상한을 100% 보장(GD4!)
  const beforeAlpha = computePriorDecay(next.domain_interactions[domainId] || 0);
  next.domain_interactions[domainId] = (next.domain_interactions[domainId] || 0) + 1;
  const afterAlpha = computePriorDecay(next.domain_interactions[domainId] || 0);
  const afterBase = computeEffectivePersona(next, { domainId }).p_base;
  for (const a of PERSONA_AXES) {
    if (next.locked[domainId]?.[a] || next.locked.global?.[a]) continue;
    if (a === axis) {
      next.deltas[domainId][a] = Math.round((desiredLong - afterBase[a]) * 10000) / 10000;
    } else {
      const baseShift = afterBase[a] - beforeEff.p_base[a];
      next.deltas[domainId][a] = Math.round(((next.deltas[domainId][a] || 0) - baseShift) * 10000) / 10000;
    }
  }
  // srv3 GA4: n_d 증가로 alpha가 바뀔 때 이 도메인의 전역 직접 피드백 기여 delta도 새 alpha 기준으로 재정렬한다
  if (Math.abs(afterAlpha - beforeAlpha) > 1e-9 && Array.isArray(next.delta_contributions)) {
    const pShiftByEvAxis = new Map();
    for (const c of next.delta_contributions) {
      if (c.kind === 'directional_feedback' && c.scope === 'global' && c.event_id && typeof c.p_core_shift === 'number' && c.p_core_shift !== 0) {
        const k = `${c.event_id}:${c.axis}`;
        pShiftByEvAxis.set(k, (pShiftByEvAxis.get(k) || 0) + c.p_core_shift);
      }
    }
    for (const c of next.delta_contributions) {
      if (c.kind === 'directional_feedback' && c.scope === 'global' && c.domain_id === domainId && c.event_id) {
        const pShift = pShiftByEvAxis.get(`${c.event_id}:${c.axis}`) || 0;
        if (pShift !== 0) {
          const prevA = typeof c.applied_alpha === 'number' ? c.applied_alpha : beforeAlpha;
          c.delta = Math.round(((c.delta || 0) + (afterAlpha - prevA) * pShift) * 10000) / 10000;
          c.applied_alpha = afterAlpha;
        }
      }
    }
  }

  const beforeDriftKey = driftKeyOf(state);
  next.auto_deltas[domainId][axis] = Math.round(((next.auto_deltas[domainId][axis] || 0) + actualMove) * 10000) / 10000;
  next.session_delta_used[sKey] = Math.round((usedSession + Math.abs(actualMove)) * 10000) / 10000;
  next.weekly_delta_used[wKey] = Math.round((usedWeekly + Math.abs(actualMove)) * 10000) / 10000;
  const contributingIds = [...new Set(matchingSignals.map(s => s.event_id).filter(Boolean))];
  if (eventId && !contributingIds.includes(eventId)) contributingIds.push(eventId);
  next.pending_signals[key] = [];
  next.delta_contributions.push({
    event_id: eventId,
    source_event_ids: contributingIds,
    domain_id: domainId,
    axis,
    delta: actualMove,
    day_key: String(dayKey),
    session_id: String(sessionId),
    kind: 'slow_learning',
  });
  // GA5 · GA2 · srv3 GA3 · CA8: 주간 드리프트 카드의 표시 여부 · 축 구성 · 방향이 바뀌면(카드 소멸 포함) 뒤쪽 고유 식별자로 card_checkpoint_id를 재발급한다
  const afterDriftKey = driftKeyOf(next);
  const prevShownKey = next.last_shown_drift_key || beforeDriftKey || '';
  // sync8 GA7 · srv8-r2: 24자를 넘는 사건 ID는 절단 대신 전체 해시로 만들어 끝이 같은 두 사건도 서로 다른 체크포인트를 받는다(짧은 ID는 구판 형식 유지)
  // srv8 GA8: 일상 대화 도메인의 미확인 변화량이 0.05 임계치를 처음 넘어 카드가 처음 생길 때(직전 표시 키 없음 → daily_social 새 키)도 재발급해,
  //   카드가 생기기 전 토큰으로 새 카드를 확인하지 못하게 한다(0.12 임계치 도메인의 첫 카드는 기존 체크포인트를 유지하는 승인 시험 계약을 따른다)
  const firstDailySocialCard = !prevShownKey && Boolean(afterDriftKey) && afterDriftKey.split(',').some(k => k.startsWith('daily_social:'));
  if ((prevShownKey && prevShownKey !== afterDriftKey) || firstDailySocialCard) {
    reissueCardCheckpoint(next, 'd', eventId || next.delta_contributions.length);
  }
  next.last_shown_drift_key = afterDriftKey || null;

  const afterLong = computeEffectivePersona(next, { domainId }).p_long[axis];
  return { ok: true, applied: true, actualMove, beforeLong, afterLong, state: next };
}

/**
 * 미확인 자동 학습 누적 이동분 임계치 도달 여부 확인(GD6, CD4: 사용자 직접 피드백 제외, 순수 auto_deltas 기준!).
 */
export function checkWeeklyDriftCard(state) {
  const baseAuto = state.last_confirmed_checkpoint?.auto_deltas || {};
  const drifts = [];

  for (const d of PERSONA_DOMAINS) {
    const threshold = d === 'daily_social'
      ? PERSONA_LIMITS.dailySocialWeeklyCardThreshold
      : PERSONA_LIMITS.normalWeeklyCardThreshold;
    for (const axis of PERSONA_AXES) {
      if (state.locked?.[d]?.[axis] || state.locked?.global?.[axis]) continue;
      const diff = Math.round(((state.auto_deltas?.[d]?.[axis] || 0) - (baseAuto?.[d]?.[axis] || 0)) * 10000) / 10000;
      if (Math.abs(diff) >= threshold - 0.0001) {
        drifts.push({ domain_id: d, axis, diff });
      }
    }
  }

  if (!drifts.length) {
    return { needed: false, drifts: [], summary: null };
  }
  drifts.sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff));
  const top = drifts[0];
  const meta = PERSONA_AXIS_META[top.axis];
  // GD9: 관형어(highNoun/lowNoun)를 사용해 '담백한 쪽으로', '따뜻한 쪽으로' 등 자연스러운 한국어 보장
  const dirLabel = top.diff > 0 ? (meta.highNoun || meta.high) : (meta.lowNoun || meta.low);
  return {
    needed: true,
    drifts,
    wipe_epoch: state.wipe_epoch,
    confirm_seq: state.confirm_seq,
    card_checkpoint_id: state.card_checkpoint_id,
    summary: `최근 대화를 바탕으로 ${meta.label} 성향을 조금 더 ${dirLabel} 쪽으로 맞췄습니다.`,
  };
}

/**
 * 카테고리 중도 전환(GD2, CD2: 옵션 A 시 기존 기여 내역 스냅샷 이동 후 현재 활성 목록 초기화).
 */
export function switchCategory(
  state,
  { nextCategoryId, mode, seedOverride = null, now = new Date().toISOString(), idGen = null, graceDays = PERSONA_LIMITS.switchGraceDays } = {},
) {
  const allowed = allowedCategoriesForCompartment(state.compartment_id);
  if (!allowed.includes(nextCategoryId)) {
    return { ok: false, code: 'CATEGORY_NOT_ALLOWED', state };
  }
  // srv8 GA10: mode를 아예 넘기지 않았을 때만 'A' 기본값을 쓰고, 명시한 값이 'A' · 'B'가 아니면(null · 'C' · '' 등) 상태를 바꾸지 않고 거절한다
  if (mode === undefined) mode = 'A';
  if (mode !== 'A' && mode !== 'B') {
    return { ok: false, code: 'INVALID_SWITCH_MODE', state };
  }
  const next = clonePersonaState(state);
  if (mode === 'B') {
    next.active_chat_category_id = nextCategoryId;
    next.category_chosen = true;
    // GA6: 옵션 B로 카테고리를 바꾼 뒤에는 앞선 옵션 A 전환 취소가 최신 선택을 덮지 않도록 체크포인트를 무효화한다
    if (next.pre_switch_checkpoint) next.pre_switch_checkpoint.valid = false;
    return { ok: true, mode: 'B', state: next };
  }

  const genId = typeof idGen === 'function' ? idGen : tag => `${tag}-${next.wipe_epoch}-${next.confirm_seq + 1}`;
  const parsedNowMs = Date.parse(now);
  const nowMs = Number.isFinite(parsedNowMs) ? parsedNowMs : Date.now();
  // r10 GA2 · A8: grace_days가 null · 빈 문자열 · '7일' 등 비유한 값이면 기본 7일로 정규화한다
  const parsedGrace = graceDays === null || graceDays === undefined || graceDays === '' ? NaN : Number(graceDays);
  const safeGraceDays = Number.isFinite(parsedGrace) && parsedGrace >= 0 && parsedGrace <= 365 ? parsedGrace : 7;
  // CB5: 극단적인 ev.ts(Date 상한 근처)에서도 toISOString RangeError가 나지 않게 범위를 클램핑한다
  const expMs = Math.min(8_640_000_000_000_000, Math.max(-8_640_000_000_000_000, nowMs + safeGraceDays * 24 * 60 * 60 * 1000));
  const expiresAt = new Date(expMs).toISOString();
  const nextSeq = next.confirm_seq + 1;
  const switchId = genId('switch');
  const newCardId = genId('ckpt');

  const priorEventIds = [...new Set(
    (next.delta_contributions || []).flatMap(c => c.source_event_ids || (c.event_id ? [c.event_id] : [])),
  )];
  next.pre_switch_checkpoint = {
    switch_id: switchId,
    valid: true,
    wipe_epoch: next.wipe_epoch,
    confirm_seq: nextSeq,
    created_at: now,
    expires_at: expiresAt,
    source_event_ids: priorEventIds,
    previous_category_id: next.active_chat_category_id,
    next_category_id: nextCategoryId,
    previous_seed_domain: JSON.parse(JSON.stringify(next.seed_domain)),
    previous_p_core: cloneVec(next.p_core),
    previous_p_core_anchor: next.p_core_anchor ? { ...next.p_core_anchor } : cloneVec(DEFAULT_P_CORE),
    previous_pending_signals: JSON.parse(JSON.stringify(next.pending_signals || {})),
    previous_guards: JSON.parse(JSON.stringify(next.guards)),
    previous_domain_interactions: { ...next.domain_interactions },
    previous_deltas: cloneDomainMap(next.deltas, cloneDeltaVec),
    previous_auto_deltas: cloneDomainMap(next.auto_deltas, cloneDeltaVec),
    previous_contributions: JSON.parse(JSON.stringify(next.delta_contributions || [])),
    previous_last_confirmed_checkpoint: JSON.parse(JSON.stringify(next.last_confirmed_checkpoint)),
  };

  next.confirm_seq = nextSeq;
  next.active_chat_category_id = nextCategoryId;
  next.category_chosen = true;
  next.seed_domain = makeSeedMap(nextCategoryId, seedOverride);
  next.domain_interactions = Object.fromEntries(PERSONA_DOMAINS.map(d => [d, 0]));
  // D4: 옵션 A 전환 시 이전 카테고리의 비잠금 단방향 가드도 초기화해 새 카테고리 시드가 잘리지 않도록 보장!
  next.guards = defaultGuards();
  for (const d of PERSONA_DOMAINS) {
    for (const axis of PERSONA_AXES) {
      if (!next.locked[d]?.[axis] && !next.locked.global?.[axis]) {
        next.deltas[d][axis] = 0;
        next.auto_deltas[d][axis] = 0;
      }
    }
  }
  // GD2/CD2 · srv4 GA1 · srv4 CA1 · srv5 GA9 · srv6 GA9: 리셋된 도메인 deltas 기여는 비우되 계승된 전역 피드백의 p_core_shift · raw_p_core_step을 원래 시간 순서 그대로 사건 ID별로 남겨 삭제 시 p_core 원복을 보장한다
  const carriedPCore = new Map();
  const carriedRawStep = new Map();
  const carriedOrder = [];
  const carriedSeen = new Set();
  for (const c of state.delta_contributions || []) {
    if ((c.kind === 'directional_feedback' || c.kind === 'p_core_shift_only') && c.scope === 'global' && c.event_id && !next.locked.global?.[c.axis]) {
      const k = `${c.event_id}:${c.axis}`;
      const hasShift = typeof c.p_core_shift === 'number' && c.p_core_shift !== 0;
      const hasRaw = typeof c.raw_p_core_step === 'number' && c.raw_p_core_step !== 0;
      if (hasShift || hasRaw) {
        if (!carriedSeen.has(k)) {
          carriedSeen.add(k);
          carriedOrder.push(k);
        }
        if (hasShift) carriedPCore.set(k, (carriedPCore.get(k) || 0) + c.p_core_shift);
        if (hasRaw && !carriedRawStep.has(k)) carriedRawStep.set(k, c.raw_p_core_step);
      }
    }
  }
  next.delta_contributions = carriedOrder
    .filter(k => Math.abs(carriedPCore.get(k) || 0) > 1e-9 || Math.abs(carriedRawStep.get(k) || 0) > 1e-9)
    .map(k => {
      const idx = k.lastIndexOf(':');
      const shift = carriedPCore.get(k) || 0;
      const rawStep = carriedRawStep.get(k) || 0;
      return {
        event_id: k.slice(0, idx),
        domain_id: null,
        axis: k.slice(idx + 1),
        delta: 0,
        kind: 'p_core_shift_only',
        scope: 'global',
        p_core_shift: Math.round(shift * 10000) / 10000,
        ...(rawStep !== 0 ? { raw_p_core_step: rawStep } : {}),
        preserve_domain_base: false,
      };
    });
  next.pending_signals = {};

  next.card_checkpoint_id = newCardId;
  next.last_shown_drift_key = null;
  next.last_confirmed_checkpoint = {
    card_checkpoint_id: newCardId,
    confirm_seq: nextSeq,
    wipe_epoch: next.wipe_epoch,
    category_id: nextCategoryId,
    deltas: cloneDomainMap(next.deltas, cloneDeltaVec),
    auto_deltas: cloneDomainMap(next.auto_deltas, cloneDeltaVec),
    domain_interactions: { ...next.domain_interactions },
    p_long_snapshot: snapshotPLong(next),
    source_event_ids: [],
    created_at: now,
  };

  return { ok: true, mode: 'A', switch_id: switchId, state: next };
}

export function confirmWeeklyCard(
  state,
  { subjectId, compartmentId, wipeEpoch, confirmSeq, cardCheckpointId, now = new Date().toISOString(), idGen = null } = {},
) {
  if (
    subjectId !== state.subject_id ||
    compartmentId !== state.compartment_id ||
    wipeEpoch !== state.wipe_epoch ||
    confirmSeq !== state.confirm_seq ||
    !matchesCardCheckpoint(state, cardCheckpointId)
  ) {
    return {
      ok: false,
      code: 'CAS_MISMATCH',
      message: '이미 확인되거나 삭제되거나 변경된 기억이 있어 예전 카드로 반영할 수 없습니다.',
      state,
    };
  }
  const next = clonePersonaState(state);
  const nextSeq = next.confirm_seq + 1;
  const genId = typeof idGen === 'function' ? idGen : tag => `${tag}-${next.wipe_epoch}-${nextSeq}`;
  const newCardId = genId('ckpt');
  const eventIds = [...new Set(
    (next.delta_contributions || []).flatMap(c => c.source_event_ids || (c.event_id ? [c.event_id] : [])),
  )];
  for (const c of next.delta_contributions || []) {
    if (c.confirmed_at_seq === undefined) c.confirmed_at_seq = nextSeq;
  }

  next.confirm_seq = nextSeq;
  next.card_checkpoint_id = newCardId;
  next.last_shown_drift_key = null;
  next.last_confirmed_checkpoint = {
    card_checkpoint_id: newCardId,
    confirm_seq: nextSeq,
    wipe_epoch: next.wipe_epoch,
    category_id: next.active_chat_category_id,
    deltas: cloneDomainMap(next.deltas, cloneDeltaVec),
    auto_deltas: cloneDomainMap(next.auto_deltas, cloneDeltaVec),
    domain_interactions: { ...next.domain_interactions },
    p_long_snapshot: snapshotPLong(next),
    source_event_ids: eventIds,
    created_at: now,
  };
  if (next.pre_switch_checkpoint) next.pre_switch_checkpoint.valid = false;
  return { ok: true, state: next };
}

/**
 * 주간 카드 「원래대로」 분리 CAS 복원(GD5, CD2, CD4 수정):
 * 현재 카테고리와 하드 잠금 축, 사용자 직접 피드백은 유지한 채 last_confirmed_checkpoint 이후
 * 자동 학습으로 이동한 Δ_domain · auto_deltas · domain_interactions를 정확히 직전 기준선으로 되돌린다.
 */
export function rollbackWeeklyCard(
  state,
  { subjectId, compartmentId, wipeEpoch, confirmSeq, cardCheckpointId, now = new Date().toISOString(), idGen = null } = {},
) {
  if (
    subjectId !== state.subject_id ||
    compartmentId !== state.compartment_id ||
    wipeEpoch !== state.wipe_epoch ||
    confirmSeq !== state.confirm_seq ||
    !matchesCardCheckpoint(state, cardCheckpointId)
  ) {
    return {
      ok: false,
      code: 'CAS_MISMATCH',
      message: '이미 확인되거나 삭제되거나 변경된 기억이 있어 예전 상태로 되돌릴 수 없습니다. 지금 상태에서 바로 조절해 드릴게요.',
      state,
    };
  }
  const next = clonePersonaState(state);
  const ckpt = next.last_confirmed_checkpoint || {};
  const savedAuto = ckpt.auto_deltas || {};
  // GD5 + GD7: 되돌리기 전 각 축의 실효 P_long에서 미확인 자동 학습분(curAuto - savedAuto)만 정확히 차감해
  // Prior Decay 변화로 인해 사용자의 직접 피드백(+/-0.20)까지 함께 되돌려지는 현상을 완벽히 차단한다!
  const beforePLong = snapshotPLong(next);
  const oldAlphaByDomain = {};
  for (const d of PERSONA_DOMAINS) oldAlphaByDomain[d] = computePriorDecay(next.domain_interactions?.[d] || 0);
  if (ckpt.domain_interactions) {
    next.domain_interactions = { ...ckpt.domain_interactions };
  }
  // srv9 GB4: 카드 뒤 직접 피드백은 자동 학습을 뺀 기준선부터 다시 적용해 0/1 경계에 흡수된 몫을 되살린다
  const fbShiftByEvAxis = new Map();
  const postCkptFb = new Map();
  for (const c of next.delta_contributions || []) {
    if (c.kind !== 'directional_feedback' || !c.domain_id) continue;
    if (c.scope === 'global' && c.event_id && typeof c.p_core_shift === 'number') fbShiftByEvAxis.set(`${c.event_id}:${c.axis}`, (fbShiftByEvAxis.get(`${c.event_id}:${c.axis}`) || 0) + c.p_core_shift);
    if (c.confirmed_at_seq === next.confirm_seq) {
      const pk = `${c.domain_id}:${c.axis}`;
      if (!postCkptFb.has(pk)) postCkptFb.set(pk, []);
      postCkptFb.get(pk).push(c);
    }
  }
  const fbLongMove = (c, a) => (c.delta || 0) + (c.scope === 'global' ? (1 - a) * (fbShiftByEvAxis.get(`${c.event_id}:${c.axis}`) || 0) : 0);
  const newAlphaByDomain = {};
  for (const d of PERSONA_DOMAINS) {
    const newAlpha = computePriorDecay(next.domain_interactions[d] || 0);
    newAlphaByDomain[d] = newAlpha;
    for (const axis of PERSONA_AXES) {
      if (next.locked[d]?.[axis] || next.locked.global?.[axis]) continue;
      const curAuto = next.auto_deltas?.[d]?.[axis] ?? 0;
      const baseAuto = savedAuto?.[d]?.[axis] ?? 0;
      const unconfirmedAuto = curAuto - baseAuto;
      let desiredPLong = clamp01((beforePLong[d]?.[axis] ?? 0.5) - unconfirmedAuto);
      const fbs = postCkptFb.get(`${d}:${axis}`);
      if (fbs && Math.abs(unconfirmedAuto) > 1e-9) {
        const oldA = oldAlphaByDomain[d];
        let v = (beforePLong[d]?.[axis] ?? 0.5) - unconfirmedAuto - fbs.reduce((s, c) => s + fbLongMove(c, oldA), 0);
        for (const c of fbs) {
          const nv = clamp01(v + (typeof c.dir === 'number' ? c.dir : ((c.delta || 0) >= 0 ? 1 : -1)) * PERSONA_LIMITS.stepShift);
          c.delta = Math.round(((c.delta || 0) + (nv - v) - fbLongMove(c, oldA)) * 10000) / 10000;
          v = nv;
        }
        desiredPLong = clamp01(v);
      }
      // A4: 주간 되돌리기로 목표 실효값이 이전 단방향 가드 바깥으로 돌아갈 때 가드를 함께 완화한다
      if (next.guards?.floor?.[d]?.[axis] > desiredPLong) next.guards.floor[d][axis] = 0;
      if (next.guards?.ceil?.[d]?.[axis] < desiredPLong) next.guards.ceil[d][axis] = 1;
      const newBase = newAlpha * (next.seed_domain[d]?.[axis] ?? 0.5) + (1 - newAlpha) * (next.p_core[axis] ?? 0.5);
      next.deltas[d][axis] = Math.round((desiredPLong - newBase) * 10000) / 10000;
      next.auto_deltas[d][axis] = baseAuto;
    }
  }
  // CD2 · srv3 GA4 · srv6 A3/GA10 · sync6 B1: 되돌려진 미확인 slow_learning · slow_interaction_only 기여 내역을 모두 제거하고, 남은 전역 직접 피드백 기여는 복원된 alpha에 맞춰 delta를 재계산한다
  next.delta_contributions = (next.delta_contributions || []).filter(c => (c.kind !== 'slow_learning' && c.kind !== 'slow_interaction_only') || c.confirmed_at_seq !== undefined);
  const rbShiftByEvAxis = new Map();
  for (const c of next.delta_contributions) {
    if (c.kind === 'directional_feedback' && c.scope === 'global' && c.event_id && typeof c.p_core_shift === 'number' && c.p_core_shift !== 0) {
      const k = `${c.event_id}:${c.axis}`;
      rbShiftByEvAxis.set(k, (rbShiftByEvAxis.get(k) || 0) + c.p_core_shift);
    }
  }
  for (const c of next.delta_contributions) {
    if (c.kind === 'directional_feedback' && c.scope === 'global' && c.event_id) {
      const pShift = rbShiftByEvAxis.get(`${c.event_id}:${c.axis}`) || 0;
      const oldA = typeof c.applied_alpha === 'number' ? c.applied_alpha : (oldAlphaByDomain[c.domain_id] ?? 0);
      const newA = newAlphaByDomain[c.domain_id] ?? oldA;
      if (pShift !== 0 && Math.abs(newA - oldA) > 1e-9) {
        c.delta = Math.round(((c.delta || 0) + (newA - oldA) * pShift) * 10000) / 10000;
        c.applied_alpha = newA;
      }
    }
  }
  next.pending_signals = {};

  const nextSeq = next.confirm_seq + 1;
  const genId = typeof idGen === 'function' ? idGen : tag => `${tag}-${next.wipe_epoch}-${nextSeq}`;
  const newCardId = genId('ckpt');
  next.confirm_seq = nextSeq;
  next.card_checkpoint_id = newCardId;
  next.last_shown_drift_key = null;
  next.last_confirmed_checkpoint = {
    card_checkpoint_id: newCardId,
    confirm_seq: nextSeq,
    wipe_epoch: next.wipe_epoch,
    category_id: next.active_chat_category_id,
    deltas: cloneDomainMap(next.deltas, cloneDeltaVec),
    auto_deltas: cloneDomainMap(next.auto_deltas, cloneDeltaVec),
    domain_interactions: { ...next.domain_interactions },
    p_long_snapshot: snapshotPLong(next),
    source_event_ids: [...(ckpt.source_event_ids || [])],
    created_at: now,
  };
  if (next.pre_switch_checkpoint) next.pre_switch_checkpoint.valid = false;
  return { ok: true, state: next };
}

export function cancelCategorySwitch(
  state,
  { subjectId, compartmentId, wipeEpoch, confirmSeq, switchId, now = new Date().toISOString(), idGen = null } = {},
) {
  const snap = state.pre_switch_checkpoint;
  const parsedNowMs = Date.parse(now);
  const nowMs = Number.isFinite(parsedNowMs) ? parsedNowMs : Date.now();
  const expMs = snap ? Date.parse(snap.expires_at) : 0;
  if (
    !snap ||
    snap.valid !== true ||
    subjectId !== state.subject_id ||
    compartmentId !== state.compartment_id ||
    wipeEpoch !== state.wipe_epoch ||
    confirmSeq !== state.confirm_seq ||
    switchId !== snap.switch_id ||
    (Number.isFinite(expMs) && nowMs > expMs)
  ) {
    return {
      ok: false,
      code: 'CAS_MISMATCH',
      message: '전환 취소 기한이 지났거나 그사이 다른 확인 또는 삭제가 있어 되돌릴 수 없습니다. 지금 상태에서 바로 조절해 드릴게요.',
      state,
    };
  }

  const next = clonePersonaState(state);
  next.active_chat_category_id = snap.previous_category_id;
  next.seed_domain = JSON.parse(JSON.stringify(snap.previous_seed_domain));
  next.domain_interactions = { ...snap.previous_domain_interactions };
  if (snap.previous_p_core) {
    for (const axis of PERSONA_AXES) {
      if (!next.locked.global?.[axis]) next.p_core[axis] = snap.previous_p_core[axis];
    }
  }
  if (snap.previous_p_core_anchor) {
    if (!next.p_core_anchor) next.p_core_anchor = {};
    for (const axis of PERSONA_AXES) {
      if (next.locked.global?.[axis]) continue;
      if (Number.isFinite(Number(snap.previous_p_core_anchor[axis]))) next.p_core_anchor[axis] = snap.previous_p_core_anchor[axis];
      else delete next.p_core_anchor[axis];
    }
  }
  if (snap.previous_guards) {
    next.guards = JSON.parse(JSON.stringify(snap.previous_guards));
  }
  for (const d of PERSONA_DOMAINS) {
    for (const axis of PERSONA_AXES) {
      if (next.locked[d]?.[axis] || next.locked.global?.[axis]) {
        next.deltas[d][axis] = 0;
        next.auto_deltas[d][axis] = 0;
        // srv5 GA12: 전환 유예 중 핀 고정된 축은 전환 취소 시 이전 카테고리의 단방향 가드를 복원하지 않고 초기화한다
        if (next.guards?.floor?.[d]) next.guards.floor[d][axis] = 0;
        if (next.guards?.ceil?.[d]) next.guards.ceil[d][axis] = 1;
      } else {
        next.deltas[d][axis] = snap.previous_deltas?.[d]?.[axis] ?? 0;
        next.auto_deltas[d][axis] = snap.previous_auto_deltas?.[d]?.[axis] ?? 0;
      }
    }
  }
  // srv3 GA5 · srv5 GA10: 전환 취소 중 단일 도메인 핀으로 제외되는 항목의 p_core_shift는 형제 도메인으로 이관하고, slow_learning은 상호작용 수 회수 표식을 남긴다
  const prevContribs = JSON.parse(JSON.stringify(snap.previous_contributions || []));
  const keptContribs = [];
  const orphanedShifts = new Map();
  const orphanedRawSteps = new Map();
  for (const c of prevContribs) {
    const lockedGlobal = Boolean(next.locked.global?.[c.axis]);
    const lockedDomain = Boolean(next.locked[c.domain_id]?.[c.axis]);
    if (lockedGlobal || lockedDomain) {
      if (!lockedGlobal && c.kind === 'directional_feedback' && c.scope === 'global' && c.event_id) {
        const k = `${c.event_id}:${c.axis}`;
        if (typeof c.p_core_shift === 'number' && c.p_core_shift !== 0) {
          orphanedShifts.set(k, (orphanedShifts.get(k) || 0) + c.p_core_shift);
        }
        if (typeof c.raw_p_core_step === 'number' && c.raw_p_core_step !== 0 && !orphanedRawSteps.has(k)) {
          orphanedRawSteps.set(k, c.raw_p_core_step);
        }
      } else if (c.kind === 'slow_learning' || c.kind === 'slow_interaction_only') {
        keptContribs.push({
          event_id: c.event_id,
          source_event_ids: Array.isArray(c.source_event_ids) ? [...c.source_event_ids] : (c.event_id ? [c.event_id] : []),
          domain_id: c.domain_id,
          axis: c.axis,
          delta: 0,
          kind: 'slow_interaction_only',
          ...(c.confirmed_at_seq !== undefined ? { confirmed_at_seq: c.confirmed_at_seq } : {}),
        });
      }
    } else {
      keptContribs.push(c);
    }
  }
  if (orphanedShifts.size || orphanedRawSteps.size) {
    const orphanKeys = new Set([...orphanedShifts.keys(), ...orphanedRawSteps.keys()]);
    for (const c of keptContribs) {
      if (c.kind === 'directional_feedback' && c.event_id) {
        const k = `${c.event_id}:${c.axis}`;
        if (orphanKeys.has(k)) {
          if (orphanedShifts.has(k)) {
            c.p_core_shift = Math.round(((c.p_core_shift || 0) + orphanedShifts.get(k)) * 10000) / 10000;
            orphanedShifts.delete(k);
          }
          if (orphanedRawSteps.has(k) && typeof c.raw_p_core_step !== 'number') {
            c.raw_p_core_step = orphanedRawSteps.get(k);
            orphanedRawSteps.delete(k);
          }
          orphanKeys.delete(k);
        }
      }
    }
    for (const k of orphanKeys) {
      const shift = orphanedShifts.get(k) || 0;
      const rawStep = orphanedRawSteps.get(k) || 0;
      if (Math.abs(shift) > 1e-9 || Math.abs(rawStep) > 1e-9) {
        const idx = k.lastIndexOf(':');
        keptContribs.push({
          event_id: k.slice(0, idx),
          domain_id: null,
          axis: k.slice(idx + 1),
          delta: 0,
          kind: 'p_core_shift_only',
          scope: 'global',
          p_core_shift: Math.round(shift * 10000) / 10000,
          ...(rawStep !== 0 ? { raw_p_core_step: rawStep } : {}),
          preserve_domain_base: true,
        });
      }
    }
  }
  next.delta_contributions = keptContribs;
  // srv9 GB7: 전환 때 보관한 대기 신호를 되살리되 유예 중 잠긴 축은 비운다
  next.pending_signals = {};
  for (const [k, list] of Object.entries(snap.previous_pending_signals || {})) {
    const [d, axis] = k.split(':');
    if (Array.isArray(list) && !next.locked[d]?.[axis] && !next.locked.global?.[axis]) next.pending_signals[k] = JSON.parse(JSON.stringify(list));
  }

  const nextSeq = next.confirm_seq + 1;
  const genId = typeof idGen === 'function' ? idGen : tag => `${tag}-${next.wipe_epoch}-${nextSeq}`;
  const newCardId = genId('ckpt');
  next.confirm_seq = nextSeq;
  next.card_checkpoint_id = newCardId;
  next.last_shown_drift_key = null;
  const restoredCkpt = JSON.parse(JSON.stringify(snap.previous_last_confirmed_checkpoint || {}));
  // srv11 C2: 직전 확인 뒤에 준 직접 피드백은 새 confirm_seq로 옮겨, 전환 취소 뒤 「원래대로」에서도 카드 뒤 피드백으로 알아보게 한다
  const prevConfirmSeq = restoredCkpt.confirm_seq ?? snap.confirm_seq - 1;
  for (const c of keptContribs) {
    if (c.kind === 'directional_feedback' && c.confirmed_at_seq === prevConfirmSeq) c.confirmed_at_seq = nextSeq;
  }
  // A6: 전환 유예 중 핀 고정된 축은 전환 취소 뒤에도 체크포인트 deltas/auto_deltas를 0으로 맞춰 핀 해제 시 허위 드리프트 차단
  for (const d of PERSONA_DOMAINS) {
    for (const axis of PERSONA_AXES) {
      if (next.locked[d]?.[axis] || next.locked.global?.[axis]) {
        if (restoredCkpt.deltas?.[d]) restoredCkpt.deltas[d][axis] = 0;
        if (restoredCkpt.auto_deltas?.[d]) restoredCkpt.auto_deltas[d][axis] = 0;
      }
    }
  }
  next.last_confirmed_checkpoint = {
    ...restoredCkpt,
    card_checkpoint_id: newCardId,
    confirm_seq: nextSeq,
    wipe_epoch: next.wipe_epoch,
    // srv9 GB6: 전환 전에 확인해 둔 스냅샷을 그대로 둔다(없을 때만 지금 값)
    p_long_snapshot: restoredCkpt.p_long_snapshot || snapshotPLong(next),
  };
  next.pre_switch_checkpoint = { ...snap, valid: false };
  return { ok: true, state: next };
}

export function evaluateSycophancyGuard(state, { sycophancyRate = 0 } = {}) {
  const next = clonePersonaState(state);
  if (Number(sycophancyRate) > PERSONA_LIMITS.sycophancyMaxRate) {
    next.sycophancy_frozen = true;
    next.challenge_floor_boosted = true;
    return { ok: true, triggered: true, state: next };
  }
  return { ok: true, triggered: false, state: next };
}

/**
 * 개별 기억 삭제 시 영향받는 대기 신호 · 기여 내역 · 체크포인트만 선별 정밀 갱신(GD1, GD2, GD3, CD2, CD5).
 */
export function invalidatePersonaForDeletedEvent(state, { deletedEventId, idGen = null } = {}) {
  const next = clonePersonaState(state);
  let touchedDelta = false;
  const remaining = [];

  // GD1: 대기 중인 다일 신호(pending_signals)에서도 삭제된 사건 제거!
  for (const [k, list] of Object.entries(next.pending_signals || {})) {
    if (Array.isArray(list)) {
      next.pending_signals[k] = list.filter(item => item.event_id !== deletedEventId);
    }
  }

  // A4 · srv6 A4 · sync6 B2: 전역 피드백 삭제 시 p_core 복원·클램프 재계산에 따른 도메인 deltas·기여 delta를 정확히 맞춘다
  const beforeBaseByDomain = {};
  const beforeDeltasByDomain = {};
  for (const d of PERSONA_DOMAINS) {
    beforeBaseByDomain[d] = computeEffectivePersona(next, { domainId: d }).p_base;
    beforeDeltasByDomain[d] = { ...next.deltas[d] };
  }
  const oldShiftByEvAxis = new Map();
  for (const item of next.delta_contributions || []) {
    if ((item.kind === 'directional_feedback' || item.kind === 'p_core_shift_only') && item.scope === 'global' && item.event_id && typeof item.p_core_shift === 'number' && item.p_core_shift !== 0) {
      const k = `${item.event_id}:${item.axis}`;
      oldShiftByEvAxis.set(k, (oldShiftByEvAxis.get(k) || 0) + item.p_core_shift);
    }
  }
  const pCoreRevertedAxes = new Set();
  const deletedDomainAxes = new Set();
  const deletedGuardPairs = new Set();
  const deletedFbByPair = new Map();
  const deletedPCoreShiftByAxis = new Map();
  const slowInteractionDrops = new Map();
  const confirmedSlowDrops = new Map();
  const deletedSlowMoveByPair = new Map();
  // sync8 GA5: 앵커가 없는 구버전 상태의 p_core 재접기 기준(삭제 전 p_core에서 기록된 전역 이동분 합을 뺀 값)
  const preDeletePCore = { ...(next.p_core || {}) };
  const oldShiftSumByAxis = new Map();
  for (const [k, v] of oldShiftByEvAxis.entries()) {
    const ax = k.slice(k.lastIndexOf(':') + 1);
    oldShiftSumByAxis.set(ax, (oldShiftSumByAxis.get(ax) || 0) + v);
  }
  // sync8 GA6: 삭제된 피드백의 적용 직전 가드(prev_guard)를 같은 도메인·축의 다음 남은 피드백에 물려주고, 남은 피드백이 없으면 그대로 복원한다
  const carriedPrevGuardByPair = new Map();
  const restorePrevGuardByPair = new Map();
  for (const item of next.delta_contributions || []) {
    if (item.kind !== 'directional_feedback' || !item.domain_id) continue;
    const pk = `${item.domain_id}:${item.axis}`;
    const ids = Array.isArray(item.source_event_ids) ? item.source_event_ids : (item.event_id ? [item.event_id] : []);
    if (ids.includes(deletedEventId)) {
      if (!carriedPrevGuardByPair.has(pk)) carriedPrevGuardByPair.set(pk, item.prev_guard ?? null);
      if (!restorePrevGuardByPair.has(pk)) restorePrevGuardByPair.set(pk, item.prev_guard ?? null);
    } else if (carriedPrevGuardByPair.has(pk)) {
      const carried = carriedPrevGuardByPair.get(pk);
      if (carried) item.prev_guard = { ...carried };
      else delete item.prev_guard;
      carriedPrevGuardByPair.delete(pk);
    }
  }
  for (const item of next.delta_contributions || []) {
    const ids = Array.isArray(item.source_event_ids) ? item.source_event_ids : (item.event_id ? [item.event_id] : []);
    if (ids.includes(deletedEventId)) {
      touchedDelta = true;
      // srv5 GA10: 핀·슬라이더로 덮어쓴 뒤에도 과거 slow_learning 사건 삭제 시 domain_interactions 감소분을 회수한다
      if (item.kind === 'slow_interaction_only') {
        if (item.domain_id) {
          slowInteractionDrops.set(item.domain_id, (slowInteractionDrops.get(item.domain_id) || 0) + 1);
          if (item.confirmed_at_seq !== undefined) {
            confirmedSlowDrops.set(item.domain_id, (confirmedSlowDrops.get(item.domain_id) || 0) + 1);
          }
        }
        continue;
      }
      // srv4 GA1 · srv4 CA1 · sync3 Carbon A5 · srv5 GA8 · GA9: 옵션 A 전환 · 전 도메인 잠금 · 미성년 격리 뒤 계승된 p_core_shift_only 항목 삭제 시 p_core 원복
      if (item.kind === 'p_core_shift_only') {
        if (((typeof item.p_core_shift === 'number' && item.p_core_shift !== 0) || (typeof item.raw_p_core_step === 'number' && item.raw_p_core_step !== 0)) && !next.locked.global?.[item.axis]) {
          next.p_core[item.axis] = clamp01((next.p_core[item.axis] ?? 0.5) - (item.p_core_shift || 0));
          pCoreRevertedAxes.add(item.axis);
          deletedPCoreShiftByAxis.set(item.axis, (deletedPCoreShiftByAxis.get(item.axis) || 0) + (item.p_core_shift || 0));
          if (item.preserve_domain_base !== true) {
            const preservedSet = new Set(Array.isArray(item.preserved_domains) ? item.preserved_domains : []);
            for (const d of PERSONA_DOMAINS) {
              if (!preservedSet.has(d)) deletedDomainAxes.add(`${d}:${item.axis}`);
            }
          }
        }
        continue;
      }
      if (!next.locked[item.domain_id]?.[item.axis] && !next.locked.global?.[item.axis]) {
        deletedDomainAxes.add(`${item.domain_id}:${item.axis}`);
        if (item.kind === 'directional_feedback') {
          // A3 · GA4 · srv5 GA9: 직접 피드백 삭제 시 p_core 이동분을 원복(클램프 시 앵커 재계산)하고, 가드는 남은 피드백을 기준으로 루프 뒤에서 재계산한다
          if (item.scope === 'global' && ((typeof item.p_core_shift === 'number' && item.p_core_shift !== 0) || (typeof item.raw_p_core_step === 'number' && item.raw_p_core_step !== 0)) && !next.locked.global?.[item.axis]) {
            next.p_core[item.axis] = clamp01((next.p_core[item.axis] ?? 0.5) - (item.p_core_shift || 0));
            pCoreRevertedAxes.add(item.axis);
            deletedPCoreShiftByAxis.set(item.axis, (deletedPCoreShiftByAxis.get(item.axis) || 0) + (item.p_core_shift || 0));
          }
          const pk = `${item.domain_id}:${item.axis}`;
          deletedGuardPairs.add(pk);
          if (!deletedFbByPair.has(pk)) deletedFbByPair.set(pk, []);
          deletedFbByPair.get(pk).push(item);
        }
        next.deltas[item.domain_id][item.axis] = Math.round(((next.deltas[item.domain_id][item.axis] || 0) - item.delta) * 10000) / 10000;
        if (item.kind === 'slow_learning') {
          const spk = `${item.domain_id}:${item.axis}`;
          deletedSlowMoveByPair.set(spk, (deletedSlowMoveByPair.get(spk) || 0) + (item.delta || 0));
          next.auto_deltas[item.domain_id][item.axis] = Math.round(((next.auto_deltas[item.domain_id][item.axis] || 0) - item.delta) * 10000) / 10000;
          slowInteractionDrops.set(item.domain_id, (slowInteractionDrops.get(item.domain_id) || 0) + 1);
          if (item.confirmed_at_seq !== undefined) {
            confirmedSlowDrops.set(item.domain_id, (confirmedSlowDrops.get(item.domain_id) || 0) + 1);
          }
        }
        // GD3/CD5/A3: 확인 완료된 사건(및 직접 피드백)을 지울 때 체크포인트 스냅샷에서 지워진 사건의 기여분만 정확히 차감한다
        if ((item.confirmed_at_seq !== undefined || item.kind === 'directional_feedback') && next.last_confirmed_checkpoint?.deltas?.[item.domain_id]) {
          next.last_confirmed_checkpoint.deltas[item.domain_id][item.axis] = Math.round(
            ((next.last_confirmed_checkpoint.deltas[item.domain_id][item.axis] || 0) - item.delta) * 10000,
          ) / 10000;
          if (item.kind === 'slow_learning' && next.last_confirmed_checkpoint.auto_deltas?.[item.domain_id]) {
            next.last_confirmed_checkpoint.auto_deltas[item.domain_id][item.axis] = Math.round(
              ((next.last_confirmed_checkpoint.auto_deltas[item.domain_id][item.axis] || 0) - item.delta) * 10000,
            ) / 10000;
          }
        }
      }
    } else {
      remaining.push(item);
    }
  }
  next.delta_contributions = remaining;
  // srv5 GA9: 전역 피드백이 0/1 경계에 클램핑됐더라도 앵커(p_core_anchor)부터 남은 전역 피드백 단계를 순서대로 다시 접어 삭제 순서와 무관하게 정확한 p_core를 복원한다
  const newShiftByEvAxis = new Map();
  for (const axis of pCoreRevertedAxes) {
    if (next.locked.global?.[axis]) continue;
    const anchorVal = Number.isFinite(Number(next.p_core_anchor?.[axis]))
      ? clamp01(next.p_core_anchor[axis])
      : clamp01((preDeletePCore[axis] ?? DEFAULT_P_CORE[axis] ?? 0.5) - (oldShiftSumByAxis.get(axis) || 0));
    const seenEv = new Set();
    let curCore = anchorVal;
    for (const c of remaining) {
      if ((c.kind === 'directional_feedback' || c.kind === 'p_core_shift_only') && c.scope === 'global' && c.axis === axis && c.event_id) {
        if (seenEv.has(c.event_id)) {
          if (typeof c.p_core_shift === 'number') c.p_core_shift = 0;
          continue;
        }
        const step = typeof c.raw_p_core_step === 'number'
          ? c.raw_p_core_step
          : (typeof c.p_core_shift === 'number' ? c.p_core_shift : 0);
        if (step !== 0) {
          seenEv.add(c.event_id);
          const beforeCore = curCore;
          curCore = clamp01(curCore + step);
          const newShift = Math.round((curCore - beforeCore) * 10000) / 10000;
          c.p_core_shift = newShift;
          newShiftByEvAxis.set(`${c.event_id}:${axis}`, newShift);
        }
      }
    }
    next.p_core[axis] = curCore;
  }
  // srv6 A4 · sync6 B2 · srv7 Carbon B2: 0/1 클램핑이 있었던 방향 피드백 삭제 시 남은 방향 피드백과 p_core_shift가 변한 전역 도메인 쌍을 기준선부터 재접기해 도메인 deltas·체크포인트·남은 c.delta 불변식을 보존한다
  const pairsToReplay = new Set(deletedGuardPairs);
  // srv9 GB5: 지운 자동 학습 뒤에 남은 직접 피드백이 있으면 경계에 흡수된 몫까지 다시 접는다
  for (const pk of deletedSlowMoveByPair.keys()) {
    if (remaining.some(c => c.kind === 'directional_feedback' && `${c.domain_id}:${c.axis}` === pk)) pairsToReplay.add(pk);
  }
  for (const axis of pCoreRevertedAxes) {
    for (const c of remaining) {
      if (c.kind === 'directional_feedback' && c.scope === 'global' && c.axis === axis && c.domain_id) {
        const k = `${c.event_id}:${axis}`;
        const oldS = oldShiftByEvAxis.get(k) || 0;
        const newS = newShiftByEvAxis.has(k) ? newShiftByEvAxis.get(k) : oldS;
        if (Math.abs(newS - oldS) > 1e-9) {
          pairsToReplay.add(`${c.domain_id}:${axis}`);
        }
      }
    }
  }
  const replayedPairs = new Set();
  for (const pk of pairsToReplay) {
    const [d, axis] = pk.split(':');
    if (next.locked[d]?.[axis] || next.locked.global?.[axis]) continue;
    const remFbs = remaining.filter(c => c.kind === 'directional_feedback' && c.domain_id === d && c.axis === axis);
    if (!remFbs.length) {
      // 남은 직접 피드백이 없어도 남은 자동 학습분이 삭제 뒤 0/1 경계를 넘으면 실제 이동량으로 다시 접는다
      const naiveLong = computeEffectivePersona(next, { domainId: d }).p_base[axis] + (next.deltas[d][axis] || 0);
      const overflows = naiveLong > 1 + 1e-9 || naiveLong < -1e-9;
      if (!overflows || !remaining.some(c => c.kind === 'slow_learning' && c.domain_id === d && c.axis === axis)) continue;
    }
    replayedPairs.add(pk);
    const curAlpha = computePriorDecay(next.domain_interactions?.[d] || 0);
    const delFbs = deletedFbByPair.get(pk) || [];
    // sync8 GA4: 남은 직접 피드백과 자동 학습(slow_learning · slow_interaction_only) 기여를 원래 사건 순서대로 함께 다시 적용해 중간 0/1 클램핑 시점과 자동 학습분을 그대로 보존한다
    const replaySeq = remaining.filter(c => c.domain_id === d && c.axis === axis
      && (c.kind === 'directional_feedback' || c.kind === 'slow_learning' || c.kind === 'slow_interaction_only'));
    let totalOldFbMove = deletedSlowMoveByPair.get(pk) || 0;
    for (const c of [...delFbs, ...remFbs]) {
      const oldShift = c.scope === 'global' ? (oldShiftByEvAxis.get(`${c.event_id}:${axis}`) || 0) : 0;
      totalOldFbMove += (c.delta || 0) + (1 - curAlpha) * oldShift;
    }
    for (const c of replaySeq) {
      if (c.kind === 'slow_learning') totalOldFbMove += (c.delta || 0);
    }
    const beforeBaseVal = beforeBaseByDomain[d]?.[axis] ?? computeEffectivePersona(next, { domainId: d }).p_base[axis];
    const beforePLong = beforeBaseVal + (beforeDeltasByDomain[d]?.[axis] || 0);
    let curPLong = clamp01(beforePLong - totalOldFbMove);
    for (const c of replaySeq) {
      if (c.kind !== 'directional_feedback') {
        if (c.kind === 'slow_learning') {
          // sync8-r2 카본#3: 다시 접을 때 0/1 경계에 잘린 자동 학습분은 실제 이동량으로 낮추고, 같은 차이를 deltas · auto_deltas에 반영한다(확인 기준선에는 확인이 끝난 기여만)
          const oldMove = c.delta || 0;
          const nextPLong = clamp01(curPLong + oldMove);
          const eff = Math.round((nextPLong - curPLong) * 10000) / 10000;
          const diff = Math.round((eff - oldMove) * 10000) / 10000;
          if (Math.abs(diff) > 1e-9) {
            c.delta = eff;
            const addDiff = map => {
              if (map?.[d]) map[d][axis] = Math.round(((map[d][axis] || 0) + diff) * 10000) / 10000;
            };
            addDiff(next.deltas);
            addDiff(next.auto_deltas);
            if (c.confirmed_at_seq !== undefined) {
              addDiff(next.last_confirmed_checkpoint?.deltas);
              addDiff(next.last_confirmed_checkpoint?.auto_deltas);
            }
          }
          curPLong = nextPLong;
        }
        continue;
      }
      const stepDir = typeof c.dir === 'number' ? c.dir : ((c.delta || 0) >= 0 ? 1 : -1);
      const nextPLong = clamp01(curPLong + stepDir * PERSONA_LIMITS.stepShift);
      const effMove = nextPLong - curPLong;
      const evShift = c.scope === 'global'
        ? (newShiftByEvAxis.has(`${c.event_id}:${axis}`) ? newShiftByEvAxis.get(`${c.event_id}:${axis}`) : (oldShiftByEvAxis.get(`${c.event_id}:${axis}`) || 0))
        : 0;
      c.delta = Math.round((effMove - (1 - curAlpha) * evShift) * 10000) / 10000;
      c.applied_alpha = curAlpha;
      curPLong = nextPLong;
    }
    const afterBaseVal = computeEffectivePersona(next, { domainId: d }).p_base[axis];
    const desiredDelta = Math.round((curPLong - afterBaseVal) * 10000) / 10000;
    const deltaAdjust = Math.round((desiredDelta - (next.deltas[d][axis] || 0)) * 10000) / 10000;
    if (Math.abs(deltaAdjust) > 1e-9) {
      next.deltas[d][axis] = desiredDelta;
      if (next.last_confirmed_checkpoint?.deltas?.[d]) {
        next.last_confirmed_checkpoint.deltas[d][axis] = Math.round(
          ((next.last_confirmed_checkpoint.deltas[d][axis] || 0) + deltaAdjust) * 10000,
        ) / 10000;
      }
    }
  }
  // A4 · sync6 B2: 삭제된 전역 피드백 기여가 이미 다른 슬라이더 조정으로 정리된 도메인(및 재접기 대상 외 도메인에서 클램핑 흡수된 p_base 잔여분)을 정확히 상쇄한다
  for (const axis of pCoreRevertedAxes) {
    const deletedShift = deletedPCoreShiftByAxis.get(axis) || 0;
    for (const d of PERSONA_DOMAINS) {
      const pk = `${d}:${axis}`;
      if (replayedPairs.has(pk)) continue;
      if (next.locked[d]?.[axis] || next.locked.global?.[axis]) continue;
      const afterBase = computeEffectivePersona(next, { domainId: d }).p_base[axis];
      const baseShift = afterBase - (beforeBaseByDomain[d]?.[axis] ?? afterBase);
      if (deletedFbByPair.has(pk)) {
        const curAlpha = computePriorDecay(next.domain_interactions?.[d] || 0);
        const discrepancy = baseShift + (1 - curAlpha) * deletedShift;
        if (Math.abs(discrepancy) > 1e-9) {
          next.deltas[d][axis] = Math.round(((next.deltas[d][axis] || 0) - discrepancy) * 10000) / 10000;
          if (next.last_confirmed_checkpoint?.deltas?.[d]) {
            next.last_confirmed_checkpoint.deltas[d][axis] = Math.round(
              ((next.last_confirmed_checkpoint.deltas[d][axis] || 0) - discrepancy) * 10000,
            ) / 10000;
          }
        }
        continue;
      }
      if (deletedDomainAxes.has(pk)) continue;
      if (Math.abs(baseShift) > 1e-9) {
        next.deltas[d][axis] = Math.round(((next.deltas[d][axis] || 0) - baseShift) * 10000) / 10000;
        if (next.last_confirmed_checkpoint?.deltas?.[d]) {
          next.last_confirmed_checkpoint.deltas[d][axis] = Math.round(
            ((next.last_confirmed_checkpoint.deltas[d][axis] || 0) - baseShift) * 10000,
          ) / 10000;
        }
      }
    }
  }
  // srv11 C1: 위에서 체크포인트 deltas에 옮긴 보정은 지금 alpha 기준이므로, 확인 당시 alpha로 계산하는 스냅샷과 맞게 p_core 변동분의 alpha 차이를 더한다
  //   (전환 뒤 계승분처럼 deltas를 건드리지 않고 p_base만 움직인 도메인은 차이가 없다)
  for (const axis of pCoreRevertedAxes) {
    const coreMove = (next.p_core[axis] ?? 0.5) - (preDeletePCore[axis] ?? 0.5);
    for (const d of PERSONA_DOMAINS) {
      const pk = `${d}:${axis}`;
      if (next.locked[d]?.[axis] || next.locked.global?.[axis] || !next.last_confirmed_checkpoint?.deltas?.[d]) continue;
      if (deletedDomainAxes.has(pk) && !deletedFbByPair.has(pk) && !replayedPairs.has(pk)) continue;
      const alphaAdjust = checkpointAlphaGap(next, d) * coreMove;
      if (Math.abs(alphaAdjust) <= 1e-9) continue;
      next.last_confirmed_checkpoint.deltas[d][axis] = Math.round(((next.last_confirmed_checkpoint.deltas[d][axis] || 0) + alphaAdjust) * 10000) / 10000;
    }
  }
  // srv4 GA2: 자동 학습 사건 삭제 시 그 학습이 올린 domain_interactions를 되돌리고, alpha 변화에 따른 p_base 이동분을 deltas와 체크포인트·남은 전역 기여에 재정렬한다
  if (slowInteractionDrops.size > 0) {
    const pShiftByEvAxis = new Map();
    for (const c of remaining) {
      if (c.kind === 'directional_feedback' && c.scope === 'global' && c.event_id && typeof c.p_core_shift === 'number' && c.p_core_shift !== 0) {
        const k = `${c.event_id}:${c.axis}`;
        pShiftByEvAxis.set(k, (pShiftByEvAxis.get(k) || 0) + c.p_core_shift);
      }
    }
    for (const [d, dropCount] of slowInteractionDrops.entries()) {
      const midBase = computeEffectivePersona(next, { domainId: d }).p_base;
      const beforeAlpha = computePriorDecay(next.domain_interactions?.[d] || 0);
      next.domain_interactions[d] = Math.max(0, (next.domain_interactions?.[d] || 0) - dropCount);
      const afterAlpha = computePriorDecay(next.domain_interactions[d] || 0);
      const afterBase = computeEffectivePersona(next, { domainId: d }).p_base;
      for (const a of PERSONA_AXES) {
        if (next.locked[d]?.[a] || next.locked.global?.[a]) continue;
        const baseShift = afterBase[a] - midBase[a];
        if (Math.abs(baseShift) > 1e-9) {
          next.deltas[d][a] = Math.round(((next.deltas[d][a] || 0) - baseShift) * 10000) / 10000;
        }
      }
      const confDrop = confirmedSlowDrops.get(d) || 0;
      if (confDrop > 0 && next.last_confirmed_checkpoint?.domain_interactions) {
        const ckptBeforeN = next.last_confirmed_checkpoint.domain_interactions[d] || 0;
        const ckptBeforeA = computePriorDecay(ckptBeforeN);
        const ckptAfterN = Math.max(0, ckptBeforeN - confDrop);
        const ckptAfterA = computePriorDecay(ckptAfterN);
        next.last_confirmed_checkpoint.domain_interactions[d] = ckptAfterN;
        if (next.last_confirmed_checkpoint.deltas?.[d]) {
          for (const a of PERSONA_AXES) {
            if (next.locked[d]?.[a] || next.locked.global?.[a]) continue;
            const seedVal = next.seed_domain?.[d]?.[a] ?? 0.5;
            const coreVal = next.p_core?.[a] ?? 0.5;
            const ckptShift = (ckptAfterA - ckptBeforeA) * (seedVal - coreVal);
            if (Math.abs(ckptShift) > 1e-9) {
              next.last_confirmed_checkpoint.deltas[d][a] = Math.round(((next.last_confirmed_checkpoint.deltas[d][a] || 0) - ckptShift) * 10000) / 10000;
            }
          }
        }
      }
      if (Math.abs(afterAlpha - beforeAlpha) > 1e-9) {
        for (const c of remaining) {
          if (c.kind === 'directional_feedback' && c.scope === 'global' && c.domain_id === d && c.event_id) {
            const pShift = pShiftByEvAxis.get(`${c.event_id}:${c.axis}`) || 0;
            if (pShift !== 0) {
              const prevA = typeof c.applied_alpha === 'number' ? c.applied_alpha : beforeAlpha;
              c.delta = Math.round(((c.delta || 0) + (afterAlpha - prevA) * pShift) * 10000) / 10000;
              c.applied_alpha = afterAlpha;
            }
          }
        }
      }
    }
  }
  // GA4 · A5: 중간 방향 피드백 삭제 시 남은 마지막 피드백의 원래 방향(dir)을 기준으로 가드를 재정렬한다
  for (const pair of deletedGuardPairs) {
    const [d, axis] = pair.split(':');
    if (!next.guards?.floor?.[d] || !next.guards?.ceil?.[d]) continue;
    next.guards.floor[d][axis] = 0;
    next.guards.ceil[d][axis] = 1;
    const remFeedbacks = remaining.filter(c => c.kind === 'directional_feedback' && c.domain_id === d && c.axis === axis);
    if (remFeedbacks.length) {
      const lastFb = remFeedbacks[remFeedbacks.length - 1];
      const curVal = computeEffectivePersona(next, { domainId: d }).p_long[axis];
      const lastDir = typeof lastFb.dir === 'number' ? lastFb.dir : ((lastFb.delta || 0) >= 0 ? 1 : -1);
      if (lastDir > 0) {
        next.guards.floor[d][axis] = Math.min(curVal, 0.55);
      } else {
        next.guards.ceil[d][axis] = Math.max(curVal, 0.45);
      }
    } else {
      // sync8 GA6: 남은 피드백이 없으면 0/1로 풀지 않고 삭제한 피드백이 적용되기 직전 가드(슬라이더 조정 뒤 가드 등)를 되살린다(지금 값을 막는 쪽은 푼다)
      const pg = restorePrevGuardByPair.get(pair);
      if (pg && typeof pg === 'object') {
        const curVal = computeEffectivePersona(next, { domainId: d }).p_long[axis];
        const pf = Number(pg.floor);
        const pc = Number(pg.ceil);
        if (Number.isFinite(pf) && pf >= 0 && pf <= 1 && pf <= curVal + 1e-9) next.guards.floor[d][axis] = pf;
        if (Number.isFinite(pc) && pc >= 0 && pc <= 1 && pc >= curVal - 1e-9) next.guards.ceil[d][axis] = pc;
      }
    }
  }

  // srv8 GB2: 확인 스냅샷은 삭제 영향을 받은 도메인·축만 확인 당시 상태(체크포인트의 deltas · auto_deltas · p_core · seed_domain · domain_interactions) 기준으로 다시 계산해, 미확인 자동 학습이 진행 중인 다른 축이 오염되지 않게 한다
  const affectedSnapshotPairs = new Set([...deletedDomainAxes, ...pairsToReplay]);
  for (const axis of pCoreRevertedAxes) {
    for (const d of PERSONA_DOMAINS) affectedSnapshotPairs.add(`${d}:${axis}`);
  }
  for (const d of slowInteractionDrops.keys()) {
    for (const a of PERSONA_AXES) affectedSnapshotPairs.add(`${d}:${a}`);
  }
  const refreshConfirmedSnapshot = ckpt => {
    const view = {
      ...next,
      deltas: ckpt.deltas || next.deltas,
      auto_deltas: ckpt.auto_deltas || next.auto_deltas,
      p_core: ckpt.p_core || next.p_core,
      seed_domain: ckpt.seed_domain || next.seed_domain,
      domain_interactions: ckpt.domain_interactions || next.domain_interactions,
    };
    const prevSnap = ckpt.p_long_snapshot && typeof ckpt.p_long_snapshot === 'object' ? ckpt.p_long_snapshot : null;
    const out = {};
    for (const d of PERSONA_DOMAINS) {
      const viewLong = computeEffectivePersona(view, { domainId: d }).p_long;
      out[d] = {};
      for (const a of PERSONA_AXES) {
        const keepPrev = prevSnap && !affectedSnapshotPairs.has(`${d}:${a}`) && Number.isFinite(Number(prevSnap[d]?.[a]));
        out[d][a] = keepPrev ? prevSnap[d][a] : viewLong[a];
      }
    }
    return out;
  };

  const inCard = Array.isArray(next.last_confirmed_checkpoint?.source_event_ids) &&
    next.last_confirmed_checkpoint.source_event_ids.includes(deletedEventId);
  // srv9 GB1: 전환 복원 지점 안의 확인 카드 · 기여 · 대기 신호에 남은 삭제 사건도 함께 본다
  const sw = next.pre_switch_checkpoint;
  const hasId = list => Array.isArray(list) && list.includes(deletedEventId);
  const inSwitch = Boolean(sw) && (hasId(sw.source_event_ids)
    || hasId(sw.previous_last_confirmed_checkpoint?.source_event_ids)
    || hasId(sw.last_confirmed_checkpoint?.source_event_ids)
    || (sw.previous_contributions || []).some(c => c?.event_id === deletedEventId || hasId(c?.source_event_ids))
    || Object.values(sw.previous_pending_signals || {}).some(l => Array.isArray(l) && l.some(s => s?.event_id === deletedEventId)));

  if (inCard || touchedDelta) {
    // srv9 GB2: 삭제한 사건 ID 원문 대신 결정론 해시를 카드 ID에 남긴다
    const genId = typeof idGen === 'function' ? idGen : tag => `${tag}-${next.wipe_epoch}-${next.confirm_seq}-reissued-${checkpointEventHash(deletedEventId)}`;
    const reissued = genId('ckpt');
    next.card_checkpoint_id = reissued;
    if (next.last_confirmed_checkpoint) {
      next.last_confirmed_checkpoint.card_checkpoint_id = reissued;
      next.last_confirmed_checkpoint.source_event_ids = (next.last_confirmed_checkpoint.source_event_ids || []).filter(id => id !== deletedEventId);
      next.last_confirmed_checkpoint.p_long_snapshot = refreshConfirmedSnapshot(next.last_confirmed_checkpoint);
    }
  }
  // sync6 B3: 삭제 후 auto_deltas 변동에 맞춰 last_shown_drift_key를 최신 상태로 갱신한다
  // srv8 GB3 · srv8-r2 Q20: 삭제 전에 보여 준 카드와 삭제 뒤 카드가 똑같을 때만 표시 기록을 잇는다. 아직 안 보여 줬거나(null) 구성이 바뀐 새 카드(A·B → B)는 null로 둔다
  const prevShownKey = state.last_shown_drift_key || null;
  next.last_shown_drift_key = prevShownKey && prevShownKey === (driftKeyOf(next) || null) ? prevShownKey : null;

  // srv8 GB1: 삭제된 사건이 전환 복원 지점에 들어 있으면 무효 표시와 함께 복원용 스냅샷(지운 기억의 흔적)을 모두 비우고 취소 기한 안내용 최소 정보만 남긴다
  if (inSwitch && next.pre_switch_checkpoint) {
    const snap = next.pre_switch_checkpoint;
    next.pre_switch_checkpoint = {
      valid: false,
      switch_id: snap.switch_id ?? null,
      expires_at: snap.expires_at ?? null,
      from_category: snap.from_category ?? snap.previous_category_id ?? null,
      to_category: snap.to_category ?? snap.next_category_id ?? null,
    };
  }

  return { ok: true, state: next, cardReissued: inCard || touchedDelta, switchInvalidated: inSwitch };
}
