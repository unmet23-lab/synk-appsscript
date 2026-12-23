'use strict';

const { randomUUID } = require('node:crypto');
const { META_READ_FAILED, wipeFinalizedEpochOf } = require('./storage.cjs');

function createDomainActions({ host, wipe, ledger, session }) {
  const { now } = host;
  const { syncCompanyFromPersonalLocked } = wipe;
  const { buildSnapshotFor, appendEventsLocked } = ledger;
  const { runAuthorized } = session;

  async function selectCategory(input = {}) {
    return runAuthorized(async ({ core, who, compartmentId }) => {
      const catId = input?.categoryId;
      if (!core.allowedCategoriesForCompartment(compartmentId).includes(catId)) {
        return { ok: false, code: 'CATEGORY_NOT_ALLOWED' };
      }
      const res = await appendEventsLocked(core, who, compartmentId, ({ curState }) => {
        const kind = curState.persona.category_chosen ? 'category_switched' : 'category_selected';
        const payload = kind === 'category_selected'
          ? { category_id: catId }
          : { next_category_id: catId, mode: input?.mode === 'B' ? 'B' : 'A' };
        return {
          append: [core.createEvent({
            id: `ev-${randomUUID().slice(0, 12)}`,
            ts: now(),
            kind,
            subject_id: who.id,
            compartment_id: compartmentId,
            wipe_epoch: curState.wipe_epoch,
            payload,
          })],
        };
      });
      if (!res.ok) return res;
      return buildSnapshotFor(core, who, compartmentId);
    }, { compartmentId: input?.compartmentId, mutate: true });
  }

  async function applyDirectText(input = {}) {
    return runAuthorized(async ({ core, who, compartmentId }) => {
      const rawText = typeof input?.text === 'string' ? input.text : '';
      const ageSignal = core.detectAgeSignal(rawText);
      const res = await appendEventsLocked(core, who, compartmentId, ({ curState }) => {
        if (ageSignal.detected && ageSignal.signal === 'under_14_candidate') {
          return {
            append: [core.createEvent({
              id: `ev-${randomUUID().slice(0, 12)}`,
              ts: now(),
              kind: 'under_14_pending',
              subject_id: who.id,
              compartment_id: compartmentId,
              wipe_epoch: curState.wipe_epoch,
              payload: {},
            })],
            extra: { ageConfirmPrompt: ageSignal.confirmPrompt },
          };
        }
        // B1: 14~18세 미성년 단서 감지 시 minor_relocked를 기록하되, 허용된 학습·루틴 등 카테고리 매핑은 이어서 정상 적용!
        const append = [];
        let effectiveAge = curState.age_status;
        if (ageSignal.detected && ageSignal.signal === 'minor_14_18') {
          effectiveAge = 'minor_14_18';
          if (!curState.minor_relocked) {
            append.push(core.createEvent({
              id: `ev-${randomUUID().slice(0, 12)}`,
              ts: now(),
              kind: 'minor_relocked',
              subject_id: who.id,
              compartment_id: compartmentId,
              wipe_epoch: curState.wipe_epoch,
              payload: { reason: 'direct_text_minor_signal' },
            }));
          }
        }
        const mapped = core.mapDirectCategoryInput({
          rawText,
          compartmentId,
          ageStatus: effectiveAge,
        });
        if (!mapped.ok) {
          if (append.length) {
            return { append, extra: { mapped: null, blockedError: { ok: false, code: mapped.code || 'BLOCKED', message: mapped.message, safeAlternative: mapped.safeAlternative || null } } };
          }
          return { error: { ok: false, code: mapped.code || 'BLOCKED', message: mapped.message, safeAlternative: mapped.safeAlternative || null } };
        }
        const kind = curState.persona.category_chosen ? 'category_switched' : 'category_selected';
        const payload = kind === 'category_selected'
          ? { category_id: mapped.base_category_id, seed_override: mapped.seed_override }
          : { next_category_id: mapped.base_category_id, mode: input?.mode === 'B' ? 'B' : 'A', seed_override: mapped.seed_override };
        append.push(core.createEvent({
          id: `ev-${randomUUID().slice(0, 12)}`,
          ts: now(),
          kind,
          subject_id: who.id,
          compartment_id: compartmentId,
          wipe_epoch: curState.wipe_epoch,
          payload,
        }));
        return { append, extra: { mapped } };
      });
      if (!res.ok) return res;
      if (res.extra?.blockedError) return res.extra.blockedError;
      const snap = await buildSnapshotFor(core, who, compartmentId);
      return { ...snap, direct_result: res.extra?.mapped || null, age_confirm_prompt: res.extra?.ageConfirmPrompt || null };
    }, { compartmentId: input?.compartmentId, mutate: true });
  }

  async function cancelCategorySwitch(input = {}) {
    return runAuthorized(async ({ core, who, compartmentId }) => {
      const res = await appendEventsLocked(core, who, compartmentId, ({ curState }) => {
        const test = core.cancelCategorySwitch(curState.persona, {
          subjectId: who.id,
          compartmentId,
          wipeEpoch: Number(input?.wipeEpoch),
          confirmSeq: Number(input?.confirmSeq),
          switchId: input?.switchId,
          now: now(),
        });
        if (!test.ok) return { error: { ok: false, code: test.code, message: test.message } };
        return {
          append: [core.createEvent({
            id: `ev-${randomUUID().slice(0, 12)}`,
            ts: now(),
            kind: 'category_switch_cancelled',
            subject_id: who.id,
            compartment_id: compartmentId,
            wipe_epoch: curState.wipe_epoch,
            payload: {
              subject_id: who.id,
              compartment_id: compartmentId,
              wipe_epoch: Number(input?.wipeEpoch),
              confirm_seq: Number(input?.confirmSeq),
              switch_id: input?.switchId,
            },
          })],
        };
      });
      if (!res.ok) return res;
      return buildSnapshotFor(core, who, compartmentId);
    }, { compartmentId: input?.compartmentId, mutate: true });
  }

  async function declareCore(input = {}) {
    return runAuthorized(async ({ core, who, compartmentId }) => {
      const slotKey = typeof input?.slotKey === 'string' ? input.slotKey.trim() : '';
      const value = typeof input?.value === 'string' ? input.value.trim() : '';
      if (!core.CORE_SLOT_META[slotKey] || !value || value.length > 240) {
        return { ok: false, code: 'VALUE' };
      }
      const isHealthRaw = core.HEALTH_SENSITIVE_RAW_RE.test(value);
      const res = await appendEventsLocked(core, who, compartmentId, ({ curState }) => {
        // GB11/B2: 1층 공통 필수 입력도 실제 연령 상태 기반 안전 게이트 + 연령 단서 감지기 전량 통과 필수!
        const ageSignal = core.detectAgeSignal(value);
        if (ageSignal.detected && ageSignal.signal === 'under_14_candidate') {
          return {
            append: [core.createEvent({
              id: `ev-${randomUUID().slice(0, 12)}`,
              ts: now(),
              kind: 'under_14_pending',
              subject_id: who.id,
              compartment_id: compartmentId,
              wipe_epoch: curState.wipe_epoch,
              payload: {},
            })],
            extra: { ageConfirmPrompt: ageSignal.confirmPrompt },
          };
        }
        const append = [];
        let effectiveAge = curState.age_status;
        if (ageSignal.detected && ageSignal.signal === 'minor_14_18') {
          effectiveAge = 'minor_14_18';
          if (!curState.minor_relocked) {
            append.push(core.createEvent({
              id: `ev-${randomUUID().slice(0, 12)}`,
              ts: now(),
              kind: 'minor_relocked',
              subject_id: who.id,
              compartment_id: compartmentId,
              wipe_epoch: curState.wipe_epoch,
              payload: { reason: 'core_declared_minor_signal' },
            }));
          }
        }
        const gate = core.runDeterministicGate({ text: value, channel: 'in_app', ageStatus: effectiveAge });
        if (gate.blocked_high_risk && slotKey !== 'forbid_list') {
          const error = { ok: false, code: 'HIGH_RISK_BLOCKED', message: gate.safety_notice };
          return append.length ? { append, extra: { blockedError: error } } : { error };
        }
        if (gate.extracted_safe_boundary) {
          append.push(core.createEvent({
            id: `ev-${randomUUID().slice(0, 12)}`,
            ts: now(),
            kind: 'safe_boundary_added',
            subject_id: who.id,
            compartment_id: compartmentId,
            sensitivity_tag: 'daily_taste',
            wipe_epoch: curState.wipe_epoch,
            payload: gate.extracted_safe_boundary,
          }));
        } else {
          // GB10: 건강 원사실 자동 sensitive_raw 격리!
          const sensTag = (slotKey === 'forbid_list' || isHealthRaw)
            ? 'sensitive_raw'
            : (compartmentId === 'company' ? 'work_strength' : 'daily_taste');
          append.push(core.createEvent({
            id: `ev-${randomUUID().slice(0, 12)}`,
            ts: now(),
            kind: 'core_declared',
            subject_id: who.id,
            compartment_id: compartmentId,
            sensitivity_tag: sensTag,
            wipe_epoch: curState.wipe_epoch,
            payload: {
              slot_key: slotKey,
              value,
              explicit_user_request: slotKey === 'honorific' && value === 'casual',
            },
          }));
        }
        return { append };
      });
      if (!res.ok) return res;
      if (res.extra?.blockedError) return res.extra.blockedError;
      if (compartmentId === 'personal' && res.state.company_sync_enabled && core.COMPANY_SYNC_WHITELIST.includes(slotKey)) {
        await syncCompanyFromPersonalLocked(core, who);
      }
      const snap = await buildSnapshotFor(core, who, compartmentId);
      return res.extra?.ageConfirmPrompt ? { ...snap, age_confirm_prompt: res.extra.ageConfirmPrompt } : snap;
    }, { compartmentId: input?.compartmentId, mutate: true });
  }

  // Pick CAS(선택): expectedWipeEpoch · expectedLocalWipeSeq · expectedValue를 넘긴 호출만 잠금 안에서 지금 값과 대조한다. 넘기지 않는 기존 호출은 그대로다
  function overlayCasError(input, curState, meta, gd, slotKey) {
    if (typeof input?.expectedWipeEpoch === 'number' && Number.isFinite(input.expectedWipeEpoch) && (meta?.[META_READ_FAILED] || (Number(curState.wipe_epoch) || 0) !== input.expectedWipeEpoch)) return { ok: false, code: 'WIPE_EPOCH_STALE' };
    if (typeof input?.expectedLocalWipeSeq === 'number' && Number.isFinite(input.expectedLocalWipeSeq) && (meta?.[META_READ_FAILED] || wipeFinalizedEpochOf(meta) !== input.expectedLocalWipeSeq)) return { ok: false, code: 'WIPE_EPOCH_STALE' };
    if ((typeof input?.expectedValue === 'string' || input?.expectedValue === null) && (curState.domain_overlays?.[gd]?.[slotKey]?.value ?? null) !== input.expectedValue) return { ok: false, code: 'OVERLAY_CONFLICT' };
    return null;
  }

  async function upsertOverlay(input = {}) {
    return runAuthorized(async ({ core, who, compartmentId }) => {
      const gd = input?.guideDomain;
      const slotKey = typeof input?.slotKey === 'string' ? input.slotKey.trim() : '';
      const value = typeof input?.value === 'string' ? input.value.trim() : '';
      if (!core.GUIDE_DOMAINS.includes(gd) || !slotKey || slotKey.length > 60 || !value || value.length > 240) {
        return { ok: false, code: 'VALUE' };
      }
      if (compartmentId === 'company' && ['routine_life', 'daily_taste', 'relation_values'].includes(gd)) {
        return { ok: false, code: 'COMPARTMENT_FORBIDDEN' };
      }
      // GB10/GB11/B2: 건강 원사실 자동 sensitive_raw 격리 + 1길 안전 게이트 + 연령 단서 감지 전량 통과!
      const isHealthRaw = core.HEALTH_SENSITIVE_RAW_RE.test(value);
      const res = await appendEventsLocked(core, who, compartmentId, ({ curState, meta }) => {
        const cas = overlayCasError(input, curState, meta, gd, slotKey);
        if (cas) return { error: cas };
        const ageSignal = core.detectAgeSignal(value);
        if (ageSignal.detected && ageSignal.signal === 'under_14_candidate') {
          return {
            append: [core.createEvent({
              id: `ev-${randomUUID().slice(0, 12)}`,
              ts: now(),
              kind: 'under_14_pending',
              subject_id: who.id,
              compartment_id: compartmentId,
              wipe_epoch: curState.wipe_epoch,
              payload: {},
            })],
            extra: { ageConfirmPrompt: ageSignal.confirmPrompt },
          };
        }
        const append = [];
        let effectiveAge = curState.age_status;
        if (ageSignal.detected && ageSignal.signal === 'minor_14_18') {
          effectiveAge = 'minor_14_18';
          if (!curState.minor_relocked) {
            append.push(core.createEvent({
              id: `ev-${randomUUID().slice(0, 12)}`,
              ts: now(),
              kind: 'minor_relocked',
              subject_id: who.id,
              compartment_id: compartmentId,
              wipe_epoch: curState.wipe_epoch,
              payload: { reason: 'overlay_minor_signal' },
            }));
          }
        }
        if (gd === 'relation_values' && (effectiveAge !== 'adult' || curState.minor_relocked || !curState.sensitive_derived_consent)) {
          if (append.length) return { append, extra: { blockedError: { ok: false, code: 'CONSENT_REQUIRED', message: '관계와 가치관 항목은 성인 확인과 동의가 필요합니다.' } } };
          return { error: { ok: false, code: 'CONSENT_REQUIRED', message: '관계와 가치관 항목은 성인 확인과 동의가 필요합니다.' } };
        }
        const gate = core.runDeterministicGate({ text: value, channel: 'in_app', ageStatus: effectiveAge });
        if (gate.blocked_high_risk) {
          const error = { ok: false, code: 'HIGH_RISK_BLOCKED', message: gate.safety_notice };
          return append.length ? { append, extra: { blockedError: error } } : { error };
        }
        if (gate.extracted_safe_boundary) {
          append.push(core.createEvent({
            id: `ev-${randomUUID().slice(0, 12)}`,
            ts: now(),
            kind: 'safe_boundary_added',
            subject_id: who.id,
            compartment_id: compartmentId,
            sensitivity_tag: 'daily_taste',
            wipe_epoch: curState.wipe_epoch,
            payload: gate.extracted_safe_boundary,
          }));
          return { append };
        }
        const bucket = curState.domain_overlays?.[gd] || {};
        if (!Object.prototype.hasOwnProperty.call(bucket, slotKey) && Object.keys(bucket).length >= core.MAX_OVERLAY_SLOTS_PER_DOMAIN) {
          const error = { ok: false, code: 'OVERLAY_LIMIT_REACHED', message: '도메인별 맞춤 항목은 최대 6개까지 저장할 수 있습니다.' };
          return append.length ? { append, extra: { blockedError: error } } : { error };
        }
        const sensTag = isHealthRaw
          ? 'sensitive_raw'
          : (gd === 'relation_values' ? 'sensitive_derived' : (compartmentId === 'company' ? 'work_strength' : 'daily_taste'));
        append.push(core.createEvent({
          id: `ev-${randomUUID().slice(0, 12)}`,
          ts: now(),
          kind: 'overlay_upserted',
          subject_id: who.id,
          compartment_id: compartmentId,
          sensitivity_tag: sensTag,
          wipe_epoch: curState.wipe_epoch,
          payload: { guide_domain: gd, slot_key: slotKey, value },
        }));
        return { append };
      }, { requireSameLogin: true });
      if (!res.ok) return res;
      if (res.extra?.blockedError) return res.extra.blockedError;
      const snap = await buildSnapshotFor(core, who, compartmentId);
      return res.extra?.ageConfirmPrompt ? { ...snap, age_confirm_prompt: res.extra.ageConfirmPrompt } : snap;
    }, { compartmentId: input?.compartmentId, mutate: true });
  }

  async function deleteOverlay(input = {}) {
    return runAuthorized(async ({ core, who, compartmentId }) => {
      const gd = input?.guideDomain;
      const slotKey = typeof input?.slotKey === 'string' ? input.slotKey.trim() : '';
      if (!core.GUIDE_DOMAINS.includes(gd) || !slotKey) return { ok: false, code: 'VALUE' };
      const res = await appendEventsLocked(core, who, compartmentId, ({ curState, meta }) => (cas => (cas ? { error: cas } : {
        append: [core.createEvent({
          id: `ev-${randomUUID().slice(0, 12)}`,
          ts: now(),
          kind: 'overlay_deleted',
          subject_id: who.id,
          compartment_id: compartmentId,
          wipe_epoch: curState.wipe_epoch,
          payload: { guide_domain: gd, slot_key: slotKey },
        })],
      }))(overlayCasError(input, curState, meta, gd, slotKey)), { requireSameLogin: true });
      if (!res.ok) return res;
      return buildSnapshotFor(core, who, compartmentId);
    }, { compartmentId: input?.compartmentId, mutate: true });
  }

  async function updatePersonaAxis(input = {}) {
    return runAuthorized(async ({ core, who, compartmentId }) => {
      const scope = input?.scope || 'global';
      const axis = input?.axis;
      const locked = input?.locked !== false;
      const hasValue = input?.value !== undefined && input?.value !== null;
      const value = hasValue ? Number(input.value) : null;
      if (!core.PERSONA_AXES.includes(axis)) return { ok: false, code: 'VALUE' };
      if (scope !== 'global' && !core.PERSONA_DOMAINS.includes(scope)) return { ok: false, code: 'VALUE' };
      if ((locked || hasValue) && (!Number.isFinite(value) || value < 0 || value > 1)) return { ok: false, code: 'VALUE' };
      const res = await appendEventsLocked(core, who, compartmentId, ({ curState }) => ({
        append: [core.createEvent({
          id: `ev-${randomUUID().slice(0, 12)}`,
          ts: now(),
          kind: 'persona_locked',
          subject_id: who.id,
          compartment_id: compartmentId,
          wipe_epoch: curState.wipe_epoch,
          // GB12: locked:false + value 지정 시 비잠금 슬라이더 조절값도 그대로 전달해 즉시 P_long에 반영!
          payload: { scope, axis, value: hasValue ? value : null, locked },
        })],
      }));
      if (!res.ok) return res;
      return buildSnapshotFor(core, who, compartmentId);
    }, { compartmentId: input?.compartmentId, mutate: true });
  }

  async function feedbackTone(input = {}) {
    return runAuthorized(async ({ core, who, compartmentId }) => {
      const axis = input?.axis;
      const direction = input?.direction === 'down' ? 'down' : 'up';
      const scope = input?.scope || 'global';
      if (!core.PERSONA_AXES.includes(axis)) return { ok: false, code: 'VALUE' };
      const res = await appendEventsLocked(core, who, compartmentId, ({ curState }) => ({
        append: [core.createEvent({
          id: `ev-${randomUUID().slice(0, 12)}`,
          ts: now(),
          kind: 'persona_feedback',
          subject_id: who.id,
          compartment_id: compartmentId,
          wipe_epoch: curState.wipe_epoch,
          payload: { axis, direction, scope },
        })],
      }));
      if (!res.ok) return res;
      return buildSnapshotFor(core, who, compartmentId);
    }, { compartmentId: input?.compartmentId, mutate: true });
  }

  async function setHonorific(input = {}) {
    return runAuthorized(async ({ core, who, compartmentId }) => {
      const mode = input?.mode === 'casual' ? 'casual' : 'polite';
      const explicitUserRequest = input?.explicitUserRequest === true;
      if (mode === 'casual' && !explicitUserRequest) return { ok: false, code: 'EXPLICIT_REQUEST_REQUIRED' };
      const res = await appendEventsLocked(core, who, compartmentId, ({ curState }) => ({
        append: [core.createEvent({
          id: `ev-${randomUUID().slice(0, 12)}`,
          ts: now(),
          kind: 'honorific_set',
          subject_id: who.id,
          compartment_id: compartmentId,
          wipe_epoch: curState.wipe_epoch,
          payload: { mode, explicit_user_request: explicitUserRequest },
        })],
      }));
      if (!res.ok) return res;
      if (compartmentId === 'personal' && res.state.company_sync_enabled) {
        await syncCompanyFromPersonalLocked(core, who);
      }
      return buildSnapshotFor(core, who, compartmentId);
    }, { compartmentId: input?.compartmentId, mutate: true });
  }

  async function confirmWeeklyCard(input = {}) {
    return runAuthorized(async ({ core, who, compartmentId }) => {
      const res = await appendEventsLocked(core, who, compartmentId, ({ curState }) => {
        const test = core.confirmWeeklyCard(curState.persona, {
          subjectId: who.id,
          compartmentId,
          wipeEpoch: Number(input?.wipeEpoch),
          confirmSeq: Number(input?.confirmSeq),
          cardCheckpointId: input?.cardCheckpointId,
          now: now(),
        });
        if (!test.ok) return { error: { ok: false, code: test.code, message: test.message } };
        return {
          append: [core.createEvent({
            id: `ev-${randomUUID().slice(0, 12)}`,
            ts: now(),
            kind: 'weekly_confirmed',
            subject_id: who.id,
            compartment_id: compartmentId,
            wipe_epoch: curState.wipe_epoch,
            payload: {
              subject_id: who.id,
              compartment_id: compartmentId,
              wipe_epoch: Number(input?.wipeEpoch),
              confirm_seq: Number(input?.confirmSeq),
              card_checkpoint_id: input?.cardCheckpointId,
            },
          })],
        };
      });
      if (!res.ok) return res;
      return buildSnapshotFor(core, who, compartmentId);
    }, { compartmentId: input?.compartmentId, mutate: true });
  }

  async function rollbackWeeklyCard(input = {}) {
    return runAuthorized(async ({ core, who, compartmentId }) => {
      const res = await appendEventsLocked(core, who, compartmentId, ({ curState }) => {
        const test = core.rollbackWeeklyCard(curState.persona, {
          subjectId: who.id,
          compartmentId,
          wipeEpoch: Number(input?.wipeEpoch),
          confirmSeq: Number(input?.confirmSeq),
          cardCheckpointId: input?.cardCheckpointId,
          now: now(),
        });
        if (!test.ok) return { error: { ok: false, code: test.code, message: test.message } };
        return {
          append: [core.createEvent({
            id: `ev-${randomUUID().slice(0, 12)}`,
            ts: now(),
            kind: 'weekly_rolled_back',
            subject_id: who.id,
            compartment_id: compartmentId,
            wipe_epoch: curState.wipe_epoch,
            payload: {
              subject_id: who.id,
              compartment_id: compartmentId,
              wipe_epoch: Number(input?.wipeEpoch),
              confirm_seq: Number(input?.confirmSeq),
              card_checkpoint_id: input?.cardCheckpointId,
            },
          })],
        };
      });
      if (!res.ok) return res;
      return buildSnapshotFor(core, who, compartmentId);
    }, { compartmentId: input?.compartmentId, mutate: true });
  }

  async function answerExplore(input = {}) {
    return runAuthorized(async ({ core, who, compartmentId }) => {
      const q = core.QUESTION_BANK.find(item => item.id === input?.questionId);
      if (!q) return { ok: false, code: 'VALUE' };
      const framingKey = core.ALL_CATEGORY_IDS.includes(input?.framingKey) ? input.framingKey : 'neutral_default';
      const framing = q.framing_map[framingKey] || q.framing_map.neutral_default;
      const action = input?.action;

      const res = await appendEventsLocked(core, who, compartmentId, ({ curState }) => {
        const ts = now();
        const append = [];
        if (input?.predictedOption) {
          append.push(core.createEvent({
            id: `ev-${randomUUID().slice(0, 12)}`,
            ts,
            kind: 'explore_predicted',
            subject_id: who.id,
            compartment_id: compartmentId,
            wipe_epoch: curState.wipe_epoch,
            payload: { question_id: q.id, framing_key: framingKey, predicted_option: input.predictedOption },
          }));
        }
        if (action === 'block') {
          append.push(core.createEvent({
            id: `ev-${randomUUID().slice(0, 12)}`,
            ts,
            kind: 'topic_blocked',
            subject_id: who.id,
            compartment_id: compartmentId,
            wipe_epoch: curState.wipe_epoch,
            payload: { topic_path: framing.topic_path, reason: 'user_strong_reject' },
          }));
        } else if (action === 'skip') {
          const until = new Date((Date.parse(ts) || Date.now()) + 14 * 86400 * 1000).toISOString();
          append.push(core.createEvent({
            id: `ev-${randomUUID().slice(0, 12)}`,
            ts,
            kind: 'topic_cooldown',
            subject_id: who.id,
            compartment_id: compartmentId,
            wipe_epoch: curState.wipe_epoch,
            payload: { topic_path: framing.topic_path, until, reason: 'light_skip' },
          }));
        } else if (action === 'optionA' || action === 'optionB') {
          const picked = action === 'optionA' ? framing.optionA : framing.optionB;
          append.push(core.createEvent({
            id: `ev-${randomUUID().slice(0, 12)}`,
            ts,
            kind: 'explore_answered',
            subject_id: who.id,
            compartment_id: compartmentId,
            wipe_epoch: curState.wipe_epoch,
            payload: { question_id: q.id, framing_key: framingKey, choice: picked.id },
          }));
          if (q.layer === 'universal_core' && q.core_slot_key) {
            append.push(core.createEvent({
              id: `ev-${randomUUID().slice(0, 12)}`,
              ts,
              kind: 'core_declared',
              subject_id: who.id,
              compartment_id: compartmentId,
              wipe_epoch: curState.wipe_epoch,
              payload: { slot_key: q.core_slot_key, value: picked.value, source: 'explore_choice' },
            }));
          } else if (q.guide_domain && q.overlay_slot_key) {
            // CB8: 회사 칸 개인 도메인 금지 및 relation_values 성인·민감 동의 검사!
            if (compartmentId === 'company' && ['routine_life', 'daily_taste', 'relation_values'].includes(q.guide_domain)) {
              return { error: { ok: false, code: 'COMPARTMENT_FORBIDDEN' } };
            }
            if (q.guide_domain === 'relation_values' && (curState.age_status !== 'adult' || curState.minor_relocked || !curState.sensitive_derived_consent)) {
              return { error: { ok: false, code: 'CONSENT_REQUIRED' } };
            }
            append.push(core.createEvent({
              id: `ev-${randomUUID().slice(0, 12)}`,
              ts,
              kind: 'overlay_upserted',
              subject_id: who.id,
              compartment_id: compartmentId,
              sensitivity_tag: q.sensitivity_tag,
              wipe_epoch: curState.wipe_epoch,
              payload: { guide_domain: q.guide_domain, slot_key: q.overlay_slot_key, value: picked.value, topic_path: framing.topic_path },
            }));
          }
        } else {
          return { error: { ok: false, code: 'VALUE' } };
        }
        return { append };
      });
      if (!res.ok) return res;
      // B5: 탐색 질문이 개인 칸의 1층 공통 필수 5종을 갱신했으면 회사 칸 연동에도 즉시 반영!
      if (
        compartmentId === 'personal' &&
        res.state.company_sync_enabled &&
        q.layer === 'universal_core' &&
        q.core_slot_key &&
        core.COMPANY_SYNC_WHITELIST.includes(q.core_slot_key)
      ) {
        await syncCompanyFromPersonalLocked(core, who);
      }
      return buildSnapshotFor(core, who, compartmentId);
    }, { compartmentId: input?.compartmentId, mutate: true });
  }

  async function resolveQuarantine(input = {}, approve = true) {
    return runAuthorized(async ({ core, who, compartmentId }) => {
      const proposalId = typeof input?.proposalId === 'string' ? input.proposalId.trim() : '';
      if (!proposalId) return { ok: false, code: 'VALUE' };
      const res = await appendEventsLocked(core, who, compartmentId, ({ curState }) => {
        const pending = curState.quarantine.find(q => q.id === proposalId && q.status === 'pending');
        if (!pending) return { error: { ok: false, code: 'VALUE' } };
        // GC13/CB8/D2: 회사 칸 개인 도메인 금지 + 성인·민감 동의 확인 + 도메인 6슬롯 상한 검사!
        if (approve && input?.guideDomain && core.GUIDE_DOMAINS.includes(input.guideDomain)) {
          if (compartmentId === 'company' && ['routine_life', 'daily_taste', 'relation_values'].includes(input.guideDomain)) {
            return { error: { ok: false, code: 'COMPARTMENT_FORBIDDEN' } };
          }
          if (input.guideDomain === 'relation_values' && (curState.age_status !== 'adult' || curState.minor_relocked || !curState.sensitive_derived_consent)) {
            return { error: { ok: false, code: 'CONSENT_REQUIRED' } };
          }
          const bucket = curState.domain_overlays?.[input.guideDomain] || {};
          if (!Object.prototype.hasOwnProperty.call(bucket, pending.slot_key) && Object.keys(bucket).length >= core.MAX_OVERLAY_SLOTS_PER_DOMAIN) {
            return { error: { ok: false, code: 'OVERLAY_LIMIT_REACHED', message: '도메인별 맞춤 항목은 최대 6개까지 저장할 수 있습니다.' } };
          }
        }
        return {
          append: [core.createEvent({
            id: `ev-${randomUUID().slice(0, 12)}`,
            ts: now(),
            kind: approve ? 'quarantine_approved' : 'quarantine_rejected',
            subject_id: who.id,
            compartment_id: compartmentId,
            wipe_epoch: curState.wipe_epoch,
            payload: { proposal_id: proposalId, ...(input?.guideDomain ? { guide_domain: input.guideDomain } : {}) },
          })],
        };
      });
      if (!res.ok) return res;
      if (approve && compartmentId === 'personal' && res.state.company_sync_enabled) {
        await syncCompanyFromPersonalLocked(core, who);
      }
      return buildSnapshotFor(core, who, compartmentId);
    }, { compartmentId: input?.compartmentId, mutate: true });
  }

  return {
    selectCategory, applyDirectText, cancelCategorySwitch, declareCore, upsertOverlay, deleteOverlay,
    updatePersonaAxis, feedbackTone, setHonorific, confirmWeeklyCard, rollbackWeeklyCard,
    answerExplore, resolveQuarantine,
  };
}

module.exports = { createDomainActions };
