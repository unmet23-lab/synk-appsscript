// SYNK 모티프 사건 원장(Trail) 및 결정론적 접기(foldLedger):
// - 불변 메타 표식과 물리 삭제 가능한 payload 분리
// - 2층 구조(1층 Universal Core + 2층 도메인 공존 Overlay 최대 6슬롯)
// - 개별 삭제(memory_version +1, confirm_seq 유지, 관련 체크포인트만 무효화, 개인->회사 계보 연쇄 삭제)
// - 유예 기반 통째 삭제(wipe_requested -> wipe_cancelled | wipe_finalized, wipe_epoch +1)
// - 사후 미성년 재잠금(minor_relocked) 및 만 14세 미만 확인->격리/저장 중단(under_14_*)
// - 3단계 5단계 선제적 촉매 6사건(제안 · 수락 · 초안 생성 · 수정 · 실제 사용 · 넘기기) 4단계 퍼널과 L4 강점 접기,
//   개별 삭제 시 파생 촉매 사건 전이 폐포 무효화(GA4 · CA6), 통째 삭제 시 촉매 상태 100% 초기화

import {
  CATEGORY_CATALOG,
  COMPANY_SYNC_WHITELIST,
  GUIDE_DOMAINS,
  GUIDE_DOMAIN_LABELS,
  MAX_OVERLAY_SLOTS_PER_DOMAIN,
  allowedCategoriesForCompartment,
  humanSlotLabel,
  koreanRoParticle,
} from './constants.mjs';
import { FAMILY_PRIVATE_SENSITIVE_RE, HEALTH_SENSITIVE_RAW_RE, SECRET_OR_PII_RE, runDeterministicGate } from './gate.mjs';
import {
  CATALYST_L4_EDIT_RATIO_MAX,
  CATALYST_WEEKLY_CAP,
  CATALYST_WINDOW_MS,
  computeDraftEditMetrics,
} from './catalyst.mjs';
import {
  applyDirectionalFeedback,
  applySlowLearningSignal,
  cancelCategorySwitch,
  confirmWeeklyCard,
  createInitialPersonaState,
  evaluateSycophancyGuard,
  invalidatePersonaForDeletedEvent,
  rollbackWeeklyCard,
  setAxisHardLock,
  checkpointEventHash,
  computeEffectivePersona,
  matchesCardCheckpoint,
  setHonorific,
  switchCategory,
} from './persona.mjs';

// srv8 C3: 보호·구조 사건(연령 보호 · 동의 · 파기 경계 · 압축 앵커 · 삭제 사건 자신)은 event_deleted로 지우거나 본문을 비우지 못한다(삭제로 아동 보호 · 파기 경계가 풀리는 우회 차단)
// sync8-r2: adult_verified는 보호를 푸는 사건이므로 삭제(본인인증 취소)를 허용한다. 막으면 취소한 성인 인증이 되살아나 재잠금을 풀어 버린다
export const PROTECTED_NON_DELETABLE_KINDS = new Set([
  'under_14_pending',
  'under_14_dismissed',
  'under_14_confirmed',
  'minor_relocked',
  'consent_updated',
  'wipe_requested',
  'wipe_cancelled',
  'wipe_header',
  'wipe_completed',
  'wipe_finalized',
  'compacted_checkpoint',
  'event_deleted',
]);
const CATALYST_REF_KINDS = new Set([
  'catalyst_proposed',
  'catalyst_accepted',
  'catalyst_draft_generated',
  'catalyst_draft_edited',
  'catalyst_used',
  'catalyst_dismissed',
]);
const REF_ID_RE = /^[A-Za-z0-9._:-]{1,120}$/;
const safeRefId = v => (typeof v === 'string' && REF_ID_RE.test(v) ? v : null);
// srv8 GC9: (proposal_id, branch_id) 쌍을 구분자 충돌 없이 하나의 열쇠로 묶는다('a::b'와 'a:' + ':b' 같은 쌍이 겹치지 않는다)
const branchKeyOf = (proposalId, branchId) => (proposalId && branchId ? JSON.stringify([String(proposalId), String(branchId)]) : null);
// srv8 GC9: 압축 메타에 구형 'proposal::branch' 단일 문자열만 남은 경우의 갈래 열쇠
// srv8-r2 Q33: 'a::b::c'처럼 나눌 자리가 둘 이상이면 임의로 나누지 않고, 원장에 실제로 있는 쌍(knownPairs: 'proposal::branch' → 열쇠 집합)과 하나로 맞을 때만 잇는다
const legacyBranchKeyOf = (raw, knownPairs, proposalId = null) => {
  if (typeof raw !== 'string') return null;
  const at = raw.indexOf('::');
  if (at <= 0 || at + 2 >= raw.length) return null;
  if (proposalId && raw.startsWith(`${proposalId}::`) && raw.length > proposalId.length + 2) return branchKeyOf(proposalId, raw.slice(proposalId.length + 2));
  const matched = knownPairs.get(raw);
  return matched && matched.size === 1 ? [...matched][0] : `legacy:${raw}`;
};
// srv8 GC2: 사건 세대(wipe_epoch). 누락(undefined · null · '')된 구판 사건은 createEvent 기본값과 같은 세대 0, 유한하지 않은 비정상 값은 NaN(격리 대상)
const eventEpochOf = ev => {
  const raw = ev?.wipe_epoch;
  if (raw === undefined || raw === null || raw === '') return 0;
  const n = Number(raw);
  return Number.isFinite(n) ? n : NaN;
};
// srv8 GC3: compartment_id가 생략된 구판 사건은 createEvent 기본값인 개인 칸으로 정규화한다
const eventCompartmentOf = ev => {
  const raw = ev?.compartment_id;
  return raw === undefined || raw === null || raw === '' ? 'personal' : raw;
};
// srv8 GC13: wipe_id는 대소문자를 구분하지 않고 비교한다
const normWipeId = v => (typeof v === 'string' && v ? v.toLowerCase() : null);

export function createEvent({
  id,
  ts,
  kind,
  subject_id,
  compartment_id = 'personal',
  sensitivity_tag = 'daily_taste',
  memory_version = 1,
  wipe_epoch = 0,
  source_personal_event_id = null,
  ref_proposal_id = null,
  ref_draft_id = null,
  ref_branch_id = null,
  ref_switch_mode = null,
  ref_confirm_seq = null,
  ref_card_checkpoint_id = null,
  ref_wipe_epoch = null,
  ref_switch_id = null,
  ref_issuer_event_id = null,
  payload = {},
}) {
  if (!id || typeof id !== 'string') throw new TypeError('Event id is required');
  if (!kind || typeof kind !== 'string') throw new TypeError('Event kind is required');
  // A7 · GA2 · GB10 · GB11 · GB12 · srv7 Carbon C3: payload가 물리 제거된 뒤에도 연쇄 파기 · 검역소 거절 · 옵션 B · 주간/전환취소 CAS 판별이 유지되게 불변 참조 메타를 싣는다(사용자 글 0바이트)
  const isCatalyst = CATALYST_REF_KINDS.has(kind);
  const isCasStubKind = kind === 'weekly_confirmed' || kind === 'weekly_rolled_back' || kind === 'category_switch_cancelled';
  // srv8 GC15: quarantine_proposed도 제안 ID를 불변 메타로 실어 원문 파기 뒤에도 거절 처리된 제안 자리를 지킨다
  const refProposal = (isCatalyst || kind === 'quarantine_approved' || kind === 'quarantine_proposed') ? (safeRefId(ref_proposal_id) || safeRefId(payload?.proposal_id)) : null;
  const refDraft = isCatalyst ? safeRefId(ref_draft_id) || safeRefId(payload?.draft_id) : null;
  // srv8 GC8: 초안 생성 시 확정한 유효 갈래(branch_id가 없으면 호출자가 제안의 수락 갈래로 채운 ref_branch_id)를 불변 메타로 남긴다
  const refBranch = kind === 'catalyst_draft_generated' ? (safeRefId(ref_branch_id) || safeRefId(payload?.branch_id)) : null;
  const refSwitchMode = kind === 'category_switched' ? ((ref_switch_mode || payload?.mode) === 'B' ? 'B' : 'A') : null;
  const rawRefSeq = isCasStubKind ? (Number.isSafeInteger(ref_confirm_seq) ? ref_confirm_seq : (Number.isSafeInteger(payload?.confirm_seq) ? payload.confirm_seq : null)) : null;
  const rawRefCkpt = (kind === 'weekly_confirmed' || kind === 'weekly_rolled_back') ? (safeRefId(ref_card_checkpoint_id) || safeRefId(payload?.card_checkpoint_id)) : null;
  const rawRefEpoch = isCasStubKind ? (Number.isSafeInteger(ref_wipe_epoch) ? ref_wipe_epoch : (Number.isSafeInteger(payload?.wipe_epoch) ? payload.wipe_epoch : null)) : null;
  const rawRefSwitchId = kind === 'category_switch_cancelled' ? (safeRefId(ref_switch_id) || safeRefId(payload?.switch_id)) : null;
  // srv8 GC14: 주간 확정 · 되돌리기가 대조한 체크포인트를 발급한 사건 ID(foldLedger의 card_checkpoint_issuer_event_id)를 불변 메타로 싣는다
  const rawRefIssuer = (kind === 'weekly_confirmed' || kind === 'weekly_rolled_back')
    ? (safeRefId(ref_issuer_event_id) || safeRefId(payload?.card_checkpoint_issuer_event_id))
    : null;
  return {
    id,
    ts: ts || new Date().toISOString(),
    kind,
    subject_id: String(subject_id || 'local-subject'),
    compartment_id: compartment_id === 'company' ? 'company' : 'personal',
    sensitivity_tag,
    memory_version: Number(memory_version) || 1,
    wipe_epoch: Number(wipe_epoch) || 0,
    ...(source_personal_event_id ? { source_personal_event_id } : {}),
    ...(refProposal ? { ref_proposal_id: refProposal } : {}),
    ...(refDraft ? { ref_draft_id: refDraft } : {}),
    ...(refBranch ? { ref_branch_id: refBranch } : {}),
    ...(refSwitchMode ? { ref_switch_mode: refSwitchMode } : {}),
    ...(rawRefSeq !== null ? { ref_confirm_seq: rawRefSeq } : {}),
    ...(rawRefCkpt ? { ref_card_checkpoint_id: rawRefCkpt } : {}),
    ...(rawRefEpoch !== null ? { ref_wipe_epoch: rawRefEpoch } : {}),
    ...(rawRefSwitchId ? { ref_switch_id: rawRefSwitchId } : {}),
    ...(rawRefIssuer ? { ref_issuer_event_id: rawRefIssuer } : {}),
    payload: payload && typeof payload === 'object' ? payload : {},
  };
}

/**
 * 디스크 쓰기 직전 삭제된 사건들의 payload를 물리 제거한다(불변 메타 + purged 표식만 보존).
 * GB1: wipe_header는 원래 purged: true이며 storage_frozen_under_14 표식을 본문에 싣므로 절대 비우지 않는다.
 */
export function stripDeletedPayloads(events, deletedIds) {
  const set = deletedIds instanceof Set ? deletedIds : new Set(deletedIds || []);
  return (events || []).map(ev => {
    if (!ev || typeof ev !== 'object') return ev;
    // srv8 C3: wipe_header뿐 아니라 모든 보호·구조 사건의 본문 제거를 거부한다
    if (PROTECTED_NON_DELETABLE_KINDS.has(ev.kind)) return ev;
    if (set.has(ev.id) || ev.purged === true) {
      // GB5 · srv7 Carbon C3: 구판 사건(ref_* 미기재)도 payload 물리 제거 직전 불변 참조 메타(proposal_id · draft_id · branch_id · switch_mode · CAS 메타)를 보존한다
      const p = ev.payload && typeof ev.payload === 'object' ? ev.payload : {};
      const isCasStubKind = ev.kind === 'weekly_confirmed' || ev.kind === 'weekly_rolled_back' || ev.kind === 'category_switch_cancelled';
      const refProposal = (CATALYST_REF_KINDS.has(ev.kind) || ev.kind === 'quarantine_approved' || ev.kind === 'quarantine_proposed')
        ? (ev.ref_proposal_id || safeRefId(p.proposal_id))
        : null;
      const refDraft = CATALYST_REF_KINDS.has(ev.kind) ? (ev.ref_draft_id || safeRefId(p.draft_id)) : null;
      const refBranch = ev.kind === 'catalyst_draft_generated' ? (ev.ref_branch_id || safeRefId(p.branch_id)) : null;
      const refSwitchMode = ev.kind === 'category_switched' ? (ev.ref_switch_mode || (p.mode === 'B' ? 'B' : (p.mode ? 'A' : null))) : null;
      const refSeq = isCasStubKind ? (Number.isSafeInteger(ev.ref_confirm_seq) ? ev.ref_confirm_seq : (Number.isSafeInteger(p.confirm_seq) ? p.confirm_seq : null)) : null;
      const refCkpt = (ev.kind === 'weekly_confirmed' || ev.kind === 'weekly_rolled_back') ? (ev.ref_card_checkpoint_id || safeRefId(p.card_checkpoint_id)) : null;
      const refEpoch = isCasStubKind ? (Number.isSafeInteger(ev.ref_wipe_epoch) ? ev.ref_wipe_epoch : (Number.isSafeInteger(p.wipe_epoch) ? p.wipe_epoch : null)) : null;
      const refSwitchId = ev.kind === 'category_switch_cancelled' ? (ev.ref_switch_id || safeRefId(p.switch_id)) : null;
      const refIssuer = (ev.kind === 'weekly_confirmed' || ev.kind === 'weekly_rolled_back') ? (ev.ref_issuer_event_id || safeRefId(p.card_checkpoint_issuer_event_id)) : null;
      const { payload: _drop, ...meta } = ev;
      return {
        ...meta,
        purged: true,
        payload: null,
        ...(refProposal ? { ref_proposal_id: refProposal } : {}),
        ...(refDraft ? { ref_draft_id: refDraft } : {}),
        ...(refBranch ? { ref_branch_id: refBranch } : {}),
        ...(refSwitchMode ? { ref_switch_mode: refSwitchMode } : {}),
        // srv8-r2 Q17: 잘못된 방식으로 거절됐던 전환은 본문을 비운 뒤에도 효력이 없음을 남긴다
        ...(ev.kind === 'category_switched' && p.mode !== undefined && p.mode !== 'A' && p.mode !== 'B' ? { ref_cas_valid: false } : {}),
        ...(refSeq !== null ? { ref_confirm_seq: refSeq } : {}),
        ...(refCkpt ? { ref_card_checkpoint_id: refCkpt } : {}),
        ...(refEpoch !== null ? { ref_wipe_epoch: refEpoch } : {}),
        ...(refSwitchId ? { ref_switch_id: refSwitchId } : {}),
        ...(refIssuer ? { ref_issuer_event_id: refIssuer } : {}),
      };
    }
    return ev;
  });
}

/**
 * 통째 삭제 확정(finalizeWipe) 시 원장 본문 전체를 파기하고 무덤 헤더 1줄만 남긴다.
 */
export function purgeForWipe({ subjectId, compartmentId, wipeEpoch, wipedAt, storageFrozenUnder14 = false, minorRelocked = false, ageStatus = null, pendingUnder14Confirm = false }) {
  return [
    {
      id: `wipe-header-${wipeEpoch}`,
      ts: wipedAt || new Date().toISOString(),
      kind: 'wipe_header',
      subject_id: subjectId,
      compartment_id: compartmentId,
      sensitivity_tag: null,
      memory_version: 0,
      wipe_epoch: wipeEpoch,
      purged: true,
      payload: {
        storage_frozen_under_14: !!storageFrozenUnder14,
        ...(minorRelocked ? { minor_relocked: true } : {}),
        // srv9 GC1: 만 14세 미만 확인 대기도 헤더에 남겨 다시 접을 때 잇는다
        ...(pendingUnder14Confirm ? { pending_under_14_confirm: true } : {}),
        // srv8-r2 Q30: 확인된 미성년 연령대는 헤더 한 줄만 남아도 이어지게 함께 적는다(성인 · 미확인은 적지 않는다)
        ...(ageStatus === 'minor_14_18' || ageStatus === 'minor_under_14' ? { age_status: ageStatus } : {}),
      },
    },
  ];
}

export const CATALYST_EVENT_KINDS = Object.freeze([
  'catalyst_proposed',
  'catalyst_accepted',
  'catalyst_draft_generated',
  'catalyst_draft_edited',
  'catalyst_used',
  'catalyst_dismissed',
]);

// 전이 폐포로 함께 물리 파기하는 파생 촉매 사건 6종(설계서 1절 5항 GA4 · CA6, 기각 사유 포함)
const CATALYST_CASCADE_KINDS = new Set([
  'catalyst_proposed',
  'catalyst_accepted',
  'catalyst_draft_generated',
  'catalyst_draft_edited',
  'catalyst_used',
  'catalyst_dismissed',
]);

export function createEmptyCatalystState() {
  return {
    proposals: [],
    active_drafts: [],
    weekly_proposed_count: 0,
    weekly_proposed_timestamps: [],
    weekly_cap_reached: false,
    funnel: { proposed: 0, accepted: 0, draft_generated: 0, edited: 0, used: 0, dismissed: 0, avg_edit_ratio: 0 },
    l4_strengths: [],
  };
}

/**
 * 삭제 대상 사건 ID 집합에서 파생된 촉매 사건 ID 전이 폐포(GA4 · CA6).
 * - 삭제된 사건을 source_event_ids로 참조하거나 그 자신이 삭제된 catalyst_proposed
 * - 그 proposal_id에 매달린 catalyst_accepted · catalyst_draft_generated · catalyst_draft_edited · catalyst_used
 * - 삭제된(또는 폐포에 든) catalyst_draft_generated의 draft_id에 매달린 수정 · 사용 사건
 * 파생 사건이 또 다른 제안의 근거(L4 강점 등)로 쓰였으면 그 제안까지 따라간다. 입력 ID 자체는 결과에서 뺀다.
 */
export function collectCascadeCatalystEventIds(events = [], deletedIds = []) {
  const list = Array.isArray(events) ? events : [];
  const seed = deletedIds instanceof Set ? deletedIds : new Set(Array.isArray(deletedIds) ? deletedIds : []);
  const dead = new Set(seed);
  const deadProposals = new Set();
  const deadDrafts = new Set();
  // GB12 · srv3 CB2: 정본 초안이 삭제되면 동시 병합된 별칭 초안과 그 파생 사건까지 파기하되, event_deleted 이후 살아 있는 제안에서 새로 만든 초안은 살린다
  const deadBranches = new Set();
  const deadBranchCutoff = new Map(); // branchKey -> { idx, ms } | null(무제한)
  const deletedAtById = new Map();
  const deleteEventInfoByTarget = new Map();
  // sync8-r2 Q1: 압축 초안(원래 가상 색인 m.index)과 살아 있는 사건의 앞뒤는 같은 자(가상 색인)로 잰다
  const vIdx = resolveVirtualIndices(list);
  const metaPos = (m, anchorIdx) => ({ idx: anchorIdx, v: Number.isFinite(m.index) ? m.index : vIdx[anchorIdx], compacted: true });
  const isAfterCutoff = (pos, cutoff) => (pos.compacted || cutoff.fromCompacted ? pos.v > cutoff.v : pos.idx > cutoff.idx);
  list.forEach((ev, idx) => {
    if (ev && typeof ev === 'object' && ev.kind === 'event_deleted' && ev.payload?.target_event_id) {
      const targetId = ev.payload.target_event_id;
      const parsedMs = Date.parse(ev.ts || '');
      const ms = Number.isFinite(parsedMs) ? parsedMs : null;
      const prev = deletedAtById.get(targetId);
      // srv6 GB1 · srv6-r2 GA21: 같은 사건의 뒤늦은 중복 event_deleted(더 늦거나 시계 오차로 더 이른 ts 모두)가 최초 삭제 경계(idx · ms)를 덮어쓰지 않도록 첫 삭제 사건의 경계를 고정한다
      if (!prev) {
        const info = { idx, v: vIdx[idx], ms, epoch: eventEpochOf(ev), eventId: typeof ev.id === 'string' ? ev.id : null, targetId, draftId: null, live: true };
        deleteEventInfoByTarget.set(targetId, info);
        deletedAtById.set(targetId, { idx, v: vIdx[idx], ms, sources: [info] });
      }
    }
  });
  // srv8 GC8 · srv8-r2: foldLedger와 같은 갈래 상속 — 초안에 branch_id가 없으면 그 초안보다 앞에서 처음 수락된 갈래(살아 있는 catalyst_accepted)를 쓴다.
  //   나중에 온 수락을 앞선 초안에 소급하지 않는다(수락 전 초안 D0 삭제가 수락 뒤 초안 D1을 지우지 않는다)
  const acceptedBranchByProposal = new Map(); // proposalId -> { branchId, idx, v }
  for (let i = 0; i < list.length; i++) {
    const ev = list[i];
    if (!ev || typeof ev !== 'object' || ev.kind !== 'catalyst_accepted') continue;
    if (seed.has(ev.id) || ev.purged === true || (ev.payload === null && ev.payload_stripped_t1 !== true)) continue;
    const p = ev.payload && typeof ev.payload === 'object' ? ev.payload : {};
    const proposalId = p.proposal_id || ev.ref_proposal_id || null;
    const branchId = p.branch_id || ev.ref_branch_id || null;
    if (proposalId && branchId && !acceptedBranchByProposal.has(proposalId)) acceptedBranchByProposal.set(proposalId, { branchId, idx: i, v: vIdx[i] });
  }
  const draftBranchKeyOf = (proposalId, explicitBranchId, pos) => {
    if (explicitBranchId) return branchKeyOf(proposalId, explicitBranchId);
    const accepted = proposalId ? acceptedBranchByProposal.get(proposalId) : null;
    return accepted && (pos.compacted ? accepted.v < pos.v : accepted.idx < pos.idx) ? branchKeyOf(proposalId, accepted.branchId) : null;
  };
  // srv8-r2 Q33: 원장 사건과 새 압축 메타에 실제로 적힌 (proposal_id, branch_id) 쌍 — 구판 branch_key 문자열을 이을 때만 쓴다
  const knownBranchPairs = new Map();
  const noteBranchPair = (proposalId, branchId) => {
    if (typeof proposalId !== 'string' || typeof branchId !== 'string' || !proposalId || !branchId) return;
    const raw = `${proposalId}::${branchId}`;
    if (!knownBranchPairs.has(raw)) knownBranchPairs.set(raw, new Set());
    knownBranchPairs.get(raw).add(branchKeyOf(proposalId, branchId));
  };
  for (const ev of list) {
    if (!ev || typeof ev !== 'object') continue;
    const p = ev.payload && typeof ev.payload === 'object' ? ev.payload : {};
    noteBranchPair(p.proposal_id || ev.ref_proposal_id, p.branch_id || ev.ref_branch_id);
    if (ev.kind === 'catalyst_proposed' && Array.isArray(p.branches)) for (const b of p.branches) noteBranchPair(p.proposal_id || ev.ref_proposal_id, b?.branch_id);
    if (ev.kind === 'compacted_checkpoint' && p.compacted_meta && typeof p.compacted_meta === 'object') {
      for (const m of Object.values(p.compacted_meta)) if (m && typeof m === 'object') noteBranchPair(m.proposal_id, m.branch_id);
    }
  }
  const metaBranchKeyOf = (m, pos) => {
    if (m.proposal_id && m.branch_id) return branchKeyOf(m.proposal_id, m.branch_id);
    const legacy = legacyBranchKeyOf(m.branch_key, knownBranchPairs, m.proposal_id || null);
    if (legacy) return legacy;
    return m.kind === 'catalyst_draft_generated' && m.proposal_id ? draftBranchKeyOf(m.proposal_id, null, pos) : null;
  };
  // sync8 GA2 · sync8-r2: 갈래별로 원장(압축 메타 포함)에 적힌 초안의 위치. 삭제 정보에는 지워진 초안 ID를 채운다
  const draftSightings = new Map();
  const noteDraft = (key, draftId, eventId, pos) => {
    const info = deleteEventInfoByTarget.get(eventId);
    if (info && draftId && !info.draftId) info.draftId = draftId;
    if (!key || !draftId) return;
    if (!draftSightings.has(key)) draftSightings.set(key, []);
    draftSightings.get(key).push({ draftId, eventId, pos });
  };
  list.forEach((ev, idx) => {
    if (!ev || typeof ev !== 'object') return;
    const p = ev.payload && typeof ev.payload === 'object' ? ev.payload : {};
    if (ev.kind === 'catalyst_draft_generated' && ev.id) {
      const pos = { idx, v: vIdx[idx] };
      noteDraft(draftBranchKeyOf(p.proposal_id || ev.ref_proposal_id || null, p.branch_id || ev.ref_branch_id || null, pos), p.draft_id || ev.ref_draft_id || null, ev.id, pos);
    } else if (ev.kind === 'compacted_checkpoint' && p.compacted_meta) {
      for (const [cid, m] of Object.entries(p.compacted_meta)) {
        if (!m || typeof m !== 'object' || m.kind !== 'catalyst_draft_generated') continue;
        const pos = metaPos(m, idx);
        noteDraft(metaBranchKeyOf(m, pos), m.draft_id || null, cid, pos);
      }
    }
  });
  // sync8 GA2 · sync8-r2: 지금 적용 중인 가장 최신 삭제 경계(cutoff)를 기준으로, 그 삭제 뒤에 새로 만든 초안인지 본다(앞선 1차 삭제를 가리키는 근거로 2차 삭제를 넘지 못한다).
  //   ① 새 세대(wipe_epoch)이거나 삭제 사건 · 삭제된 초안을 명시한(regenerated_after_event_id · replaces_draft_id) 초안. 압축 경계(deleted_at_ms · ref_deleted_at_ms)도 남은 초안 · 삭제 사건 ID로 같은 근거를 인정한다
  //   그 밖에 삭제 시각보다 이른 늦은 병합 별칭은 그대로 함께 파기된다.
  const explicitlyRecreatedAfterDelete = (src, pos, branchKey, cutoff) => {
    const { draftId, eventId, epoch, ms } = src;
    if (!cutoff || !draftId || (!cutoff.fromCompacted && !isAfterCutoff(pos, cutoff))) return false;
    const sources = cutoff.sources || [];
    if (sources.some(d => d.draftId === draftId || d.targetId === eventId)) return false;
    if (!cutoff.fromCompacted && (draftSightings.get(branchKey) || []).some(s => s.draftId === draftId && s.eventId !== eventId && !isAfterCutoff(s.pos, cutoff))) return false;
    if (sources.some(d => (Number.isFinite(epoch) && Number.isFinite(d.epoch) && epoch > d.epoch)
      || (src.afterRef !== null && (src.afterRef === d.eventId || src.afterRef === d.targetId))
      || (src.replaces !== null && src.replaces === d.draftId))) return true;
    // sync9 GA1 · A1: 명시 근거가 없으면 시계 오차만으로 삭제 전 별칭 초안을 살리지 않는다
    return false;
  };
  // sync9 GA3 · srv9 GC5: 재생성 근거(regenerated_after_event_id)를 적었으면 최신 삭제 경계를 가리킬 때만 재생성으로 본다
  const afterRefMismatch = (src, cutoff) => Boolean(cutoff) && src.afterRef !== null
    && !(cutoff.sources || []).some(d => src.afterRef === d.eventId || src.afterRef === d.targetId);
  const refOrNull = v => (typeof v === 'string' && v ? v : null);
  const recreateSourceOfEvent = (ev, p) => ({
    draftId: p.draft_id || ev.ref_draft_id || null, eventId: ev.id, epoch: eventEpochOf(ev), ms: Date.parse(ev.ts || ''),
    afterRef: refOrNull(p.regenerated_after_event_id) || refOrNull(ev.ref_regenerated_after_event_id), replaces: refOrNull(p.replaces_draft_id) || refOrNull(ev.ref_replaces_draft_id),
  });
  const recreateSourceOfMeta = (cid, m, anchor) => ({
    draftId: m.draft_id || null, eventId: cid, epoch: eventEpochOf(m.wipe_epoch === undefined ? anchor : m), ms: Date.parse(m.ts || ''),
    afterRef: refOrNull(m.regenerated_after_event_id), replaces: refOrNull(m.replaces_draft_id),
  });
  const stubCutoffOf = (ev, i, ms, fromCompacted) => ({
    idx: i, v: vIdx[i], ms, ...(fromCompacted ? { fromCompacted: true } : {}),
    sources: [{ eventId: ev.ref_deleted_event_id || null, targetId: ev.id, draftId: ev.payload?.draft_id || ev.ref_draft_id || null, epoch: fromCompacted ? NaN : eventEpochOf(ev) }],
  });
  const metaCutoffOf = (cid, m, anchor, anchorIdx) => ({
    idx: anchorIdx, v: metaPos(m, anchorIdx).v, ms: Number(m.deleted_at_ms), fromCompacted: true,
    sources: [{ eventId: m.deleted_event_id || null, targetId: cid, draftId: m.draft_id || null, epoch: eventEpochOf(m.wipe_epoch === undefined ? anchor : m) }],
  });
  const markDeadBranch = (branchKey, cutoff) => {
    let added = false;
    const normCutoff = cutoff === null
      ? null
      : {
        idx: cutoff.idx,
        v: cutoff.v,
        ms: Number.isFinite(cutoff.ms) ? cutoff.ms : null,
        sources: cutoff.sources || [],
        ...(cutoff.fromCompacted ? { fromCompacted: true } : {}),
      };
    if (!deadBranches.has(branchKey)) {
      deadBranches.add(branchKey);
      deadBranchCutoff.set(branchKey, normCutoff);
      added = true;
    } else if (normCutoff === null && deadBranchCutoff.get(branchKey) !== null) {
      deadBranchCutoff.set(branchKey, null);
      added = true;
    } else if (normCutoff !== null) {
      const cur = deadBranchCutoff.get(branchKey);
      if (cur) {
        const curMs = Number.isFinite(cur.ms) ? cur.ms : null;
        // srv6-r2 GA2 · sync2-r2 Carbon #3: (ms, idx) 사전식 최댓값으로 경계를 유지해 뒤늦게 합쳐진 과거 별칭 초안이 최신 삭제 경계의 idx를 덮어써 새 초안(D2)을 죽이지 못하게 한다
        let nextIdx = cur.idx;
        let nextMs = curMs;
        let nextFromCompacted = Boolean(cur.fromCompacted);
        // 경계를 이루는 삭제 정보(sources)도 채택한 쪽을 따라가고, 시각까지 같은 경계끼리만 합친다
        let nextV = cur.v;
        let nextSources = cur.sources;
        const adopt = () => { nextV = normCutoff.v; nextSources = normCutoff.sources; };
        const mergeTie = () => {
          if (nextIdx === normCutoff.idx) nextV = normCutoff.v;
          const extra = normCutoff.sources.filter(d => !cur.sources.some(c => c.targetId === d.targetId && c.eventId === d.eventId));
          if (extra.length) nextSources = [...cur.sources, ...extra];
        };
        // sync9 GA2 · srv9 GC4: 같은 갈래 다중 삭제는 시각이 아니라 원장 순서(압축 뒤에는 가상 색인)로 최신 경계를 고른다
        const useV = Boolean(cur.fromCompacted || normCutoff.fromCompacted);
        const curPos = useV ? cur.v : cur.idx;
        const newPos = useV ? normCutoff.v : normCutoff.idx;
        if (Number.isFinite(curPos) && Number.isFinite(newPos) && curPos !== newPos) {
          if (newPos > curPos) {
            nextMs = normCutoff.ms;
            nextIdx = normCutoff.idx;
            nextFromCompacted = Boolean(normCutoff.fromCompacted);
            adopt();
          }
        } else if (normCutoff.ms !== null && curMs !== null) {
          if (normCutoff.ms > curMs) {
            nextMs = normCutoff.ms;
            nextIdx = normCutoff.idx;
            nextFromCompacted = Boolean(normCutoff.fromCompacted);
            adopt();
          } else if (normCutoff.ms === curMs) {
            nextFromCompacted = Boolean(cur.fromCompacted && normCutoff.fromCompacted);
            nextIdx = cur.fromCompacted && !normCutoff.fromCompacted
              ? normCutoff.idx
              : (!cur.fromCompacted && normCutoff.fromCompacted ? cur.idx : Math.max(cur.idx, normCutoff.idx));
            mergeTie();
          }
        } else if (normCutoff.ms !== null && curMs === null) {
          nextMs = normCutoff.ms;
          nextIdx = normCutoff.idx;
          nextFromCompacted = Boolean(normCutoff.fromCompacted);
          adopt();
        } else if (normCutoff.ms === null && curMs === null) {
          nextFromCompacted = Boolean(cur.fromCompacted && normCutoff.fromCompacted);
          nextIdx = cur.fromCompacted && !normCutoff.fromCompacted
            ? normCutoff.idx
            : (!cur.fromCompacted && normCutoff.fromCompacted ? cur.idx : Math.max(cur.idx, normCutoff.idx));
          mergeTie();
        }
        if (nextIdx !== cur.idx || nextMs !== curMs || nextFromCompacted !== Boolean(cur.fromCompacted) || nextSources.length !== cur.sources.length) {
          deadBranchCutoff.set(branchKey, { idx: nextIdx, v: nextV, ms: nextMs, sources: nextSources, ...(nextFromCompacted ? { fromCompacted: true } : {}) });
          added = true;
        }
      }
    }
    return added;
  };
  const out = new Set();
  // GC2 · GB1 · B3 · srv4 GB1: 압축 앵커(compacted_checkpoint)에 흡수된 파기 사건 ID(dead)와 파기 제안 · 초안의 갈래 참조를 고정점 루프까지 포함해 전파하되, 살아 있는 제안의 개별 삭제 초안 cutoff는 무제한(null)으로 덮어쓰지 않는다
  const propagateCompactedMeta = () => {
    let localChanged = false;
    for (let anchorIdx = 0; anchorIdx < list.length; anchorIdx++) {
      const ev = list[anchorIdx];
      if (!ev || typeof ev !== 'object' || ev.kind !== 'compacted_checkpoint' || !ev.payload?.compacted_meta) continue;
      for (const [cid, m] of Object.entries(ev.payload.compacted_meta)) {
        if (!m || typeof m !== 'object') continue;
        const mPos = metaPos(m, anchorIdx);
        const mBranchKey = metaBranchKeyOf(m, mPos);
        const mBranchCutoff = mBranchKey ? deadBranchCutoff.get(mBranchKey) : null;
        const mMs = Date.parse(m.ts || '');
        const mRecreatedAfterDelete = Boolean(mBranchCutoff) && !afterRefMismatch(recreateSourceOfMeta(cid, m, ev), mBranchCutoff) && (
          ((mBranchCutoff.fromCompacted || isAfterCutoff(mPos, mBranchCutoff)) && Number.isFinite(mMs) && Number.isFinite(mBranchCutoff.ms) && mMs > mBranchCutoff.ms)
          || explicitlyRecreatedAfterDelete(recreateSourceOfMeta(cid, m, ev), mPos, mBranchKey, mBranchCutoff)
        );
        const parentDead = (m.proposal_id && deadProposals.has(m.proposal_id))
          || (m.draft_id && deadDrafts.has(m.draft_id))
          || (m.kind === 'catalyst_draft_generated' && mBranchKey && deadBranches.has(mBranchKey) && !mRecreatedAfterDelete);
        if (m.class !== 'dead' && !dead.has(cid) && !parentDead) continue;
        if (!dead.has(cid)) { dead.add(cid); localChanged = true; }
        if (m.kind === 'catalyst_proposed' && m.proposal_id && !deadProposals.has(m.proposal_id)) {
          deadProposals.add(m.proposal_id);
          localChanged = true;
        }
        if (m.kind === 'catalyst_draft_generated') {
          if (m.draft_id && !deadDrafts.has(m.draft_id)) { deadDrafts.add(m.draft_id); localChanged = true; }
          if (mBranchKey) {
            const propDead = Boolean(m.proposal_id && deadProposals.has(m.proposal_id));
            let cutoff = null;
            if (!propDead) {
              if (deletedAtById.has(cid)) {
                // sync8 GA1: 원본 초안이 압축됐어도 실제 event_deleted가 원장에 남아 있으면 그 위치(del.idx)를 순서 경계로 유지해 압축 전 별칭이 삭제 뒤 새 초안으로 오인되지 않게 한다
                cutoff = deletedAtById.get(cid);
              } else if (m.deleted_at_ms !== null && m.deleted_at_ms !== undefined && m.deleted_at_ms !== '' && Number.isFinite(Number(m.deleted_at_ms)) && Number(m.deleted_at_ms) > 0) {
                cutoff = metaCutoffOf(cid, m, ev, anchorIdx);
              } else if (deadBranches.has(mBranchKey) && deadBranchCutoff.get(mBranchKey) !== null && !mRecreatedAfterDelete) {
                // sync8 Carbon A1: 기존 유한 경계 이후에 다시 만든 새 세대 초안(mRecreatedAfterDelete)이 시각 없이 파기되면 옛 경계를 쓰지 않고 아래 무제한(null)으로 올린다
                cutoff = deadBranchCutoff.get(mBranchKey);
              } else {
                // sync7 GA2: 확인된 삭제 시각이 없는 압축 톰스톤에는 생성 시각(mMs) 대신 갈래 전체 파기(null)를 적용한다
                cutoff = null;
              }
            }
            if (markDeadBranch(mBranchKey, cutoff)) localChanged = true;
          }
        }
      }
    }
    return localChanged;
  };
  // sync7 Carbon A2: event_deleted · 명시적 deleted_at_ms 기반의 유한 삭제 경계를 루프 진입 전에 먼저 등록해 배열 순서와 무관하게 별칭 seed가 유한 경계를 null로 덮어쓰지 않게 한다
  for (let i = 0; i < list.length; i++) {
    const ev = list[i];
    if (!ev || typeof ev !== 'object' || ev.kind !== 'catalyst_draft_generated' || !ev.id) continue;
    const p = ev.payload && typeof ev.payload === 'object' ? ev.payload : {};
    const proposalId = p.proposal_id || ev.ref_proposal_id || null;
    const branchKey = draftBranchKeyOf(proposalId, p.branch_id || ev.ref_branch_id || null, { idx: i, v: vIdx[i] });
    if (!branchKey) continue;
    if (deletedAtById.has(ev.id)) {
      markDeadBranch(branchKey, deletedAtById.get(ev.id));
    } else if (ev.purged === true || (ev.payload === null && ev.payload_stripped_t1 !== true)) {
      const isJournalDraftStub = String(ev.id || '').startsWith('__purged_draft__');
      const rawStubDelMs = ev.ref_deleted_at_ms !== null && ev.ref_deleted_at_ms !== undefined && ev.ref_deleted_at_ms !== ''
        ? Number(ev.ref_deleted_at_ms)
        : (isJournalDraftStub ? Date.parse(ev.ts || '') : NaN);
      if (Number.isFinite(rawStubDelMs) && rawStubDelMs > 0) {
        markDeadBranch(branchKey, stubCutoffOf(ev, i, rawStubDelMs, isJournalDraftStub));
      }
    }
  }
  // srv8 GC10: compacted_meta 전체에서 갈래별 유한한 삭제 경계(event_deleted 또는 deleted_at_ms)를 먼저 모아, 키 순서와 무관하게 시각 없는 죽은 별칭이 유한 경계를 무제한(null)으로 덮지 않게 한다
  for (let anchorIdx = 0; anchorIdx < list.length; anchorIdx++) {
    const ev = list[anchorIdx];
    if (!ev || typeof ev !== 'object' || ev.kind !== 'compacted_checkpoint' || !ev.payload?.compacted_meta) continue;
    for (const [cid, m] of Object.entries(ev.payload.compacted_meta)) {
      if (!m || typeof m !== 'object' || m.kind !== 'catalyst_draft_generated') continue;
      if (m.class !== 'dead' && !dead.has(cid)) continue;
      const mBranchKey = metaBranchKeyOf(m, metaPos(m, anchorIdx));
      if (!mBranchKey) continue;
      if (deletedAtById.has(cid)) {
        const del = deletedAtById.get(cid);
        if (Number.isFinite(del.ms)) markDeadBranch(mBranchKey, del);
      } else if (m.deleted_at_ms !== null && m.deleted_at_ms !== undefined && m.deleted_at_ms !== '' && Number.isFinite(Number(m.deleted_at_ms)) && Number(m.deleted_at_ms) > 0) {
        markDeadBranch(mBranchKey, metaCutoffOf(cid, m, ev, anchorIdx));
      }
    }
  }
  propagateCompactedMeta();
  let changed = true;
  while (changed) {
    changed = false;
    if (propagateCompactedMeta()) changed = true;
    for (let i = 0; i < list.length; i++) {
      const ev = list[i];
      if (!ev || typeof ev !== 'object' || !CATALYST_CASCADE_KINDS.has(ev.kind) || !ev.id) continue;
      const p = ev.payload && typeof ev.payload === 'object' ? ev.payload : {};
      // A7 · GA2: payload가 지워진 사건도 불변 메타(ref_proposal_id · ref_draft_id · ref_branch_id)로 따라간다
      const proposalId = p.proposal_id || ev.ref_proposal_id || null;
      const draftId = p.draft_id || ev.ref_draft_id || null;
      const branchKey = ev.kind === 'catalyst_draft_generated'
        ? draftBranchKeyOf(proposalId, p.branch_id || ev.ref_branch_id || null, { idx: i, v: vIdx[i] })
        : branchKeyOf(proposalId, p.branch_id || ev.ref_branch_id || null);
      // GC1: T1 가림(payload_stripped_t1)은 물리 파기가 아니므로 연쇄 삭제 씨앗으로 삼지 않는다
      const alreadyPurged = ev.purged === true || (ev.payload === null && ev.payload_stripped_t1 !== true);
      let hit = dead.has(ev.id);
      if (ev.kind === 'catalyst_proposed') {
        const sources = Array.isArray(p.source_event_ids) ? p.source_event_ids : [];
        if (!hit && sources.some(id => dead.has(id))) hit = true;
        if (!hit && proposalId && deadProposals.has(proposalId)) hit = true;
        // 이미 물리 파기된(purged) 제안 사건은 그 자체로 죽은 제안이다(뒤늦게 도착한 오프라인 파생 사건까지 잡는다)
        if ((hit || alreadyPurged) && proposalId && !deadProposals.has(proposalId)) { deadProposals.add(proposalId); changed = true; }
      } else {
        if (!hit && proposalId && deadProposals.has(proposalId)) hit = true;
        if (!hit && draftId && deadDrafts.has(draftId)) hit = true;
        if (!hit && ev.kind === 'catalyst_draft_generated' && branchKey && deadBranches.has(branchKey)) {
          const cutoff = deadBranchCutoff.get(branchKey);
          const evMs = Date.parse(ev.ts || '');
          const recreatedAfterDelete = !afterRefMismatch(recreateSourceOfEvent(ev, p), cutoff) && (cutoff && (cutoff.fromCompacted || i > cutoff.idx) && Number.isFinite(evMs) && Number.isFinite(cutoff.ms) && evMs > cutoff.ms)
            || explicitlyRecreatedAfterDelete(recreateSourceOfEvent(ev, p), { idx: i, v: vIdx[i] }, branchKey, cutoff);
          if (!recreatedAfterDelete) hit = true;
        }
        if ((hit || alreadyPurged) && ev.kind === 'catalyst_draft_generated') {
          if (draftId && !deadDrafts.has(draftId)) { deadDrafts.add(draftId); changed = true; }
          if (branchKey) {
            // sync8 Carbon A1: 지금 파기되는 초안이 기존 유한 경계(deadBranchCutoff) 이후에 다시 만든 새 세대 초안이면,
            //   자기 삭제 시각이 없을 때(alreadyPurged · seed) 옛 경계(T3)를 재사용하지 않고 무제한(null)으로 올려 새 세대 별칭 초안과 파생 사건까지 함께 파기한다
            const prevCutoff = deadBranches.has(branchKey) ? deadBranchCutoff.get(branchKey) : null;
            const prevEvMs = Date.parse(ev.ts || '');
            const selfRecreatedAfterCutoff = Boolean(prevCutoff) && !afterRefMismatch(recreateSourceOfEvent(ev, p), prevCutoff) && (
              ((prevCutoff.fromCompacted || i > prevCutoff.idx) && Number.isFinite(prevEvMs) && Number.isFinite(prevCutoff.ms) && prevEvMs > prevCutoff.ms)
              || explicitlyRecreatedAfterDelete(recreateSourceOfEvent(ev, p), { idx: i, v: vIdx[i] }, branchKey, prevCutoff)
            );
            // srv4 CB1 · srv5 B2 · GB1 · CB1: 제안이 살아 있을 때 이미 물리 파기(alreadyPurged)된 초안도 event_deleted 시각 또는 유한 cutoff를 우선 유지해 삭제 뒤 재생성된 새 초안을 죽이지 않는다
            const propDead = Boolean(proposalId && deadProposals.has(proposalId));
            let cutoff = null;
            if (!propDead) {
              if (deletedAtById.has(ev.id)) {
                cutoff = deletedAtById.get(ev.id);
              } else if (alreadyPurged) {
                const isJournalDraftStub = String(ev.id || '').startsWith('__purged_draft__');
                const rawStubDelMs = ev.ref_deleted_at_ms !== null && ev.ref_deleted_at_ms !== undefined && ev.ref_deleted_at_ms !== ''
                  ? Number(ev.ref_deleted_at_ms)
                  : (isJournalDraftStub ? Date.parse(ev.ts || '') : NaN);
                if (Number.isFinite(rawStubDelMs) && rawStubDelMs > 0) {
                  cutoff = stubCutoffOf(ev, i, rawStubDelMs, isJournalDraftStub);
                } else if (deadBranches.has(branchKey) && deadBranchCutoff.get(branchKey) !== null && !selfRecreatedAfterCutoff) {
                  cutoff = deadBranchCutoff.get(branchKey);
                } else {
                  cutoff = null;
                }
              } else if (deadBranches.has(branchKey) && deadBranchCutoff.get(branchKey) !== null && !(selfRecreatedAfterCutoff && seed.has(ev.id))) {
                // sync7 Carbon A2: 이미 event_deleted·deleted_at_ms로 확정된 유한 삭제 경계가 있으면 별칭 seed가 null로 덮어쓰지 않도록 보존한다
                cutoff = deadBranchCutoff.get(branchKey);
              } else if (seed.has(ev.id)) {
                // sync2-r2 GA1 · CA6 · GA17: event_deleted 없이 톰스톤(seed)으로 직접 삭제되는 경우 초안의 생성 시각은 삭제 시각이 아니므로 같은 갈래의 기존 별칭 초안까지 함께 파기한다
                cutoff = null;
              }
            }
            if (markDeadBranch(branchKey, cutoff)) changed = true;
          }
        }
      }
      if (hit && !dead.has(ev.id)) { dead.add(ev.id); changed = true; }
      // D2: 이미 물리 파기된 촉매 사건 6종은 전파(deadProposals · deadDrafts · deadBranches)만 유지하고 out에서는 제외해 반복 방출을 막는다
      if (hit && !seed.has(ev.id) && !alreadyPurged) out.add(ev.id);
    }
  }
  return [...out];
}

function defaultOverlayMap() {
  const map = {};
  for (const d of GUIDE_DOMAINS) map[d] = {};
  return map;
}

function isUnderTopicPath(candidatePath, blockedPath) {
  if (typeof candidatePath !== 'string' || typeof blockedPath !== 'string' || !candidatePath.trim() || !blockedPath.trim()) return false;
  if (candidatePath === blockedPath || candidatePath.startsWith(`${blockedPath}>`)) return true;
  if (blockedPath.startsWith('user>')) {
    const tokens = blockedPath.slice(5).normalize('NFKC').toLowerCase().split(/\s+/u).filter(t => [...t].length >= 1);
    const segments = String(candidatePath).normalize('NFKC').toLowerCase().split('>').map(s => s.trim()).filter(Boolean);
    // GB3: 복합 차단 주제('user>출근 시간')는 모든 낱말이 일치해야 차단해 무관한 '복습시간' 오버레이 소실을 막는다
    if (tokens.length > 0 && tokens.every(tok => segments.some(seg => ([...tok].length >= 2 ? seg.includes(tok) : seg === tok)))) return true;
  }
  return false;
}

/**
 * 2단계 CA13/GA15: compacted_checkpoint 앵커가 있는 원장의 각 사건을 압축 전 원래 위치(가상 색인)로 되돌린다.
 * - 앵커 앞 사건: 차례대로 0, 1, 2…
 * - (GD3 · CD3 · Carbon D1) 앵커에 kept_index_by_id { 사건ID: 가상색인 } 맵이 있으면 물리 위치와 무관하게
 *   ID로 정확한 가상 색인을 부여한다. 보존 블록(맵에 든 마지막 사건까지) 사이에 끼어든 오프라인 사건은
 *   직전 사건 색인과 다음 정수 사이의 소수 색인(prev + g/(g+1))을 받아 순서는 지키되 보존 사건 색인을 밀지 않는다.
 *   블록 뒤 사건은 앵커의 v_end부터 차례대로 이어진다.
 * - (구판 호환) 맵이 없으면 앵커 바로 뒤 kept_indices.length개를 위치 순서대로 그 색인으로 두고,
 *   그 뒤 사건은 압축 구간 길이(original_count)만큼 보정한다.
 * 앵커가 없으면 모든 사건의 가상 색인은 i 그대로다(1차 원장 100% 호환).
 */
export function resolveVirtualIndices(events = []) {
  const list = Array.isArray(events) ? events : [];
  const out = new Array(list.length);
  const isAnchor = ev => ev && typeof ev === 'object' && ev.kind === 'compacted_checkpoint' && ev.payload && typeof ev.payload === 'object';
  let next = 0;
  let i = 0;
  while (i < list.length) {
    const ev = list[i];
    if (!isAnchor(ev)) {
      out[i] = next;
      next += 1;
      i++;
      continue;
    }
    const p = ev.payload;
    const kept = Array.isArray(p.kept_indices) ? p.kept_indices : [];
    const originalCount = Number.isSafeInteger(p.original_count) ? p.original_count : kept.length;
    const byId = p.kept_index_by_id && typeof p.kept_index_by_id === 'object' && !Array.isArray(p.kept_index_by_id)
      ? p.kept_index_by_id
      : null;
    if (byId) {
      const base = Number.isFinite(p.v_start) ? p.v_start : next;
      const vEnd = Number.isFinite(p.v_end) ? p.v_end : base + originalCount;
      out[i] = base;
      // 보존 블록 끝: 다음 앵커 전까지 맵에 든 마지막 사건 위치
      let blockEnd = i;
      for (let j = i + 1; j < list.length && !isAnchor(list[j]); j++) {
        const id = list[j]?.id;
        if (typeof id === 'string' && Object.prototype.hasOwnProperty.call(byId, id) && Number.isFinite(byId[id])) blockEnd = j;
      }
      // A1 · GA3: 압축된(흡수된) 사건의 원래 위치 · 시각을 블록 시작 직후에 읽어 보존 사이 구간과 꼬리 구간 양쪽에서 쓴다.
      const compactedMarks = [];
      const cm = p.compacted_meta && typeof p.compacted_meta === 'object' && !Array.isArray(p.compacted_meta) ? p.compacted_meta : {};
      for (const m of Object.values(cm)) {
        if (!m || typeof m !== 'object' || !Number.isFinite(m.index)) continue;
        const mts = Date.parse(m.ts || '');
        if (Number.isFinite(mts) && m.index < vEnd) compactedMarks.push({ index: m.index, ts: mts });
      }
      // A6: 앞 압축 블록의 최대 색인보다 낮아지지 않게 하한을 잡아 연속 압축 블록 사이 단조 증가를 지킨다
      let prevBlockMax = -Infinity;
      for (let pIdx = 0; pIdx < i; pIdx++) {
        if (Number.isFinite(out[pIdx]) && out[pIdx] > prevBlockMax) prevBlockMax = out[pIdx];
      }
      // A1 · A5 · A6 · GA3 · GA11: 사건 j의 원래 시각으로 (lo, up) 구간을 잡는다.
      //   up = 그보다 늦은 첫 압축 사건 색인(없으면 hiLimit), lo = up 앞 압축 사건 가운데 그보다 이르거나 같은 마지막 색인(없으면 baseLo).
      //   늘 baseLo <= lo < up. up을 못 정하면(꼬리에서 늦은 압축 사건 없음) null.
      const boundsFor = (j, baseLo, hiLimit, allowStepBack = false) => {
        const xts = Date.parse(list[j]?.ts || '');
        if (!Number.isFinite(xts)) return null;
        let upComp = null;
        for (const m of compactedMarks) {
          // GC3 · sync6 B5: v_start와 같은 첫 흡수 사건도 포함하되, 앞 블록 최대 색인(prevBlockMax) 이하로 역전되지 않는 상한만 채택한다
          if (m.index >= baseLo && (prevBlockMax === -Infinity || m.index > prevBlockMax) && (hiLimit === null || m.index < hiLimit) && m.ts > xts && (upComp === null || m.index < upComp)) upComp = m.index;
        }
        const effUp = upComp !== null ? upComp : hiLimit;
        if (effUp === null || (prevBlockMax > -Infinity && effUp <= prevBlockMax)) return null;
        let loComp = null;
        for (const m of compactedMarks) {
          if (m.index >= baseLo && m.index < effUp && m.ts <= xts && (loComp === null || m.index > loComp)) loComp = m.index;
        }
        let effLo = loComp !== null ? Math.max(baseLo, loComp) : (effUp <= baseLo && allowStepBack ? baseLo - 1 : baseLo);
        if (prevBlockMax > -Infinity && effLo < prevBlockMax) effLo = prevBlockMax;
        if (effLo >= effUp) return null;
        return { lo: effLo, up: effUp };
      };
      const sameBounds = (a, b) => a !== null && b !== null && a.lo === b.lo && a.up === b.up;
      // GF5: 보존 색인 prev와 다음 보존 색인 next(예: 10과 10.5) 사이 미등록 사건 gapCount개는
      //      prev + (next - prev)(k + 1)/(gapCount + 1)로 나눠 어떤 소수 간격에서도 prev < idx_0 < … < next를 지킨다.
      const keptAt = j => {
        const id = list[j]?.id;
        return typeof id === 'string' && Object.prototype.hasOwnProperty.call(byId, id) && Number.isFinite(byId[id]);
      };
      let prev = base;
      for (let j = i + 1; j <= blockEnd;) {
        if (keptAt(j)) {
          out[j] = byId[list[j].id];
          prev = out[j];
          j++;
          continue;
        }
        let k = j;
        while (k <= blockEnd && !keptAt(k)) k++;
        const gapCount = k - j;
        // 상한은 min(next, prev + 1): 끼어든 사건이 사이에 접힌(흡수된) 사건의 원래 색인보다 뒤로 밀리지 않게 한다.
        const rawNext = k <= blockEnd ? byId[list[k].id] : null;
        // A1 · GA3 · GB4: [prev, rawNext) 사이에 압축 사건(v_start === prev 포함)이 있으면 원래 시각으로 알맞은 (lo, up) 구간에 둔다.
        if (rawNext !== null && rawNext > prev && compactedMarks.some(m => m.index >= prev && m.index < rawNext)) {
          let cur = j;
          while (cur < k) {
            const stepBackOk = cur === i + 1;
            const b = boundsFor(cur, prev, rawNext, stepBackOk);
            if (!b) {
              // 시각이 비유한하면 기존처럼 직전 색인 바로 뒤(다음 압축 사건 · rawNext · prev + 1 가운데 가장 가까운 곳 앞)에 둔다.
              let up = Math.min(rawNext, prev + 1);
              for (const m of compactedMarks) if (m.index > prev && m.index < up) up = m.index;
              out[cur] = prev + (up - prev) / 2;
              prev = out[cur];
              cur++;
              continue;
            }
            let e = cur + 1;
            while (e < k && sameBounds(boundsFor(e, prev, rawNext, stepBackOk), b)) e++;
            const n = e - cur;
            for (let g = 0; g < n; g++) out[cur + g] = b.lo + ((b.up - b.lo) * (g + 1)) / (n + 1);
            prev = out[e - 1];
            cur = e;
          }
          j = k;
          continue;
        }
        const nextIdx = rawNext !== null && rawNext > prev ? Math.min(rawNext, prev + 1) : null;
        // GA34: 첫 보존 사건 앞 구간에서 첫 보존 색인이 v_start 이하(예: 둘 다 10)이면 그 바로 아래 (rawNext - 1, rawNext)에 둔다.
        // CA2: 순서 어긋난 옛 원장(rawNext <= prev)이거나 다음 보존 색인이 없으면 prev + 정수가 아니라
        //      (prev, prev + 1) 안 소수로 두어 v_end나 다른 보존 색인과 겹치지 않게 한다.
        const firstGap = j === i + 1;
        // A5: 앞 블록 마지막 색인 out[i - 1]보다 작아지지 않게 하한을 잡는다(out[i - 1] < out[j] < rawNext 단조 증가).
        const prevBlockIdx = i > 0 && Number.isFinite(out[i - 1]) ? out[i - 1] : null;
        const floorBound = prevBlockIdx !== null && rawNext !== null ? Math.max(rawNext - 1, prevBlockIdx) : (rawNext !== null ? rawNext - 1 : null);
        const useFloor = firstGap && rawNext !== null && rawNext <= prev;
        if (useFloor && floorBound < rawNext) out[i] = Math.min(out[i], floorBound);
        for (let g = 0; g < gapCount; g++) {
          const frac = (g + 1) / (gapCount + 1);
          if (nextIdx !== null) out[j + g] = prev + (nextIdx - prev) * frac;
          else if (useFloor && floorBound < rawNext) out[j + g] = floorBound + (rawNext - floorBound) * frac;
          else if (useFloor) out[j + g] = rawNext - 1 + frac;
          else out[j + g] = prev + frac;
        }
        j = k;
      }
      // GA1 · A1: 블록 끝 뒤 사건(병합으로 들어온 다른 기기 사건 등) 가운데 원래 시각이 압축된(흡수된) 사건보다 앞선 것은
      //      v_end 뒤로 밀지 않고 (그보다 이른 마지막 압축 사건 색인, 그보다 늦은 첫 압축 사건 색인) 안 소수 색인에 둬 압축 전 순서를 지킨다.
      //      (예: 전환 S가 압축 피드백 D1(색인 8)보다 늦고 흡수 사건 D2(색인 9)보다 이르면 8 < S < 9)
      let t = blockEnd + 1;
      if (compactedMarks.length) {
        let tailNext = Math.max(vEnd, Math.floor(prev) + 1);
        // sync9 GB10 · srv9 GC12: 보존 사건이 없는 블록에서 첫 흡수 사건보다 이른 오프라인 사건은 v_start 앞에 둔다
        const noKept = blockEnd === i;
        while (t < list.length && !isAnchor(list[t])) {
          const b = boundsFor(t, prev, null, noKept && prev === base);
          if (!b) {
            // srv5 GB3: 늦은 일반 사건 뒤에 이전 시각의 오프라인 전환이 붙어 있어도 꼬리 탐색을 중단하지 않고 다음 앵커까지 계속 검사한다
            out[t] = tailNext;
            tailNext += 1;
            t += 1;
            continue;
          }
          let k = t + 1;
          while (k < list.length && !isAnchor(list[k]) && sameBounds(boundsFor(k, prev, null, noKept && prev === base), b)) k++;
          const n = k - t;
          for (let g = 0; g < n; g++) out[t + g] = b.lo + ((b.up - b.lo) * (g + 1)) / (n + 1);
          prev = out[k - 1];
          t = k;
        }
        next = tailNext;
      } else {
        next = Math.max(vEnd, Math.floor(prev) + 1);
      }
      i = t;
      continue;
    }
    const base = next;
    out[i] = base;
    let j = 0;
    for (; j < kept.length && i + 1 + j < list.length; j++) {
      out[i + 1 + j] = Number.isFinite(kept[j]) ? kept[j] : base + 1 + j;
    }
    i = i + 1 + j;
    next = base + originalCount;
  }
  return out;
}

// srv8 GC15: 승인 영수증이 삭제된 외부 제안의 검역소 자리(원문 0바이트, 제안 ID와 거절 상태만)
function redactedRejectedQuarantineItem(proposalId, ev) {
  return {
    id: proposalId,
    event_id: ev?.id || null,
    slot_key: null,
    claim: '',
    evidence: '',
    source: 'external_mcp',
    host_id: 'external',
    status: 'rejected',
    warning_badge: true,
    created_at: ev?.ts || null,
  };
}

// sync9 GB1~GB3 · srv9 GC3/GC7: wipe_completed도 파기 경계다. 세대가 비음수 정수(또는 정수 문자열)가 아닌 헤더는 경계로 쓰지 않는다(생략은 구판 0)
const isWipeBoundaryKind = kind => kind === 'wipe_header' || kind === 'wipe_finalized' || kind === 'wipe_completed';
const wipeBoundaryEpochOf = ev => {
  const raw = ev?.wipe_epoch;
  if (raw === undefined || raw === null) return 0;
  const n = typeof raw === 'number' ? raw : (typeof raw === 'string' && /^\s*\d+\s*$/.test(raw) ? Number(raw) : NaN);
  return Number.isSafeInteger(n) && n >= 0 ? n : NaN;
};
const PRE_WIPE_PROTECTION_KINDS = new Set(['under_14_confirmed', 'minor_relocked', 'under_14_pending', 'consent_updated']);

export function foldLedger(
  events = [],
  {
    subjectId = 'local-subject',
    compartmentId = 'personal',
    initialAgeStatus = 'unknown',
    trialTier = 'T1',
    now = new Date().toISOString(),
    characterEnvelope = null,
    compactedCancelCheckpoints = null,
  } = {},
) {
  const rawList = Array.isArray(events) ? events : [];
  // srv5 B3 · GB2: 먼저 해당 칸의 최신 통째 삭제 완료 경계(highestFinalWipeEpoch · rawFinalWipeIndex)를 찾고,
  // 경계 이전 및 지연 도착한 구 에포크 사건을 모두 제외한 현재 에포크 사건 목록(list)에서만 가상 색인 · 메타 · 삭제 · 촉매 전이 폐포를 계산한다.
  let highestFinalWipeEpoch = 0;
  let rawFinalWipeIndex = -1;
  for (let i = 0; i < rawList.length; i++) {
    const ev = rawList[i];
    if (!ev || typeof ev !== 'object') continue;
    if (ev.subject_id && ev.subject_id !== subjectId) continue;
    if (eventCompartmentOf(ev) !== compartmentId) continue;
    if (isWipeBoundaryKind(ev.kind)) {
      const evEpoch = wipeBoundaryEpochOf(ev);
      if (!Number.isFinite(evEpoch)) continue;
      // B2 · sync6 CB1: 세대 >= 1은 지연 중복 wipe_finalized가 중간 사건을 잘라내지 않게 최초 경계(>)를 유지하고, 세대 미기재 구판(0)은 마지막 파기 헤더를 경계로 쓴다
      if (rawFinalWipeIndex < 0 || evEpoch > highestFinalWipeEpoch || (evEpoch === 0 && highestFinalWipeEpoch === 0)) {
        highestFinalWipeEpoch = evEpoch;
        rawFinalWipeIndex = i;
      }
    }
  }
  const hasFinalWipe = rawFinalWipeIndex >= 0;
  // srv8 GC2: 유한하지 않은 비정상 wipe_epoch 사건은 언제나 격리(무시)한다. 확정 파기 경계가 있으면 wipe_epoch가 누락된 구판 사건은 세대 0으로 보되,
  //   기존 계약(CA5: 파기 헤더 뒤에 새로 쓰인 세대 미기재 사건은 살아남는다)과 양립하도록 최신 파기 헤더와 같거나 이른 시각의 사건과 시각 자체가 없는 사건(srv8-r2 Q26)만 오래된 사건으로 뺀다
  const finalWipeHeaderMs = hasFinalWipe ? Date.parse(rawList[rawFinalWipeIndex]?.ts || '') : NaN;
  const isStaleEpoch = ev => {
    if (isWipeBoundaryKind(ev.kind)) return !Number.isFinite(wipeBoundaryEpochOf(ev));
    const raw = ev.wipe_epoch;
    const missing = raw === undefined || raw === null || raw === '';
    const e = eventEpochOf(ev);
    if (!Number.isFinite(e)) return true;
    if (!hasFinalWipe) return false;
    // sync9 GB3 · srv9 GC3: 세대 0 구판 헤더도 헤더 시각보다 이른 사건은 낡은 사건으로 뺀다
    if (highestFinalWipeEpoch <= 0) {
      const evMs = Date.parse(ev.ts || '');
      return e === 0 && Number.isFinite(evMs) && Number.isFinite(finalWipeHeaderMs) && evMs < finalWipeHeaderMs;
    }
    if (missing) {
      const evMs = Date.parse(ev.ts || '');
      // 시각 없는 양수 세대 헤더 뒤의 세대 미기재 사건은 안전하게 뺀다
      if (!Number.isFinite(evMs) || !Number.isFinite(finalWipeHeaderMs)) return true;
      return evMs <= finalWipeHeaderMs;
    }
    return e < highestFinalWipeEpoch;
  };
  // srv9 GC6: 같은 세대이고 헤더 시각보다 늦게 쓰였는데 헤더보다 앞에 동기화된 새 사건(헤더 바로 뒤에 접는다)
  const isEarlySyncedCurrent = (ev, i) => i < rawFinalWipeIndex && highestFinalWipeEpoch > 0 && Number.isFinite(finalWipeHeaderMs)
    && !isWipeBoundaryKind(ev.kind) && ev.kind !== 'compacted_checkpoint'
    && ev.wipe_epoch !== undefined && ev.wipe_epoch !== null && ev.wipe_epoch !== '' && eventEpochOf(ev) === highestFinalWipeEpoch
    && Date.parse(ev.ts || '') > finalWipeHeaderMs;
  // srv7 Carbon C2: 최신 파기 경계(rawFinalWipeIndex) 이전 rawList의 영구 아동 동결(under_14_confirmed·minor_under_14)과 본인인증 전 minor_relocked를 선스캔해 통째 삭제로 보호가 풀리지 않게 한다
  let preWipeUnder14Frozen = initialAgeStatus === 'minor_under_14';
  let preWipeMinorRelocked = false;
  // srv8 GC6: 파기 전 consent_updated로 확인된 만 14~18세 연령대도 보존해 파기 후 unknown으로 내려가 성인 자기신고를 받아들이지 않게 한다
  let preWipeMinor1418 = false;
  // sync8 Carbon B3: 파기 전 만 14세 미만 확인 대기(under_14_pending)도 파기 후 초기 상태에 승계한다
  let preWipePendingUnder14 = false;
  // r2 A2: 선스캔에서 끝난 본인인증 세대를 본 재생에도 넘겨 중복 헤더가 되돌리지 못하게 한다
  let preWipeAdultVerifiedEpoch = -Infinity;
  if (hasFinalWipe) {
    // srv8 GC4 · sync8 GB1: 파기 전 스캔에서도 현재까지 본 파기 헤더 세대(activeWipeEpoch)를 따라가, 그보다 오래된 세대의 지연 adult_verified가 보호를 풀지 못하게 한다
    let activeWipeEpoch = 0;
    let activeWipeMs = NaN;
    // srv8-r2 Q2: 보호 상태를 바꾸는 모든 사건에 같은 세대 검사를 쓴다. 세대가 적히지 않은 구판 사건은 직전 파기 헤더보다 뒤 시각일 때만 지금 세대로 본다
    const inActiveGeneration = (ev, evEpoch) => {
      const raw = ev.wipe_epoch;
      if (raw === undefined || raw === null || raw === '') return activeWipeEpoch === 0 || Date.parse(ev.ts || '') > activeWipeMs;
      return Number.isFinite(evEpoch) && evEpoch >= activeWipeEpoch;
    };
    const applyPreAge = age => {
      if (typeof age !== 'string' || !Object.hasOwn(PRE_AGE_RANK, age) || PRE_AGE_RANK[age] < PRE_AGE_RANK.minor_14_18) return;
      if (age === 'minor_under_14') preWipeUnder14Frozen = true;
      if (PRE_AGE_RANK[age] > PRE_AGE_RANK[preAge]) preAge = age;
    };
    // srv8 GC7: 같은 세대에서 이미 끝난 본인인증 성인 확인을 그 세대의 지연 중복 파기 헤더가 되돌리지 않게 세대를 기억한다
    let adultVerifiedEpoch = -Infinity;
    let adultVerifiedMs = NaN;
    // r2 A2: 만 14세 미만 확인 해제(under_14_dismissed)도 끝난 세대를 기억해 구 세대 · 중복 헤더가 확인 대기를 다시 켜지 못하게 한다
    let under14DismissedEpoch = -Infinity;
    let under14DismissedMs = NaN;
    // r2 A2: 늦게 병합된 구 세대 헤더가 전한 보호를 풀 수 있는 최소 세대. 보호를 켜는 사건의 세대 판정(activeWipeEpoch)은 바꾸지 않는다
    let lateProtectEpoch = -Infinity;
    let lateProtectMs = NaN;
    const canRelease = (ev, evEpoch) => {
      const raw = ev.wipe_epoch;
      if (raw === undefined || raw === null || raw === '') return lateProtectEpoch <= 0 || Date.parse(ev.ts || '') > lateProtectMs;
      return Number.isFinite(evEpoch) && evEpoch >= lateProtectEpoch;
    };
    // sync8 Carbon B3: 파기 전 구간도 본 접기와 같은 규칙(event_deleted 반영 · 가상 색인 순서 · AGE_RANK 단조 전이 · 확인 대기 · 재잠금 · 본인인증)으로 접는다
    const PRE_AGE_RANK = { unknown: 0, adult: 1, minor_14_18: 2, minor_under_14: 3 };
    let preAge = Object.hasOwn(PRE_AGE_RANK, initialAgeStatus) ? initialAgeStatus : 'unknown';
    const preList = [];
    const lateHeaders = [];
    const lateOldHeaders = [];
    const lateCancelSources = [];
    const currentDeletedTargets = new Set();
    // sync9 GB4 · B1 · srv9 GC1: 경계 뒤에 늦게 병합된 구 세대 보호 사건도 선스캔에 넣는다
    for (let i = 0; i < rawList.length; i++) {
      const ev = rawList[i];
      if (i === rawFinalWipeIndex || !ev || typeof ev !== 'object') continue;
      if (ev.subject_id && ev.subject_id !== subjectId) continue;
      if (eventCompartmentOf(ev) !== compartmentId) continue;
      // r2 A1: 현재 세대의 삭제 · 압축 dead 기록은 헤더 앞뒤 어디에 동기화됐든, 아래에서 건너뛰기 전에 본인인증 취소 근거로 먼저 모은다
      if (!isStaleEpoch(ev)) {
        if (ev.kind === 'event_deleted' && typeof ev.payload?.target_event_id === 'string') currentDeletedTargets.add(ev.payload.target_event_id);
        else if (ev.kind === 'compacted_checkpoint') {
          for (const [cid, m] of Object.entries(ev.payload?.compacted_meta || {})) if (m?.class === 'dead' && m.kind === 'adult_verified') currentDeletedTargets.add(cid);
        }
      }
      // srv11 D1: 헤더 뒤에 접을 현재 세대 사건은 선스캔에서 빼고, 늦게 병합된 구 세대 삭제 · 압축 앵커는 본인인증 취소 근거로만 쓴다
      if (isEarlySyncedCurrent(ev, i)) continue;
      // r2 A2: 늦게 병합된 파기 헤더는 현재 세대 중복만 맨 뒤에 적용하고, 구 세대 헤더는 그 세대가 시작하는 자리에 접는다
      if (i > rawFinalWipeIndex && isWipeBoundaryKind(ev.kind)) {
        const boundaryEpoch = wipeBoundaryEpochOf(ev);
        if (boundaryEpoch === highestFinalWipeEpoch) lateHeaders.push(ev);
        else if (boundaryEpoch < highestFinalWipeEpoch) lateOldHeaders.push(ev);
        continue;
      }
      if (i > rawFinalWipeIndex && (ev.kind === 'event_deleted' || ev.kind === 'compacted_checkpoint')) {
        if (isStaleEpoch(ev)) lateCancelSources.push(ev);
        continue;
      }
      if (i > rawFinalWipeIndex && !(PRE_WIPE_PROTECTION_KINDS.has(ev.kind) && isStaleEpoch(ev)
        && (ev.kind !== 'consent_updated' || ev.payload?.age_status === 'minor_14_18' || ev.payload?.age_status === 'minor_under_14'))) continue;
      preList.push(ev);
    }
    const preDeletedIds = new Set();
    // srv8 C3: 보호·구조 사건을 겨눈 event_deleted는 파기 전 접기에서도 무시한다
    const preProtectedIds = new Set(preList.filter(ev => ev.id && PROTECTED_NON_DELETABLE_KINDS.has(ev.kind)).map(ev => ev.id));
    // 유예 중 쓴 본인인증을 파기 뒤에 지운 경우도 취소로 본다(본인인증만 대상)
    for (const ev of preList) if (ev.kind === 'adult_verified' && ev.id && currentDeletedTargets.has(ev.id)) preDeletedIds.add(ev.id);
    for (const ev of [...preList, ...lateCancelSources]) {
      if (ev.kind === 'compacted_checkpoint') {
        for (const [cid, m] of Object.entries(ev.payload?.compacted_meta || {})) if (m?.class === 'dead' && m.kind === 'adult_verified') preDeletedIds.add(cid);
      }
      if (ev.kind === 'event_deleted' && ev.purged !== true && typeof ev.payload?.target_event_id === 'string' && !preProtectedIds.has(ev.payload.target_event_id)) preDeletedIds.add(ev.payload.target_event_id);
    }
    const preVIndex = resolveVirtualIndices(preList);
    const preOrder = preList.map((_, i) => i).sort((a, b) => (preVIndex[a] - preVIndex[b]) || (a - b));
    const applyPreBoundary = (ev, late = false) => {
      const boundaryEpoch = wipeBoundaryEpochOf(ev);
      if (!Number.isFinite(boundaryEpoch)) return;
      // 같은 세대의 첫 헤더는 헤더 시각보다 늦게 끝난 해제만 지킨다(유예 중 해제 뒤의 상태를 적은 헤더일 수 있다)
      const releasedAfter = (epoch, ms) => epoch > boundaryEpoch
        || (epoch === boundaryEpoch && (late || boundaryEpoch <= activeWipeEpoch || ms > Date.parse(ev.ts || '')));
      const staleDuplicate = releasedAfter(adultVerifiedEpoch, adultVerifiedMs);
      const stalePending = staleDuplicate || releasedAfter(under14DismissedEpoch, under14DismissedMs);
      if (ev.payload?.storage_frozen_under_14 === true) preWipeUnder14Frozen = true;
      if (ev.payload?.minor_relocked === true && !staleDuplicate) preWipeMinorRelocked = true;
      if (ev.payload?.pending_under_14_confirm === true && !stalePending) preWipePendingUnder14 = true;
      // srv8-r2 Q30: 앞선 파기 헤더에 적힌 미성년 연령대도 단조 규칙으로 잇는다
      if (ev.payload?.age_status === 'minor_under_14' || !staleDuplicate) applyPreAge(ev.payload?.age_status);
      if (late) {
        const p = ev.payload;
        const protects = p?.minor_relocked === true || p?.pending_under_14_confirm === true || p?.age_status === 'minor_14_18';
        if (protects && boundaryEpoch > lateProtectEpoch) {
          lateProtectEpoch = boundaryEpoch;
          lateProtectMs = Date.parse(ev.ts || '');
        }
        return;
      }
      if (boundaryEpoch > activeWipeEpoch) {
        activeWipeEpoch = boundaryEpoch;
        activeWipeMs = Date.parse(ev.ts || '');
      }
    };
    // r2 A2: 구 세대 헤더는 같은 세대 이상의 첫 사건 바로 앞에 접는다. 세대 미기재 사건은 헤더보다 늦은 시각이면 그 세대로 본다
    lateOldHeaders.sort((a, b) => wipeBoundaryEpochOf(a) - wipeBoundaryEpochOf(b));
    const reachesGeneration = (ev, header) => {
      const headerEpoch = wipeBoundaryEpochOf(header);
      if (isWipeBoundaryKind(ev.kind)) return wipeBoundaryEpochOf(ev) >= headerEpoch;
      const raw = ev.wipe_epoch;
      if (raw === undefined || raw === null || raw === '') return headerEpoch === 0 || Date.parse(ev.ts || '') > Date.parse(header.ts || '');
      return eventEpochOf(ev) >= headerEpoch;
    };
    let nextOldHeader = 0;
    for (const i of preOrder) {
      const ev = preList[i];
      const evEpoch = eventEpochOf(ev);
      while (nextOldHeader < lateOldHeaders.length && reachesGeneration(ev, lateOldHeaders[nextOldHeader])) applyPreBoundary(lateOldHeaders[nextOldHeader++], true);
      if (isWipeBoundaryKind(ev.kind)) {
        applyPreBoundary(ev);
        continue;
      }
      // srv8 GC5: purged 처리 · 삭제된 under_14_confirmed도 건너뛰지 않고 영구 동결을 유지한다(본 접기와 같이 사건 종류만으로 충분하다)
      if (ev.kind === 'under_14_confirmed') {
        preWipeUnder14Frozen = true;
        preWipePendingUnder14 = false;
        continue;
      }
      if (!inActiveGeneration(ev, evEpoch)) continue;
      if (ev.kind === 'under_14_pending') { preWipePendingUnder14 = true; continue; }
      if (ev.kind === 'under_14_dismissed') {
        if (!canRelease(ev, evEpoch)) continue;
        preWipePendingUnder14 = false;
        const missing = ev.wipe_epoch === undefined || ev.wipe_epoch === null || ev.wipe_epoch === '';
        const dismissedEpoch = missing ? Math.max(activeWipeEpoch, lateProtectEpoch) : evEpoch;
        if (dismissedEpoch >= under14DismissedEpoch) {
          under14DismissedEpoch = dismissedEpoch;
          under14DismissedMs = Date.parse(ev.ts || '');
        }
        continue;
      }
      if (ev.purged === true || ev.payload === null || (ev.id && preDeletedIds.has(ev.id))) continue;
      const p = ev.payload && typeof ev.payload === 'object' ? ev.payload : {};
      if (ev.kind === 'consent_updated') {
        if (p.age_status && Object.hasOwn(PRE_AGE_RANK, p.age_status) && !preWipeUnder14Frozen) {
          const nextRank = PRE_AGE_RANK[p.age_status];
          const curRank = PRE_AGE_RANK[preAge] ?? 0;
          const canUpdateAge = preWipeMinorRelocked
            ? (nextRank > curRank && nextRank >= PRE_AGE_RANK.minor_14_18)
            : (preWipePendingUnder14
              ? (nextRank >= PRE_AGE_RANK.minor_14_18 && nextRank >= curRank)
              : (nextRank >= curRank || (curRank === PRE_AGE_RANK.adult && nextRank === PRE_AGE_RANK.unknown)));
          if (canUpdateAge) preAge = p.age_status;
        }
        if (preAge === 'minor_under_14') {
          preWipeUnder14Frozen = true;
          preWipePendingUnder14 = false;
        }
      } else if (ev.kind === 'minor_relocked') {
        if (!preWipeUnder14Frozen) preAge = 'minor_14_18';
        preWipeMinorRelocked = true;
      } else if (ev.kind === 'adult_verified') {
        // sync9 GB5 · B2 · srv9 GC8: 확인 대기 중 본인인증은 무시하고, 세대 미기재 인증은 직전 파기 헤더보다 늦으면 지금 세대로 본다
        const missingEpoch = ev.wipe_epoch === undefined || ev.wipe_epoch === null || ev.wipe_epoch === '';
        if (p.verified_by === 'identity_check' && !preWipeUnder14Frozen && !preWipePendingUnder14 && canRelease(ev, evEpoch)
          && (missingEpoch || (Number.isFinite(evEpoch) && evEpoch >= activeWipeEpoch))) {
          preAge = 'adult';
          preWipeMinorRelocked = false;
          const verifiedEpoch = missingEpoch ? Math.max(activeWipeEpoch, lateProtectEpoch) : evEpoch;
          if (verifiedEpoch >= adultVerifiedEpoch) {
            adultVerifiedEpoch = verifiedEpoch;
            adultVerifiedMs = Date.parse(ev.ts || '');
          }
        }
      }
    }
    while (nextOldHeader < lateOldHeaders.length) applyPreBoundary(lateOldHeaders[nextOldHeader++], true);
    // srv11 D2: 경계 뒤에 병합된 현재 세대 중복 파기 헤더의 보호 표식도 재생 전 초기 상태에 넣어, 그 앞 사건이 보호 없이 접히지 않게 한다
    //   (늦은 구 세대 보호 사건의 세대 판정을 바꾸지 않게 맨 뒤에 적용한다)
    for (const ev of lateHeaders) applyPreBoundary(ev, true);
    preWipeAdultVerifiedEpoch = adultVerifiedEpoch;
    preWipeMinor1418 = preAge === 'minor_14_18';
    if (preWipeUnder14Frozen) preWipePendingUnder14 = false;
  }
  const list = [];
  for (let i = hasFinalWipe ? rawFinalWipeIndex : 0; i < rawList.length; i++) {
    const ev = rawList[i];
    if (!ev || typeof ev !== 'object') continue;
    if (ev.subject_id && ev.subject_id !== subjectId) continue;
    if (eventCompartmentOf(ev) !== compartmentId) continue;
    if (isStaleEpoch(ev)) continue;
    list.push(ev);
    // srv9 GC6: 헤더보다 앞에 동기화된 현재 세대의 새 사건은 헤더 바로 뒤에 접는다
    //   (파기 유예 중 쓴 사건도 같은 세대 번호를 가지므로 헤더보다 이른 사건은 그대로 파기된다)
    if (i === rawFinalWipeIndex) {
      for (let j = 0; j < rawFinalWipeIndex; j++) {
        const early = rawList[j];
        if (!early || typeof early !== 'object' || !isEarlySyncedCurrent(early, j)) continue;
        if (early.subject_id && early.subject_id !== subjectId) continue;
        if (eventCompartmentOf(early) !== compartmentId) continue;
        list.push(early);
      }
    }
  }
  const finalWipeIndex = hasFinalWipe ? 0 : -1;
  // CA13/GA15: 압축 앵커가 있으면 사건별 원래 위치(가상 색인)를 복원해 전환 복원 지점 비교가 압축 전과 같게 한다.
  const vIndex = resolveVirtualIndices(list);

  // srv8-r2 Q4: 구판 압축 메타가 보호 사건(특히 under_14_confirmed)을 dead로 적었더라도 그 원본은 계속 효력을 갖는다.
  //   삭제 요청 · 취소 쌍만은 예외로 dead를 지킨다(짝이 접힌 뒤 늦게 온 요청 하나가 파기 유예를 되살리지 않게)
  const isDeadMeta = m => m && typeof m === 'object' && m.class === 'dead'
    && (!PROTECTED_NON_DELETABLE_KINDS.has(m.kind) || m.kind === 'wipe_requested' || m.kind === 'wipe_cancelled');
  // 현재 에포크의 개별 삭제 목록 및 불변 메타 색인 파악
  const deletedIds = new Set();
  const compactedDeadIds = new Set();
  const metaById = new Map();
  const deletedApprovedProposalIds = new Set();
  // srv8 GC1: 압축 메타에 dead로 기록된 사건 ID를 먼저 모아, 같은 ID의 지연 도착 원본이 압축 메타(원래 위치 · 종류)를 덮지 못하게 한다
  for (const ev of list) {
    if (ev.kind !== 'compacted_checkpoint') continue;
    for (const [cid, m] of Object.entries(ev.payload?.compacted_meta || {})) {
      if (isDeadMeta(m)) compactedDeadIds.add(cid);
    }
  }
  // srv8 C3: 보호·구조 사건 ID(압축 메타에 남은 종류 포함)는 개별 삭제 · 톰스톤 대상에서 뺀다
  const protectedIds = new Set();
  for (const ev of list) {
    if (ev.id && PROTECTED_NON_DELETABLE_KINDS.has(ev.kind)) protectedIds.add(ev.id);
    if (ev.kind !== 'compacted_checkpoint') continue;
    for (const [cid, m] of Object.entries(ev.payload?.compacted_meta || {})) {
      if (m && typeof m === 'object' && PROTECTED_NON_DELETABLE_KINDS.has(m.kind)) protectedIds.add(cid);
    }
  }
  for (let i = 0; i < list.length; i++) {
    const ev = list[i];
    if (ev.kind === 'compacted_checkpoint') {
      // 압축으로 원장에서 빠진 사건들의 불변 메타(kind · 원래 위치 · mode · proposal_id · dead)를 투명하게 되살린다.
      for (const [cid, m] of Object.entries(ev.payload?.compacted_meta || {})) {
        if (!m || typeof m !== 'object') continue;
        if (metaById.has(cid) && !(m.class === 'dead' && metaById.get(cid)?._lateOriginal === true)) continue;
        metaById.set(cid, {
          kind: m.kind,
          index: Number.isFinite(m.index) ? m.index : vIndex[i],
          ts: m.ts,
          mode: m.mode || null,
          proposal_id: m.proposal_id || null,
        });
      }
      continue;
    }
    if (ev.id) {
      const lateOriginal = compactedDeadIds.has(ev.id);
      if (!lateOriginal || !metaById.has(ev.id)) {
        metaById.set(ev.id, {
          kind: ev.kind,
          index: vIndex[i],
          ts: ev.ts,
          mode: ev.payload?.mode || ev.ref_switch_mode || null,
          proposal_id: ev.payload?.proposal_id || ev.ref_proposal_id || null,
          ...(lateOriginal ? { _lateOriginal: true } : {}),
        });
      }
    }
    if (ev.kind === 'event_deleted' && ev.payload?.target_event_id && !protectedIds.has(ev.payload.target_event_id)) {
      deletedIds.add(ev.payload.target_event_id);
      const target = metaById.get(ev.payload.target_event_id);
      if (target?.kind === 'quarantine_approved' && target.proposal_id) {
        deletedApprovedProposalIds.add(target.proposal_id);
      }
    }
  }
  // GB10 · GA5 · CB4 · srv6 C5: 물리 파기(purged) 및 압축 dead된 quarantine_approved 복구와 옵션 A category_switched 집합 수집
  const deletedOrPurgedSwitchIds = new Set();
  for (const [eid, meta] of metaById.entries()) {
    const isDead = deletedIds.has(eid) || compactedDeadIds.has(eid);
    if (meta.kind === 'quarantine_approved' && meta.proposal_id && isDead) {
      deletedApprovedProposalIds.add(meta.proposal_id);
    }
    if (meta.kind === 'category_switched' && meta.mode !== 'B' && isDead) {
      deletedOrPurgedSwitchIds.add(eid);
    }
  }
  for (const ev of list) {
    if (!ev || typeof ev !== 'object' || !ev.id) continue;
    if (ev.subject_id && ev.subject_id !== subjectId) continue;
    if (eventCompartmentOf(ev) !== compartmentId) continue;
    if ((ev.purged === true || ev.payload === null) && ev.payload_stripped_t1 !== true) {
      if (ev.kind === 'category_switched') {
        const mode = ev.payload?.mode ?? ev.ref_switch_mode ?? metaById.get(ev.id)?.mode;
        if (mode !== 'B') deletedOrPurgedSwitchIds.add(ev.id);
      } else if (ev.kind === 'quarantine_approved') {
        const propId = ev.payload?.proposal_id ?? ev.ref_proposal_id ?? metaById.get(ev.id)?.proposal_id;
        if (propId) deletedApprovedProposalIds.add(propId);
      }
    }
  }
  const compensatedSwitchIds = new Set();

  let seqCounter = 0;
  const deterministicId = tag => `${tag}-${highestFinalWipeEpoch}-${++seqCounter}`;
  const VERSION_BUMPING_KINDS = new Set([
    'category_selected', 'category_switched', 'category_switch_cancelled',
    'core_declared', 'overlay_upserted', 'overlay_deleted',
    'safe_boundary_added', 'company_sync_mirrored',
    'persona_feedback', 'persona_locked', 'persona_slow_signal', 'honorific_set',
    'weekly_confirmed', 'weekly_rolled_back',
    'topic_blocked', 'topic_unblocked',
    'quarantine_approved', 'consent_updated', 'adult_verified', 'minor_relocked',
    'company_sync_toggled', 'under_14_confirmed',
  ]);
  const CONFIRM_SEQ_BUMPING_KINDS = new Set([
    'weekly_confirmed', 'weekly_rolled_back', 'category_switch_cancelled',
  ]);

  let persona = createInitialPersonaState({
    subjectId,
    compartmentId,
    wipeEpoch: highestFinalWipeEpoch,
    now,
    idGen: deterministicId,
  });

  const state = {
    subject_id: subjectId,
    compartment_id: compartmentId,
    trial_tier: trialTier,
    memory_version: 0,
    wipe_epoch: highestFinalWipeEpoch,
    pending_wipe: null,
    age_status: preWipeUnder14Frozen
      ? 'minor_under_14'
      : ((preWipeMinorRelocked || preWipeMinor1418) && initialAgeStatus !== 'minor_under_14' ? 'minor_14_18' : initialAgeStatus),
    minor_relocked: preWipeMinorRelocked,
    pending_under_14_confirm: preWipePendingUnder14,
    storage_frozen_under_14: preWipeUnder14Frozen,
    access_quarantined: preWipeUnder14Frozen,
    sensitive_derived_consent: false,
    destination_sensitive_consents: {},
    company_sync_enabled: false,
    universal_core: {}, // slotKey -> { slot_key, value, source, status, confidence, event_id, sensitivity_tag, updated_at, source_personal_event_id }
    domain_overlays: defaultOverlayMap(), // guideDomain -> { slotKey -> entry } (도메인당 최대 6슬롯)
    forbidden_lines: [], // L2 금지선 원문(내부 필터링 전용, 외부 브리프 비노출)
    safe_boundaries: [], // 탈민감 안전 경계(예: 하체 운동 제안 제외)
    blocked_topics: {}, // topic_path -> { topic_path, reason, event_id, blocked_at }
    cooldown_topics: {}, // topic_path -> { topic_path, until, reason, event_id }
    quarantine: [], // [{ id, slot_key, claim, evidence, source, host_id, status: 'pending'|'approved'|'rejected', warning_badge, created_at }]
    outcomes: {}, // proposal_id -> { proposal_id, adopted, edit_count, recorded_at, kind: 'external_self_report' }
    explore_predictions: {}, // question_id -> { predicted_option, ts, event_id }
    explore_history: [], // [{ question_id, framing_key, outcome, ts, event_id }]
    recent_receipts: [], // 최근 기억 영수증 목록
    honorific_event_id: null,
    tombstones: [...deletedIds],
    last_delivery_by_host: {},
    card_copied_at: null,
    // srv8 GC14: 현재 card_checkpoint_id를 마지막으로 바꾼 사건 ID(주간 확정 · 되돌리기 사건의 ref_issuer_event_id로 실어 보낸다)
    card_checkpoint_issuer_event_id: null,
    persona,
    character_envelope: characterEnvelope,
    catalyst: createEmptyCatalystState(),
  };

  // GA4 · CA6 · GB9 · GC1 · srv5 B3 · GB2: 현재 에포크 사건 목록(list)에서만 촉매 전이 폐포 씨앗과 파생 톰스톤을 계산한다(구 에포크 사건 혼입 차단)
  const cascadeSeed = new Set(deletedIds);
  for (const ev of list) {
    if (ev.id && !isWipeBoundaryKind(ev.kind)
      && (ev.purged === true || (ev.payload === null && ev.payload_stripped_t1 !== true))) {
      cascadeSeed.add(ev.id);
    }
  }
  const catalystCascade = new Set(collectCascadeCatalystEventIds(list, cascadeSeed));
  // 파생 촉매 사건과 현재 에포크의 이미 물리 파기된 사건(압축 앵커의 dead 항목 포함 — stripDeletedPayloads · compactLedgerEvents 멱등성: srv3 CB4)을 톰스톤에 일관되게 싣는다
  for (const id of catalystCascade) if (!state.tombstones.includes(id)) state.tombstones.push(id);
  for (let idx = finalWipeIndex >= 0 ? finalWipeIndex : 0; idx < list.length; idx++) {
    const ev = list[idx];
    if (!ev || typeof ev !== 'object') continue;
    if (ev.subject_id && ev.subject_id !== subjectId) continue;
    if (eventCompartmentOf(ev) !== compartmentId) continue;
    if (isStaleEpoch(ev)) continue;
    if (ev.kind === 'compacted_checkpoint' && ev.payload?.compacted_meta) {
      for (const [cid, m] of Object.entries(ev.payload.compacted_meta)) {
        if (isDeadMeta(m) && !state.tombstones.includes(cid)) state.tombstones.push(cid);
      }
      continue;
    }
    if (!ev.id || PROTECTED_NON_DELETABLE_KINDS.has(ev.kind)) continue;
    if (ev.purged === true && ev.payload_stripped_t1 !== true && !state.tombstones.includes(ev.id)) {
      state.tombstones.push(ev.id);
    }
  }
  // srv8 GC15: 승인된 외부 기억 영수증(quarantine_approved)을 지우면 대응 제안 원문 사건(quarantine_proposed)도 연쇄 파기 대상(톰스톤)에 싣는다
  if (deletedApprovedProposalIds.size) {
    for (const ev of list) {
      if (!ev || typeof ev !== 'object' || ev.kind !== 'quarantine_proposed' || !ev.id) continue;
      if (ev.subject_id && ev.subject_id !== subjectId) continue;
      if (eventCompartmentOf(ev) !== compartmentId) continue;
      const qPropId = ev.payload?.proposal_id || ev.ref_proposal_id || null;
      if (qPropId && deletedApprovedProposalIds.has(qPropId) && !state.tombstones.includes(ev.id)) state.tombstones.push(ev.id);
    }
  }
  const catalystEditRatios = [];
  const l4ByTemplate = new Map();
  const bumpL4 = (proposal, eventId, ts, amount, field) => {
    if (!proposal?.template_id) return;
    const cur = l4ByTemplate.get(proposal.template_id) || {
      template_id: proposal.template_id,
      intent_enum: proposal.intent_enum || null,
      score: 0,
      low_edit_count: 0,
      used_count: 0,
      evidence_event_ids: [],
      last_at: null,
    };
    cur.score += amount;
    cur[field] += 1;
    if (eventId && !cur.evidence_event_ids.includes(eventId)) cur.evidence_event_ids.push(eventId);
    cur.last_at = ts || cur.last_at;
    l4ByTemplate.set(proposal.template_id, cur);
  };
  // GA11: 의존 대상이 아직 접히지 않은 촉매 사건 대기열 · GA12: 같은 (proposal_id, branch_id) 보조 초안 → 정본 초안
  const parkedCatalyst = [];
  const draftAlias = new Map();
  // GA13: 현재 에포크의 제안 시각(개별 삭제로 파기된 제안 포함, proposal_id 기준 1건)
  const weeklyProposedTs = new Map();
  const resetCatalyst = () => {
    state.catalyst = createEmptyCatalystState();
    catalystEditRatios.length = 0;
    l4ByTemplate.clear();
    parkedCatalyst.length = 0;
    draftAlias.clear();
    weeklyProposedTs.clear();
  };
  const findProposal = id => state.catalyst.proposals.find(x => x.proposal_id === id) || null;
  const resolveDraft = (proposalId, draftId) => {
    const canonical = draftAlias.get(draftId) || draftId;
    return state.catalyst.active_drafts.find(d => d.draft_id === canonical && d.proposal_id === proposalId) || null;
  };
  const storedMetricOk = v => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));
  /**
   * 촉매 사건 1건을 접는다. 의존 대상(제안 · 초안)이 아직 없으면 false(미룸), 반영했거나 영구히 무시할 사건이면 true.
   * 유효 변경이 일어나면 memory_version을 올린다(CA8).
   */
  const applyCatalystEvent = (cev, p, { finalPass = false, orderIdx = Infinity } = {}) => {
    // srv6 C4 · srv6-r2 CA6 · GA3 · Carbon #4 · srv7 Carbon C4: 대기 중인 catalyst_dismissed 뒤의 초안은 그 기각보다 앞선 사용 완료·수정이 정확히 해당 draft_id를 기다릴 때만 통과시킨다
    if (!finalPass && cev.kind !== 'catalyst_proposed' && cev.kind !== 'catalyst_dismissed' && p.proposal_id) {
      const earlierDismiss = parkedCatalyst.find(item => item.orderIdx < orderIdx && item.p?.proposal_id === p.proposal_id && item.ev.kind === 'catalyst_dismissed');
      if (earlierDismiss) {
        const unlocksEarlierAction = cev.kind === 'catalyst_draft_generated'
          && typeof p.draft_id === 'string' && p.draft_id.length > 0
          && parkedCatalyst.some(item => item.orderIdx < earlierDismiss.orderIdx
            && item.p?.proposal_id === p.proposal_id
            && (item.ev.kind === 'catalyst_used' || item.ev.kind === 'catalyst_draft_edited')
            && item.p?.draft_id === p.draft_id);
        if (!unlocksEarlierAction) return false;
      }
    }
    switch (cev.kind) {
      case 'catalyst_proposed': {
        if (!p.proposal_id || !p.template_id) return true;
        if (findProposal(p.proposal_id)) return true;
        const sources = Array.isArray(p.source_event_ids) ? p.source_event_ids.filter(id => typeof id === 'string') : [];
        state.catalyst.proposals.push({
          proposal_id: p.proposal_id,
          template_id: p.template_id,
          intent_enum: p.intent_enum || null,
          title: p.title || '',
          reason_line: p.reason_line || '',
          reason_basis: Array.isArray(p.reason_basis) ? p.reason_basis.filter(x => typeof x === 'string') : (typeof p.reason_basis === 'string' ? p.reason_basis : []),
          source_event_ids: sources,
          branches: Array.isArray(p.branches) ? p.branches : [],
          estimated_time_min: Number.isFinite(Number(p.estimated_time_min)) ? Number(p.estimated_time_min) : null,
          estimated_cost_note: p.estimated_cost_note || '',
          done_criteria: p.done_criteria || '',
          status: 'proposed',
          accepted_branch_id: null,
          proposed_at: cev.ts,
          event_id: cev.id,
        });
        state.catalyst.funnel.proposed += 1;
        state.memory_version += 1;
        return true;
      }
      case 'catalyst_accepted': {
        const prop = findProposal(p.proposal_id);
        if (!prop) return !p.proposal_id;
        // GB13 · GC8 · C6 · CC3 · GB7 · srv3 GB8: 기각 · 이미 수락 집계 완료된 제안의 중복 수락은 막되, 초안 생성 · 사용 완료가 먼저 도착한 역순 병합의 최초 수락은 상태를 보존한 채 1회 인정한다
        if (prop.status === 'dismissed' || prop._accepted_recorded === true) return true;
        prop._accepted_recorded = true;
        if (prop.status === 'proposed') prop.status = 'accepted';
        prop.accepted_branch_id = prop.accepted_branch_id || p.branch_id || null;
        state.catalyst.funnel.accepted += 1;
        state.memory_version += 1;
        return true;
      }
      case 'catalyst_draft_generated': {
        const prop = findProposal(p.proposal_id);
        if (!prop) return !p.proposal_id;
        // C6: 사용 완료 · 기각된 제안에는 오프라인 중복 초안을 더 붙이지 않는다
        if (prop.status === 'dismissed' || prop.status === 'used' || !p.draft_id || typeof p.draft_text !== 'string') return true;
        if (state.catalyst.active_drafts.some(d => d.draft_id === p.draft_id) || draftAlias.has(p.draft_id)) return true;
        const branchId = p.branch_id || cev.ref_branch_id || prop.accepted_branch_id || null;
        // GA3 · GA12: 두 기기가 같은 갈래 초안을 따로 만들었으면 먼저 접힌 1개를 정본으로 두고 보조 ID는 alias_draft_ids에도 남긴다
        const twin = branchId ? state.catalyst.active_drafts.find(d => d.proposal_id === p.proposal_id && d.branch_id === branchId) : null;
        if (twin) {
          draftAlias.set(p.draft_id, twin.draft_id);
          if (!Array.isArray(twin.alias_draft_ids)) twin.alias_draft_ids = [];
          if (!twin.alias_draft_ids.includes(p.draft_id)) twin.alias_draft_ids.push(p.draft_id);
          return true;
        }
        state.catalyst.active_drafts.push({
          draft_id: p.draft_id,
          alias_draft_ids: [],
          proposal_id: p.proposal_id,
          template_id: prop.template_id,
          branch_id: branchId,
          title: p.draft_title || prop.title,
          original_text: p.draft_text,
          text: p.draft_text,
          edits: [],
          used: false,
          generated_at: cev.ts,
          event_id: cev.id,
        });
        if (prop.status === 'proposed' || prop.status === 'accepted') prop.status = 'drafted';
        state.catalyst.funnel.draft_generated += 1;
        state.memory_version += 1;
        return true;
      }
      case 'catalyst_draft_edited': {
        const draft = resolveDraft(p.proposal_id, p.draft_id);
        if (!draft) {
          const prop = findProposal(p.proposal_id);
          return !p.proposal_id || !p.draft_id || prop?.status === 'dismissed';
        }
        // GA2 · C6: 사용 완료(used)된 초안이나 제안에는 다른 기기의 뒤늦은 수정 사건이 병합돼도 확정 본문을 덮지 않는다
        const prop = findProposal(p.proposal_id);
        if (draft.used || prop?.status === 'used' || prop?.status === 'dismissed') return true;
        // CA5: 저장된 수정 거리가 있으면 그대로 쓰고(0..1 클램핑), 없을 때만 다시 계산한다
        const stored = storedMetricOk(p.edit_distance) && storedMetricOk(p.edit_ratio)
          ? { edit_distance: Math.max(0, Number(p.edit_distance)), edit_ratio: Math.min(1, Math.max(0, Number(p.edit_ratio))) }
          : null;
        let metrics;
        if (typeof p.edited_text === 'string') {
          // A4 · CA6 · GA3 · srv7 GB3: T1에서는 고위험 · 경미 컨디션(근육통) · 건강/가족 민감 원문이 든 수정본을 접지 않는다
          // srv8 C2: T2에서도 고위험 · 비밀/PII는 언제나 막고, 건강 · 가족 민감 원문은 quarantine_approved와 같은 조건(회사 칸 · 미성년/재잠금 · 비성인 가족)으로 막는다.
          //   재잠금(minor_relocked)이면 연령 상태와 무관하게 미성년 규칙('minor_14_18')으로 게이트를 돌린다
          const normEdit = p.edited_text.normalize('NFKC');
          const effectiveAgeStatus = state.minor_relocked === true && state.age_status !== 'minor_under_14' ? 'minor_14_18' : state.age_status;
          const editGate = runDeterministicGate({ text: normEdit, channel: 'in_app', ageStatus: effectiveAgeStatus });
          if (editGate.blocked_high_risk === true || SECRET_OR_PII_RE.test(normEdit)) return true;
          const editHealthRaw = HEALTH_SENSITIVE_RAW_RE.test(normEdit);
          const editFamilyRaw = FAMILY_PRIVATE_SENSITIVE_RE.test(normEdit);
          if (trialTier !== 'T2') {
            if (editGate.sensitivity_tag === 'sensitive_raw' || editHealthRaw || editFamilyRaw) return true;
          } else {
            const editMinorLocked = effectiveAgeStatus === 'minor_14_18' || effectiveAgeStatus === 'minor_under_14' || state.minor_relocked === true;
            if ((editHealthRaw || editFamilyRaw) && (compartmentId === 'company' || editMinorLocked)) return true;
            if ((editHealthRaw || editFamilyRaw) && state.age_status !== 'adult') return true;
          }
          metrics = stored || computeDraftEditMetrics(draft.original_text, p.edited_text);
          draft.text = p.edited_text;
        } else if (p.compressed === true && stored) {
          metrics = stored;
        } else {
          return true;
        }
        draft.edits.push({ event_id: cev.id, ts: cev.ts, edit_distance: metrics.edit_distance, edit_ratio: metrics.edit_ratio, ...(p.compressed === true ? { compressed: true } : {}) });
        if (draft.edits.length > 10) draft.edits = draft.edits.slice(-10);
        catalystEditRatios.push(metrics.edit_ratio);
        state.catalyst.funnel.edited += 1;
        state.memory_version += 1;
        if (metrics.edit_ratio <= CATALYST_L4_EDIT_RATIO_MAX) {
          bumpL4(findProposal(draft.proposal_id), cev.id, cev.ts, 1, 'low_edit_count');
        }
        return true;
      }
      case 'catalyst_used': {
        if (p.human_confirmed !== true) return true;
        const prop = findProposal(p.proposal_id);
        const draft = resolveDraft(p.proposal_id, p.draft_id);
        if (!draft || !prop) return !p.proposal_id || !p.draft_id || prop?.status === 'dismissed';
        if (draft.used || prop.status === 'used' || prop.status === 'dismissed') return true;
        draft.used = true;
        draft.used_at = cev.ts;
        prop.status = 'used';
        state.catalyst.funnel.used += 1;
        state.memory_version += 1;
        bumpL4(prop, cev.id, cev.ts, 2, 'used_count');
        return true;
      }
      case 'catalyst_dismissed': {
        const prop = findProposal(p.proposal_id);
        if (!prop) return !p.proposal_id;
        if (prop.status === 'used' || prop.status === 'dismissed') return true;
        // srv5 GC4 · srv6 GC6: 같은 제안에 자기보다 먼저 도착해 초안을 기다리는 catalyst_used · catalyst_draft_edited만 기다려 원장 순서를 지킨다
        if (!finalPass && parkedCatalyst.some(item => item.orderIdx < orderIdx && item.p?.proposal_id === p.proposal_id && (item.ev.kind === 'catalyst_used' || item.ev.kind === 'catalyst_draft_edited'))) {
          return false;
        }
        prop.status = 'dismissed';
        prop.dismissed_at = cev.ts;
        // A6: 기각된 제안의 초안은 즉시 활성 목록에서 뺀다
        state.catalyst.active_drafts = state.catalyst.active_drafts.filter(d => d.proposal_id !== p.proposal_id);
        state.catalyst.funnel.dismissed += 1;
        state.memory_version += 1;
        return true;
      }
      default:
        return true;
    }
  };
  const drainParkedCatalyst = () => {
    let progressed = true;
    while (progressed && parkedCatalyst.length) {
      parkedCatalyst.sort((a, b) => a.orderIdx - b.orderIdx);
      progressed = false;
      for (let k = 0; k < parkedCatalyst.length; k++) {
        const item = parkedCatalyst[k];
        if (applyCatalystEvent(item.ev, item.p, { orderIdx: item.orderIdx })) {
          parkedCatalyst.splice(k, 1);
          progressed = true;
          // srv4 GB4: 선행 대기 사건의 의존성이 막 풀렸을 수 있으므로 매번 k = 0부터 다시 훑어 원장 순서를 엄격히 보존한다
          break;
        }
      }
    }
  };

  // finalWipeIndex 이후 사건부터 순차 접기
  const cancelCheckpoints = Array.isArray(compactedCancelCheckpoints)
    ? compactedCancelCheckpoints.filter(cp => cp && typeof cp === 'object' && typeof cp.card_checkpoint_id === 'string' && cp.card_checkpoint_id)
    : [];
  const appliedCancelCp = new Set();
  const knownEventIdsInEpoch = new Set();
  for (let idx = finalWipeIndex >= 0 ? finalWipeIndex : 0; idx < list.length; idx++) {
    const ev = list[idx];
    if (!ev || typeof ev !== 'object') continue;
    if (ev.subject_id && ev.subject_id !== subjectId) continue;
    if (eventCompartmentOf(ev) !== compartmentId) continue;
    if (isStaleEpoch(ev)) continue;
    if (ev.id) knownEventIdsInEpoch.add(ev.id);
    if (ev.kind === 'compacted_checkpoint' && ev.payload?.compacted_meta) {
      for (const cid of Object.keys(ev.payload.compacted_meta)) knownEventIdsInEpoch.add(cid);
    }
  }
  // srv8-r2 · sync8-r2: 취소가 끝난 wipe_id. 같은 요청이 늦게 다시 와도 유예를 되살리지 않고, 확정되지 않은 세대의 새 요청은 막지 않는다
  // srv11 D3: 값은 취소 시각(ms)이다. 효력이 확정된 취소는 -Infinity, 요청보다 먼저 도착한 취소는 가장 이른 시각을 적어 요청이 올 때 유예 기한과 견준다
  const cancelledWipeIds = new Map();
  const applyCancelCp = cp => {
    if (appliedCancelCp.has(cp)) return;
    if (Number(cp.wipe_epoch ?? 0) !== highestFinalWipeEpoch) return;
    if (cp.confirm_seq !== undefined && Number(cp.confirm_seq) !== state.persona.confirm_seq) return;
    appliedCancelCp.add(cp);
    // sync9 GB8: 압축된 취소의 wipe_id도 취소 완료로 되살린다
    const cpWipeId = normWipeId(cp.wipe_id);
    if (cpWipeId) cancelledWipeIds.set(cpWipeId, -Infinity);
    // GB9 · sync7 GB5: 압축된 취소 쌍이 올렸던 미확정 wipe_epoch(target_wipe_epoch)와 전환 복원 지점 무효화를 목표 에포크 동일 여부와 무관하게 복원한다
    const cpTargetEpoch = Number(cp.target_wipe_epoch);
    if (Number.isFinite(cpTargetEpoch) && cpTargetEpoch > state.wipe_epoch) {
      state.wipe_epoch = cpTargetEpoch;
      state.persona.wipe_epoch = cpTargetEpoch;
      if (state.persona.last_confirmed_checkpoint) state.persona.last_confirmed_checkpoint.wipe_epoch = cpTargetEpoch;
    }
    if (state.persona.pre_switch_checkpoint) state.persona.pre_switch_checkpoint.valid = false;
    state.persona.card_checkpoint_id = cp.card_checkpoint_id;
    if (state.persona.last_confirmed_checkpoint) {
      state.persona.last_confirmed_checkpoint.card_checkpoint_id = cp.card_checkpoint_id;
    }
  };
  const applyCancelAfter = evId => {
    if (!cancelCheckpoints.length) return;
    for (const cp of cancelCheckpoints) {
      if ((evId === null && !cp.after_event_id) || (evId !== null && cp.after_event_id === evId)) {
        applyCancelCp(cp);
      }
    }
  };
  // GA6 · GB10: 앵커 사건이 원장에서 완전히 사라진 압축 취소 체크포인트는 그 시각(ts) 직전 위치에 맞춰 적용한다
  const applyUnanchoredBeforeTs = evTs => {
    if (!cancelCheckpoints.length) return;
    const evMs = Date.parse(evTs || '');
    if (!Number.isFinite(evMs)) return;
    for (const cp of cancelCheckpoints) {
      if (appliedCancelCp.has(cp) || !cp.after_event_id || knownEventIdsInEpoch.has(cp.after_event_id)) continue;
      const cpMs = Date.parse(cp.ts || '');
      if (Number.isFinite(cpMs) && cpMs <= evMs) applyCancelCp(cp);
    }
  };
  // A7: 파기 이력이 없는 칸(finalWipeIndex < 0)만 루프 진입 전 after_event_id === null 체크포인트를 적용하고,
  // 파기 헤더가 있는 칸은 wipe_header 초기화 직후 적용해 초기화에 덮어쓰이지 않게 한다
  if (finalWipeIndex < 0) applyCancelAfter(null);

  const startIdx = finalWipeIndex >= 0 ? finalWipeIndex : 0;
  // srv8 GC7: 이번 재생에서 본인인증 성인 확인(identity_check)이 끝난 세대
  let adultVerifiedAtEpoch = preWipeAdultVerifiedEpoch;
  let lastFoldedEventId = null;
  let lastReissueTsMs = -Infinity;
  // srv4 Carbon B2: 같은 세대 오프라인 복수 wipe_requested를 wipe_id별로 추적해 한쪽 취소로 미취소 유예가 풀리지 않게 한다
  const activePendingWipes = [];
  // srv4 GB3: 압축 앵커에 흡수된 사건의 가상 색인(m.index)에 맞춰 취소 체크포인트를 원래 순서대로 발동한다
  const pendingCancelByVIdx = [];
  let pendingCancelOrder = 0;
  const flushPendingCancelsBefore = nextVIdx => {
    if (!pendingCancelByVIdx.length) return;
    pendingCancelByVIdx.sort((a, b) => a.targetVIdx - b.targetVIdx || a.order - b.order);
    while (pendingCancelByVIdx.length && pendingCancelByVIdx[0].targetVIdx < nextVIdx) {
      const item = pendingCancelByVIdx.shift();
      applyCancelAfter(item.cid);
    }
  };

  // srv6 GC4: 꼬리 스캔으로 과거 가상 색인을 부여받은 오프라인 병합 사건이 앞선 색인의 취소 체크포인트보다 먼저 재생되도록 가상 색인 순으로 정렬한다
  const replayIndices = [];
  for (let idx = startIdx; idx < list.length; idx++) replayIndices.push(idx);
  if (hasFinalWipe && replayIndices.length > 1) {
    const rest = replayIndices.slice(1).sort((a, b) => (vIndex[a] - vIndex[b]) || (a - b));
    replayIndices.splice(1, rest.length, ...rest);
  } else {
    replayIndices.sort((a, b) => (vIndex[a] - vIndex[b]) || (a - b));
  }
  let catalystOrderSeq = 0;
  // srv8 GC14: 재생 중 어느 사건이 card_checkpoint_id를 바꿨는지 추적한다(체크포인트 ID 문자열을 거꾸로 해석하지 않고 발급 사건을 안다)
  const checkpointIssuerById = new Map();
  let issuerPrevCkpt = state.persona?.card_checkpoint_id ?? null;
  let issuerPrevEvId = null;
  const noteCheckpointIssuer = evId => {
    const cur = state.persona?.card_checkpoint_id ?? null;
    if (cur === issuerPrevCkpt) return;
    if (cur && evId) checkpointIssuerById.set(cur, evId);
    state.card_checkpoint_issuer_event_id = evId || null;
    issuerPrevCkpt = cur;
  };

  for (const i of replayIndices) {
    noteCheckpointIssuer(issuerPrevEvId);
    issuerPrevEvId = null;
    if (lastFoldedEventId !== null) {
      applyCancelAfter(lastFoldedEventId);
      lastFoldedEventId = null;
    }
    noteCheckpointIssuer(null);
    const ev = list[i];
    if (ev && typeof ev === 'object' && typeof ev.id === 'string') issuerPrevEvId = ev.id;
    if (!ev || typeof ev !== 'object') continue;
    if (ev.subject_id && ev.subject_id !== subjectId) continue;
    if (eventCompartmentOf(ev) !== compartmentId) continue;
    // GB2 · srv4 GB2: 확정 파기(highestFinalWipeEpoch) 이후 배열에 뒤늦게 끼어든 이전 에포크(구 에포크 compacted_checkpoint 포함) 사건은 절대 재생하지 않는다
    if (isStaleEpoch(ev)) continue;

    // sync6 C5: wipe_header · wipe_finalized는 취소 체크포인트 소모 전에 먼저 처리해 비고정 취소 체크포인트가 초기화로 덮어쓰이지 않게 한다
    if (isWipeBoundaryKind(ev.kind)) {
      if (ev.id) lastFoldedEventId = ev.id;
      const evEpoch = wipeBoundaryEpochOf(ev);
      if (ev.payload?.storage_frozen_under_14 || ev.payload?.age_status === 'minor_under_14') {
        // C1: 만 14세 미만 동결 파기 헤더는 연령 · 격리 · 민감 동의 차단을 모두 함께 복원한다
        state.storage_frozen_under_14 = true;
        state.age_status = 'minor_under_14';
        state.access_quarantined = true;
        state.pending_under_14_confirm = false;
        state.sensitive_derived_consent = false;
        state.destination_sensitive_consents = {};
        isolateMinorRelationData();
      }
      // srv8 GC7: 같은 세대(또는 그 이전)의 지연 중복 파기 헤더는 그 세대에서 이미 끝난 본인인증 성인 확인(identity_check)을 되돌리지 않는다(영구 만 14세 미만 동결은 위에서 계속 보존)
      const staleDuplicateHeader = i !== startIdx && evEpoch <= state.wipe_epoch;
      // r2 A2: 구 세대 헤더의 재잠금 · 연령대는 선스캔이 세대 순서대로 접어 초기 상태에 넣었으므로 여기서 다시 적용하지 않는다
      const adultAlreadyVerifiedInGen = staleDuplicateHeader && !state.storage_frozen_under_14
        && (evEpoch < highestFinalWipeEpoch || adultVerifiedAtEpoch >= evEpoch);
      if (ev.payload?.minor_relocked && !adultAlreadyVerifiedInGen) {
        state.minor_relocked = true;
        if (state.age_status !== 'minor_under_14') state.age_status = 'minor_14_18';
        state.sensitive_derived_consent = false;
        state.destination_sensitive_consents = {};
        // sync9 GB6: 늦은 같은 세대 헤더가 전한 재잠금도 minor_relocked 사건과 똑같이 관계 학습을 격리한다
        isolateMinorRelationData();
      }
      // srv8-r2 Q30: 헤더에 적힌 만 14~18세 연령대는 단조 규칙으로 복원한다(더 강한 보호를 낮추지 않고, 같은 세대에서 끝난 본인인증을 되돌리지 않는다)
      if (ev.payload?.age_status === 'minor_14_18' && !adultAlreadyVerifiedInGen && state.age_status !== 'minor_under_14') {
        state.age_status = 'minor_14_18';
        state.sensitive_derived_consent = false;
        state.destination_sensitive_consents = {};
        isolateMinorRelationData();
      }
      // srv11 D2: 중복 헤더의 만 14세 미만 확인 대기는 선스캔이 초기 상태에 넣는다. 여기서 다시 켜면 그 뒤 이미 끝난 확인(under_14_dismissed)을 되돌리게 된다
      // B2: 현재 에포크 경계(startIdx)이거나 더 높은 세대 파기일 때만 성격·촉매·유예 상태를 초기화하고, 지연 도착한 이전/중복 세대 파기 사건은 현재 에포크 상태를 덮어쓰지 않는다
      if (i !== startIdx && evEpoch <= state.wipe_epoch) {
        continue;
      }
      state.wipe_epoch = Math.max(state.wipe_epoch, evEpoch);
      // srv9 GC1: 헤더에 적힌 만 14세 미만 확인 대기를 이어 간다
      if (ev.payload?.pending_under_14_confirm === true && !state.storage_frozen_under_14) state.pending_under_14_confirm = true;
      state.pending_wipe = null;
      activePendingWipes.length = 0;
      pendingCancelByVIdx.length = 0;
      resetCatalyst();
      state.persona = createInitialPersonaState({
        subjectId,
        compartmentId,
        wipeEpoch: state.wipe_epoch,
        now: ev.ts || now,
        idGen: deterministicId,
      });
      // A7: 파기 헤더 초기화 직후 after_event_id가 비어 있는 현재 에포크 취소 체크포인트를 복원한다
      applyCancelAfter(null);
      continue;
    }

    // srv8 GC1: 압축 메타에 이미 dead로 기록된 사건의 지연 도착 원본은 본문 · memory_version 증가분(압축 앵커가 이미 복원)을 모두 무시한다
    if (ev.id && ev.kind !== 'compacted_checkpoint' && compactedDeadIds.has(ev.id)) continue;

    flushPendingCancelsBefore(vIndex[i]);
    applyUnanchoredBeforeTs(ev.ts);
    noteCheckpointIssuer(null);
    if (ev.id) lastFoldedEventId = ev.id;

    // GA13: 현재 에포크의 제안은 개별 삭제로 파기됐어도 주간 상한 집계에 남긴다(통째 삭제 · 만 14세 미만 파기에서만 초기화)
    // srv9 GD10: 만 14세 미만 동결 · 확인 대기 · 삭제 유예 관문에 막혀 무시되는 제안은 집계하지 않는다
    if (ev.kind === 'catalyst_proposed' && !(state.storage_frozen_under_14 || state.pending_under_14_confirm || activePendingWipes.length > 0)) {
      const key = ev.payload?.proposal_id || ev.ref_proposal_id || ev.id;
      if (key && !weeklyProposedTs.has(key)) weeklyProposedTs.set(key, ev.ts);
    }

    if (ev.kind === 'compacted_checkpoint') {
      // 압축된 (삭제 대상) 판 번호 증가분은 순서와 무관한 합이므로 앵커에서 한 번에 복원한다.
      const bumps = Number(ev.payload?.memory_version_bumps);
      if (Number.isSafeInteger(bumps) && bumps > 0) state.memory_version += bumps;
      // A2 · GA6 · GA7 · srv4 GB3: 압축 앵커에 흡수된 파기 catalyst_proposed의 시각을 복원하고, 흡수된 after_event_id의 취소 체크포인트는 원래 가상 색인 위치에 맞춰 예약한다
      for (const [cid, m] of Object.entries(ev.payload?.compacted_meta || {})) {
        if (cancelCheckpoints.some(cp => cp.after_event_id === cid)) {
          if (m && typeof m === 'object' && Number.isFinite(m.index)) {
            pendingCancelByVIdx.push({ targetVIdx: m.index, cid, order: ++pendingCancelOrder });
          } else {
            applyCancelAfter(cid);
          }
        }
        if (m && typeof m === 'object' && m.kind === 'catalyst_proposed' && typeof m.ts === 'string') {
          const key = m.proposal_id || cid;
          if (key && !weeklyProposedTs.has(key)) weeklyProposedTs.set(key, m.ts);
        }
      }
      continue;
    }

    // sync3 Carbon A5 · srv5 GA9: daily_social 기여 제거 시 전역 피드백 p_core_shift · raw_p_core_step을 형제 도메인(없으면 p_core_shift_only)으로 이관해 삭제 원복을 보존한다
    function filterDailySocialPreservingPCore(list) {
      const kept = [];
      const orphaned = new Map();
      const orphanedRaw = new Map();
      for (const c of Array.isArray(list) ? list : []) {
        if (c && c.domain_id === 'daily_social') {
          if (c.kind === 'directional_feedback' && c.scope === 'global' && c.event_id) {
            const k = `${c.event_id}:${c.axis}`;
            if (typeof c.p_core_shift === 'number' && c.p_core_shift !== 0) {
              orphaned.set(k, (orphaned.get(k) || 0) + c.p_core_shift);
            }
            if (typeof c.raw_p_core_step === 'number' && c.raw_p_core_step !== 0 && !orphanedRaw.has(k)) {
              orphanedRaw.set(k, c.raw_p_core_step);
            }
          }
        } else if (c) {
          // sync6 CC4: 공유 참조 변이를 막기 위해 기여 객체를 복사한다
          kept.push({ ...c });
        }
      }
      if (orphaned.size || orphanedRaw.size) {
        const keys = new Set([...orphaned.keys(), ...orphanedRaw.keys()]);
        for (const c of kept) {
          if (c.kind === 'directional_feedback' && c.event_id) {
            const k = `${c.event_id}:${c.axis}`;
            if (keys.has(k)) {
              if (orphaned.has(k)) {
                c.p_core_shift = Math.round(((c.p_core_shift || 0) + orphaned.get(k)) * 10000) / 10000;
                orphaned.delete(k);
              }
              if (orphanedRaw.has(k) && typeof c.raw_p_core_step !== 'number') {
                c.raw_p_core_step = orphanedRaw.get(k);
                orphanedRaw.delete(k);
              }
              keys.delete(k);
            }
          }
        }
        for (const k of keys) {
          const shift = orphaned.get(k) || 0;
          const rawStep = orphanedRaw.get(k) || 0;
          if (Math.abs(shift) > 1e-9 || Math.abs(rawStep) > 1e-9) {
            const idx = k.lastIndexOf(':');
            kept.push({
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
      return kept;
    }
    function isolateMinorRelationData() {
      state.domain_overlays.relation_values = {};
      // srv9 GD2: 가족 사생활 원문(sensitive_raw 꼬리표 · 가족 민감 표현)을 담은 기본 기억도 함께 비운다
      for (const [k, entry] of Object.entries(state.universal_core || {})) {
        if (entry?.sensitivity_tag === 'sensitive_raw' || FAMILY_PRIVATE_SENSITIVE_RE.test(String(entry?.value ?? '').normalize('NFKC'))) delete state.universal_core[k];
      }
      const zeroSocial = Object.fromEntries(Object.keys(state.persona.deltas.daily_social).map(a => [a, 0]));
      state.persona.deltas.daily_social = { ...zeroSocial };
      if (state.persona.auto_deltas?.daily_social) state.persona.auto_deltas.daily_social = { ...zeroSocial };
      // sync5 GA2: 미성년 격리 시 관계 학습이 올린 domain_interactions.daily_social도 현재 상태와 모든 체크포인트에서 0으로 되돌려 응답 톤 잔류를 막는다
      if (state.persona.domain_interactions) state.persona.domain_interactions.daily_social = 0;
      for (const k of Object.keys(state.persona.pending_signals || {})) {
        if (k.startsWith('daily_social:')) delete state.persona.pending_signals[k];
      }
      state.persona.delta_contributions = filterDailySocialPreservingPCore(state.persona.delta_contributions);
      if (Array.isArray(state.persona.pre_switch_checkpoint?.previous_contributions)) {
        state.persona.pre_switch_checkpoint.previous_contributions = filterDailySocialPreservingPCore(state.persona.pre_switch_checkpoint.previous_contributions);
      }
      if (state.persona.pre_switch_checkpoint?.previous_deltas?.daily_social) {
        state.persona.pre_switch_checkpoint.previous_deltas.daily_social = { ...zeroSocial };
      }
      if (state.persona.pre_switch_checkpoint?.previous_auto_deltas?.daily_social) {
        state.persona.pre_switch_checkpoint.previous_auto_deltas.daily_social = { ...zeroSocial };
      }
      if (state.persona.pre_switch_checkpoint?.previous_domain_interactions) {
        state.persona.pre_switch_checkpoint.previous_domain_interactions.daily_social = 0;
      }
      if (state.persona.pre_switch_checkpoint?.previous_last_confirmed_checkpoint?.deltas?.daily_social) {
        state.persona.pre_switch_checkpoint.previous_last_confirmed_checkpoint.deltas.daily_social = { ...zeroSocial };
      }
      if (state.persona.pre_switch_checkpoint?.previous_last_confirmed_checkpoint?.auto_deltas?.daily_social) {
        state.persona.pre_switch_checkpoint.previous_last_confirmed_checkpoint.auto_deltas.daily_social = { ...zeroSocial };
      }
      if (state.persona.pre_switch_checkpoint?.previous_last_confirmed_checkpoint?.domain_interactions) {
        state.persona.pre_switch_checkpoint.previous_last_confirmed_checkpoint.domain_interactions.daily_social = 0;
      }
      if (state.persona.last_confirmed_checkpoint?.deltas?.daily_social) {
        state.persona.last_confirmed_checkpoint.deltas.daily_social = { ...zeroSocial };
      }
      if (state.persona.last_confirmed_checkpoint?.auto_deltas?.daily_social) {
        state.persona.last_confirmed_checkpoint.auto_deltas.daily_social = { ...zeroSocial };
      }
      if (state.persona.last_confirmed_checkpoint?.domain_interactions) {
        state.persona.last_confirmed_checkpoint.domain_interactions.daily_social = 0;
      }
      // sync9 GB7: daily_social 단방향 가드(현재 · 전환 복원 지점)도 풀어 0.55 하한이 남거나 전환 취소로 되살아나지 않게 한다
      for (const g of [state.persona.guards, state.persona.pre_switch_checkpoint?.previous_guards]) {
        if (g?.floor?.daily_social) g.floor.daily_social = Object.fromEntries(Object.keys(g.floor.daily_social).map(a => [a, 0]));
        if (g?.ceil?.daily_social) g.ceil.daily_social = Object.fromEntries(Object.keys(g.ceil.daily_social).map(a => [a, 1]));
      }
    }

    if (ev.kind === 'under_14_confirmed') {
      // B1 · CB3: 만 14세 미만 확정 시 목적지 민감 동의와 관계 영역을 즉시 격리하고, purge: true일 때는 차단/탐색/성과/배달/유예 이력까지 전부 비운다
      state.age_status = 'minor_under_14';
      state.pending_under_14_confirm = false;
      state.storage_frozen_under_14 = true;
      state.access_quarantined = true;
      state.company_sync_enabled = false;
      state.sensitive_derived_consent = false;
      state.destination_sensitive_consents = {};
      state.memory_version += 1;
      if (ev.payload?.purge === true) {
        state.wipe_epoch += 1;
        state.pending_wipe = null;
        activePendingWipes.length = 0;
        state.universal_core = {};
        state.domain_overlays = defaultOverlayMap();
        state.forbidden_lines = [];
        state.safe_boundaries = [];
        state.blocked_topics = {};
        state.cooldown_topics = {};
        state.explore_predictions = {};
        state.explore_history = [];
        state.outcomes = {};
        state.quarantine = [];
        state.recent_receipts = [];
        state.honorific_event_id = null;
        state.last_delivery_by_host = {};
        state.card_copied_at = null;
        resetCatalyst();
        state.persona = createInitialPersonaState({
          subjectId,
          compartmentId,
          wipeEpoch: state.wipe_epoch,
          now: ev.ts || now,
          idGen: deterministicId,
        });
      } else {
        isolateMinorRelationData();
      }
      continue;
    }

    if (ev.kind === 'under_14_pending') {
      state.pending_under_14_confirm = true;
      continue;
    }

    if (ev.kind === 'under_14_dismissed') {
      state.pending_under_14_confirm = false;
      continue;
    }

    if (ev.kind === 'wipe_requested') {
      // GB2 · srv3 GB1 · srv4 Carbon B2: 두 기기가 같은 세대에서 오프라인으로 삭제를 요청해 병합된 경우 같은 target_wipe_epoch를 이중 증가시키지 않고, wipe_id별로 활성 유예를 모두 추적한다
      const rawReqEpoch = ev.payload?.target_wipe_epoch;
      const reqEpoch = rawReqEpoch !== null && rawReqEpoch !== undefined && rawReqEpoch !== '' ? Number(rawReqEpoch) : NaN;
      const explicitReq = Number.isFinite(reqEpoch) && reqEpoch > 0;
      const reqWipeId = normWipeId(ev.payload?.wipe_id);
      // srv9 GD5: finalize_at이 없거나 잘못되면 요청 시각 + 30초를 기본 유예로 쓴다
      const finalizeAt = Number.isFinite(Date.parse(ev.payload?.finalize_at)) ? ev.payload.finalize_at
        : (Number.isFinite(Date.parse(ev.ts)) ? new Date(Date.parse(ev.ts) + 30_000).toISOString() : ev.ts);
      if (reqWipeId && cancelledWipeIds.has(reqWipeId)) {
        // srv11 D3: 먼저 도착한 취소라도 유예 기한을 넘긴 취소이면 요청을 삼키지 않는다
        if (!(cancelledWipeIds.get(reqWipeId) > Date.parse(finalizeAt))) continue;
        cancelledWipeIds.delete(reqWipeId);
      }
      // srv8 GC11 · sync8-r2: 명시적 target_wipe_epoch가 현재 세대 이하이면 오래된 요청이다. 단 확정 파기 세대보다 높은 목표라면
      //   같은 세대에 활성 유예가 있는 동시 요청이거나, 앞 요청이 취소된 뒤의 새 wipe_id 요청은 같은 세대로 추적한다. 그 밖(이미 확정된 세대)은 무시한다
      if (explicitReq && reqEpoch <= state.wipe_epoch) {
        const sameGenActive = reqEpoch === state.wipe_epoch && activePendingWipes.some(w => w.target_wipe_epoch === reqEpoch);
        if (reqEpoch <= highestFinalWipeEpoch || (!sameGenActive && !reqWipeId)) continue;
      }
      const nextEpoch = explicitReq ? Math.max(state.wipe_epoch, reqEpoch) : state.wipe_epoch + 1;
      state.wipe_epoch = nextEpoch;
      state.persona.wipe_epoch = nextEpoch;
      if (state.persona.last_confirmed_checkpoint) state.persona.last_confirmed_checkpoint.wipe_epoch = nextEpoch;
      if (state.persona.pre_switch_checkpoint) state.persona.pre_switch_checkpoint.valid = false;
      const entry = {
        started_at: ev.ts,
        finalize_at: finalizeAt,
        target_wipe_epoch: nextEpoch,
        wipe_epoch: Number(ev.wipe_epoch) || 0,
        wipe_id: typeof ev.payload?.wipe_id === 'string' && ev.payload.wipe_id ? ev.payload.wipe_id : null,
      };
      const entryWipeKey = reqWipeId;
      const dupIdx = entryWipeKey ? activePendingWipes.findIndex(w => normWipeId(w.wipe_id) === entryWipeKey) : -1;
      if (dupIdx >= 0) activePendingWipes[dupIdx] = entry;
      else activePendingWipes.push(entry);
      state.pending_wipe = activePendingWipes[activePendingWipes.length - 1];
      continue;
    }

    // D1/GD5: 현재 사건의 고유 ID에 고정된 idGen을 사용해 앞선 사건 삭제가 뒤 사건의 switch_id·ckpt_id를 밀지 못하게 함!
    const evIdGen = tag => `${tag}-${highestFinalWipeEpoch}-${ev.id || vIndex[i]}`;

    if (ev.kind === 'wipe_cancelled') {
      // A8 · srv4 Carbon B2 · sync2-r2 GA2 · GA18: 활성 유예가 있으면 일치하는 요청만 해제하고, 5,000건 상한으로 대응 wipe_requested만 잘려나간 구판 원장의 합법적 wipe_cancelled도 체크포인트 재발급을 복원해 기존 주간 확정 CAS를 보존한다
      const cancelWipeId = normWipeId(ev.payload?.wipe_id);
      // sync9 GB9 · B3: 이미 취소된 wipe_id의 중복 취소는 고아 취소 복원 분기를 타지 않고 무시한다
      const cancelMs = Number.isFinite(Date.parse(ev.ts || '')) ? Date.parse(ev.ts) : -Infinity;
      if (cancelWipeId && cancelledWipeIds.has(cancelWipeId)) {
        cancelledWipeIds.set(cancelWipeId, Math.min(cancelledWipeIds.get(cancelWipeId), cancelMs));
        continue;
      }
      const rawTargetEpoch = ev.payload?.target_wipe_epoch;
      const cancelTargetEpoch = rawTargetEpoch !== null && rawTargetEpoch !== undefined && rawTargetEpoch !== '' && Number.isFinite(Number(rawTargetEpoch)) ? Number(rawTargetEpoch) : null;
      const rawEvEpoch = ev.wipe_epoch;
      const cancelEpoch = rawEvEpoch !== null && rawEvEpoch !== undefined && rawEvEpoch !== '' && Number.isFinite(Number(rawEvEpoch)) ? Number(rawEvEpoch) : null;
      if (!activePendingWipes.length) {
        if (cancelWipeId) cancelledWipeIds.set(cancelWipeId, cancelMs);
        const staleOrphan = (cancelTargetEpoch !== null && cancelTargetEpoch <= highestFinalWipeEpoch)
          || (cancelTargetEpoch === null && cancelEpoch !== null && cancelEpoch < highestFinalWipeEpoch);
        if (!staleOrphan && (cancelWipeId || cancelTargetEpoch !== null || ev.payload?.source === 'phase3' || list.some(x => x && x.kind === 'compacted_checkpoint'))) {
          // srv8 GC12 · sync8 GB5: 5,000건 압축으로 대응 wipe_requested만 잘린 단독 취소는 그 요청이 올렸던 미확정 세대(target_wipe_epoch)를
          //   state · persona · 마지막 확정 체크포인트에 함께 복원하고 전환 복원 지점을 무효화한다(요청이 남아 있던 원장과 같은 상태)
          if (cancelTargetEpoch !== null && Number.isSafeInteger(cancelTargetEpoch) && cancelTargetEpoch > highestFinalWipeEpoch) {
            if (cancelTargetEpoch > state.wipe_epoch) {
              state.wipe_epoch = cancelTargetEpoch;
              state.persona.wipe_epoch = cancelTargetEpoch;
              if (state.persona.last_confirmed_checkpoint) state.persona.last_confirmed_checkpoint.wipe_epoch = cancelTargetEpoch;
            }
            if (state.persona.pre_switch_checkpoint) state.persona.pre_switch_checkpoint.valid = false;
          }
          const reissued = evIdGen('ckpt');
          state.persona.card_checkpoint_id = reissued;
          if (state.persona.last_confirmed_checkpoint) {
            state.persona.last_confirmed_checkpoint.card_checkpoint_id = reissued;
          }
          const evMs = Date.parse(ev.ts || '');
          if (Number.isFinite(evMs)) lastReissueTsMs = Math.max(lastReissueTsMs, evMs);
        }
        continue;
      }
      // GB3 · srv3 GB1 · sync3 Carbon A4: null/빈 문자열이 Number(null)=0으로 오해되지 않게 먼저 걸러낸다
      let matchIdx = -1;
      if (cancelWipeId) {
        // srv8 GC13 · sync8 GB6: wipe_id는 소문자로 맞춰 비교하고, 구판 wipe_id 없는 유예로 폴백할 때는 세대가 정확히 같은(cancelTargetEpoch === target_wipe_epoch) 요청만 취소한다
        matchIdx = activePendingWipes.findIndex(w => normWipeId(w.wipe_id) === cancelWipeId);
        if (matchIdx < 0 && cancelTargetEpoch !== null) {
          matchIdx = activePendingWipes.findIndex(w => !w.wipe_id && cancelTargetEpoch === w.target_wipe_epoch);
        }
      } else {
        // srv5 GC1: wipe_id 없는 구판 취소 사건은 wipe_id 없는 구판 유예(!w.wipe_id)만 해제해 타 기기의 고유 wipe_id 유예를 오해제하지 않는다
        for (let wIdx = activePendingWipes.length - 1; wIdx >= 0; wIdx--) {
          const w = activePendingWipes[wIdx];
          if (w.wipe_id) continue;
          // srv8 GC13: 세대를 밝힌 구판 취소는 정확히 같은 세대의 구판 유예만 취소한다
          const targetEpochStale = cancelTargetEpoch !== null && cancelTargetEpoch !== w.target_wipe_epoch;
          const epochStale = cancelTargetEpoch === null && cancelEpoch !== null && cancelEpoch < w.wipe_epoch;
          if (!targetEpochStale && !epochStale) { matchIdx = wIdx; break; }
        }
      }
      if (matchIdx < 0) {
        if (cancelWipeId) cancelledWipeIds.set(cancelWipeId, cancelMs);
        continue;
      }
      // srv9 GD6: 유예 기한이 지난 뒤 도착한 취소는 유예를 풀지 않는다
      const matchFinalizeMs = Date.parse(activePendingWipes[matchIdx].finalize_at);
      if (Number.isFinite(matchFinalizeMs) && Date.parse(ev.ts) > matchFinalizeMs) continue;
      activePendingWipes.splice(matchIdx, 1);
      // srv11 D3: 기한을 넘겨 거절된 취소가 뒤이은 기한 내 취소를 중복으로 막지 않게, 효력이 생긴 뒤에만 완료로 적는다
      if (cancelWipeId) cancelledWipeIds.set(cancelWipeId, -Infinity);
      state.pending_wipe = activePendingWipes.length ? activePendingWipes[activePendingWipes.length - 1] : null;
      const reissued = evIdGen('ckpt');
      state.persona.card_checkpoint_id = reissued;
      if (state.persona.last_confirmed_checkpoint) {
        state.persona.last_confirmed_checkpoint.card_checkpoint_id = reissued;
      }
      const evMs = Date.parse(ev.ts || '');
      if (Number.isFinite(evMs)) lastReissueTsMs = Math.max(lastReissueTsMs, evMs);
      continue;
    }

    // 개별 삭제 사건은 항상 반영(memory_version +1, confirm_seq 유지)
    if (ev.kind === 'event_deleted') {
      const targetId = ev.payload?.target_event_id;
      state.memory_version += 1;
      if (targetId) {
        // GA6: 삭제 대상이 압축 취소 체크포인트의 앵커였다면 삭제 재발급보다 먼저 그 취소 체크포인트를 소비해 최신 삭제 재발급이 덮어쓰이지 않게 한다
        applyCancelAfter(targetId);
        const res = invalidatePersonaForDeletedEvent(state.persona, { deletedEventId: targetId, idGen: evIdGen });
        state.persona = res.state;
        // 리플레이 시 삭제 대상 본문은 이미 건너뛰었으므로 불변 메타의 kind로 성격 관련 삭제 여부를 함께 판별해 card_checkpoint_id 재발급
        // GC14: 일반 core_declared 삭제는 성격 전환 복원 지점(pre_switch_checkpoint)을 무효화하지 않는다!
        const targetMeta = metaById.get(targetId);
        const personaRelatedKinds = new Set(['persona_feedback', 'persona_slow_signal', 'category_selected', 'weekly_confirmed', 'persona_locked', 'weekly_rolled_back']);
        let didReissue = res.cardReissued === true;
        if (!res.cardReissued && (!targetMeta || personaRelatedKinds.has(targetMeta.kind))) {
          const reissued = evIdGen('ckpt');
          state.persona.card_checkpoint_id = reissued;
          if (state.persona.last_confirmed_checkpoint) {
            state.persona.last_confirmed_checkpoint.card_checkpoint_id = reissued;
          }
          didReissue = true;
        }
        if (didReissue) {
          const evMs = Date.parse(ev.ts || '');
          lastReissueTsMs = Number.isFinite(evMs) ? Math.max(lastReissueTsMs, evMs) : Number.MAX_SAFE_INTEGER;
        }
        // pre_switch_checkpoint는 전환 시점 이전 성격 사건이 삭제된 경우에만 무효화(전환 후 무관한 사건 e3 또는 일반 core_declared 삭제는 유지)
        if (
          !res.switchInvalidated &&
          targetMeta &&
          personaRelatedKinds.has(targetMeta.kind) &&
          state.persona.pre_switch_checkpoint?.valid === true &&
          Number.isFinite(state.persona.pre_switch_checkpoint._switch_event_index) &&
          targetMeta.index < state.persona.pre_switch_checkpoint._switch_event_index
        ) {
          state.persona.pre_switch_checkpoint.valid = false;
        }
        state.recent_receipts = state.recent_receipts.filter(r => r.event_id !== targetId);
      }
      continue;
    }

    // D1/GD4/GD5: 삭제된 본문 사건을 건너뛰더라도 과거 판 번호·confirm_seq 단조 증가분을 유지해 캐시 충돌 및 후속 CAS 붕괴를 방지!
    if (catalystCascade.has(ev.id)) {
      // CA8: 파기된 촉매 사건도 판 번호 단조 증가를 지킨다
      state.memory_version += 1;
      continue;
    }
    if (ev.purged === true || deletedIds.has(ev.id) || ev.payload === null) {
      // srv8 GC15: 승인 영수증 삭제로 원문이 파기된 quarantine_proposed도 같은 거절 자리를 남겨, 파기 전후 접기 결과와 재제안 차단이 같게 한다
      if (ev.kind === 'quarantine_proposed' && ev.payload_stripped_t1 !== true) {
        const qPropId = ev.ref_proposal_id || metaById.get(ev.id)?.proposal_id || null;
        if (qPropId && deletedApprovedProposalIds.has(qPropId) && !state.quarantine.some(q => q.id === qPropId)) {
          state.quarantine.push(redactedRejectedQuarantineItem(qPropId, ev));
        }
      }
      if (CATALYST_REF_KINDS.has(ev.kind)) state.memory_version += 1;
      else if (ev.payload_stripped_t1 === true) {
        // GC1: T1 가림 본문은 삭제가 아니지만 판 번호 단조 증가분은 유지한다
        if (VERSION_BUMPING_KINDS.has(ev.kind)) state.memory_version += 1;
      } else {
        // C4 · GC4 · CC5: event_deleted뿐 아니라 개인 연쇄 삭제로 purged된 회사 사본도 과거 memory_version 증가분을 유지한다
        // GB11 · CB3 · srv4 GC3 · srv6 GC5 · srv6-r2 GA22 · sync2-r2 GA3 · sync7 GB6 · Carbon B2: 물리 파기·삭제된 확정·전환취소 스텁의 CAS 검증 및 삭제된 선행 체크포인트 발급자 허용
        const switchMode = ev.payload?.mode ?? ev.ref_switch_mode ?? metaById.get(ev.id)?.mode;
        const isWeeklyStub = ev.kind === 'weekly_confirmed' || ev.kind === 'weekly_rolled_back';
        const isSwitchCancelStub = ev.kind === 'category_switch_cancelled';
        const isCasStub = (deletedIds.has(ev.id) || ev.purged === true) && (CONFIRM_SEQ_BUMPING_KINDS.has(ev.kind) || (ev.kind === 'category_switched' && switchMode !== 'B'));
        // sync9 GB14: CAS 스텁의 판 번호 증가는 스텁이 유효할 때만 올린다
        if (VERSION_BUMPING_KINDS.has(ev.kind) && !isCasStub) state.memory_version += 1;
        // sync9 CB2: 만 14세 미만 저장 중단 · 확인 대기 중에는 스텁도 상태를 바꾸지 않는다
        if (isCasStub && !(state.storage_frozen_under_14 || state.pending_under_14_confirm)) {
          let stubCasOk = ev.ref_cas_valid !== false;
          // sync9 GB13: 회사 칸에서 개인 전용 카테고리로 가는 전환 스텁은 거절한다
          const stubNextCategory = ev.kind === 'category_switched' ? ev.payload?.next_category_id : undefined;
          if (typeof stubNextCategory === 'string' && !allowedCategoriesForCompartment(compartmentId).includes(stubNextCategory)) stubCasOk = false;
          // srv8-r2 Q17: 방식이 잘못돼(명시적 null 등) 애초에 거절됐던 전환은 지운 뒤에도 confirm_seq를 올리지 않는다
          if (ev.kind === 'category_switched' && ev.payload && ev.payload.mode !== undefined && ev.payload.mode !== 'A') stubCasOk = false;
          if (stubCasOk && (isWeeklyStub || isSwitchCancelStub)) {
            const refSeq = ev.payload?.confirm_seq ?? ev.ref_confirm_seq;
            const refCkpt = ev.payload?.card_checkpoint_id ?? ev.ref_card_checkpoint_id;
            const refEpoch = ev.payload?.wipe_epoch ?? ev.ref_wipe_epoch;
            const refSwitchId = ev.payload?.switch_id ?? ev.ref_switch_id;
            // srv8-r2 · sync8-r2 Q3: 주간 확인 · 되돌리기 스텁에 CAS 메타가 하나도 없으면 삭제 전에 유효했는지 알 수 없으므로 효력을 주지 않는다(무효 확인이 삭제 뒤 되살아나지 않게)
            const hasAnyCasRef = typeof refSeq === 'number' || typeof refEpoch === 'number' || (typeof refCkpt === 'string' && refCkpt !== '');
            if (isWeeklyStub && ev.ref_cas_valid !== true && !hasAnyCasRef) stubCasOk = false;
            // sync9 GB11: 구판 주간 확인 스텁은 ref_cas_valid가 참이거나 세 CAS 값이 모두 있어야 한다
            if (ev.kind === 'weekly_confirmed' && ev.ref_cas_valid !== true
              && !(typeof refSeq === 'number' && typeof refEpoch === 'number' && typeof refCkpt === 'string' && refCkpt)) stubCasOk = false;
            if (typeof refSeq === 'number' && refSeq !== state.persona.confirm_seq) stubCasOk = false;
            if (typeof refEpoch === 'number' && refEpoch !== state.persona.wipe_epoch) stubCasOk = false;
            if (isWeeklyStub && typeof refCkpt === 'string' && refCkpt && !matchesCardCheckpoint(state.persona, refCkpt) && ev.ref_cas_valid !== true) {
              // sync7 Carbon B2: 선행 체크포인트 발급 사건(category_selected·persona_slow_signal·persona_locked 등)이 함께 삭제되어 refCkpt를 낸 원본 사건이 살아 있지 않을 때는 confirm_seq·wipe_epoch 일치 기준으로 유효성을 인정한다
              const issuedByDeletedOrMissingPred = (() => {
                const isLiveId = id => list.some(x => x && x.id === id && x.purged !== true && !deletedIds.has(x.id) && x.payload !== null && !compactedDeadIds.has(x.id));
                const isKnownId = id => knownEventIdsInEpoch.has(id) || metaById.has(id);
                // srv8 GC14: 발급 사건을 불변 메타(ref_issuer_event_id)로 아는 새 사건은 그 사건이 삭제 · 파기됐거나 원장에서 사라졌을 때만 인정한다
                const explicitIssuer = safeRefId(ev.ref_issuer_event_id) || safeRefId(ev.payload?.card_checkpoint_issuer_event_id);
                if (explicitIssuer) {
                  return deletedIds.has(explicitIssuer) || compactedDeadIds.has(explicitIssuer) || !isLiveId(explicitIssuer);
                }
                // srv8 GC14: 이번 재생에서 살아 있는 사건이 발급한 체크포인트면 발급자가 살아 있으므로 진짜 CAS 불일치다
                if (checkpointIssuerById.has(refCkpt)) return false;
                for (const [eid, meta] of metaById.entries()) {
                  if (!(deletedIds.has(eid) || compactedDeadIds.has(eid))) continue;
                  if (['category_selected', 'persona_slow_signal', 'persona_locked'].includes(meta.kind)) {
                    if (refCkpt.endsWith(`-${eid}`)) return true;
                    // persona 신형 사건 기반 재발급 ID(ckpt-<세대>-<확정순번>-<l|d><16자리 해시>) 대조
                    const h = checkpointEventHash(eid);
                    if (new RegExp(`^ckpt-\\d+-\\d+-[a-z]${h}$`).test(refCkpt)) return true;
                    // 구판 꼬리(-24자) 대조 읽기 호환
                    const suffix = String(eid).replace(/[^A-Za-z0-9_-]/g, '').slice(-24);
                    if (suffix && refCkpt.endsWith(suffix)) return true;
                  }
                }
                // srv8 GC14: 구판 ckpt-<세대>-[<순번>-]<꼬리> 문자열은 꼬리 전체가 원장 사건 ID인지 먼저 확인하고, 아닐 때만 s · l · d 접두사를 떼어 본다
                const mCkpt = /^ckpt-\d+-(.+)$/.exec(refCkpt);
                if (!mCkpt) return false;
                const tails = [mCkpt[1]];
                const seqTail = /^\d+-(.+)$/.exec(mCkpt[1]);
                if (seqTail) tails.push(seqTail[1]);
                if (tails.some(t => isKnownId(t))) return false;
                const stripped = [];
                for (const t of tails) {
                  const pm = /^[sld](.+)$/.exec(t);
                  if (pm) stripped.push(pm[1]);
                }
                if (stripped.some(t => isKnownId(t))) return false;
                const knownIds = new Set([...knownEventIdsInEpoch, ...metaById.keys()]);
                for (const t of stripped) {
                  if (/^[0-9a-f]{16}$/.test(t)) {
                    for (const id of knownIds) if (checkpointEventHash(id) === t) return false;
                  }
                  for (const id of knownIds) {
                    const suffix = String(id).replace(/[^A-Za-z0-9_-]/g, '').slice(-24);
                    if (suffix && suffix === t) return false;
                  }
                }
                const candidates = [...tails, ...stripped];
                return candidates.some(t => /^[A-Za-z0-9._-]+$/.test(t) && !/^\d+$/.test(t)) && !candidates.every(t => /^\d+(?:-\d+)*$/.test(t));
              })();
              if (!issuedByDeletedOrMissingPred) stubCasOk = false;
            }
            if (isSwitchCancelStub && typeof refSwitchId === 'string' && refSwitchId && compensatedSwitchIds.has(refSwitchId)) {
              stubCasOk = false;
            }
            // sync8 GB4 · Carbon B2: 전환 취소 스텁도 살아 있는 취소와 같이 필수 CAS 필드(confirm_seq · wipe_epoch · switch_id)가 있고,
            //   switch_id가 활성 pre_switch_checkpoint 또는 아직 보상되지 않은 삭제 · 파기 전환과 맞을 때만 confirm_seq를 올리고 카드를 재발급한다
            if (stubCasOk && isSwitchCancelStub) {
              if (typeof refSeq !== 'number' || typeof refEpoch !== 'number' || typeof refSwitchId !== 'string' || !refSwitchId) {
                stubCasOk = false;
              } else {
                const snap = state.persona.pre_switch_checkpoint;
                const activeMatch = snap?.valid === true && snap.switch_id === refSwitchId;
                const matchedDelSwitch = activeMatch ? null : [...deletedOrPurgedSwitchIds].find(swId => refSwitchId === `switch-${highestFinalWipeEpoch}-${swId}`
                  && !compensatedSwitchIds.has(swId)
                  && (!metaById.has(swId) || metaById.get(swId).index < vIndex[i]));
                // sync9 GB12: 구판 전환 취소 스텁도 7일 유예 만료(revert_deadline) 뒤면 효력이 없다
                const deadlineRaw = ev.payload?.revert_deadline ?? ev.ref_revert_deadline ?? (activeMatch ? snap.expires_at : null);
                let deadlineMs = Date.parse(deadlineRaw || '');
                if (!Number.isFinite(deadlineMs) && matchedDelSwitch) deadlineMs = Date.parse(metaById.get(matchedDelSwitch)?.ts || '') + 7 * 24 * 60 * 60 * 1000;
                const pastDeadline = Number.isFinite(deadlineMs) && Date.parse(ev.ts || '') > deadlineMs;
                if ((!activeMatch && !matchedDelSwitch) || pastDeadline) stubCasOk = false;
                else if (matchedDelSwitch) compensatedSwitchIds.add(matchedDelSwitch);
              }
            }
            if (stubCasOk && isSwitchCancelStub && typeof refSwitchId === 'string' && refSwitchId) {
              compensatedSwitchIds.add(refSwitchId);
            }
          }
          if (stubCasOk) {
            if (VERSION_BUMPING_KINDS.has(ev.kind)) state.memory_version += 1;
            state.persona.confirm_seq += 1;
            const stubCkptId = evIdGen('ckpt');
            state.persona.card_checkpoint_id = stubCkptId;
            if (ev.kind === 'weekly_confirmed') {
              state.persona.last_shown_drift_key = null;
              for (const c of state.persona.delta_contributions || []) {
                if (c.confirmed_at_seq === undefined) c.confirmed_at_seq = state.persona.confirm_seq;
              }
              state.persona.last_confirmed_checkpoint = {
                ...(state.persona.last_confirmed_checkpoint || {}),
                card_checkpoint_id: stubCkptId,
                confirm_seq: state.persona.confirm_seq,
                wipe_epoch: state.persona.wipe_epoch,
                category_id: state.persona.active_chat_category_id,
                deltas: JSON.parse(JSON.stringify(state.persona.deltas || {})),
                auto_deltas: JSON.parse(JSON.stringify(state.persona.auto_deltas || {})),
                domain_interactions: { ...(state.persona.domain_interactions || {}) },
                // sync9 GB15: 확인 스냅샷과 근거 사건도 지금 값으로 맞춘다
                p_long_snapshot: Object.fromEntries(Object.keys(state.persona.deltas || {}).map(d => [d, computeEffectivePersona(state.persona, { domainId: d }).p_long])),
                source_event_ids: [...new Set((state.persona.delta_contributions || []).flatMap(c => c.source_event_ids || (c.event_id ? [c.event_id] : [])))],
                created_at: ev.ts,
              };
            } else if (state.persona.last_confirmed_checkpoint) {
              state.persona.last_confirmed_checkpoint.confirm_seq = state.persona.confirm_seq;
              state.persona.last_confirmed_checkpoint.card_checkpoint_id = stubCkptId;
            }
            if (ev.kind === 'category_switched' && switchMode !== 'B' && state.persona.pre_switch_checkpoint) {
              state.persona.pre_switch_checkpoint.valid = false;
            }
          }
        }
      }
      continue;
    }

    // 만 14세 미만 저장 중단/확인 대기 중에는 신규 기억 저장 사건 무시
    // srv9 GD4: 통째 삭제 유예 중에 병합된 신규 기억 사건도 같은 기준으로 무시한다
    if (state.storage_frozen_under_14 || state.pending_under_14_confirm || activePendingWipes.length > 0) {
      if (!['consent_updated', 'minor_relocked', 'wipe_requested', 'wipe_finalized'].includes(ev.kind)) {
        continue;
      }
    }

    const p = ev.payload || {};

    switch (ev.kind) {
      case 'category_selected': {
        const allowed = allowedCategoriesForCompartment(compartmentId);
        if (allowed.includes(p.category_id)) {
          // GC15/CC10/srv3 CB3: 새 시작 카테고리 적용 전 기존 호칭 하드 스위치 · 하드 잠금 축 · confirm_seq를 보존한다!
          const prevHonorific = state.persona.honorific;
          const prevLocked = JSON.parse(JSON.stringify(state.persona.locked));
          const prevDeclared = JSON.parse(JSON.stringify(state.persona.declared));
          const prevConfirmSeq = state.persona.confirm_seq || 0;
          state.persona = createInitialPersonaState({
            subjectId,
            compartmentId,
            categoryId: p.category_id,
            seedOverride: p.seed_override || null,
            pCore: state.persona.p_core,
            wipeEpoch: state.wipe_epoch,
            now: ev.ts,
            idGen: evIdGen,
          });
          state.persona.confirm_seq = prevConfirmSeq;
          if (state.persona.last_confirmed_checkpoint) state.persona.last_confirmed_checkpoint.confirm_seq = prevConfirmSeq;
          // CD5 · B4 · srv3 CB3: 명시적 본인 요청 없이 반말 무단 전환을 막고, polite 복귀와 honorific_event_id도 정확히 반영한다
          if (p.honorific === 'casual' && p.explicit_user_request === true) {
            state.persona.honorific = 'casual';
            state.honorific_event_id = ev.id;
          } else if (p.honorific === 'polite') {
            state.persona.honorific = 'polite';
            state.honorific_event_id = ev.id;
          } else {
            state.persona.honorific = prevHonorific;
          }
          state.persona.locked = prevLocked;
          state.persona.declared = prevDeclared;
          state.memory_version += 1;
          const catEvMs = Date.parse(ev.ts || '');
          if (Number.isFinite(catEvMs)) lastReissueTsMs = Math.max(lastReissueTsMs, catEvMs);
          const catName = p.category_id === 'neutral_default' ? '기본 파트너' : CATEGORY_CATALOG[p.category_id].label;
          state.recent_receipts.push({
            event_id: ev.id,
            ts: ev.ts,
            label: `시작 카테고리를 ${catName}${koreanRoParticle(catName)} 설정했습니다.`,
            kind: ev.kind,
          });
        }
        break;
      }

      case 'category_switched': {
        const allowed = allowedCategoriesForCompartment(compartmentId);
        if (!allowed.includes(p.next_category_id)) break;
        // srv8-r2 Q17: 방식이 생략된 구판만 A로 보고, 명시적 null 같은 잘못된 값은 그대로 넘겨 switchCategory가 거절하게 한다
        const switchMode = p.mode === undefined ? 'A' : p.mode;
        const res = switchCategory(state.persona, {
          nextCategoryId: p.next_category_id,
          mode: switchMode,
          seedOverride: p.seed_override || null,
          now: ev.ts,
          idGen: evIdGen,
          graceDays: p.grace_days,
        });
        if (res.ok) {
          state.persona = res.state;
          // CD3: 옵션 B 전환 시 기존 옵션 A 체크포인트의 _switch_event_index를 덮어쓰지 않는다!
          if (switchMode === 'A' && state.persona.pre_switch_checkpoint) {
            state.persona.pre_switch_checkpoint._switch_event_index = vIndex[i];
          }
          state.memory_version += 1;
          const catName = p.next_category_id === 'neutral_default' ? '기본 파트너' : CATEGORY_CATALOG[p.next_category_id].label;
          state.recent_receipts.push({
            event_id: ev.id,
            ts: ev.ts,
            label: `카테고리를 ${catName}${koreanRoParticle(catName)} 전환했습니다.`,
            kind: ev.kind,
          });
        }
        break;
      }

      case 'category_switch_cancelled': {
        const res = cancelCategorySwitch(state.persona, {
          subjectId: p.subject_id ?? subjectId,
          compartmentId: p.compartment_id ?? compartmentId,
          wipeEpoch: p.wipe_epoch,
          confirmSeq: p.confirm_seq,
          switchId: p.switch_id,
          now: ev.ts,
          idGen: evIdGen,
        });
        if (res.ok) {
          state.persona = res.state;
          if (typeof p.switch_id === 'string' && p.switch_id) compensatedSwitchIds.add(p.switch_id);
          state.memory_version += 1;
        } else if (res.code === 'CAS_MISMATCH') {
          // B7 · GA5 · CB4 · srv4 GC3: 선행 옵션 A category_switched가 개별 삭제 · 물리 파기됐을 때(앞선 1차 전환 체크포인트가 남아 있더라도),
          // 정확히 그 삭제된 전환(p.switch_id)에 대응하는 최초 1회 취소만 confirm_seq · memory_version 단조 증가를 유지하고 대체된 이전 체크포인트를 무효 상태로 지킨다
          const matchedDelSwitch = typeof p.switch_id === 'string'
            ? [...deletedOrPurgedSwitchIds].find(swId => p.switch_id === `switch-${highestFinalWipeEpoch}-${swId}`
              && !compensatedSwitchIds.has(swId)
              && (!metaById.has(swId) || metaById.get(swId).index < vIndex[i]))
            : null;
          const seqMatch = p.confirm_seq === undefined || p.confirm_seq === state.persona.confirm_seq;
          const epochMatch = p.wipe_epoch === undefined || p.wipe_epoch === state.wipe_epoch;
          if (matchedDelSwitch && seqMatch && epochMatch) {
            compensatedSwitchIds.add(matchedDelSwitch);
            state.persona.confirm_seq += 1;
            // srv5 GC3: 삭제·파기된 전환의 보상 취소도 결정론적 card_checkpoint_id를 함께 재발급해 후속 CAS와 체크포인트 일관성을 지킨다
            const reissued = evIdGen('ckpt');
            state.persona.card_checkpoint_id = reissued;
            if (state.persona.last_confirmed_checkpoint) {
              state.persona.last_confirmed_checkpoint.confirm_seq = state.persona.confirm_seq;
              state.persona.last_confirmed_checkpoint.card_checkpoint_id = reissued;
            }
            state.memory_version += 1;
            if (state.persona.pre_switch_checkpoint) state.persona.pre_switch_checkpoint.valid = false;
          }
        }
        break;
      }

      case 'core_declared':
      case 'company_sync_mirrored': {
        if (!p.slot_key || typeof p.value !== 'string' || !p.value.trim()) break;
        if (ev.kind === 'company_sync_mirrored' && !COMPANY_SYNC_WHITELIST.includes(p.slot_key)) break;
        if (p.slot_key === 'forbid_list') {
          state.forbidden_lines.push({
            event_id: ev.id,
            text: p.value.trim(),
            sensitivity_tag: ev.sensitivity_tag || 'sensitive_raw',
            ts: ev.ts,
          });
        } else if (!(p.slot_key === 'honorific' && p.value.trim() === 'casual' && p.explicit_user_request !== true)) {
          // sync9 GC10: 본인 명시 요청 없는 반말 선언은 공통 기준에 확정 기록하지 않는다
          state.universal_core[p.slot_key] = {
            slot_key: p.slot_key,
            value: p.value.trim(),
            source: ev.kind === 'company_sync_mirrored' ? 'personal_sync' : (p.source || 'self_declared'),
            status: 'confirmed',
            confidence: 1.0,
            event_id: ev.id,
            sensitivity_tag: ev.sensitivity_tag || (compartmentId === 'company' ? 'work_strength' : 'daily_taste'),
            updated_at: ev.ts,
            is_execution_push: p.is_execution_push === true,
            source_personal_event_id: ev.source_personal_event_id || p.source_personal_event_id || null,
          };
          const trimmedVal = p.value.trim();
          if (p.slot_key === 'honorific' && trimmedVal === 'casual' && p.explicit_user_request === true) {
            state.persona = setHonorific(state.persona, { mode: 'casual', explicitUserRequest: true }).state;
            state.honorific_event_id = ev.id;
          } else if (p.slot_key === 'honorific' && trimmedVal === 'polite') {
            state.persona = setHonorific(state.persona, { mode: 'polite', explicitUserRequest: true }).state;
            state.honorific_event_id = ev.id;
          }
        }
        state.memory_version += 1;
        if (ev.kind === 'core_declared') {
          state.recent_receipts.push({
            event_id: ev.id,
            ts: ev.ts,
            label: `공통 기준(${humanSlotLabel(p.slot_key)})을 저장했습니다.`,
            kind: ev.kind,
          });
        }
        break;
      }

      case 'safe_boundary_added': {
        if (p.code && p.text) {
          state.safe_boundaries = state.safe_boundaries.filter(b => b.code !== p.code);
          state.safe_boundaries.push({
            event_id: ev.id,
            code: p.code,
            text: p.text,
            sensitivity_tag: 'daily_taste',
            ts: ev.ts,
          });
          state.memory_version += 1;
          state.recent_receipts.push({
            event_id: ev.id,
            ts: ev.ts,
            label: `안전 제외 규칙(${p.text})을 저장했습니다.`,
            kind: ev.kind,
          });
        }
        break;
      }

      case 'overlay_upserted': {
        const gd = GUIDE_DOMAINS.includes(p.guide_domain) ? p.guide_domain : null;
        if (!gd || !p.slot_key || typeof p.value !== 'string' || !p.value.trim()) break;
        // 회사 칸에는 개인 생활/관계 도메인 오버레이 저장 금지
        if (compartmentId === 'company' && ['routine_life', 'daily_taste', 'relation_values'].includes(gd)) break;
        // 미성년/재잠금 또는 민감 파생 동의 철회 시 relation_values 차단(GB5)
        if (gd === 'relation_values' && (state.age_status !== 'adult' || state.minor_relocked || !state.sensitive_derived_consent)) break;
        // C5 · GC5 · srv7 Carbon C5: 이미 차단된 주제 하위의 지연 overlay_upserted 차단(비문자열 topic_path 방어)
        const overlayTopicPath = typeof p.topic_path === 'string' && p.topic_path.trim() ? p.topic_path.trim() : null;
        if (overlayTopicPath && Object.keys(state.blocked_topics).some(bp => isUnderTopicPath(overlayTopicPath, bp))) break;
        const bucket = state.domain_overlays[gd];
        const existingKeys = Object.keys(bucket);
        if (!Object.prototype.hasOwnProperty.call(bucket, p.slot_key) && existingKeys.length >= MAX_OVERLAY_SLOTS_PER_DOMAIN) {
          // 도메인당 최대 6슬롯 상한 강제: 새 키 초과 거절
          break;
        }
        bucket[p.slot_key] = {
          guide_domain: gd,
          slot_key: p.slot_key,
          value: p.value.trim(),
          source: p.source || 'self_declared',
          status: p.status || 'confirmed',
          confidence: Number.isFinite(Number(p.confidence)) ? Number(p.confidence) : 1.0,
          event_id: ev.id,
          // srv8 GC17: relation_values는 호출자가 daily_taste를 넘기거나 생략해도 최소 민감도 sensitive_derived를 강제한다
          sensitivity_tag: gd === 'relation_values'
            ? (['sensitive_derived', 'sensitive_raw', 'third_party'].includes(ev.sensitivity_tag) ? ev.sensitivity_tag : 'sensitive_derived')
            : (ev.sensitivity_tag || 'daily_taste'),
          topic_path: overlayTopicPath,
          is_execution_push: p.is_execution_push === true,
          updated_at: ev.ts,
        };
        state.memory_version += 1;
        state.recent_receipts.push({
          event_id: ev.id,
          ts: ev.ts,
          label: `${GUIDE_DOMAIN_LABELS[gd] || gd} 맞춤 설정(${humanSlotLabel(p.slot_key)})을 저장했습니다.`,
          kind: ev.kind,
        });
        break;
      }

      case 'overlay_deleted': {
        const gd = GUIDE_DOMAINS.includes(p.guide_domain) ? p.guide_domain : null;
        if (gd && p.slot_key && state.domain_overlays[gd][p.slot_key]) {
          delete state.domain_overlays[gd][p.slot_key];
          state.memory_version += 1;
        }
        break;
      }

      case 'persona_feedback': {
        const res = applyDirectionalFeedback(state.persona, {
          axis: p.axis,
          direction: p.direction,
          scope: p.scope || 'global',
          eventId: ev.id,
        });
        if (res.ok) {
          state.persona = res.state;
          state.memory_version += 1;
        }
        break;
      }

      case 'persona_locked': {
        const res = setAxisHardLock(state.persona, {
          scope: p.scope || 'global',
          axis: p.axis,
          value: p.value,
          locked: p.locked !== false,
          eventId: ev.id,
        });
        if (res.ok) {
          if (res.state?.card_checkpoint_id && res.state.card_checkpoint_id !== state.persona.card_checkpoint_id) {
            const lkMs = Date.parse(ev.ts || '');
            if (Number.isFinite(lkMs)) lastReissueTsMs = Math.max(lastReissueTsMs, lkMs);
          }
          state.persona = res.state;
          state.memory_version += 1;
        }
        break;
      }

      case 'honorific_set': {
        const res = setHonorific(state.persona, {
          mode: p.mode,
          explicitUserRequest: p.explicit_user_request === true,
        });
        if (res.ok) {
          state.persona = res.state;
          state.honorific_event_id = ev.id;
          state.memory_version += 1;
        }
        break;
      }

      case 'persona_slow_signal': {
        const res = applySlowLearningSignal(state.persona, {
          ...p,
          ageStatus: state.age_status,
          sensitiveConsent: state.sensitive_derived_consent,
          eventId: ev.id,
        });
        if (res.ok) {
          if (res.state?.card_checkpoint_id && res.state.card_checkpoint_id !== state.persona.card_checkpoint_id) {
            const slMs = Date.parse(ev.ts || '');
            if (Number.isFinite(slMs)) lastReissueTsMs = Math.max(lastReissueTsMs, slMs);
          }
          state.persona = res.state;
          if (res.applied) state.memory_version += 1;
        }
        break;
      }

      case 'weekly_confirmed': {
        const res = confirmWeeklyCard(state.persona, {
          subjectId: p.subject_id ?? subjectId,
          compartmentId: p.compartment_id ?? compartmentId,
          wipeEpoch: p.wipe_epoch,
          confirmSeq: p.confirm_seq,
          cardCheckpointId: p.card_checkpoint_id,
          now: ev.ts,
          idGen: evIdGen,
        });
        if (res.ok) {
          state.persona = res.state;
          state.memory_version += 1;
        }
        break;
      }

      case 'weekly_rolled_back': {
        const res = rollbackWeeklyCard(state.persona, {
          subjectId: p.subject_id ?? subjectId,
          compartmentId: p.compartment_id ?? compartmentId,
          wipeEpoch: p.wipe_epoch,
          confirmSeq: p.confirm_seq,
          cardCheckpointId: p.card_checkpoint_id,
          now: ev.ts,
          idGen: evIdGen,
        });
        if (res.ok) {
          state.persona = res.state;
          state.memory_version += 1;
        }
        break;
      }

      case 'sycophancy_checked': {
        state.persona = evaluateSycophancyGuard(state.persona, { sycophancyRate: p.sycophancy_rate }).state;
        break;
      }

      case 'topic_blocked': {
        const blockPath = typeof p.topic_path === 'string' && p.topic_path.trim() ? p.topic_path.trim() : null;
        if (blockPath) {
          state.blocked_topics[blockPath] = {
            topic_path: blockPath,
            reason: p.reason || 'user_strong_reject',
            event_id: ev.id,
            blocked_at: ev.ts,
          };
          // D7: 주제 차단 즉시 해당 주제의 도메인 오버레이를 비워 6슬롯 상한을 확보!
          for (const gd of GUIDE_DOMAINS) {
            for (const [k, entry] of Object.entries(state.domain_overlays[gd])) {
              if (entry.topic_path && isUnderTopicPath(entry.topic_path, blockPath)) {
                delete state.domain_overlays[gd][k];
              }
            }
          }
          state.memory_version += 1;
          const readableTopic = blockPath.split('>').pop() || blockPath;
          state.recent_receipts.push({
            event_id: ev.id,
            ts: ev.ts,
            label: `주제(${readableTopic})를 먼저 꺼내지 않도록 설정했습니다.`,
            kind: ev.kind,
          });
        }
        break;
      }

      case 'topic_unblocked': {
        const unblockPath = typeof p.topic_path === 'string' && p.topic_path.trim() ? p.topic_path.trim() : null;
        if (unblockPath && state.blocked_topics[unblockPath]) {
          delete state.blocked_topics[unblockPath];
          state.memory_version += 1;
        }
        break;
      }

      case 'topic_cooldown': {
        const coolPath = typeof p.topic_path === 'string' && p.topic_path.trim() ? p.topic_path.trim() : null;
        if (coolPath && p.until) {
          state.cooldown_topics[coolPath] = {
            topic_path: coolPath,
            until: p.until,
            reason: p.reason || 'light_skip',
            event_id: ev.id,
          };
        }
        break;
      }

      case 'explore_predicted': {
        if (p.question_id) {
          state.explore_predictions[p.question_id] = {
            predicted_option: p.predicted_option,
            framing_key: p.framing_key || 'neutral_default',
            ts: ev.ts,
            event_id: ev.id,
          };
        }
        break;
      }

      case 'explore_answered': {
        if (p.question_id) {
          state.explore_history.push({
            question_id: p.question_id,
            framing_key: p.framing_key || 'neutral_default',
            choice: p.choice || null,
            ts: ev.ts,
            event_id: ev.id,
          });
        }
        break;
      }

      case 'quarantine_proposed': {
        // B10: 동일 proposal_id 중복 적재를 막아 승인/거절 뒤 유령 pending 항목이 남지 않게 한다
        if (p.proposal_id && p.slot_key && p.claim && !state.quarantine.some(q => q.id === p.proposal_id)) {
          // CD4/GD6: 승인된 기억 영수증을 사용자가 개별 삭제한 경우 같은 제안이 검역소에 다시 '대기'로 되살아나지 않도록 dismissed 처리!
          const alreadyDismissed = deletedApprovedProposalIds.has(p.proposal_id);
          // srv8 GC15: 승인 영수증이 삭제된 제안은 claim · evidence 원문을 비우고 제안 ID와 거절 상태만 남긴다(원문 사건은 톰스톤으로 연쇄 파기)
          if (alreadyDismissed) {
            state.quarantine.push(redactedRejectedQuarantineItem(p.proposal_id, ev));
            break;
          }
          const proposalTopicPath = typeof p.topic_path === 'string' && p.topic_path.trim() ? p.topic_path.trim() : null;
          state.quarantine.push({
            id: p.proposal_id,
            event_id: ev.id,
            slot_key: p.slot_key,
            claim: p.claim,
            evidence: p.evidence || '',
            source: 'external_mcp',
            host_id: p.host_id || 'external',
            status: 'pending',
            warning_badge: true,
            created_at: ev.ts,
            ...(proposalTopicPath ? { topic_path: proposalTopicPath } : {}),
          });
        }
        break;
      }

      case 'quarantine_approved': {
        const item = state.quarantine.find(q => q.id === p.proposal_id && q.status === 'pending');
        if (item) {
          // srv8 GC16: forbid_list 제안은 guide_domain과 무관하게 항상 내부 전용 forbidden_lines로만 처리한다
          const isForbidList = item.slot_key === 'forbid_list';
          // B10: guide_domain이 명시됐는데 유효 GUIDE_DOMAINS가 아니면 universal_core로 흘리지 말고 거절한다
          if (!isForbidList && p.guide_domain !== undefined && p.guide_domain !== null && p.guide_domain !== '' && !GUIDE_DOMAINS.includes(p.guide_domain)) {
            break;
          }
          // GB8 · CB4 · srv6 C3: NFD 분해형 한글 우회까지 잡도록 NFKC 정규화 후 비밀/PII · 가족/사생활 · 건강 원사실을 모두 검사한다
          const normClaim = String(item.claim || '').normalize('NFKC');
          if (SECRET_OR_PII_RE.test(normClaim)) {
            break;
          }
          const isHealthRaw = HEALTH_SENSITIVE_RAW_RE.test(normClaim);
          const isFamilyRaw = FAMILY_PRIVATE_SENSITIVE_RE.test(normClaim);
          const isMinorLocked = state.age_status === 'minor_14_18' || state.age_status === 'minor_under_14' || state.minor_relocked === true;
          if ((isHealthRaw || isFamilyRaw) && (compartmentId === 'company' || isMinorLocked)) {
            break;
          }
          // srv9 CD1 · srv11 E1: 건강 원사실도 가족 원문과 같이 T2이면서 성인으로 확인된 때만 받는다(연령 미확정 포함 차단)
          if ((isHealthRaw || isFamilyRaw) && (trialTier !== 'T2' || state.age_status !== 'adult')) {
            break;
          }
          if (isForbidList) {
            // srv6 C3 · srv8 GC16: forbid_list 외부 제안은 외부 브리프에 노출되는 universal_core · 도메인 오버레이 대신 내부 전용 forbidden_lines로만 보관한다
            state.forbidden_lines.push({
              event_id: ev.id,
              text: String(item.claim || '').trim(),
              sensitivity_tag: 'sensitive_raw',
              ts: ev.ts,
            });
          } else if (p.guide_domain && GUIDE_DOMAINS.includes(p.guide_domain)) {
            // D2/CD2: 회사 칸 개인 도메인 금지 및 미성년·재잠금 시 relation_values 차단!
            if (compartmentId === 'company' && ['routine_life', 'daily_taste', 'relation_values'].includes(p.guide_domain)) {
              break;
            }
            if (p.guide_domain === 'relation_values' && (state.age_status !== 'adult' || state.minor_relocked || !state.sensitive_derived_consent)) {
              break;
            }
            const bucket = state.domain_overlays[p.guide_domain];
            const hasExisting = Object.prototype.hasOwnProperty.call(bucket, item.slot_key);
            if (!hasExisting && Object.keys(bucket).length >= MAX_OVERLAY_SLOTS_PER_DOMAIN) {
              break;
            }
            // srv8 GC18: 기존 슬롯 갱신 시 기존 topic_path(없으면 제안의 유효한 topic_path)를 보존하고, 기존 · 제안 주제 가운데 하나라도 차단돼 있으면 overlay_upserted와 같이 반영하지 않는다
            const validTopic = v => (typeof v === 'string' && v.trim() ? v.trim() : null);
            const existingTopicPath = hasExisting ? validTopic(bucket[item.slot_key]?.topic_path) : null;
            const proposalTopicPath = validTopic(p.topic_path) || validTopic(item.topic_path);
            const approvedTopicPath = existingTopicPath || proposalTopicPath;
            const blockedPathsNow = Object.keys(state.blocked_topics);
            // srv9 GD11: 원래 제안 주제(item.topic_path)와 승인 사건 주제를 모두 검사한다
            if ([existingTopicPath, validTopic(p.topic_path), validTopic(item.topic_path)].some(tp => tp && blockedPathsNow.some(bp => isUnderTopicPath(tp, bp)))) {
              break;
            }
            const tag = (isHealthRaw || isFamilyRaw)
              ? 'sensitive_raw'
              : (p.guide_domain === 'relation_values' ? 'sensitive_derived' : (compartmentId === 'company' ? 'work_strength' : 'daily_taste'));
            bucket[item.slot_key] = {
              guide_domain: p.guide_domain,
              slot_key: item.slot_key,
              value: item.claim,
              source: 'quarantine_approved',
              status: 'confirmed',
              confidence: 1.0,
              event_id: ev.id,
              sensitivity_tag: tag,
              ...(approvedTopicPath ? { topic_path: approvedTopicPath } : {}),
              updated_at: ev.ts,
            };
          } else {
            // GD2 · srv6 C3: 승인된 외부 제안에 건강·가족 민감 원사실이 포함되면 자동 sensitive_raw 꼬리표 부여해 T1 브리프 유출 차단!
            const tag = (isHealthRaw || isFamilyRaw) ? 'sensitive_raw' : (compartmentId === 'company' ? 'work_strength' : 'daily_taste');
            state.universal_core[item.slot_key] = {
              slot_key: item.slot_key,
              value: item.claim,
              source: 'quarantine_approved',
              status: 'confirmed',
              confidence: 1.0,
              event_id: ev.id,
              sensitivity_tag: tag,
              updated_at: ev.ts,
            };
          }
          item.status = 'approved';
          item.resolved_at = ev.ts;
          state.memory_version += 1;
          state.recent_receipts.push({
            event_id: ev.id,
            ts: ev.ts,
            label: `외부 제안(${humanSlotLabel(item.slot_key)})을 승인해 나 설명서에 반영했습니다.`,
            kind: ev.kind,
          });
        }
        break;
      }

      case 'quarantine_rejected': {
        const item = state.quarantine.find(q => q.id === p.proposal_id && q.status === 'pending');
        if (item) {
          item.status = 'rejected';
          item.resolved_at = ev.ts;
        }
        break;
      }

      case 'outcome_recorded': {
        if (p.proposal_id && !state.outcomes[p.proposal_id]) {
          state.outcomes[p.proposal_id] = {
            proposal_id: p.proposal_id,
            adopted: !!p.adopted,
            edit_count: Math.max(0, Number(p.edit_count) || 0),
            recorded_at: ev.ts,
            kind: 'external_self_report',
            l4_promoted: false,
          };
        }
        break;
      }

      case 'consent_updated': {
        // srv5 C1 · srv6 CC1 · srv6 GC3 · sync6 CC1 · sync6 CC2: 만 14세 미만 확인 대기 중 성인 승격 차단, 재잠금 중에도 만 14세 미만 상향 보호 허용, 성인 동의 철회 시 관계·daily_social 즉시 격리
        const AGE_RANK = { unknown: 0, adult: 1, minor_14_18: 2, minor_under_14: 3 };
        const wasSensitiveConsentTrue = state.sensitive_derived_consent === true;
        if (p.age_status && Object.hasOwn(AGE_RANK, p.age_status) && !state.storage_frozen_under_14) {
          const nextRank = AGE_RANK[p.age_status];
          const curRank = AGE_RANK[state.age_status] ?? 0;
          const canUpdateAge = state.minor_relocked
            ? (nextRank > curRank && nextRank >= AGE_RANK.minor_14_18)
            : (state.pending_under_14_confirm
              ? (nextRank >= AGE_RANK.minor_14_18 && nextRank >= curRank)
              : (nextRank >= curRank || (curRank === AGE_RANK.adult && nextRank === AGE_RANK.unknown)));
          if (canUpdateAge) {
            state.age_status = p.age_status;
          }
        }
        if (state.age_status === 'minor_14_18' || state.age_status === 'minor_under_14') {
          state.sensitive_derived_consent = false;
          state.destination_sensitive_consents = {};
          isolateMinorRelationData();
          if (state.age_status === 'minor_under_14') {
            state.storage_frozen_under_14 = true;
            state.access_quarantined = true;
            state.pending_under_14_confirm = false;
          }
        } else if (state.age_status !== 'adult' || state.pending_under_14_confirm) {
          state.sensitive_derived_consent = false;
          state.destination_sensitive_consents = {};
          if (wasSensitiveConsentTrue) isolateMinorRelationData();
        } else if (typeof p.sensitive_derived_consent === 'boolean') {
          state.sensitive_derived_consent = p.sensitive_derived_consent;
          if (!p.sensitive_derived_consent) {
            state.destination_sensitive_consents = {};
            // srv6-r2 GA9: 한 번도 관계 기억에 동의하지 않은 성인이 false를 재저장할 때는 일반 daily_social 학습값과 주간 카드를 지우지 않는다
            if (wasSensitiveConsentTrue) isolateMinorRelationData();
          }
        }
        if (p.destination_id && typeof p.destination_consented === 'boolean') {
          state.destination_sensitive_consents[p.destination_id] = {
            consented: state.age_status === 'adult' && !state.pending_under_14_confirm && state.sensitive_derived_consent ? p.destination_consented : false,
            consented_at: ev.ts,
          };
        }
        state.memory_version += 1;
        break;
      }

      case 'adult_verified': {
        // CC12: 실제 본인인증 성인 소명 경로로만 minor_relocked 해제 가능
        if (p.verified_by === 'identity_check' && !state.storage_frozen_under_14) {
          state.age_status = 'adult';
          state.minor_relocked = false;
          state.memory_version += 1;
          adultVerifiedAtEpoch = Math.max(adultVerifiedAtEpoch, state.wipe_epoch);
        }
        break;
      }

      case 'minor_relocked': {
        // CC6: 만 14세 미만 동결 계정은 14~18세로 완화하지 않는다
        if (!state.storage_frozen_under_14) state.age_status = 'minor_14_18';
        state.minor_relocked = true;
        state.sensitive_derived_consent = false;
        state.destination_sensitive_consents = {};
        // 기생성된 연애·가족·가치관 노드 및 daily_social 관계 오프셋·상호작용 수를 모든 체크포인트에서 즉시 격리(sync5 GA2)
        isolateMinorRelationData();
        state.memory_version += 1;
        break;
      }

      case 'company_sync_toggled': {
        state.company_sync_enabled = p.enabled === true;
        state.memory_version += 1;
        break;
      }

      case 'brief_delivered': {
        if (p.host_id) {
          state.last_delivery_by_host[p.host_id] = { at: ev.ts, wipe_epoch: state.wipe_epoch };
        }
        break;
      }

      case 'card_copied': {
        state.card_copied_at = ev.ts;
        break;
      }

      // ── 3단계 5단계 선제적 촉매 4단계 퍼널(CA12 · GA13) ──
      // GA11: 의존 대상(제안 · 초안)이 아직 없으면 같은 에포크 안에서 대상이 접힐 때까지 미뤄 둔다(기기 시계 역전 내성)
      case 'catalyst_proposed':
      case 'catalyst_accepted':
      case 'catalyst_draft_generated':
      case 'catalyst_draft_edited':
      case 'catalyst_used':
      case 'catalyst_dismissed': {
        const orderIdx = ++catalystOrderSeq;
        if (applyCatalystEvent(ev, p, { orderIdx })) drainParkedCatalyst();
        else parkedCatalyst.push({ ev, p, orderIdx });
        break;
      }

      default:
        break;
    }
  }
  noteCheckpointIssuer(issuerPrevEvId);
  if (lastFoldedEventId !== null) applyCancelAfter(lastFoldedEventId);
  // srv5 GC4 · srv6 C4/GC6: 원장 끝까지 초안이 도착하지 않아 대기 중이던 catalyst_dismissed를 원장 순서대로 정리 반영하고, 남은 대기 촉매 사건을 최종 배출한다
  if (parkedCatalyst.length) {
    parkedCatalyst.sort((a, b) => a.orderIdx - b.orderIdx);
    for (const item of [...parkedCatalyst]) {
      if (item.ev.kind === 'catalyst_dismissed') {
        applyCatalystEvent(item.ev, item.p, { finalPass: true, orderIdx: item.orderIdx });
        const idx = parkedCatalyst.indexOf(item);
        if (idx >= 0) parkedCatalyst.splice(idx, 1);
      }
    }
    drainParkedCatalyst();
  }
  flushPendingCancelsBefore(Infinity);
  for (const cp of cancelCheckpoints) {
    if (appliedCancelCp.has(cp)) continue;
    // GA6: 앵커가 사라진 과거 취소 체크포인트가 더 최신 삭제 · 취소 재발급을 덮어쓰지 않게 시각을 대조한다
    const cpMs = Date.parse(cp.ts || '');
    if (lastReissueTsMs > -Infinity && (!Number.isFinite(cpMs) || cpMs <= lastReissueTsMs)) continue;
    applyCancelCp(cp);
  }
  noteCheckpointIssuer(null);

  // 모든 차단 주제에 해당하는 도메인 오버레이 항목 선제 표면 동기화
  const blockedPaths = Object.keys(state.blocked_topics);
  if (blockedPaths.length) {
    for (const gd of GUIDE_DOMAINS) {
      for (const [k, entry] of Object.entries(state.domain_overlays[gd])) {
        if (entry.topic_path && blockedPaths.some(bp => isUnderTopicPath(entry.topic_path, bp))) {
          delete state.domain_overlays[gd][k];
        }
      }
    }
  }

  // 촉매 요약: 최근 7일 제안 수(기각 · 사용 포함), 상한 도달, 평균 수정 비율, L4 강점
  const foldNowMs = Date.parse(now);
  const weekRef = Number.isFinite(foldNowMs) ? foldNowMs : Date.now();
  // A2 · GA7 · GA13: 현재 에포크의 전체 제안 시각(파기 포함)을 보관하고, fold 시점 기준 최근 7일 수를 함께 낸다
  const allProposedTs = [...weeklyProposedTs.values()].filter(t => typeof t === 'string' && Number.isFinite(Date.parse(t)));
  state.catalyst.weekly_proposed_timestamps = allProposedTs;
  state.catalyst.weekly_proposed_count = allProposedTs.filter(t => {
    const ts = Date.parse(t);
    return Number.isFinite(ts) && ts > weekRef - CATALYST_WINDOW_MS && ts <= weekRef + 60_000;
  }).length;
  state.catalyst.weekly_cap_reached = state.catalyst.weekly_proposed_count >= CATALYST_WEEKLY_CAP;
  state.catalyst.funnel.avg_edit_ratio = catalystEditRatios.length
    ? Math.round((catalystEditRatios.reduce((a, b) => a + b, 0) / catalystEditRatios.length) * 10000) / 10000
    : 0;
  state.catalyst.l4_strengths = [...l4ByTemplate.values()].sort((a, b) => b.score - a.score || a.template_id.localeCompare(b.template_id));

  state.recent_receipts = state.recent_receipts.slice(-30);
  return state;
}

/**
 * 대표 본인 선택 토글이 켜진 경우, 개인 칸의 5개 형식 슬롯 화이트리스트만 회사 칸으로 동기화할 미러 사건 생성.
 */
export function extractCompanySyncEvents(personalState, { now = new Date().toISOString(), idGen = null, targetWipeEpoch = 0 } = {}) {
  if (!personalState || personalState.compartment_id !== 'personal') return [];
  // GB7: 만 14세 미만 확인 대기(pending_under_14_confirm) · 접근 격리(access_quarantined) 중에도 회사 칸 복제를 차단한다
  if (!personalState.company_sync_enabled || personalState.pending_wipe || personalState.storage_frozen_under_14
    || personalState.pending_under_14_confirm || personalState.access_quarantined) return [];
  // C3 · CC1 · srv5 CC4: 회사 칸이 통째 삭제된 뒤(wipe_epoch >= 1)에도 새 미러 사건이 GB2에 버려지지 않고 기본 ID도 에포크별로 고유하게 만든다
  const companyEpoch = Number.isSafeInteger(targetWipeEpoch) && targetWipeEpoch >= 0 ? targetWipeEpoch : 0;
  // srv9 GD12: 기본 ID에 원본 사건 ID · 값의 짧은 결정론 해시를 붙여 같은 개인 판 번호의 오프라인 동시 변경끼리 충돌하지 않게 한다
  const shortHash = text => {
    let h = 0x811c9dc5;
    for (let k = 0; k < text.length; k++) h = Math.imul(h ^ text.charCodeAt(k), 0x01000193);
    return (h >>> 0).toString(36);
  };
  const gen = typeof idGen === 'function' ? idGen : (slot, srcEventId = null, value = null) => `sync-${slot}-${companyEpoch}-${personalState.memory_version}-${shortHash(`${srcEventId ?? ''}\u0000${value ?? ''}`)}`;
  const out = [];

  for (const slotKey of COMPANY_SYNC_WHITELIST) {
    if (slotKey === 'honorific') {
      // GC2: 실제 개인 honorific 설정 사건 ID를 기록해 개별 삭제 시 회사 칸 사본도 연쇄 물리 삭제되게 함
      if (!personalState.honorific_event_id) continue;
      out.push(createEvent({
        id: gen('honorific', personalState.honorific_event_id, personalState.persona.honorific),
        ts: now,
        kind: 'company_sync_mirrored',
        subject_id: personalState.subject_id,
        compartment_id: 'company',
        sensitivity_tag: 'work_strength',
        memory_version: personalState.memory_version,
        wipe_epoch: companyEpoch,
        source_personal_event_id: personalState.honorific_event_id,
        payload: {
          slot_key: 'honorific',
          value: personalState.persona.honorific,
          explicit_user_request: personalState.persona.honorific === 'casual',
        },
      }));
      continue;
    }
    const entry = personalState.universal_core?.[slotKey];
    if (!entry || !entry.value) continue;
    // GC1 · B5: 민감 원사실 · 제3자 꼬리표뿐 아니라 본문에 건강 민감 원사실이나 고위험 내용이 담긴 선언은 절대 회사 칸에 연동하지 않는다!
    if (entry.sensitivity_tag === 'sensitive_raw' || entry.sensitivity_tag === 'third_party' || entry.sensitivity_tag === 'sensitive_derived') {
      continue;
    }
    const normSyncVal = String(entry.value).normalize('NFKC');
    if (HEALTH_SENSITIVE_RAW_RE.test(normSyncVal) || FAMILY_PRIVATE_SENSITIVE_RE.test(normSyncVal) || SECRET_OR_PII_RE.test(normSyncVal) || runDeterministicGate({ text: normSyncVal, channel: 'in_app' }).blocked_high_risk) {
      continue;
    }
    out.push(createEvent({
      id: gen(slotKey, entry.event_id, String(entry.value)),
      ts: now,
      kind: 'company_sync_mirrored',
      subject_id: personalState.subject_id,
      compartment_id: 'company',
      sensitivity_tag: 'work_strength',
      memory_version: personalState.memory_version,
      wipe_epoch: companyEpoch,
      source_personal_event_id: entry.event_id,
      payload: {
        slot_key: slotKey,
        value: entry.value,
      },
    }));
  }
  return out;
}

/**
 * 개인 칸의 선언 개별 삭제 또는 통째 삭제 시 회사 칸 사본(source_personal_event_id 계보)을 즉시 연쇄 물리 삭제.
 */
export function cascadePersonalDeletionToCompany(companyEvents = [], { deletedPersonalEventIds = [], wipeAllPersonal = false } = {}) {
  const targetSet = new Set(deletedPersonalEventIds || []);
  const purgedIds = [];
  const nextEvents = (companyEvents || []).map(ev => {
    if (!ev || typeof ev !== 'object' || ev.kind !== 'company_sync_mirrored') return ev;
    const srcId = ev.source_personal_event_id || ev.payload?.source_personal_event_id;
    if (wipeAllPersonal || (srcId && targetSet.has(srcId))) {
      purgedIds.push(ev.id);
      const { payload: _drop, ...meta } = ev;
      return { ...meta, purged: true, payload: null };
    }
    return ev;
  });
  return { events: nextEvents, purgedIds };
}
