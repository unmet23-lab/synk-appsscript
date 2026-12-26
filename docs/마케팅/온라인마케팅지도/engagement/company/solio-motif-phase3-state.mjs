import { MOTIF_CORE } from './solio-motif-phase3-core-mirror.mjs';

export const SOLIO_MOTIF_PHASE3_LIMITS = Object.freeze({
  ipPerMinute: 240,
  accountPerMinute: 40,
  bodyBytes: 65_536,
  smallBodyBytes: 1_024,
  textMaxChars: 2_000,
  idsMax: 50,
  budgetSoftKrw: 4_000,
  budgetHardKrw: 5_000,
  estimatedCallCostKrw: 20,
  llmTimeoutMs: 12_000,
  llmReplyMaxChars: 1_500,
  wipeGraceMs: 30_000,
  eduNodeIdsMax: 200,
});

export const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const SAFE_ID = /^[A-Za-z0-9._:@-]{1,160}$/;
export const COMPARTMENTS = Object.freeze(['personal', 'company']);
const VESSELS = Object.freeze(['voice', 'education', 'catalyst']);
export const GUARD_FLAGS = Object.freeze(['pending_wipe', 'access_quarantined', 'storage_frozen_under_14', 'pending_under_14_confirm']);
export const AGE_RANK = Object.freeze({ unknown: 0, adult: 1, minor_14_18: 2, minor_under_14: 3 });
export const NATIVE_LANG_RE = /^[a-z]{2,3}(?:-[A-Za-z]{2,4})?$/;

export class Phase3Fault extends Error {
  constructor(status, code, extra = {}) {
    super(code);
    this.status = status;
    this.code = code;
    this.retryable = extra.retryable === true;
    this.extra = extra.body ?? null;
  }
}
export const fault = (status, code, extra) => new Phase3Fault(status, code, extra);
export const invalid = () => fault(400, 'INVALID_INPUT');

// 모든 경로에서 같은 입력 규칙과 오류 부호를 쓴다.
export function onlyKeys(input, allowed, required = []) {
  for (const key of Object.keys(input)) if (!allowed.includes(key)) throw invalid();
  for (const key of required) if (!Object.hasOwn(input, key)) throw invalid();
}
export const compartmentOf = value => {
  const c = value === undefined ? 'personal' : value;
  if (!COMPARTMENTS.includes(c)) throw invalid();
  return c;
};
export const optBool = (value, fallback = false) => {
  if (value === undefined) return fallback;
  if (typeof value !== 'boolean') throw invalid();
  return value;
};
export const safeIds = (value, max) => {
  if (!Array.isArray(value) || !value.length || value.length > max || value.some(v => typeof v !== 'string' || !SAFE_ID.test(v))) throw invalid();
  return [...new Set(value)];
};

export const lockReason = state => GUARD_FLAGS.find(f => !!state?.[f]) || null;
export const personalWipeEpochOf = c => (c?.compartment === 'company' ? (c.st?.personalWipeEpoch ?? c.st?.row?.personalWipeEpoch ?? 0) : 0);
export const effectiveAgeStatus = (state, forceMinor1418 = false) => {
  if (state?.age_status === 'minor_under_14') return 'minor_under_14';
  if (forceMinor1418 || state?.minor_relocked === true || state?.age_status === 'minor_14_18') return 'minor_14_18';
  return state?.age_status || 'unknown';
};

// srv9 E-4: under_14_pending을 기록한 바로 그 요청의 재전송은, 자신이 켠 확인 대기 잠금뿐일 때 원래 확인 응답을 다시 낸다
export const isOwnUnder14Pending = (meta, state) => meta?.under_14_detected === true && lockReason(state) === 'pending_under_14_confirm';
export const canReplayIdemHit = (hit, currentCtx) => Boolean(
  (!lockReason(currentCtx.state) || (hit.hadStoredEvents === true && isOwnUnder14Pending(hit.summaryMeta, currentCtx.state)))
  && hit.wipeEpoch === currentCtx.wipeEpoch
  && (hit.personalWipeEpoch ?? 0) === personalWipeEpochOf(currentCtx)
  && hit.mode === currentCtx.mode
  && hit.ageStatus === currentCtx.state.age_status
  && hit.minorRelocked === (currentCtx.state.minor_relocked === true),
);

export function createPhase3State({
  bridge, tier, now, iso, newId, L, readBudget, clearTurnIdempotency,
}) {
  const textOf = (value, max = L.textMaxChars) => {
    if (typeof value !== 'string') throw invalid();
    const clean = value.normalize('NFC');
    if (!clean.trim() || [...clean].length > max) throw invalid();
    return clean;
  };

  // ── 상태 접기 ──
  function overlaySafety(state, flags) {
    const f = isObject(flags) ? flags : {};
    if (f.age_status && (AGE_RANK[f.age_status] ?? -1) > (AGE_RANK[state.age_status] ?? 0)) state.age_status = f.age_status;
    if (f.minor_relocked) {
      state.minor_relocked = true;
      if ((AGE_RANK[state.age_status] ?? 0) < AGE_RANK.minor_14_18) state.age_status = 'minor_14_18';
    }
    // srv5 D5: 행 안전 플래그로 만 14세 미만 저장 동결이 확정되면 남아 있던 확인 대기 표식을 즉시 정리한다
    if (f.storage_frozen_under_14) {
      state.storage_frozen_under_14 = true;
      state.pending_under_14_confirm = false;
    }
    if (f.access_quarantined) state.access_quarantined = true;
    // srv7 Carbon D5: f.minor_relocked 여부와 무관하게 최종 상태가 미성년(minor_14_18·minor_under_14)이거나 만 14세 미만 저장 동결이면 성인 전용 민감 동의와 relation_values 오버레이를 함께 초기화한다
    if (state.age_status === 'minor_14_18' || state.age_status === 'minor_under_14' || state.storage_frozen_under_14 === true) {
      state.sensitive_derived_consent = false;
      state.destination_sensitive_consents = {};
      if (isObject(state.domain_overlays) && Object.hasOwn(state.domain_overlays, 'relation_values')) {
        state.domain_overlays = { ...state.domain_overlays, relation_values: {} };
      }
    }
    return state;
  }
  function loadContext(subject, compartment) {
    const st = bridge.readState(subject, compartment);
    const nowIso = iso();
    let state;
    if (st.e2eSealed) {
      // CA3 · 4: E2E 봉인 칸은 원장을 복호화하지 않고 neutral_default 빈 상태에 행 평문 안전 플래그만 덮는다
      state = MOTIF_CORE.foldLedger([], { subjectId: subject, compartmentId: compartment, initialAgeStatus: 'unknown', trialTier: tier, now: nowIso });
    } else {
      const meta = isObject(st.bundle?.meta) ? st.bundle.meta : {};
      const events = Array.isArray(st.bundle?.events) ? st.bundle.events : [];
      const first = events.find(ev => isObject(ev) && typeof ev.subject_id === 'string' && ev.subject_id)?.subject_id;
      const subjectId = typeof meta.subject_id === 'string' && meta.subject_id ? meta.subject_id : (first || subject);
      const initialAgeStatus = Object.hasOwn(AGE_RANK, meta.age_status) ? meta.age_status : 'unknown';
      const compactedCancelCheckpoints = Array.isArray(meta.compacted_cancel_checkpoints) ? meta.compacted_cancel_checkpoints : null;
      state = MOTIF_CORE.foldLedger(events, { subjectId, compartmentId: compartment, initialAgeStatus, trialTier: tier, now: nowIso, compactedCancelCheckpoints });
      if (meta.pending_under_14_confirm === true && !state.storage_frozen_under_14) state.pending_under_14_confirm = true;
    }
    overlaySafety(state, st.safetyFlags);
    if (st.pendingWipe) state.pending_wipe = { started_at: st.pendingWipe.requestedAt, finalize_at: st.pendingWipe.graceUntil, wipe_id: st.pendingWipe.wipeId, source: 'server' };
    state.e2e_sealed_local_only = st.e2eSealed === true;
    return { st, state, compartment, wipeEpoch: st.row.wipeEpoch ?? 0, mode: st.row.mode || 'server_encrypted', e2e: st.e2eSealed === true };
  }
  const publicPending = pw => {
    if (!isObject(pw)) return null;
    const until = Date.parse(pw.graceUntil);
    return { wipe_id: pw.wipeId, requested_at: pw.requestedAt, grace_until: pw.graceUntil, cascade_company: pw.cascadeCompany === true,
      remaining_ms: Number.isFinite(until) ? Math.max(0, until - now()) : 0 };
  };
  const mkEvent = (ctx, kind, payload, sensitivity_tag = 'daily_taste') => MOTIF_CORE.createEvent({ id: newId(kind), ts: iso(), kind, subject_id: ctx.state.subject_id,
    compartment_id: ctx.compartment, sensitivity_tag, wipe_epoch: ctx.wipeEpoch, payload });
  const persist = (who, ctx, events, opts = {}) => {
    const { excludeIdemKey = null, ...bridgeOpts } = opts || {};
    const out = bridge.appendEvents(who.subject, ctx.compartment, events, { expectedWipeEpoch: ctx.wipeEpoch, expectedMode: ctx.mode, ...bridgeOpts });
    if (Array.isArray(events) && events.some(ev => ev?.kind === 'minor_relocked' || ev?.kind === 'under_14_confirmed' || ev?.kind === 'under_14_pending')) {
      clearTurnIdempotency(who.subject, { excludeKey: excludeIdemKey });
    }
    return out;
  };

  function weeklyCardOf(state) {
    const persona = state?.persona;
    if (!persona || state.e2e_sealed_local_only) return null;
    const drift = MOTIF_CORE.checkWeeklyDriftCard(persona);
    if (!drift?.needed) return null;
    const T = MOTIF_CORE.VOICE_TEXT;
    return { needed: true, drifts: drift.drifts, summary: drift.summary, subject_id: persona.subject_id, compartment_id: persona.compartment_id,
      wipe_epoch: state.wipe_epoch, confirm_seq: persona.confirm_seq, card_checkpoint_id: drift.card_checkpoint_id, message: T.weeklyDriftPrompt,
      actions: [{ id: 'keep', label: T.weeklyDriftKeep }, { id: 'rollback', label: T.weeklyDriftRollback }, { id: 'adjust', label: T.weeklyDriftAdjust }] };
  }
  function catalystSnapshot(state) {
    const c = state.catalyst || MOTIF_CORE.createEmptyCatalystState();
    const T = MOTIF_CORE.CATALYST_TEXT;
    // GA18 · GC19: 나중에 추가된 금지선 · 차단 주제에 걸리는 제안과 수정된 본문까지 포함해 초안 노출을 차단한다
    const blockedIds = new Set(c.proposals.filter(p => MOTIF_CORE.isProposalBlockedByForbid(p, state)).map(p => p.proposal_id));
    const proposals = c.proposals.filter(p => !blockedIds.has(p.proposal_id)).map(p => ({ proposal_id: p.proposal_id, template_id: p.template_id, intent_enum: p.intent_enum, title: p.title, reason_line: p.reason_line,
      branches: p.branches, estimated_time_min: p.estimated_time_min, estimated_cost_note: p.estimated_cost_note, done_criteria: p.done_criteria, status: p.status,
      accepted_branch_id: p.accepted_branch_id, proposed_at: p.proposed_at }));
    const drafts = c.active_drafts
      .filter(d => !blockedIds.has(d.proposal_id) && !MOTIF_CORE.isTextBlockedByForbid(d.text, state) && !MOTIF_CORE.isTextBlockedByForbid(d.title, state))
      .map(d => ({ draft_id: d.draft_id, proposal_id: d.proposal_id, template_id: d.template_id, branch_id: d.branch_id, title: d.title,
        text: d.text, used: d.used === true, edit_count: d.edits.length, generated_at: d.generated_at }));
    const active = proposals.filter(p => p.status !== 'dismissed' && p.status !== 'used');
    const guarded = MOTIF_CORE.isCatalystGuarded(state);
    const notice = guarded ? T.catalystGuarded
      : c.weekly_cap_reached ? (active.length ? T.catalystWeeklyCap : T.catalystWeeklyCapEmpty)
        : (proposals.length ? null : T.catalystEmpty);
    return { proposals, active_drafts: drafts, weekly_proposed_count: c.weekly_proposed_count, weekly_cap_reached: c.weekly_cap_reached, funnel: { ...c.funnel },
      l4_strength_count: c.l4_strengths.length, guarded, notice, human_action_notice: T.catalystHumanNotice };
  }
  // 물러난 두 친구를 고른 옛 기록은 읽을 때 자리를 이어받은 친구로 옮긴다(전에 고른 선택이 사라지지 않게)
  const OLD_TUTORS = { kkamong: 'noya', marin: 'yuzu' };
  function eduProfileOf(doc) {
    const p = isObject(doc?.profile) ? doc.profile : {};
    const tutorId = Object.hasOwn(OLD_TUTORS, p.tutorId) ? OLD_TUTORS[p.tutorId] : p.tutorId;
    return {
      tutorId: MOTIF_CORE.EDU_SUPPORTED_TUTORS.includes(tutorId) ? tutorId : null,
      topikLevel: Number.isSafeInteger(p.topikLevel) && p.topikLevel >= 0 && p.topikLevel <= 6 ? p.topikLevel : 0,
      nativeLang: typeof p.nativeLang === 'string' && NATIVE_LANG_RE.test(p.nativeLang) ? p.nativeLang : 'ko',
      nativeAssistAvailable: p.nativeAssistAvailable === true,
      masteredNodeIds: Array.isArray(p.masteredNodeIds) ? p.masteredNodeIds.filter(id => typeof id === 'string') : [],
      weakNodeIds: Array.isArray(p.weakNodeIds) ? p.weakNodeIds.filter(id => typeof id === 'string') : [],
      settings: isObject(p.settings) ? p.settings : {},
    };
  }
  function eduSnapshot(state, profile) {
    const scope = MOTIF_CORE.resolveEduSafetyAndScope({ ageStatus: state.age_status || 'unknown', topikLevel: profile.topikLevel, nativeLang: profile.nativeLang,
      nativeAssistAvailable: profile.nativeAssistAvailable });
    const strata = MOTIF_CORE.selectStrataRecommendations({ vessel: 'education', topikLevel: profile.topikLevel, masteredNodeIds: profile.masteredNodeIds, weakNodeIds: profile.weakNodeIds });
    return {
      profile: { tutorId: profile.tutorId, topikLevel: profile.topikLevel, nativeLang: profile.nativeLang, nativeAssistAvailable: profile.nativeAssistAvailable,
        masteredNodeIds: profile.masteredNodeIds, weakNodeIds: profile.weakNodeIds },
      scope,
      strata,
      tutors: MOTIF_CORE.EDU_SUPPORTED_TUTORS.map(id => ({ id, name: MOTIF_CORE.PULSE_TUTOR_ENVELOPES[id].name })),
      minor_notice: scope.minor_safe_track ? MOTIF_CORE.VOICE_TEXT.eduMinorNotice : null,
    };
  }
  function statePayload(ctx, vessel, eduDoc) {
    const state = ctx.state;
    const lock = lockReason(state);
    const persona = state.persona;
    const domainId = vessel === 'education' ? 'study' : 'work';
    const profile = eduProfileOf(eduDoc);
    let vector = persona ? MOTIF_CORE.computeEffectivePersona(persona, { domainId, characterEnvelope: state.character_envelope || null }).p_eff : null;
    if (vector && vessel === 'education') vector = MOTIF_CORE.clampPersonaToTutorEnvelope(vector, profile.tutorId);
    const categoryId = persona?.category_chosen ? (persona.active_chat_category_id || 'neutral_default') : 'neutral_default';
    const budget = readBudgetFor(ctx);
    const modelTier = MOTIF_CORE.resolveModelTier({ budgetState: { monthlySpentKrw: budget.spentKrw }, categoryId });
    // CC8: 만 14세 미만 동결 · 격리 상태에서는 기존 기억 영수증 · 촉매 초안 · 교육 개인화 내용을 내려보내지 않는다
    const quarantined = state.storage_frozen_under_14 === true || state.access_quarantined === true;
    return {
      ok: true,
      user_id: ctx.subject,
      compartment: ctx.compartment,
      vessel,
      e2e_sealed_local_only: ctx.e2e,
      e2e_notice: ctx.e2e ? MOTIF_CORE.VOICE_TEXT.e2eWebNotice : null,
      pending_wipe: publicPending(ctx.st.pendingWipe),
      safety_flags: ctx.st.safetyFlags,
      age_status: state.age_status,
      sensitive_derived_consent: state.sensitive_derived_consent === true,
      locked: Boolean(lock),
      lock_reason: lock,
      budget_tier: modelTier.budget_tier ?? modelTier.tier,
      model_tier: modelTier.tier,
      server_trial_tier: tier,
      revision: ctx.st.row.revision,
      wipe_epoch: ctx.wipeEpoch,
      // srv8 GE7: 교육 프로필 · 진도 · 설정 저장 세대 토큰(칸 파기 · 개인 연쇄 파기 · 교육 파기 세대)
      edu_state_token: eduStateTokenOf(ctx),
      memory_version: ctx.st.row.memoryVersion ?? 0,
      persona: {
        category_chosen: persona?.category_chosen === true,
        category_id: categoryId,
        honorific: persona?.honorific === 'casual' ? 'casual' : 'polite',
        axes: MOTIF_CORE.PERSONA_AXES.map(axis => ({ axis, label: MOTIF_CORE.PERSONA_AXIS_META[axis].label, value: vector ? vector[axis] : null })),
      },
      categories: MOTIF_CORE.allowedCategoriesForCompartment(ctx.compartment).map(id => ({ id, label: id === 'neutral_default' ? '기본 파트너' : MOTIF_CORE.CATEGORY_CATALOG[id].label })),
      catalyst: ctx.e2e || quarantined ? null : catalystSnapshot(state),
      edu: vessel === 'education' && !quarantined ? eduSnapshot(state, profile) : null,
      // srv9 GE4: 동결 · 격리 칸에서는 개인 설정도 내려보내지 않는다
      settings: quarantined ? null : profile.settings,
      weekly_card: quarantined ? null : weeklyCardOf(state),
      recent_receipts: ctx.e2e || quarantined ? [] : (state.recent_receipts || []).slice(-10).map(r => ({ event_id: r.event_id, label: r.label, ts: r.ts })),
      under_14_pending: state.pending_under_14_confirm === true,
      day1_notice: MOTIF_CORE.VOICE_TEXT.day1Notice,
    };
  }
  const readBudgetFor = ctx => readBudget(ctx.subject);
  const eduStateTokenOf = ctx => `${ctx.wipeEpoch}:${ctx.st?.personalWipeEpoch ?? 0}:${ctx.st?.eduPurgeEpoch ?? 0}`;
  // srv8 GE7: 클라이언트가 실은 파기 세대 · 교육 저장 세대 토큰이 현재와 다르면 낡은 화면의 저장으로 보고 409로 거절한다
  // srv8-r2 Q62: 웹 화면은 두 값을 늘 함께 보내므로 둘 다 빠진 웹 저장은 낡은 화면으로 보고 거절한다(네이티브는 무토큰 구형 호출만 허용하고, 보낸 값은 똑같이 대조한다)
  function assertEduStateFresh(ctx, input, who) {
    if (who.web === true && input.expectedWipeEpoch === undefined && input.eduStateToken === undefined) throw fault(409, 'STATE_CHANGED_RETRY', { retryable: false });
    // srv9 GE3: 교육 자료를 한 번이라도 파기한 칸은 교육 세대 토큰 없는 저장(웹 · 구형 네이티브)을 모두 낡은 화면으로 본다
    if ((ctx.st?.eduPurgeEpoch ?? 0) > 0 && input.eduStateToken === undefined) throw fault(409, 'STATE_CHANGED_RETRY', { retryable: false });
    if (input.expectedWipeEpoch !== undefined) {
      if (!Number.isSafeInteger(input.expectedWipeEpoch) || input.expectedWipeEpoch < 0) throw invalid();
      if (input.expectedWipeEpoch !== ctx.wipeEpoch) throw fault(409, 'STATE_CHANGED_RETRY', { retryable: false });
    }
    if (input.eduStateToken !== undefined) {
      if (typeof input.eduStateToken !== 'string' || !/^\d{1,15}:\d{1,15}:\d{1,15}$/.test(input.eduStateToken)) throw invalid();
      if (input.eduStateToken !== eduStateTokenOf(ctx)) throw fault(409, 'STATE_CHANGED_RETRY', { retryable: false });
    }
  }
  const readEdu = (who, ctx) => (ctx.e2e ? null : bridge.readEduDoc(who.subject, ctx.compartment));
  function context(who, compartment) {
    const ctx = loadContext(who.subject, compartment);
    ctx.subject = who.subject;
    return ctx;
  }

  function assertWritable(ctx, { allowPendingUnder14 = false } = {}) {
    // A2 · GA5 · srv5 D5: 유예 · 격리 · 만 14세 미만 동결 · E2E에는 어떤 영구 저장도 받지 않으며, confirm_under_14 · dismiss_under_14도 pending_under_14_confirm만 면제한다
    const lock = lockReason(ctx.state);
    if (lock && !(allowPendingUnder14 && lock === 'pending_under_14_confirm')) {
      throw fault(409, 'MOTIF_LOCKED', { body: { lock_reason: lock, pending_wipe: publicPending(ctx.st.pendingWipe) } });
    }
    if (ctx.e2e) throw fault(409, 'E2E_SEALED_LOCAL_ONLY');
  }

  // ── GET /state ──
  function getState(who, url) {
    const keys = [...url.searchParams.keys()];
    if (keys.some(k => !['compartment', 'vessel'].includes(k)) || keys.some(k => url.searchParams.getAll(k).length !== 1)) throw invalid();
    const compartment = compartmentOf(url.searchParams.get('compartment') ?? undefined);
    const vessel = url.searchParams.get('vessel') ?? 'voice';
    if (!VESSELS.includes(vessel)) throw invalid();
    const ctx = context(who, compartment);
    return statePayload(ctx, vessel, readEdu(who, ctx));
  }

  return {
    getState, loadContext, context, statePayload, publicPending,
    textOf, mkEvent, persist, assertWritable,
    weeklyCardOf, catalystSnapshot, eduProfileOf, assertEduStateFresh, readEdu,
  };
}
