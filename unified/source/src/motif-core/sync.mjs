// SYNK 모티프 2단계 순수 동기화 · 병합 · 압축 엔진(무의존 순수 ESM):
// - compactLedgerEvents: 원장 5,000건/2MiB 상한 전 안전 압축(삭제 · 대체된 오래된 사건만 compacted_checkpoint 앵커로 접고
//   모든 활성 선언 · 오버레이 · 잠금 · 톰스톤 · 체크포인트 · source_personal_event_id 계보 · 최근 사건은 보존, foldLedger 동치 자체 검증 — CA13 · GA15)
// - prepareSyncPayload: 서버로 올리기 전 T1 민감 원사실 본문 스트립(E2E 봉인 전에도 동일 — CA10)과 회사 칸 개인 패킷 제거
// - mergeMotifCompartments: wipeId + wipeEpoch 이중 판정(CA2), 개인 → 회사 연쇄 파기(CA5), 본문 우선 보존(CA11),
//   confirm_seq · 체크포인트 경합(CA18 · GA14), 연령 상태 단조 병합(GA13), 안전 플래그 단조 강화, 원격 검역소 비승격 병합

import { foldLedger, resolveVirtualIndices } from './ledger.mjs';
import { HEALTH_SENSITIVE_RAW_RE } from './gate.mjs';

export const SYNC_LIMITS = Object.freeze({
  maxEvents: 5000,
  maxBytes: 2 * 1024 * 1024,
  compactAtEvents: 4000,
  compactAtBytes: 1_800_000,
  keepRecent: 300,
});

// foldLedger와 같은 판 번호 증가 사건표(삭제된 사건도 리플레이 시 판 번호를 올린다 — GA6: 촉매 6종 포함)
const CATALYST_COMPACT_KINDS = new Set([
  'catalyst_proposed', 'catalyst_accepted', 'catalyst_draft_generated',
  'catalyst_draft_edited', 'catalyst_used', 'catalyst_dismissed',
]);
const VERSION_BUMPING_KINDS = new Set([
  'category_selected', 'category_switched', 'category_switch_cancelled',
  'core_declared', 'overlay_upserted', 'overlay_deleted',
  'safe_boundary_added', 'company_sync_mirrored',
  'persona_feedback', 'persona_locked', 'honorific_set',
  'weekly_confirmed', 'weekly_rolled_back',
  'topic_blocked', 'topic_unblocked',
  'quarantine_approved', 'consent_updated', 'adult_verified', 'minor_relocked',
  'company_sync_toggled', 'under_14_confirmed',
  ...CATALYST_COMPACT_KINDS,
]);

// 순서에 의존하는 confirm_seq · 전환 · 파기 · 연령 · 동의 사건은 삭제되었더라도 절대 접지 않는다.
const NEVER_COMPACT_KINDS = new Set([
  'compacted_checkpoint',
  'wipe_header', 'wipe_finalized', 'wipe_requested', 'wipe_cancelled',
  'event_deleted',
  'under_14_confirmed', 'under_14_pending', 'under_14_dismissed',
  'category_switched', 'category_switch_cancelled',
  'weekly_confirmed', 'weekly_rolled_back', 'weekly_card_confirmed', 'weekly_card_rolled_back',
  'minor_relocked', 'adult_verified', 'consent_updated',
]);

// CA18 · GA14: 오프라인 충돌 시 원격 분기가 이기면 버리는 로컬 확인 · 되돌리기 · 전환 사건
export const CAS_CONFLICT_KINDS = Object.freeze([
  'weekly_card_confirmed',
  'weekly_card_rolled_back',
  'weekly_confirmed',
  'weekly_rolled_back',
  'category_selected',
  'category_switched',
  'category_switch_cancelled',
  // GA1 · GA15 · CA4: wipe_cancelled는 wipe_requested와 짝을 이루는 삭제 유예 취소 사건이라 CAS 경합으로 버리지 않는다
  //                   (버리면 wipe_requested만 남아 취소된 삭제가 되살아난다). 같은 confirm_seq 재발급 보호는 localReissue가 맡는다.
]);
const CAS_CONFLICT_SET = new Set(CAS_CONFLICT_KINDS);

// GA13: 연령 상태 단조 병합 우선순위(minor_under_14 > minor_14_18 > adult > unknown)
export const AGE_STATUS_RANK = Object.freeze({
  unknown: 0,
  adult: 1,
  minor_14_18: 2,
  minor_under_14: 3,
});

export const COMPANY_FORBIDDEN_PACKETS = Object.freeze(['routine_life', 'relation_philosophy']);

const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const toInt = (v, fallback = 0) => (Number.isSafeInteger(Number(v)) && Number(v) >= 0 ? Number(v) : fallback);
const toArray = v => (Array.isArray(v) ? v : []);
const stringSet = v => new Set(toArray(v).filter(x => typeof x === 'string' && x));
const hasOwn = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);

// GD6 · CD5 · Carbon D6: 상한은 글자 수가 아니라 실제 UTF-8 바이트로 잰다(한글 한 글자 = 3바이트).
const UTF8 = new TextEncoder();
export function utf8JsonBytes(value) {
  return UTF8.encode(JSON.stringify(value)).byteLength;
}
const overLimit = list => list.length > SYNC_LIMITS.maxEvents || utf8JsonBytes(list) > SYNC_LIMITS.maxBytes;

const isAnchorEvent = ev => isObject(ev) && ev.kind === 'compacted_checkpoint' && isObject(ev.payload);
const isWipeHeader = ev => isObject(ev) && (ev.kind === 'wipe_header' || ev.kind === 'wipe_finalized');

// 앵커가 접어 둔(흡수한) 사건 ID 목록: compacted_meta 키 + compacted_ids
function anchorAbsorbedIds(anchor) {
  const out = new Set(Object.keys(isObject(anchor?.payload?.compacted_meta) ? anchor.payload.compacted_meta : {}));
  for (const id of toArray(anchor?.payload?.compacted_ids)) if (typeof id === 'string' && id) out.add(id);
  return out;
}
function anchorKeptMap(anchor) {
  const m = anchor?.payload?.kept_index_by_id;
  return isObject(m) ? m : null;
}
function anchorVEnd(anchor) {
  const p = anchor?.payload || {};
  if (Number.isFinite(p.v_end)) return p.v_end;
  return (Number.isFinite(p.v_start) ? p.v_start : 0) + toInt(p.original_count);
}

function metaOnly(ev) {
  const { payload: _drop, ...rest } = ev;
  return rest;
}

function purgeEvent(ev) {
  const rest = metaOnly(ev);
  delete rest.payload_stripped_t1;
  return { ...rest, purged: true, payload: null };
}

// 키 순서와 무관한 정규 JSON(접기 결과의 의미 동치 비교용)
function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().filter(k => value[k] !== undefined).map(k => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(',')}}`;
  }
  return JSON.stringify(value ?? null);
}

function stableFoldSignature(events, foldOptions) {
  return canonicalJson(foldLedger(events, foldOptions));
}

function foldOptionsFrom(events, meta = {}) {
  const first = toArray(events).find(ev => isObject(ev) && ev.kind !== 'compacted_checkpoint') || {};
  return {
    subjectId: meta.subject_id || meta.subjectId || first.subject_id || 'local-subject',
    compartmentId: meta.compartment_id || meta.compartmentId || first.compartment_id || 'personal',
    initialAgeStatus: meta.initial_age_status || 'unknown',
    trialTier: meta.trial_tier || 'T1',
    // 접기 결과 비교용 고정 시각(두 접기 모두 같은 값을 써야 동치 판정이 결정론적이다)
    now: '2000-01-01T00:00:00.000Z',
  };
}

function virtualEnd(list, vIndex) {
  if (!list.length) return 0;
  const probe = resolveVirtualIndices([...list, { kind: '__probe__' }]);
  return probe[probe.length - 1] ?? vIndex[vIndex.length - 1] + 1;
}

/**
 * 원장 안전 압축(CA13 · GA15).
 * @returns {{ events, meta, compacted, removed, anchor_id, equivalent, over_limit, reason? }}
 */
export function compactLedgerEvents(
  events,
  meta = {},
  {
    maxEvents = SYNC_LIMITS.compactAtEvents,
    keepRecent = SYNC_LIMITS.keepRecent,
    maxBytes = SYNC_LIMITS.compactAtBytes,
    force = false,
    now = new Date().toISOString(),
  } = {},
) {
  const list = toArray(events);
  const safeMeta = isObject(meta) ? meta : {};
  const bytes = () => utf8JsonBytes(list);
  const unchanged = (reason, equivalent = true) => ({
    events: list,
    meta: safeMeta,
    compacted: false,
    removed: 0,
    anchor_id: null,
    equivalent,
    over_limit: overLimit(list),
    reason,
  });
  if (!force && list.length <= maxEvents && bytes() <= maxBytes) return unchanged('under_limit');

  const foldOptions = foldOptionsFrom(list, safeMeta);
  const keep = Math.max(0, toInt(keepRecent, SYNC_LIMITS.keepRecent));

  // 압축 구간: 마지막 통째 삭제 헤더 다음부터 최근 keep건 앞까지
  let lastWipe = -1;
  for (let i = 0; i < list.length; i++) {
    const ev = list[i];
    if (isObject(ev) && (ev.kind === 'wipe_header' || ev.kind === 'wipe_finalized')) lastWipe = i;
  }
  // 앞선 압축 앵커의 보존 블록(앵커 + 보존 사건들)은 가상 색인이 불연속이므로 구간 경계가 블록 중간을 자르지 않게 넓힌다.
  // ID 맵 앵커는 맵에 든 마지막 사건까지, 구판 앵커는 kept_indices 개수만큼이 블록이다.
  const blocks = [];
  for (let i = 0; i < list.length; i++) {
    const ev = list[i];
    if (!isAnchorEvent(ev)) continue;
    const byId = anchorKeptMap(ev);
    if (byId) {
      let b = i + 1;
      for (let j = i + 1; j < list.length && !isAnchorEvent(list[j]); j++) {
        if (typeof list[j]?.id === 'string' && hasOwn(byId, list[j].id)) b = j + 1;
      }
      blocks.push([i, b]);
    } else {
      const k = Array.isArray(ev.payload.kept_indices) ? ev.payload.kept_indices.length : 0;
      blocks.push([i, Math.min(list.length, i + 1 + k)]);
    }
  }
  let start = lastWipe + 1;
  let end = Math.max(start, list.length - keep);
  for (let changed = true; changed;) {
    changed = false;
    for (const [a, b] of blocks) {
      if (a < start && start < b) { start = b; changed = true; }
      if (a < end && end < b) { end = b; changed = true; }
    }
    if (end < start) end = start;
  }
  if (end - start < 2) return unchanged('nothing_to_compact');

  const vIndex = resolveVirtualIndices(list);
  const vStart = start < list.length ? vIndex[start] : virtualEnd(list, vIndex);
  const vEnd = end < list.length ? vIndex[end] : virtualEnd(list, vIndex);

  // 삭제 목록(foldLedger와 같은 기준: event_deleted 대상 · 삭제 시각)과 사건 ID 중복 집계
  const deletedIds = new Set();
  const deletedAtMsById = new Map();
  const idCount = new Map();
  for (const ev of list) {
    if (!isObject(ev)) continue;
    if (ev.kind === 'event_deleted' && ev.payload?.target_event_id) {
      const targetId = ev.payload.target_event_id;
      deletedIds.add(targetId);
      const delMs = Date.parse(ev.ts || '');
      if (Number.isFinite(delMs)) {
        const prevMs = deletedAtMsById.get(targetId);
        if (prevMs === undefined || delMs > prevMs) deletedAtMsById.set(targetId, delMs);
      }
    }
    if (typeof ev.id === 'string') idCount.set(ev.id, (idCount.get(ev.id) || 0) + 1);
  }

  const subjectOk = ev => (!ev.subject_id || ev.subject_id === foldOptions.subjectId) && (!ev.compartment_id || ev.compartment_id === foldOptions.compartmentId);
  // F1 · GF3 · CF1: T1 스트립 사본(payload null + payload_stripped_t1)은 삭제된 사건이 아니다(본문은 다른 기기에 살아 있다).
  const isDead = ev => ev.purged === true || (ev.payload === null && ev.payload_stripped_t1 !== true) || deletedIds.has(ev.id);

  // 나중에 같은 열쇠로 덮어쓰는 살아 있는 사건이 있는지(뒤에서부터 훑어 마지막 값 표시)
  const lastLiveByKey = new Map();
  const supersedeKey = ev => {
    const p = ev.payload || {};
    switch (ev.kind) {
      case 'brief_delivered': return p.host_id ? `brief:${p.host_id}` : null;
      case 'card_copied': return 'card_copied';
      case 'explore_predicted': return p.question_id ? `explore_predicted:${p.question_id}` : null;
      case 'topic_cooldown': return p.topic_path && p.until ? `cooldown:${p.topic_path}` : null;
      default: return null;
    }
  };
  for (let i = list.length - 1; i >= 0; i--) {
    const ev = list[i];
    if (!isObject(ev) || isDead(ev) || !subjectOk(ev)) continue;
    const key = supersedeKey(ev);
    if (key && !lastLiveByKey.has(key)) lastLiveByKey.set(key, i);
  }
  const firstOutcome = new Map();
  for (let i = 0; i < list.length; i++) {
    const ev = list[i];
    if (!isObject(ev) || isDead(ev) || !subjectOk(ev) || ev.kind !== 'outcome_recorded') continue;
    const pid = ev.payload?.proposal_id;
    if (pid && !firstOutcome.has(pid)) firstOutcome.set(pid, i);
  }

  function candidateClass(ev, i) {
    if (!isObject(ev) || typeof ev.id !== 'string' || idCount.get(ev.id) !== 1) return null;
    if (!subjectOk(ev)) return null; // 다른 주체 · 칸 사건은 손대지 않는다
    if (NEVER_COMPACT_KINDS.has(ev.kind)) return null;
    if (ev.source_personal_event_id || ev.payload?.source_personal_event_id) return null; // 계보 보존
    // F1: 삭제되지 않은 T1 스트립 사본은 접지 않는다(본문 없이 대체 판정을 하면 다른 기기의 본문 원문을 흡수해 날린다)
    if (ev.payload_stripped_t1 === true && !deletedIds.has(ev.id) && ev.purged !== true) return null;
    if (isDead(ev)) {
      // 지워진 사건: 불변 메타 + 판 번호 증가분만 앵커로 옮긴다(삭제 사건 event_deleted 자체는 보존)
      return 'dead';
    }
    const key = supersedeKey(ev);
    if (key && lastLiveByKey.has(key) && lastLiveByKey.get(key) > i) return 'superseded';
    if (ev.kind === 'outcome_recorded' && ev.payload?.proposal_id && firstOutcome.get(ev.payload.proposal_id) < i) return 'superseded';
    if ((ev.kind === 'brief_delivered' && !ev.payload?.host_id) || (ev.kind === 'explore_predicted' && !ev.payload?.question_id)) return 'superseded';
    return null;
  }

  function build(allowedClasses) {
    const keptRegion = [];
    const keptIdx = [];
    const keptById = {};
    let keptByIdUsable = true;
    const compactedMeta = {};
    let bumps = 0;
    let removed = 0;
    for (let i = start; i < end; i++) {
      const ev = list[i];
      if (isObject(ev) && ev.kind === 'compacted_checkpoint' && isObject(ev.payload)) {
        // 앞선 압축 앵커를 새 앵커에 흡수
        Object.assign(compactedMeta, ev.payload.compacted_meta || {});
        bumps += toInt(ev.payload.memory_version_bumps);
        removed += 1;
        continue;
      }
      const cls = candidateClass(ev, i);
      if (cls && allowedClasses.has(cls)) {
        compactedMeta[ev.id] = {
          kind: ev.kind,
          index: vIndex[i],
          ts: ev.ts,
          mode: ev.payload?.mode || null,
          proposal_id: ev.payload?.proposal_id || ev.ref_proposal_id || null,
          // GC2 · srv4 GB1: 파기된 초안의 draft_id · branch_id · 삭제 시각(deleted_at_ms)을 압축 앵커에 보존해 압축 뒤 재생성 초안을 살리면서 오프라인 중복 초안만 파기한다
          ...(ev.kind === 'catalyst_draft_generated' ? {
            draft_id: ev.payload?.draft_id || ev.ref_draft_id || null,
            branch_id: ev.payload?.branch_id || ev.ref_branch_id || null,
            ...(deletedAtMsById.has(ev.id) ? { deleted_at_ms: deletedAtMsById.get(ev.id) } : {}),
          } : {}),
          class: cls, // F1: 병합 시 흡수 사유(dead | superseded) 판별용
        };
        if ((deletedIds.has(ev.id) || (CATALYST_COMPACT_KINDS.has(ev.kind) && isDead(ev))) && VERSION_BUMPING_KINDS.has(ev.kind)) {
          bumps += 1;
          compactedMeta[ev.id].bumped = true; // 병합 시 다른 기기 앵커와 판 번호 증가분을 정확히 합치기 위한 표시
        }
        removed += 1;
        continue;
      }
      keptRegion.push(ev);
      keptIdx.push(vIndex[i]);
      if (isObject(ev) && typeof ev.id === 'string' && idCount.get(ev.id) === 1) keptById[ev.id] = vIndex[i];
      else keptByIdUsable = false;
    }
    if (removed === 0) return null;
    const firstTs = list.slice(start, end).find(isObject)?.ts || now;
    const anchor = {
      id: `compacted-checkpoint-${vStart}-${vEnd}`,
      ts: firstTs,
      kind: 'compacted_checkpoint',
      subject_id: foldOptions.subjectId,
      compartment_id: foldOptions.compartmentId,
      sensitivity_tag: null,
      memory_version: 0,
      wipe_epoch: toInt(list[start]?.wipe_epoch),
      payload: {
        v: 2,
        original_count: vEnd - vStart,
        v_start: vStart,
        v_end: vEnd,
        kept_indices: keptIdx,
        // GD3 · CD3 · Carbon D1: 물리 위치와 무관하게 사건 ID로 가상 색인을 되살리는 맵(ID 없는 보존 사건이 있으면 구판 위치 방식)
        ...(keptByIdUsable ? { kept_index_by_id: keptById } : {}),
        compacted_ids: Object.keys(compactedMeta),
        compacted_meta: compactedMeta,
        memory_version_bumps: bumps,
        compacted_count: Object.keys(compactedMeta).length,
        compacted_at: now,
      },
    };
    const next = [...list.slice(0, start), anchor, ...keptRegion, ...list.slice(end)];
    return { next, anchor, removed: removed - 1 };
  }

  const expected = stableFoldSignature(list, foldOptions);
  const originalBytes = bytes();
  const overCount = list.length > maxEvents;
  let grewBytes = false;
  for (const classes of [new Set(['dead', 'superseded']), new Set(['dead'])]) {
    const built = build(classes);
    if (!built || built.removed <= 0) continue;
    // GB6: kept_index_by_id · compacted_meta 때문에 오히려 바이트가 늘어나는 압축은 거부한다
    //      (건수 상한을 넘겨 줄이는 압축이 아니면 늘어난 후보를 버리고, 어떤 경우에도 2 MiB 상한을 새로 넘기지 않는다).
    const candidateBytes = utf8JsonBytes(built.next);
    if (candidateBytes > originalBytes && (!overCount || (candidateBytes > SYNC_LIMITS.maxBytes && originalBytes <= SYNC_LIMITS.maxBytes))) {
      grewBytes = true;
      continue;
    }
    if (stableFoldSignature(built.next, foldOptions) !== expected) continue;
    return {
      events: built.next,
      meta: {
        ...safeMeta,
        compaction: {
          count: toInt(safeMeta.compaction?.count) + 1,
          at: now,
          anchor_id: built.anchor.id,
        },
      },
      compacted: true,
      removed: built.removed,
      anchor_id: built.anchor.id,
      equivalent: true,
      over_limit: overLimit(built.next),
    };
  }
  return unchanged(grewBytes ? 'compaction_grows_bytes' : 'no_equivalent_compaction');
}

function payloadHasHealthRaw(value) {
  if (typeof value === 'string') return HEALTH_SENSITIVE_RAW_RE.test(value.normalize('NFKC'));
  if (Array.isArray(value)) return value.some(payloadHasHealthRaw);
  if (isObject(value)) return Object.values(value).some(payloadHasHealthRaw);
  return false;
}

const SYSTEM_META_KINDS = new Set(['event_deleted', 'wipe_header', 'wipe_finalized', 'compacted_checkpoint']);

function stripPacketMap(packets, { compartmentId, tombstones, trialTier, dropRelation = false }) {
  if (!isObject(packets)) return {};
  const wrapped = isObject(packets.packets);
  const map = wrapped ? packets.packets : packets;
  const out = {};
  for (const [intent, pkt] of Object.entries(map)) {
    if (compartmentId === 'company' && COMPANY_FORBIDDEN_PACKETS.includes(intent)) continue;
    if (dropRelation && intent === 'relation_philosophy') continue; // 미성년 · 재잠금이면 관계 · 철학 패킷 자체를 올리지 않는다
    if (!isObject(pkt)) continue;
    const items = toArray(pkt.items).filter(it => isObject(it)
      && !(it.event_id && tombstones.has(it.event_id))
      && !(trialTier !== 'T2' && (it.sensitivity_tag === 'sensitive_raw' || payloadHasHealthRaw(it))));
    out[intent] = { ...pkt, items };
  }
  return wrapped ? { ...packets, packets: out } : out;
}

/**
 * 서버(또는 E2E 봉인) 업로드 직전 꾸러미 준비(CA10 · CA11 · GA15).
 */
export function prepareSyncPayload({ state = null, events = [], meta = {}, packets = {}, effectiveTrialTier = 'T1' } = {}) {
  const baseMeta = isObject(meta) ? meta : {};
  const compartmentId = state?.compartment_id || baseMeta.compartment_id || baseMeta.compartmentId || 'personal';
  const tier = ['T0', 'T1', 'T2'].includes(effectiveTrialTier) ? effectiveTrialTier : 'T1';
  const tombstones = new Set([...stringSet(baseMeta.tombstones), ...stringSet(state?.tombstones)]);
  let strippedT1 = 0;
  let purged = 0;
  const outEvents = [];
  for (const ev of toArray(events)) {
    if (!isObject(ev)) continue;
    if (tombstones.has(ev.id) || ev.purged === true) {
      if (ev.payload !== null || ev.purged !== true) purged += 1;
      outEvents.push(purgeEvent(ev));
      continue;
    }
    if (tier !== 'T2' && ev.payload != null && (ev.sensitivity_tag === 'sensitive_raw' || (!SYSTEM_META_KINDS.has(ev.kind) && payloadHasHealthRaw(ev.payload)))) {
      strippedT1 += 1;
      outEvents.push({ ...metaOnly(ev), payload: null, payload_stripped_t1: true });
      continue;
    }
    outEvents.push(ev);
  }
  // Carbon D4: 연령 · 재잠금 · 격리 · 동결은 메타와 접기 상태 중 더 보호적인 쪽으로 단조 병합한다(되돌림 금지).
  const ageStatus = mergeAgeStatus(baseMeta.age_status, state?.age_status);
  const minorRelocked = Boolean(baseMeta.minor_relocked || state?.minor_relocked);
  const accessQuarantined = Boolean(baseMeta.access_quarantined || state?.access_quarantined);
  const frozenUnder14 = Boolean(baseMeta.storage_frozen_under_14 || state?.storage_frozen_under_14);
  const minorLocked = ageStatus === 'minor_under_14' || ageStatus === 'minor_14_18' || minorRelocked;
  const outPackets = stripPacketMap(packets, { compartmentId, tombstones, trialTier: tier, dropRelation: minorLocked });
  const persona = state?.persona || {};
  const outMeta = {
    ...baseMeta,
    compartment_id: compartmentId,
    trial_tier: tier,
    tombstones: [...tombstones],
    ...(state ? {
      subject_id: state.subject_id,
      memory_version: state.memory_version,
      wipe_epoch: state.wipe_epoch,
      age_status: ageStatus,
      minor_relocked: minorRelocked,
      sensitive_derived_consent: state.sensitive_derived_consent === true,
      destination_sensitive_consents: compartmentId === 'company' ? {} : (state.destination_sensitive_consents || {}),
      pending_wipe: Boolean(state.pending_wipe),
      access_quarantined: accessQuarantined,
      storage_frozen_under_14: frozenUnder14,
      confirm_seq: toInt(persona.confirm_seq),
      card_checkpoint_id: persona.card_checkpoint_id || null,
    } : {}),
    ...(minorLocked ? {
      age_status: ageStatus,
      minor_relocked: minorRelocked,
      sensitive_derived_consent: false,
      destination_sensitive_consents: {},
    } : {}),
  };
  return {
    compartmentId,
    effectiveTrialTier: tier,
    meta: outMeta,
    events: outEvents,
    packets: outPackets,
    bundle: { meta: outMeta, events: outEvents, packets: outPackets },
    stripped_t1_count: strippedT1,
    purged_count: purged,
  };
}

// r4 GA1 · GA6 · GA7 · GA9 · r5 A1~A5 · GA1 · r6 A1 · GA1: 개인 → 회사 연쇄 파기 이력 병합.
// - 양쪽이 같은 명시 latest에 합의했거나, 자기 쪽 에포크가 상대 이상이고 상대 배열이 뒤 원소를 모르는데 자기 배열 끝만
//   역전돼 있으면(옛 역전 저장 복구) 자기 배열 끝을 latest로 정규화한다. 교차 쪽 강제 정규화는 하지 않는다.
// - 양쪽 배열의 인접 순서(a → b)를 간선으로 DAG를 만들고 Kahn 위상 정렬로 합친다.
// - 동률(갈래 · 순환 폴백)은 패배한 쪽을 앞(옛 위치), 승리한 쪽을 뒤(최신 위치)로 배치해 영속화 배열 끝이 항상 latest와 일치한다.
function mergeCascadeHistory(R, L) {
  const localWinsTie = L.personalWipeEpoch > R.personalWipeEpoch;
  const rawRemote = [...R.personalCascadeWipeIds];
  const rawLocal = [...L.personalCascadeWipeIds];
  const agreedLatest = Boolean(
    typeof R.latestCascadeId === 'string' && R.latestCascadeId && R.latestCascadeId === L.latestCascadeId,
  );
  const canNormalizeOwn = (arr, sideLatest, otherArr, ownEpoch, otherEpoch) => {
    if (typeof sideLatest !== 'string' || !sideLatest) return false;
    const idx = arr.indexOf(sideLatest);
    if (idx === -1 || idx === arr.length - 1) return false;
    if (agreedLatest) return true;
    if (ownEpoch < otherEpoch) return false;
    const otherSet = new Set(otherArr);
    return !arr.slice(idx + 1).some(id => otherSet.has(id));
  };
  const moveToTail = (arr, id) => [...arr.filter(x => x !== id), id];
  const remoteArr = canNormalizeOwn(rawRemote, R.latestCascadeId, rawLocal, R.personalWipeEpoch, L.personalWipeEpoch)
    ? moveToTail(rawRemote, R.latestCascadeId)
    : rawRemote;
  const localArr = canNormalizeOwn(rawLocal, L.latestCascadeId, rawRemote, L.personalWipeEpoch, R.personalWipeEpoch)
    ? moveToTail(rawLocal, L.latestCascadeId)
    : rawLocal;
  const earlierArr = localWinsTie ? remoteArr : localArr;
  const laterArr = localWinsTie ? localArr : remoteArr;
  const rank = new Map();
  const addNode = id => { if (!rank.has(id)) rank.set(id, rank.size); };
  for (const id of earlierArr) addNode(id);
  for (const id of laterArr) addNode(id);
  const listed = new Set(rank.keys());
  const chains = [];
  const withLatest = (arr, latest) => (typeof latest === 'string' && latest && !arr.includes(latest) ? [...arr, latest] : arr);
  const rChain = withLatest(remoteArr, R.latestCascadeId);
  const lChain = withLatest(localArr, L.latestCascadeId);
  chains.push(rChain, lChain);
  for (const id of (localWinsTie ? rChain : lChain)) addNode(id);
  for (const id of (localWinsTie ? lChain : rChain)) addNode(id);
  const out = new Map([...rank.keys()].map(id => [id, new Set()]));
  const indeg = new Map([...rank.keys()].map(id => [id, 0]));
  for (const chain of chains) {
    for (let i = 1; i < chain.length; i++) {
      const a = chain[i - 1];
      const b = chain[i];
      if (a === b || out.get(a).has(b)) continue;
      out.get(a).add(b);
      indeg.set(b, indeg.get(b) + 1);
    }
  }
  const topo = [];
  const deg = new Map(indeg);
  const ready = [...rank.keys()].filter(id => deg.get(id) === 0);
  while (ready.length) {
    ready.sort((a, b) => rank.get(a) - rank.get(b));
    const id = ready.shift();
    topo.push(id);
    for (const b of out.get(id)) {
      deg.set(b, deg.get(b) - 1);
      if (deg.get(b) === 0) ready.push(b);
    }
  }
  const acyclic = topo.length === rank.size;
  const laterSet = new Set(laterArr);
  const fullOrder = acyclic ? topo : [...earlierArr.filter(id => !laterSet.has(id)), ...laterArr];
  // 저장 순서는 배열에 실제로 든 ID만(명시 최신 ID는 싱크 판정에만 쓴다)
  const rawOrder = fullOrder.filter(id => listed.has(id));
  const sinks = acyclic ? topo.filter(id => out.get(id).size === 0) : [];
  let latest;
  if (sinks.length === 1) latest = sinks[0];
  else if (localWinsTie) latest = L.latestCascadeId ?? localArr.at(-1) ?? null;
  else latest = R.latestCascadeId ?? remoteArr.at(-1) ?? L.latestCascadeId ?? rawOrder.at(-1) ?? null;
  // 영속화 배열 끝은 항상 latest와 일치시킨다(재병합 멱등 보장)
  const order = latest && listed.has(latest) && rawOrder.at(-1) !== latest
    ? [...rawOrder.filter(id => id !== latest), latest]
    : rawOrder;
  return { order, latest };
}

function normalizeSide(side) {
  const s = isObject(side) ? side : {};
  const bundle = isObject(s.bundle) ? s.bundle : {};
  const meta = isObject(s.meta) ? s.meta : (isObject(bundle.meta) ? bundle.meta : {});
  const status = s.status === 'wiped' ? 'wiped' : (s.status === 'empty' ? 'empty' : 'active');
  return {
    raw: s,
    compartmentId: s.compartmentId || s.compartment_id || meta.compartment_id || 'personal',
    status,
    wipeEpoch: toInt(s.wipeEpoch ?? s.wipe_epoch ?? meta.wipe_epoch),
    lastWipeId: s.lastWipeId ?? s.last_wipe_id ?? meta.last_wipe_id ?? null,
    events: toArray(s.events ?? bundle.events),
    meta,
    packets: s.packets ?? bundle.packets ?? null,
    tombstones: stringSet(s.tombstones ?? meta.tombstones),
    personalCascadeWipeIds: stringSet(s.personalCascadeWipeIds ?? s.personal_cascade_wipe_ids ?? meta.personal_cascade_wipe_ids),
    ageStatus: s.age_status ?? s.ageStatus ?? meta.age_status ?? 'unknown',
    frozen: Boolean(s.storage_frozen_under_14 ?? meta.storage_frozen_under_14),
    quarantined: Boolean(s.access_quarantined ?? meta.access_quarantined),
    // F2: 사후 미성년 재잠금은 단조(한쪽이라도 잠갔으면 잠금)
    minorRelocked: Boolean(s.minor_relocked || s.minorRelocked || meta.minor_relocked),
    // GF2: 개인 칸 통째 파기 에포크 · 최신 연쇄 파기 ID(회사 칸 사본의 파기 이후 생성 표식 대조용)
    personalWipeEpoch: toInt(s.personalWipeEpoch ?? s.personal_wipe_epoch ?? meta.personal_wipe_epoch),
    latestCascadeId: s.latestCascadeId ?? s.latestPersonalCascadeWipeId ?? s.latest_personal_cascade_wipe_id ?? meta.latest_personal_cascade_wipe_id ?? null,
    confirmSeq: toInt(s.confirmSeq ?? s.confirm_seq ?? meta.confirm_seq),
    cardCheckpointId: s.cardCheckpointId ?? s.card_checkpoint_id ?? meta.card_checkpoint_id ?? null,
    memoryVersion: toInt(s.memoryVersion ?? s.memory_version ?? meta.memory_version),
    remoteQuarantine: toArray(s.remoteQuarantine ?? s.remote_quarantine),
  };
}

export function mergeAgeStatus(a, b) {
  const known = v => (typeof v === 'string' && hasOwn(AGE_STATUS_RANK, v) ? v : 'unknown');
  const ka = known(a);
  const kb = known(b);
  return AGE_STATUS_RANK[ka] >= AGE_STATUS_RANK[kb] ? ka : kb;
}

// GD5: 원격 검역소 제안 민감도 분류 — 질환 · 진단 · 수술 · 복약 · 재무 원사실이면 sensitive_raw(T1 업로드 시 본문 자동 스트립)
const PROPOSAL_SENSITIVE_RAW_RE = /(?:진단(?:을|를)?\s*받|진단\s*결과|확진|투병|입원|수술(?:을|를)?\s*받|수술\s*(?:이력|예정|후)|처방(?:을|를)?\s*받|처방약|복용\s*중|약을?\s*먹(?:고|는)|정신과|항암|장애\s*(?:등급|판정)|대출|빚|부채|채무|연체|파산|개인\s*회생|신용\s*(?:점수|등급|불량)|연봉\s*\d|월급\s*\d|소득\s*\d|통장\s*잔고|자산\s*\d|\d+\s*(?:억|천만|백만)\s*원?\s*(?:빚|대출|적자|손실))/iu;
export function classifyProposalSensitivity(claim, evidence = '') {
  const text = `${typeof claim === 'string' ? claim : ''}\n${typeof evidence === 'string' ? evidence : ''}`.normalize('NFKC');
  return HEALTH_SENSITIVE_RAW_RE.test(text) || PROPOSAL_SENSITIVE_RAW_RE.test(text) ? 'sensitive_raw' : 'daily_taste';
}

function hasBody(ev) {
  return ev.payload != null && ev.payload_stripped_t1 !== true && ev.purged !== true;
}

// F3: 통째 파기 경계 사건(같은 에포크 안에서 항상 맨 앞)
const isWipeKind = kind => kind === 'wipe_header' || kind === 'wipe_finalized';

// GF1: 동의 사건이 허용(want=true) · 철회(want=false)하는 대상 목록
function consentTargets(ev, want) {
  if (!isObject(ev) || !isObject(ev.payload)) return [];
  const p = ev.payload;
  const out = [];
  if (ev.kind === 'consent_updated') {
    if (p.sensitive_derived_consent === want) out.push('sensitive_derived');
    if (typeof p.destination_id === 'string' && p.destination_id && p.destination_consented === want) out.push(`dest:${p.destination_id}`);
  } else if (ev.kind === 'destination_consent_updated') {
    const did = p.destination_id ?? p.destination_key;
    if (typeof did === 'string' && did && p.consented === want) out.push(`dest:${did}`);
  }
  return out;
}

// 최장 엄격 증가 부분 수열(LIS)의 위치 집합(O(n log n), 같은 길이면 작은 값 · 같은 값이면 먼저 온 사건을 고른다)
function longestIncreasingPositions(values) {
  const tails = []; // 길이 k+1 수열의 마지막 위치
  const prevOf = new Array(values.length).fill(-1);
  for (let i = 0; i < values.length; i++) {
    let lo = 0;
    let hi = tails.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (values[tails[mid]] < values[i]) lo = mid + 1; else hi = mid;
    }
    // 같은 값이 이미 그 길이의 끝이면 먼저 병합된 사건을 고정으로 남긴다(GA35: 100, 100 충돌은 뒤 사건만 옮김)
    if (lo < tails.length && values[tails[lo]] === values[i]) continue;
    if (lo > 0) prevOf[i] = tails[lo - 1];
    tails[lo] = i;
  }
  const out = new Set();
  for (let k = tails.length ? tails[tails.length - 1] : -1; k >= 0; k = prevOf[k]) out.add(k);
  return out;
}

// GF6 · GA5 · GA35: 병합 정렬 순서에서 보존 색인이 엄격히 증가하지 않으면(두 기기가 다른 사건에 같은 색인을 매김,
//   시각이 이른 역전 사건이 앞에 병합됨 등) 최장 증가 부분 수열(LIS)에 든 사건의 색인은 절대 옮기지 않고,
//   LIS 밖 사건만 이웃한 고정 경계 사이에서 어떤 압축 사건 색인도 넘지 않는 가장 가까운 빈 구간에 엄격 증가로 배치한다.
//   (예: 전환 S=3 · 압축된 성격 피드백 D=4 · 역전 사건 X=5가 S 앞에 병합 → S는 3에 남고 X만 S 아래 빈 구간으로 간다)
function reassignKeptIndices(merged, anchor) {
  const map = anchorKeptMap(anchor);
  if (!map) return false;
  const pos = merged.indexOf(anchor);
  if (pos < 0) return false;
  const seqIds = [];
  for (let j = pos + 1; j < merged.length && !isAnchorEvent(merged[j]); j++) {
    const id = merged[j]?.id;
    if (typeof id === 'string' && hasOwn(map, id) && Number.isFinite(map[id])) seqIds.push(id);
  }
  const values = seqIds.map(id => map[id]);
  const strictlyIncreasing = values.every((v, k) => k === 0 || v > values[k - 1]);
  if (strictlyIncreasing) return false;
  const seqSet = new Set(seqIds);
  // 넘으면 안 되는 고정 색인: 압축 사건 색인 + 이 블록 밖 보존 색인
  const barriers = [];
  const meta = isObject(anchor.payload?.compacted_meta) ? anchor.payload.compacted_meta : {};
  for (const m of Object.values(meta)) if (Number.isFinite(m?.index)) barriers.push(m.index);
  for (const [id, v] of Object.entries(map)) if (!seqSet.has(id) && Number.isFinite(v)) barriers.push(v);
  // B3: 3자 병합에서 재배정 색인이 v_end 이상으로 넘어가 꼬리 사건 색인과 겹치지 않게 v_end도 경계로 둔다
  if (Number.isFinite(anchor.payload?.v_end)) barriers.push(anchor.payload.v_end);
  const lis = longestIncreasingPositions(values);
  const next = { ...map };
  for (let k = 0; k < seqIds.length;) {
    if (lis.has(k)) { k++; continue; }
    let e = k;
    while (e < seqIds.length && !lis.has(e)) e++;
    const n = e - k;
    const leftFixed = k > 0 ? values[k - 1] : null; // k-1은 LIS 원소
    const rightFixed = e < seqIds.length ? values[e] : null;
    let lo;
    let hi;
    if (leftFixed !== null) {
      const above = barriers.filter(b => b > leftFixed);
      lo = leftFixed;
      hi = Math.min(rightFixed ?? Infinity, above.length ? Math.min(...above) : Infinity, leftFixed + 1);
    } else {
      const below = barriers.filter(b => b < rightFixed);
      hi = rightFixed;
      lo = Math.max(below.length ? Math.max(...below) : -Infinity, rightFixed - 1);
    }
    for (let g = 0; g < n; g++) next[seqIds[k + g]] = lo + ((hi - lo) * (g + 1)) / (n + 1);
    k = e;
  }
  const assigned = seqIds.map(id => next[id]);
  const vStart = Number.isFinite(anchor.payload?.v_start) ? anchor.payload.v_start : null;
  const minAssigned = Math.min(...assigned);
  anchor.payload = {
    ...anchor.payload,
    kept_index_by_id: next,
    kept_indices: Object.values(next).filter(Number.isFinite).sort((x, y) => x - y),
    ...(vStart !== null && minAssigned < vStart ? { v_start: Math.min(vStart, minAssigned) } : {}),
  };
  return true;
}

// 현재 에포크(마지막 통째 삭제 헤더 뒤)의 압축 앵커만 모은다
function currentEpochAnchors(events) {
  const list = toArray(events);
  let lastWipe = -1;
  for (let i = 0; i < list.length; i++) if (isWipeHeader(list[i])) lastWipe = i;
  return list.slice(lastWipe + 1).filter(isAnchorEvent);
}

/**
 * GD3 · CD3 · Carbon D1: 두 기기의 압축 앵커를 v_end가 가장 크고 최신인 단일 앵커로 합친다.
 * - compacted_meta는 ID별 중복 제거 합집합
 * - memory_version_bumps는 기준 앵커 값을 유지하고, 다른 앵커에만 있던 bumped 항목만 더한다(2배 폭주 차단)
 * - kept_index_by_id는 기준 앵커 우선 합집합(이미 흡수된 ID는 뺀다)
 */
function mergeAnchorEvents(anchors) {
  if (!anchors.length) return null;
  const sorted = [...anchors].sort((a, b) => (
    anchorVEnd(b) - anchorVEnd(a)
    || String(b.payload.compacted_at || '').localeCompare(String(a.payload.compacted_at || ''))
    || toInt(b.payload.compacted_count) - toInt(a.payload.compacted_count)
    || String(a.id).localeCompare(String(b.id))
  ));
  const [chosen, ...others] = sorted;
  const compactedMeta = { ...(isObject(chosen.payload.compacted_meta) ? chosen.payload.compacted_meta : {}) };
  for (const id of anchorAbsorbedIds(chosen)) if (!hasOwn(compactedMeta, id)) compactedMeta[id] = { kind: null, index: null };
  let extraBumps = 0;
  for (const other of others) {
    const meta = isObject(other.payload.compacted_meta) ? other.payload.compacted_meta : {};
    for (const [id, m] of Object.entries(meta)) {
      if (hasOwn(compactedMeta, id)) continue;
      compactedMeta[id] = m;
      if (m?.bumped === true) extraBumps += 1;
    }
  }
  const chosenMap = anchorKeptMap(chosen);
  let keptById = null;
  if (chosenMap) {
    keptById = {};
    for (const src of [chosen, ...others]) {
      const m = anchorKeptMap(src);
      if (!m) continue;
      for (const [id, idx] of Object.entries(m)) {
        if (!hasOwn(keptById, id) && !hasOwn(compactedMeta, id) && Number.isFinite(idx)) keptById[id] = idx;
      }
    }
  }
  const payload = {
    ...chosen.payload,
    compacted_meta: compactedMeta,
    compacted_ids: Object.keys(compactedMeta),
    compacted_count: Object.keys(compactedMeta).length,
    memory_version_bumps: toInt(chosen.payload.memory_version_bumps) + extraBumps,
    ...(keptById ? { kept_index_by_id: keptById, kept_indices: Object.values(keptById).sort((x, y) => x - y) } : {}),
  };
  return { ...chosen, payload };
}

/**
 * 두 칸 상태 병합(CA2 · CA5 · CA11 · CA18 · GA13 · GA14 · GD1~GD5 · CD1~CD4 · Carbon D1~D3).
 */
export function mergeMotifCompartments({ local, remote, now = new Date().toISOString() } = {}) {
  const L = normalizeSide(local);
  const R = normalizeSide(remote);

  // 1) GD1 · CD4 · Carbon D2: 로컬 에포크가 더 높으면(로컬이 파기 상태든, 오프라인 파기 뒤 새 사건을 써서 active든)
  //    원격의 낮은 에포크로 절대 되돌리거나 낮은 에포크 원격 사건을 합치지 않고 로컬 파기를 밀어 올린다.
  if (L.wipeEpoch > R.wipeEpoch) {
    return { action: 'push_local_wipe', targetWipeEpoch: L.wipeEpoch, wipeId: L.lastWipeId, hasNewEvents: L.status === 'active' };
  }
  // 2) CA2 · GD1 · CD1: 원격 에포크가 더 높거나, 같은 에포크에서 원격 lastWipeId가 로컬과 다르면
  //    (원격이 wiped든 파기 뒤 재활성화된 active든) 원격 파기를 먼저 적용 — 구판 부활 · 409 무한 루프 차단
  if (R.status !== 'empty' && (R.wipeEpoch > L.wipeEpoch || (Boolean(R.lastWipeId) && L.lastWipeId !== R.lastWipeId))) {
    return { action: 'apply_remote_wipe', targetWipeEpoch: R.wipeEpoch, wipeId: R.lastWipeId };
  }
  // 3) 원격이 파기 상태이고 같은 에포크인데 파기 ID가 다르면(원격 ID가 비어 있어도) 원격 파기 적용
  if (R.status === 'wiped' && R.wipeEpoch === L.wipeEpoch && L.lastWipeId !== R.lastWipeId) {
    return { action: 'apply_remote_wipe', targetWipeEpoch: R.wipeEpoch, wipeId: R.lastWipeId };
  }

  // 4) 같은 wipeEpoch · 같은 lastWipeId 병합
  const compartmentId = L.compartmentId || R.compartmentId;
  const tombstones = new Set([...L.tombstones, ...R.tombstones]);
  // A4 · GA2 · GA10 · r4 GA1 · GA6 · GA7 · GA9: 양쪽 이력의 인접 순서 간선으로 DAG를 만들어 위상 정렬로 합친다
  //   (R=[W1, W2] · L=[W2, W3] → [W1, W2, W3], 유일한 싱크 W3가 최신. 동률은 원격 순서 우선, 순환이면 [...R, ...L]).
  const cascadeHistory = mergeCascadeHistory(R, L);
  const cascadeIds = new Set(cascadeHistory.order);
  const newCascadeIds = [...cascadeIds].filter(id => !L.personalCascadeWipeIds.has(id));

  // GD3 · CD3: 양쪽 현재 에포크 압축 앵커를 모아 흡수된 사건 ID 집합을 만든다(상대가 아직 들고 있는 흡수 사건 재유입 차단)
  const currentAnchors = [...currentEpochAnchors(L.events), ...currentEpochAnchors(R.events)];
  const currentAnchorSet = new Set(currentAnchors);
  const absorbedIds = new Set();
  for (const ev of [...L.events, ...R.events]) {
    if (isAnchorEvent(ev)) for (const id of anchorAbsorbedIds(ev)) absorbedIds.add(id);
  }
  // F1 · GF3 · CF1: T1 스트립 사본을 삭제 사건으로 잘못 접은 앵커가 본문 있는 원문 사건을 날리지 않게 되살린다.
  //   대상: 어느 쪽엔가 본문 사본이 있고(sensitive_raw이거나 스트립 사본이 보이는 사건), 삭제 · 톰스톤 · 물리 제거되지 않았고,
  //   어떤 앵커도 '대체(superseded)'로 흡수했다고 적지 않은 사건
  const deletedTargets = new Set();
  const strippedIds = new Set();
  const purgedIds = new Set();
  const supersededAbsorbed = new Set();
  for (const ev of [...L.events, ...R.events]) {
    if (!isObject(ev)) continue;
    if (ev.kind === 'event_deleted' && typeof ev.payload?.target_event_id === 'string') deletedTargets.add(ev.payload.target_event_id);
    if (ev.payload_stripped_t1 === true) strippedIds.add(ev.id);
    if (ev.purged === true) purgedIds.add(ev.id);
    if (isAnchorEvent(ev) && isObject(ev.payload.compacted_meta)) {
      for (const [id, m] of Object.entries(ev.payload.compacted_meta)) if (m?.class === 'superseded') supersededAbsorbed.add(id);
    }
  }
  const rescuedAbsorbed = new Set();
  for (const ev of [...L.events, ...R.events]) {
    if (!isObject(ev) || typeof ev.id !== 'string' || isAnchorEvent(ev) || !absorbedIds.has(ev.id) || !hasBody(ev)) continue;
    if (ev.sensitivity_tag !== 'sensitive_raw' && !strippedIds.has(ev.id)) continue;
    if (tombstones.has(ev.id) || deletedTargets.has(ev.id) || purgedIds.has(ev.id) || supersededAbsorbed.has(ev.id)) continue;
    rescuedAbsorbed.add(ev.id);
  }
  for (const id of rescuedAbsorbed) absorbedIds.delete(id);

  let mergedAnchor = mergeAnchorEvents(currentAnchors);
  if (mergedAnchor && rescuedAbsorbed.size) {
    const compactedMeta = { ...mergedAnchor.payload.compacted_meta };
    for (const id of rescuedAbsorbed) delete compactedMeta[id];
    mergedAnchor = {
      ...mergedAnchor,
      payload: {
        ...mergedAnchor.payload,
        compacted_meta: compactedMeta,
        compacted_ids: Object.keys(compactedMeta),
        compacted_count: Object.keys(compactedMeta).length,
      },
    };
  }
  const absorbedDropped = new Set();

  const remoteIds = new Set(R.events.filter(isObject).map(ev => ev.id));
  const localIds = new Set(L.events.filter(isObject).map(ev => ev.id));
  // GF4: 삭제 · 톰스톤된 사건은 살아 있는 분기 CAS 사건으로 세지 않는다
  // GA33: ledger.mjs와 같이 본문이 null인 사건도 살아 있는 사건이 아니다
  const isLiveEvent = ev => isObject(ev) && ev.purged !== true && ev.payload !== null && !tombstones.has(ev.id);

  // CA18 · GA14: 원격이 이미 더 높은 confirm_seq 또는 같은 confirm_seq의 다른 체크포인트를 확정했으면 원격 분기 승리
  // GD4 · Carbon D3: 원격에 로컬이 모르는 확정 CAS 사건이 있고 로컬에도 원격이 모르는 CAS 사건이 있으면(분기 충돌)
  //                  로컬 confirm_seq 크기와 무관하게 원격 확정 분기가 이긴다.
  const remoteUnknownCas = R.events.some(ev => isLiveEvent(ev) && CAS_CONFLICT_SET.has(ev.kind) && !localIds.has(ev.id) && !absorbedIds.has(ev.id));
  const localUnknownCas = L.events.some(ev => isLiveEvent(ev) && CAS_CONFLICT_SET.has(ev.kind) && !remoteIds.has(ev.id) && !absorbedIds.has(ev.id));
  const casForked = remoteUnknownCas && localUnknownCas;
  // F4: 같은 confirm_seq에서 원격에 로컬이 모르는 새 CAS 사건이 없고 로컬에만 체크포인트 재발급 사건
  //     (wipe_cancelled · event_deleted)이 있으면, 체크포인트가 다른 것은 로컬 재발급 때문이므로 원격 옛 체크포인트가 이기지 않는다.
  const localReissue = L.events.some(ev => isLiveEvent(ev)
    && (ev.kind === 'wipe_cancelled' || ev.kind === 'event_deleted')
    && !remoteIds.has(ev.id) && !absorbedIds.has(ev.id));
  const localReissueWins = !remoteUnknownCas && localReissue;
  const remoteWinsCas = R.status !== 'empty' && (
    casForked ||
    R.confirmSeq > L.confirmSeq ||
    (R.confirmSeq === L.confirmSeq && R.cardCheckpointId && L.cardCheckpointId && R.cardCheckpointId !== L.cardCheckpointId && !localReissueWins)
  );
  const droppedIds = [];

  const entries = new Map();
  const passThroughAnchors = [];
  let order = 0;
  const admit = (ev, from) => {
    if (!isObject(ev) || typeof ev.id !== 'string') return false;
    if (isAnchorEvent(ev)) {
      if (currentAnchorSet.has(ev)) return false; // 단일 병합 앵커로 따로 배치
      if (!passThroughAnchors.some(a => a.id === ev.id)) passThroughAnchors.push(ev);
      return false;
    }
    if (absorbedIds.has(ev.id)) { absorbedDropped.add(ev.id); return false; }
    return true;
  };
  for (const ev of R.events) {
    if (!admit(ev, 'remote')) continue;
    if (!entries.has(ev.id)) entries.set(ev.id, { ev, order: order++, from: 'remote' });
  }
  for (const ev of L.events) {
    if (!admit(ev, 'local')) continue;
    if (remoteWinsCas && !remoteIds.has(ev.id) && CAS_CONFLICT_SET.has(ev.kind)) {
      droppedIds.push(ev.id);
      continue;
    }
    const existing = entries.get(ev.id);
    if (!existing) {
      entries.set(ev.id, { ev, order: order++, from: 'local' });
      continue;
    }
    // CA11: 같은 사건이면 본문 있는 쪽, 둘 다 있으면 로컬을 우선 보존(T1 스트립 사본이 본문을 덮지 못함)
    const remoteEv = existing.ev;
    if (ev.purged === true || remoteEv.purged === true) {
      existing.ev = purgeEvent(ev.purged === true ? ev : remoteEv);
    } else if (
      ev.kind === 'catalyst_draft_edited' && remoteEv.kind === 'catalyst_draft_edited'
      && (ev.payload?.compressed === true) !== (remoteEv.payload?.compressed === true)
    ) {
      // GA16: 한쪽이 이미 압축한 수정 사건이면 압축본을 채택해 오래된 중간 본문이 되살아나지 않게 한다
      if (ev.payload?.compressed === true) {
        existing.ev = ev;
        existing.from = 'local';
      }
    } else if (hasBody(ev) || !hasBody(remoteEv)) {
      existing.ev = ev;
      existing.from = 'local';
    }
  }

  // CA5 · GD2 · CD2 · GF2: 새로 받은 개인 → 회사 연쇄 파기 ID가 있으면 개인 계보 사본을 톰스톤 + 물리 제거한다.
  // - 원격에 없던 로컬 전용 사본은 무조건 제거
  // - 원격 사본도 client_sealed(E2E) 회사 칸이면 서버가 암호문을 못 풀어 옛 사본이 남아 있을 수 있으므로,
  //   파기 이후 생성 표식(source_personal_wipe_epoch ≥ 개인 파기 에포크 · 새/최신 연쇄 파기 ID)이 있는 사본만 보호한다.
  // GB2: 새 연쇄 ID가 없어도(회사 칸 원격 파기를 먼저 적용하며 연쇄 ID를 이미 기록한 기기가 봉인 회사 칸을 다음 회차에 열 때)
  //      연쇄 파기가 한 번이라도 있었으면 항상 사본 표식을 검사한다(이미 톰스톤된 사본은 다시 세지 않는다).
  const cascadePurged = [];
  if (compartmentId === 'company' && cascadeIds.size > 0) {
    const personalWipeEpoch = Math.max(L.personalWipeEpoch, R.personalWipeEpoch);
    // GA3 · GA32 · CA6: [W1, W2]를 한꺼번에 받으면 W1 표식 사본은 W2 파기 전 사본이므로 보호하지 않는다.
    // r4 GA1 · GA6 · GA7 · GA9: 합친 DAG의 유일한 싱크가 두 이력 전체에서 가장 늦은 파기 ID다.
    //   (L=[W1] · L.latest=W1, R=[W1, W2] → W2 / L=[W2, W3] · L.latest=W3, R=[W1, W2] → W3)
    const latestCascadeId = cascadeHistory.latest;
    const hasLatest = typeof latestCascadeId === 'string' && latestCascadeId !== '';
    // GB3: 최신 연쇄 파기 ID가 있으면 보호 표식은 반드시 그 ID여야 한다(삭제 요청 뒤 취소한 미확정 에포크 표식만 단 옛 사본은
    //      에포크 숫자만으로 보호되지 않는다). 최신 ID가 전혀 없을 때만 에포크 이상 표식으로 판정한다.
    const hasPostWipeMarker = ev => {
      const epoch = ev.source_personal_wipe_epoch ?? ev.payload?.source_personal_wipe_epoch;
      const wid = ev.source_personal_wipe_id ?? ev.payload?.source_personal_wipe_id;
      if (hasLatest) {
        if (typeof wid !== 'string' || wid !== latestCascadeId) return false;
        if (personalWipeEpoch > 0 && Number.isSafeInteger(epoch) && epoch < personalWipeEpoch) return false;
        return true;
      }
      return personalWipeEpoch > 0 && Number.isSafeInteger(epoch) && epoch >= personalWipeEpoch;
    };
    for (const entry of entries.values()) {
      const src = entry.ev.source_personal_event_id || entry.ev.payload?.source_personal_event_id;
      if (!src) continue;
      if (tombstones.has(entry.ev.id) || (entry.ev.purged === true && entry.ev.payload === null)) continue;
      // GB4 · B2: 로컬이 최신 파기 적용 뒤 새로 만든 정상 사본도 원격 사본과 똑같이 최신 표식으로 보호한다.
      if (hasPostWipeMarker(entry.ev)) continue;
      tombstones.add(entry.ev.id);
      cascadePurged.push(entry.ev.id);
    }
  }

  // r6 GA2: 톰스톤 적용 전 원본 사건 스냅숏을 보관해(삭제된 별개 대상 사건과 자체 분리 사건을 구분)
  const prePurgeEvents = new Map();
  for (const [id, entry] of entries) prePurgeEvents.set(id, entry.ev);
  // 톰스톤 합집합 적용: 삭제가 항상 이긴다
  for (const entry of entries.values()) {
    if (tombstones.has(entry.ev.id) && !(entry.ev.purged === true && entry.ev.payload === null)) {
      entry.ev = purgeEvent(entry.ev);
    }
  }

  // 원격 검역소 제안 병합(중복 ID 없이 quarantine_proposed 사건으로만, 자동 승격 금지)
  const existingProposalIds = new Set();
  for (const entry of entries.values()) {
    if (entry.ev.kind === 'quarantine_proposed' && entry.ev.payload?.proposal_id) existingProposalIds.add(entry.ev.payload.proposal_id);
  }
  const quarantineAdded = [];
  const subjectId = L.meta.subject_id || L.events.find(isObject)?.subject_id || R.events.find(isObject)?.subject_id || 'local-subject';
  for (const q of R.remoteQuarantine) {
    if (!isObject(q) || typeof q.id !== 'string' || !q.id) continue;
    if (typeof q.slot_key !== 'string' || typeof q.claim !== 'string') continue;
    const eventId = `rq-${q.id}`;
    if (existingProposalIds.has(q.id) || entries.has(eventId) || tombstones.has(eventId)) continue;
    existingProposalIds.add(q.id);
    const evidence = typeof q.evidence === 'string' ? q.evidence : '';
    entries.set(eventId, {
      order: order++,
      from: 'remote_quarantine',
      ev: {
        id: eventId,
        ts: q.created_at || now,
        kind: 'quarantine_proposed',
        subject_id: subjectId,
        compartment_id: compartmentId,
        // GD5: 질환 · 진단 · 수술 · 재무 원사실이면 sensitive_raw → T1 prepareSyncPayload에서 본문 자동 스트립
        sensitivity_tag: classifyProposalSensitivity(q.claim, evidence),
        memory_version: 1,
        wipe_epoch: Math.max(L.wipeEpoch, R.wipeEpoch), // CA5
        payload: {
          proposal_id: q.id,
          slot_key: q.slot_key,
          claim: q.claim,
          evidence,
          host_id: q.destinationKey || q.host_id || 'remote_mcp',
        },
      },
    });
    quarantineAdded.push(q.id);
  }

  // GF1 · GA4 · GA31 · CA11: 원격 허용 사건의 대상별 최대 시각. 원격에 없는 로컬 전용 철회가 그 시각 이하이면(시계 역전)
  //   그 철회와 뒤따르는 같은 대상의 로컬 전용 동의 사건(재허용 포함)의 ts 자체를 원격 허용 뒤로 영속 보정한다.
  //   정렬만 바꾸면 원장을 올린 뒤 다음 병합에서 철회가 다시 허용 앞으로 돌아가므로(GA31), 시각을 저장해 영구히 뒤를 지킨다.
  const tsOf = ev => Date.parse(ev?.ts || '') || 0;
  const remoteGrantMax = new Map();
  const remoteRevokeMax = new Map();
  for (const ev of R.events) {
    if (!isLiveEvent(ev)) continue;
    for (const t of consentTargets(ev, true)) remoteGrantMax.set(t, Math.max(remoteGrantMax.get(t) ?? -Infinity, tsOf(ev)));
    for (const t of consentTargets(ev, false)) remoteRevokeMax.set(t, Math.max(remoteRevokeMax.get(t) ?? -Infinity, tsOf(ev)));
  }
  // A3 · GA1 · GA9: 대상별 새 시각을 원래 사건 스냅숏 기준으로 먼저 모두 계산한 뒤 한꺼번에 적용한다.
  //   - 최소 단조 배치: cursor = 원격 허용 최대 시각에서 시작해, 원래 시각이 cursor 이하인 사건만 cursor + 1ms로 올린다.
  //     이미 cursor보다 늦은 사건(나중 재허용 등)은 원래 시각 그대로 둔다(고정 shiftMs 미래 점프 없음, 과거로 당기지 않음).
  //   - 원격 허용 뒤 더 늦은 원격 철회(upperBound)가 있으면 허용 사건은 절대 upperBound 이상으로 밀지 않는다.
  const consentPlacements = new Map(); // 사건 ID → Map(대상 → 새 시각)
  for (const [target, grantMax] of remoteGrantMax) {
    const localOnly = [...entries.values()]
      .filter(e => e.from === 'local' && !remoteIds.has(e.ev.id) && isLiveEvent(e.ev)
        && (consentTargets(e.ev, true).includes(target) || consentTargets(e.ev, false).includes(target)))
      .sort((a, b) => tsOf(a.ev) - tsOf(b.ev) || a.order - b.order);
    const first = localOnly.findIndex(e => consentTargets(e.ev, false).includes(target) && tsOf(e.ev) <= grantMax);
    if (first < 0) continue;
    const revokeMax = remoteRevokeMax.get(target);
    const upperBound = Number.isFinite(revokeMax) && revokeMax > grantMax ? revokeMax : null;
    // r4 A1 · GA2: upperBound가 있으면 원격 철회 이전/동시 구간(origTs ≤ upperBound)과 이후 구간(origTs > upperBound)을
    //   엄격히 나눈다. 앞 구간은 절대 upperBound - 1을 넘지 않고, 뒤 구간(원격 철회보다 늦은 재허용 등)은 절대 과거로 당기지 않는다.
    let cursor = grantMax; // upperBound === null 전용
    let preCursor = grantMax;
    let postCursor = upperBound;
    for (const e of localOnly.slice(first)) {
      const origTs = tsOf(e.ev);
      const isGrant = consentTargets(e.ev, true).includes(target);
      let newTs = origTs;
      if (upperBound === null) {
        if (origTs > cursor) {
          cursor = origTs;
        } else {
          newTs = cursor + 1;
          cursor = newTs;
        }
      } else if (origTs > upperBound) {
        // 원격 철회 이후 구간: 원래 시각을 지키고, 같은 밀리초 겹침만 1ms 앞으로 배치한다.
        if (origTs > postCursor) {
          postCursor = origTs;
        } else {
          newTs = postCursor + 1;
          postCursor = newTs;
        }
      } else if (origTs === upperBound && isGrant) {
        // 원격 철회와 같은 시각의 허용은 철회 앞에 둬 원격 철회가 이기게 한다.
        newTs = upperBound - 1;
      } else if (origTs > preCursor && origTs < upperBound) {
        preCursor = origTs;
      } else if (origTs <= preCursor) {
        if (preCursor + 1 < upperBound) {
          newTs = preCursor + 1;
          preCursor = newTs;
        } else if (isGrant) {
          // 빈 슬롯이 없으면 허용은 upperBound 앞에 둬 최신 원격 철회가 끝까지 이기게 한다.
          newTs = Math.min(origTs, upperBound - 1);
        } else {
          // 철회는 원격 허용 뒤로 두되 upperBound 앞을 넘지 않는다(빈 슬롯이 전혀 없으면 원격 철회가 이미 철회하므로 그대로).
          newTs = grantMax + 1 >= upperBound ? origTs : Math.min(Math.max(origTs, grantMax + 1), upperBound - 1);
        }
      }
      // (origTs === upperBound인 로컬 철회는 원격 철회와 같은 뜻이므로 그대로 둔다)
      if (newTs !== origTs) {
        if (!consentPlacements.has(e.ev.id)) consentPlacements.set(e.ev.id, new Map());
        consentPlacements.get(e.ev.id).set(target, newTs);
      }
    }
  }
  // 대상이 여럿인 consent_updated는 시각이 바뀐 대상만 결정론적 ID(원래ID::consent:대상) 단일 대상 사건으로 떼어 내고,
  // 나머지 대상(및 age_status 등)은 원래 시각을 그대로 지킨다. 남는 필드가 없으면 마지막 대상은 원래 사건의 ts만 고친다.
  const CONSENT_FIELD_KEYS = new Set(['sensitive_derived_consent', 'destination_id', 'destination_consented']);
  const fieldsOf = (payload, target) => (target === 'sensitive_derived'
    ? { sensitive_derived_consent: payload.sensitive_derived_consent }
    : { destination_id: payload.destination_id, destination_consented: payload.destination_consented });
  for (const [eventId, moves] of consentPlacements) {
    const entry = entries.get(eventId);
    if (!entry) continue;
    const ev = entry.ev;
    const allTargets = [...new Set([...consentTargets(ev, true), ...consentTargets(ev, false)])];
    if (ev.kind !== 'consent_updated' || allTargets.length + Object.keys(ev.payload).filter(k => !CONSENT_FIELD_KEYS.has(k)).length <= 1) {
      const newTs = [...moves.values()][0];
      entry.ev = { ...ev, ts: new Date(newTs).toISOString() };
      continue;
    }
    const staying = allTargets.filter(t => !moves.has(t));
    const hasRest = Object.keys(ev.payload).some(k => !CONSENT_FIELD_KEYS.has(k));
    const movedTargets = allTargets.filter(t => moves.has(t));
    // r6 GA2 · GA6: 같은 원본(ev.id) · 대상(t)의 분리 사건 톰스톤은 존중하되(기본 ID와 #1, #2 … 모두),
    // 별개 원격 사건(다른 대상이나 split_origin 불일치)이 우연히 같은 ID를 썼다가 삭제된 경우는 건너뛰어
    // 유효한 동의 변경이 사라지지 않게 한다.
    const isForeignSlot = (id, originTag, target) => {
      if (!entries.has(id)) return false;
      const cur = entries.get(id).ev;
      if (cur.split_origin === originTag) return false;
      if (typeof cur.split_origin === 'string' && cur.split_origin !== originTag) return true;
      if (cur.kind !== 'consent_updated') return true;
      if (!tombstones.has(id)) return true; // 살아 있는 별도 사건(r4 GA3)
      const before = prePurgeEvents.get(id);
      if (before && before.purged !== true && isObject(before.payload)) {
        const beforeTargets = [...new Set([...consentTargets(before, true), ...consentTargets(before, false)])];
        return beforeTargets.length !== 1 || beforeTargets[0] !== target;
      }
      // 이미 purged 상태로 들어온 사건 중 split_origin이 없으면 분리기가 만든 사건이 아니다(별개 원격 사건)
      return true;
    };
    const isOwnSplitTombstoned = target => {
      const baseSplitId = `${ev.id}::consent:${target}`;
      const originTag = `${ev.id}::${target}`;
      for (const tid of tombstones) {
        if (tid !== baseSplitId && !(tid.startsWith(`${baseSplitId}#`) && /^#\d+$/.test(tid.slice(baseSplitId.length)))) continue;
        if (!isForeignSlot(tid, originTag, target)) return true;
      }
      return false;
    };
    const liveMoved = movedTargets.filter(t => !isOwnSplitTombstoned(t));
    // 남는 것이 없으면 마지막 살아 있는 이동 대상은 원래 사건에 남겨 ts만 고친다(ID 계약 유지)
    const keepInOriginal = staying.length === 0 && !hasRest && liveMoved.length > 0 ? liveMoved.at(-1) : null;
    const payload = { ...ev.payload };
    for (const t of movedTargets) {
      if (t === keepInOriginal) continue;
      const baseSplitId = `${ev.id}::consent:${t}`;
      const originTag = `${ev.id}::${t}`;
      if (!isOwnSplitTombstoned(t)) {
        let splitId = baseSplitId;
        for (let n = 1; entries.has(splitId) || tombstones.has(splitId); n++) splitId = `${baseSplitId}#${n}`;
        entries.set(splitId, {
          ev: { ...ev, id: splitId, split_origin: originTag, ts: new Date(moves.get(t)).toISOString(), payload: fieldsOf(ev.payload, t) },
          order: entry.order,
          from: 'local',
        });
      }
      if (t === 'sensitive_derived') delete payload.sensitive_derived_consent;
      else { delete payload.destination_id; delete payload.destination_consented; }
    }
    entry.ev = { ...ev, payload, ...(keepInOriginal ? { ts: new Date(moves.get(keepInOriginal)).toISOString() } : {}) };
  }
  // GB1: 정렬 에포크의 상한은 실제 wipe_header(wipe_finalized) 사건이 확정한 에포크다. 삭제 요청 뒤 취소해 확정되지 않은
  //      에포크 번호(예: wipe_epoch 1)가 붙은 허용 사건이 확정 에포크 0의 더 최신 철회 뒤로 정렬되어 동의가 되살아나지 않게
  //      비파기 사건의 에포크는 확정 에포크로 정규화한다.
  let committedEpoch = 0;
  for (const e of entries.values()) if (isWipeKind(e.ev.kind)) committedEpoch = Math.max(committedEpoch, toInt(e.ev.wipe_epoch));
  // CA5: 파기된 칸에서 wipe_epoch가 없는 비파기 사건은 현재(확정) 에포크로 보고 정렬한다(wipe_header 앞으로 밀려 접히지 않게)
  const sortEpochOf = ev => {
    if (isWipeKind(ev.kind)) return toInt(ev.wipe_epoch);
    if (ev.wipe_epoch === undefined || ev.wipe_epoch === null) return isAnchorEvent(ev) ? 0 : committedEpoch;
    return Math.min(toInt(ev.wipe_epoch), committedEpoch);
  };
  // F3: 정렬 키 (wipe_epoch, 파기 경계 먼저, 시각, 도착 순서) — 시계가 느린 기기가 파기 뒤 쓴 사건이 wipe_header 앞으로 밀리지 않는다.
  const ordinary = [
    ...[...entries.values()].map(e => ({ ev: e.ev, order: e.order })),
    ...passThroughAnchors.map(ev => ({ ev, order: order++ })),
  ]
    .map(e => ({ ...e, epoch: sortEpochOf(e.ev), wipeRank: isWipeKind(e.ev.kind) ? 0 : 1, sortTs: tsOf(e.ev) }))
    .sort((a, b) => a.epoch - b.epoch || a.wipeRank - b.wipeRank || a.sortTs - b.sortTs || a.order - b.order)
    .map(e => e.ev);
  // 병합 앵커는 일반 사건 맨 앞(마지막 통째 삭제 헤더 바로 뒤)에 둔다(위치 계약)
  let merged = ordinary;
  if (mergedAnchor) {
    let lastWipe = -1;
    for (let i = 0; i < ordinary.length; i++) if (isWipeHeader(ordinary[i])) lastWipe = i;
    merged = [...ordinary.slice(0, lastWipe + 1), mergedAnchor, ...ordinary.slice(lastWipe + 1)];
    // GF6: 두 기기가 다른 사건에 같은 가상 색인을 매겼으면 병합 순서대로 엄격히 증가하는 고유 색인으로 재배정
    reassignKeptIndices(merged, mergedAnchor);
  }

  const ageStatus = mergeAgeStatus(L.ageStatus, R.ageStatus);
  const isMinor = ageStatus === 'minor_under_14' || ageStatus === 'minor_14_18';
  const minorRelocked = L.minorRelocked || R.minorRelocked; // F2: 단조 보호
  const consentLocked = isMinor || minorRelocked;
  const frozen = L.frozen || R.frozen;
  const quarantined = L.quarantined || R.quarantined;
  const confirmSeq = remoteWinsCas ? R.confirmSeq : Math.max(L.confirmSeq, R.confirmSeq);
  const cardCheckpointId = remoteWinsCas
    ? R.cardCheckpointId
    : (L.confirmSeq >= R.confirmSeq ? (L.cardCheckpointId ?? R.cardCheckpointId) : R.cardCheckpointId);

  // B4: 동의 상태는 구판 L.meta가 아니라 병합된 원장의 접기 결과(최신 consent_updated)를 따른다
  const consentMeta = {};
  if (!consentLocked && compartmentId !== 'company' && merged.some(ev => isObject(ev) && (ev.kind === 'consent_updated' || ev.kind === 'destination_consent_updated'))) {
    try {
      const folded = foldLedger(merged, { ...foldOptionsFrom(merged, { ...R.meta, ...L.meta, compartment_id: compartmentId }), now });
      consentMeta.sensitive_derived_consent = folded.sensitive_derived_consent === true;
      consentMeta.destination_sensitive_consents = isObject(folded.destination_sensitive_consents) ? folded.destination_sensitive_consents : {};
    } catch {
      // 접기 실패 시 기존 메타를 유지한다
    }
  }
  const meta = {
    ...R.meta,
    ...L.meta,
    ...consentMeta,
    wipe_epoch: Math.max(L.wipeEpoch, R.wipeEpoch),
    // A2: last_wipe_id는 더 높은 wipe_epoch 쪽 ID를 따른다
    last_wipe_id: L.wipeEpoch > R.wipeEpoch ? (L.lastWipeId ?? R.lastWipeId ?? null) : (R.lastWipeId ?? L.lastWipeId ?? null),
    compartment_id: compartmentId,
    tombstones: [...tombstones],
    personal_cascade_wipe_ids: [...cascadeHistory.order],
    ...(cascadeHistory.latest ? { latest_personal_cascade_wipe_id: cascadeHistory.latest } : {}),
    ...(Math.max(L.personalWipeEpoch, R.personalWipeEpoch) > 0 ? { personal_wipe_epoch: Math.max(L.personalWipeEpoch, R.personalWipeEpoch) } : {}),
    age_status: ageStatus,
    storage_frozen_under_14: frozen,
    access_quarantined: quarantined,
    confirm_seq: confirmSeq,
    card_checkpoint_id: cardCheckpointId,
    ...(minorRelocked ? { minor_relocked: true } : {}),
    ...(consentLocked ? { sensitive_derived_consent: false, destination_sensitive_consents: {} } : {}),
  };

  return {
    action: 'merged',
    compartmentId,
    wipeEpoch: Math.max(L.wipeEpoch, R.wipeEpoch),
    lastWipeId: L.wipeEpoch > R.wipeEpoch ? (L.lastWipeId ?? R.lastWipeId ?? null) : (R.lastWipeId ?? L.lastWipeId ?? null),
    events: merged,
    meta,
    tombstones: [...tombstones],
    personalCascadeWipeIds: [...cascadeHistory.order],
    new_personal_cascade_wipe_ids: newCascadeIds,
    cascade_purged_event_ids: cascadePurged,
    age_status: ageStatus,
    minor_relocked: minorRelocked,
    storage_frozen_under_14: frozen,
    access_quarantined: quarantined,
    confirmSeq,
    cardCheckpointId,
    cas_winner: remoteWinsCas ? 'remote' : 'local',
    conflicted_cas_dropped: droppedIds.length > 0,
    dropped_event_ids: droppedIds,
    quarantine_added_ids: quarantineAdded,
    cas_forked: casForked,
    absorbed_dropped_ids: [...absorbedDropped],
    compacted_anchor_id: mergedAnchor ? mergedAnchor.id : null,
    merged_at: now,
  };
}
