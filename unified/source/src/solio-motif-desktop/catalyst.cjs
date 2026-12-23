'use strict';

const { randomUUID } = require('node:crypto');

function createCatalystActions({ host, store, ledger, session }) {
  const { now } = host;
  const { readSync } = store;
  const { buildSnapshotFor, appendEventsLocked } = ledger;
  const { runAuthorized } = session;

  async function recordCopiedCard(input = {}) {
    return runAuthorized(async ({ core, who, compartmentId }) => {
      const res = await appendEventsLocked(core, who, compartmentId, ({ curState }) => ({
        append: [core.createEvent({
          id: `ev-${randomUUID().slice(0, 12)}`,
          ts: now(),
          kind: 'card_copied',
          subject_id: who.id,
          compartment_id: compartmentId,
          wipe_epoch: curState.wipe_epoch,
          payload: {},
        })],
      }));
      if (!res.ok) return res;
      return buildSnapshotFor(core, who, compartmentId);
    }, { compartmentId: input?.compartmentId, mutate: true });
  }

  // ── 3단계 Pillar 1: 5단계 선제적 촉매(설계서 2절 · 5-1절) ──────────────────────
  // 모든 촉매 쓰기는 appendEventsLocked(칸 잠금 + 계정 일치 + 보호 가드) 안에서만 원장을 바꾼다.
  const CATALYST_ID_RE = /^[A-Za-z0-9._:-]{1,80}$/;
  const CATALYST_BRANCH_RE = /^[A-Za-z0-9._:-]{1,40}$/;
  const CATALYST_EDIT_KEEP = 10; // 한 초안당 본문을 그대로 남기는 최근 수정 사건 수
  const CATALYST_GUARD_CODES = new Set(['WIPE_PENDING', 'UNDER_14_QUARANTINED']);
  const catalystActive = p => !!p && (p.status === 'proposed' || p.status === 'accepted' || p.status === 'drafted');
  const catalystGuardedMeta = m => !!(m && (m.pending_wipe || m.wipe_in_progress || m.access_quarantined || m.storage_frozen_under_14 || m.pending_under_14_confirm));

  // 보호 상태 거절은 촉매 화면에서 한 코드(MOTIF_LOCKED)로 보여 준다
  function catalystLockedCode(res) {
    return res && res.ok === false && CATALYST_GUARD_CODES.has(res.code) ? { ok: false, code: 'MOTIF_LOCKED' } : res;
  }

  function catalystEvent(core, who, compartmentId, curState, kind, payload) {
    return core.createEvent({
      id: `ev-${randomUUID().slice(0, 12)}`,
      ts: now(),
      kind,
      subject_id: who.id,
      compartment_id: compartmentId,
      sensitivity_tag: compartmentId === 'company' ? 'work_strength' : 'daily_taste',
      wipe_epoch: curState.wipe_epoch,
      // A7 · GA2: payload가 지워져도 연쇄 파기를 따라가는 불투명 ID 메타(사용자 글 0바이트)
      ref_proposal_id: typeof payload?.proposal_id === 'string' ? payload.proposal_id : null,
      ref_draft_id: typeof payload?.draft_id === 'string' ? payload.draft_id : null,
      payload,
    });
  }

  async function finishCatalyst(core, who, compartmentId, res, extra = null) {
    if (!res.ok) return catalystLockedCode(res);
    const snap = await buildSnapshotFor(core, who, compartmentId);
    return extra && snap?.ok !== false ? { ...snap, catalyst_result: extra } : snap;
  }

  async function isCatalystE2eLocked(who, compartmentId) {
    const sdoc = await readSync(who.subjectHash, compartmentId).catch(() => null);
    return sdoc?.status === 'e2e_passphrase_required';
  }

  async function generateCatalyst(input = {}) {
    return runAuthorized(async ({ core, who, compartmentId }) => {
      const maxCount = input?.maxCount === 1 || input?.maxCount === 2 ? input.maxCount : core.CATALYST_WEEKLY_CAP;
      // E2E 잠금(복구 암호 입력 대기) 칸은 촉매 변경을 모두 막는다(fail-closed)
      if (await isCatalystE2eLocked(who, compartmentId)) return { ok: false, code: 'E2E_MODE_LOCKED' };
      let outcome = null;
      const res = await appendEventsLocked(core, who, compartmentId, ({ curState, meta }) => {
        if (catalystGuardedMeta(meta) || core.isCatalystGuarded(curState)) return { error: { ok: false, code: 'MOTIF_LOCKED' } };
        const gen = core.generateCatalystProposals({
          state: curState,
          now: now(),
          maxCount,
          idGen: () => `cat-${randomUUID().slice(0, 18)}`,
        });
        if (gen.blocked_reason === 'guarded') return { error: { ok: false, code: 'MOTIF_LOCKED' } };
        outcome = {
          generated: gen.proposals.length,
          blocked_reason: gen.blocked_reason || null,
          weekly_cap_reached: gen.weekly_cap_reached === true,
          remaining_slots: gen.remaining_slots,
        };
        if (!gen.proposals.length) return { error: { ok: true, noop: true } };
        return {
          append: gen.proposals.map(p => catalystEvent(core, who, compartmentId, curState, 'catalyst_proposed', {
            proposal_id: p.proposal_id,
            template_id: p.template_id,
            intent_enum: p.intent_enum,
            title: p.title,
            reason_line: p.reason_line,
            source_event_ids: [...p.source_event_ids],
            branches: p.branches,
            estimated_time_min: p.estimated_time_min,
            estimated_cost_note: p.estimated_cost_note,
            done_criteria: p.done_criteria,
          })),
        };
      }, { markSyncDirty: true });
      // 새 제안 0건(상한 · 근거 없음)은 원장을 바꾸지 않고 현재 화면과 사유만 돌려준다
      if (res?.ok === true && res.noop === true) {
        const snap = await buildSnapshotFor(core, who, compartmentId);
        return snap?.ok === false ? snap : { ...snap, catalyst_result: outcome };
      }
      return finishCatalyst(core, who, compartmentId, res, outcome);
    }, { compartmentId: input?.compartmentId, mutate: true });
  }

  async function acceptCatalyst(input = {}) {
    return runAuthorized(async ({ core, who, compartmentId }) => {
      const proposalId = typeof input?.proposalId === 'string' ? input.proposalId : '';
      const branchId = typeof input?.branchId === 'string' ? input.branchId : '';
      if (!CATALYST_ID_RE.test(proposalId) || !CATALYST_BRANCH_RE.test(branchId)) return { ok: false, code: 'VALUE' };
      if (await isCatalystE2eLocked(who, compartmentId)) return { ok: false, code: 'E2E_MODE_LOCKED' };
      let outcome = null;
      const res = await appendEventsLocked(core, who, compartmentId, ({ events, curState, meta }) => {
        if (catalystGuardedMeta(meta) || core.isCatalystGuarded(curState)) return { error: { ok: false, code: 'MOTIF_LOCKED' } };
        const proposal = curState.catalyst.proposals.find(p => p.proposal_id === proposalId);
        if (!catalystActive(proposal)) return { error: { ok: false, code: 'PROPOSAL_NOT_FOUND' } };
        if (!Array.isArray(proposal.branches) || !proposal.branches.some(b => b?.branch_id === branchId)) {
          return { error: { ok: false, code: 'BRANCH_NOT_FOUND' } };
        }
        // 같은 갈래 초안이 이미 있으면 다시 만들지 않는다(두 번 눌러도 퍼널이 부풀지 않게)
        // GA18: 금지선이 나중에 추가된 제안은 기존 초안이 있어도 reused: true로 재사용하지 않고 차단한다
        const existing = curState.catalyst.active_drafts.find(d => d.proposal_id === proposalId && d.branch_id === branchId);
        if (existing) {
          if (core.isProposalBlockedByForbid(proposal, curState)) {
            return { error: { ok: false, code: 'FORBIDDEN_TOPIC_BLOCKED' } };
          }
          outcome = { accepted: true, draft_generated: true, draft_id: existing.draft_id, reused: true };
          return { error: { ok: true, noop: true } };
        }
        // A10: 같은 (proposal_id, branch_id) 수락이 이미 원장에 있으면(초안 생성 실패 뒤 재시도) 수락을 다시 붙이지 않는다
        const alreadyAccepted = events.some(ev => ev && ev.kind === 'catalyst_accepted' && ev.purged !== true && ev.payload
          && ev.payload.proposal_id === proposalId && ev.payload.branch_id === branchId);
        const accepted = alreadyAccepted ? null : catalystEvent(core, who, compartmentId, curState, 'catalyst_accepted', {
          proposal_id: proposal.proposal_id,
          template_id: proposal.template_id,
          branch_id: branchId,
        });
        const draft = core.buildPrebuiltDraft({
          proposal,
          branchId,
          state: curState,
          now: now(),
          idGen: () => `draft-${randomUUID().slice(0, 18)}`,
        });
        // 수락은 기록하되 초안 생성이 실패하면 draft_generated를 남기지 않는다(퍼널에서 수락과 초안 생성을 따로 센다)
        if (!draft || draft.ok !== true) {
          outcome = { accepted: true, draft_generated: false, code: draft?.code || 'DRAFT_GENERATION_FAILED' };
          return accepted ? { append: [accepted] } : { error: { ok: true, noop: true } };
        }
        outcome = { accepted: true, draft_generated: true, draft_id: draft.draft_id, ...(alreadyAccepted ? { accept_reused: true } : {}) };
        return {
          append: [...(accepted ? [accepted] : []), catalystEvent(core, who, compartmentId, curState, 'catalyst_draft_generated', {
            proposal_id: proposal.proposal_id,
            branch_id: branchId,
            draft_id: draft.draft_id,
            draft_title: draft.title,
            draft_text: draft.body_text,
          })],
        };
      }, { markSyncDirty: true });
      if (res?.ok === true && res.noop === true) {
        const snap = await buildSnapshotFor(core, who, compartmentId);
        if (snap?.ok !== false && outcome && outcome.draft_generated === false) {
          return { ...snap, catalyst_result: outcome, ok: false, code: 'DRAFT_GENERATION_FAILED' };
        }
        return snap?.ok === false ? snap : { ...snap, catalyst_result: outcome };
      }
      const out = await finishCatalyst(core, who, compartmentId, res, outcome);
      if (out?.ok !== false && outcome && outcome.draft_generated === false) {
        return { ...out, ok: false, code: 'DRAFT_GENERATION_FAILED' };
      }
      return out;
    }, { compartmentId: input?.compartmentId, mutate: true });
  }

  async function editCatalystDraft(input = {}) {
    return runAuthorized(async ({ core, who, compartmentId }) => {
      const proposalId = typeof input?.proposalId === 'string' ? input.proposalId : '';
      const draftId = typeof input?.draftId === 'string' ? input.draftId : '';
      if (!CATALYST_ID_RE.test(proposalId) || !CATALYST_ID_RE.test(draftId) || typeof input?.editedText !== 'string') return { ok: false, code: 'VALUE' };
      if ([...input.editedText].length > core.CATALYST_DRAFT_MAX_CHARS) return { ok: false, code: 'DRAFT_TOO_LONG' };
      if (await isCatalystE2eLocked(who, compartmentId)) return { ok: false, code: 'E2E_MODE_LOCKED' };
      let outcome = null;
      const res = await appendEventsLocked(core, who, compartmentId, ({ events, curState, meta }) => {
        if (catalystGuardedMeta(meta) || core.isCatalystGuarded(curState)) return { error: { ok: false, code: 'MOTIF_LOCKED' } };
        const proposal = curState.catalyst.proposals.find(p => p.proposal_id === proposalId);
        // GA3: 두 기기 동시 초안 병합 시 보조 ID(alias_draft_ids)로 들어온 요청도 정본 초안으로 이어 준다
        const draft = curState.catalyst.active_drafts.find(d => d.proposal_id === proposalId
          && (d.draft_id === draftId || (Array.isArray(d.alias_draft_ids) && d.alias_draft_ids.includes(draftId))));
        if (!draft || !proposal || proposal.status === 'dismissed') return { error: { ok: false, code: 'PROPOSAL_NOT_FOUND' } };
        if (draft.used) return { error: { ok: false, code: 'DRAFT_ALREADY_USED' } };
        const canonicalDraftId = draft.draft_id;
        const knownDraftIds = new Set([canonicalDraftId, ...(Array.isArray(draft.alias_draft_ids) ? draft.alias_draft_ids : [])]);
        const valid = core.validateCatalystDraftEdit({
          editedText: input.editedText,
          trialTier: meta.trial_tier || curState.trial_tier || 'T1',
          ageStatus: curState.age_status,
        });
        if (!valid.ok) return { error: { ok: false, code: valid.code } };
        if (valid.text === draft.text) {
          outcome = { edited: false, unchanged: true };
          return { error: { ok: true, noop: true } };
        }
        const metrics = core.computeDraftEditMetrics(draft.original_text, valid.text);
        outcome = { edited: true, edit_distance: metrics.edit_distance, edit_ratio: metrics.edit_ratio };
        const edited = catalystEvent(core, who, compartmentId, curState, 'catalyst_draft_edited', {
          proposal_id: proposalId,
          draft_id: canonicalDraftId,
          edited_text: valid.text,
          edit_distance: metrics.edit_distance,
          edit_ratio: metrics.edit_ratio,
        });
        // 같은 초안의 수정 사건이 10건을 넘으면 오래된 중간 본문은 메타와 비율만 남기고 압축한다
        const prior = events.filter(ev => ev && ev.kind === 'catalyst_draft_edited' && ev.purged !== true
          && ev.payload && knownDraftIds.has(ev.payload.draft_id) && typeof ev.payload.edited_text === 'string');
        const overflow = prior.length + 1 - CATALYST_EDIT_KEEP;
        if (overflow <= 0) return { append: [edited] };
        const compressIds = new Set(prior.slice(0, overflow).map(ev => ev.id));
        const nextEvents = events.map(ev => {
          if (!ev || !compressIds.has(ev.id)) return ev;
          const p = ev.payload;
          return {
            ...ev,
            payload: {
              proposal_id: p.proposal_id,
              draft_id: p.draft_id,
              edit_distance: p.edit_distance,
              edit_ratio: p.edit_ratio,
              compressed: true,
            },
          };
        });
        nextEvents.push(edited);
        return { nextEvents };
      }, { markSyncDirty: true });
      if (res?.ok === true && res.noop === true) {
        const snap = await buildSnapshotFor(core, who, compartmentId);
        return snap?.ok === false ? snap : { ...snap, catalyst_result: outcome };
      }
      return finishCatalyst(core, who, compartmentId, res, outcome);
    }, { compartmentId: input?.compartmentId, mutate: true });
  }

  async function markCatalystUsed(input = {}) {
    return runAuthorized(async ({ core, who, compartmentId }) => {
      const proposalId = typeof input?.proposalId === 'string' ? input.proposalId : '';
      const draftId = typeof input?.draftId === 'string' ? input.draftId : '';
      if (!CATALYST_ID_RE.test(proposalId) || !CATALYST_ID_RE.test(draftId)) return { ok: false, code: 'VALUE' };
      // 사람이 직접 확인했다는 명시 표시 없이는 실제 사용을 기록하지 않는다
      if (input?.humanConfirmed !== true) return { ok: false, code: 'HUMAN_CONFIRM_REQUIRED' };
      if (await isCatalystE2eLocked(who, compartmentId)) return { ok: false, code: 'E2E_MODE_LOCKED' };
      const res = await appendEventsLocked(core, who, compartmentId, ({ curState, meta }) => {
        if (catalystGuardedMeta(meta) || core.isCatalystGuarded(curState)) return { error: { ok: false, code: 'MOTIF_LOCKED' } };
        const proposal = curState.catalyst.proposals.find(p => p.proposal_id === proposalId);
        // GA3: 보조 ID(alias_draft_ids)도 정본 초안으로 찾아 기록한다
        const draft = curState.catalyst.active_drafts.find(d => d.proposal_id === proposalId
          && (d.draft_id === draftId || (Array.isArray(d.alias_draft_ids) && d.alias_draft_ids.includes(draftId))));
        if (!draft || !proposal || proposal.status === 'dismissed') return { error: { ok: false, code: 'PROPOSAL_NOT_FOUND' } };
        if (draft.used || proposal.status === 'used') return { error: { ok: false, code: 'DRAFT_ALREADY_USED' } };
        return {
          append: [catalystEvent(core, who, compartmentId, curState, 'catalyst_used', {
            proposal_id: proposalId,
            draft_id: draft.draft_id,
            human_confirmed: true,
          })],
        };
      }, { markSyncDirty: true });
      return finishCatalyst(core, who, compartmentId, res, { used: true });
    }, { compartmentId: input?.compartmentId, mutate: true });
  }

  async function dismissCatalyst(input = {}) {
    return runAuthorized(async ({ core, who, compartmentId }) => {
      const proposalId = typeof input?.proposalId === 'string' ? input.proposalId : '';
      if (!CATALYST_ID_RE.test(proposalId)) return { ok: false, code: 'VALUE' };
      if (input?.reason !== undefined && (typeof input.reason !== 'string' || input.reason.length > 160)) return { ok: false, code: 'VALUE' };
      const reason = typeof input?.reason === 'string' ? input.reason.trim() : '';
      if ([...reason].length > 160) return { ok: false, code: 'VALUE' };
      if (await isCatalystE2eLocked(who, compartmentId)) return { ok: false, code: 'E2E_MODE_LOCKED' };
      const res = await appendEventsLocked(core, who, compartmentId, ({ curState, meta }) => {
        if (catalystGuardedMeta(meta) || core.isCatalystGuarded(curState)) return { error: { ok: false, code: 'MOTIF_LOCKED' } };
        const trialTier = meta.trial_tier || curState.trial_tier || 'T1';
        if (reason && trialTier !== 'T2' && core.HEALTH_SENSITIVE_RAW_RE.test(reason)) {
          return { error: { ok: false, code: 'SENSITIVE_RAW_BLOCKED_T1' } };
        }
        const proposal = curState.catalyst.proposals.find(p => p.proposal_id === proposalId);
        if (!catalystActive(proposal)) return { error: { ok: false, code: 'PROPOSAL_NOT_FOUND' } };
        return {
          append: [catalystEvent(core, who, compartmentId, curState, 'catalyst_dismissed', {
            proposal_id: proposalId,
            template_id: proposal.template_id,
            reason,
          })],
        };
      }, { markSyncDirty: true });
      return finishCatalyst(core, who, compartmentId, res, { dismissed: true });
    }, { compartmentId: input?.compartmentId, mutate: true });
  }

  return {
    recordCopiedCard, generateCatalyst, acceptCatalyst, editCatalystDraft, markCatalystUsed,
    dismissCatalyst,
  };
}

module.exports = { createCatalystActions };
