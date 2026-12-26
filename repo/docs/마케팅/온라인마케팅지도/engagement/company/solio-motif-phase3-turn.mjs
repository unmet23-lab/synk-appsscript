import { MOTIF_CORE } from './solio-motif-phase3-core-mirror.mjs';
import { postCheckLlmOutput, serverLlmBlockReasons, SECRET_OR_PII_RE } from './solio-motif-phase3-llm.mjs';
import {
  UUID, fault, invalid, onlyKeys, compartmentOf, optBool, lockReason,
  personalWipeEpochOf, effectiveAgeStatus, isOwnUnder14Pending, canReplayIdemHit,
} from './solio-motif-phase3-state.mjs';
import { topicPathOf } from './solio-motif-phase3-actions.mjs';

const kstHour = ms => new Date(ms + 9 * 3600 * 1000).getUTCHours();

export function createPhase3Turn({ bridge, tier, now, iso, newId, keyed, reauth, state, usage, llm }) {
  const { context, loadContext, publicPending, textOf, persist, eduProfileOf, readEdu } = state;
  const { aiSettings, callLlm } = llm;
  const {
    readBudget, reserveBudget, refundBudget,
    recentTurnsFor, recordRecentTurn, peekLateNightTurns, commitLateNightTurn,
    TURN_IDEMPOTENCY_TTL_MS, turnIdempotencyMap, clearTurnIdempotency,
    idemDocOf, saveIdemDoc, loadIdemDoc, pruneIdemDocs, pruneTurnIdempotency, idemCapacityFull,
    PENDING_VOICE_CONFIRM_TTL_MS, pendingVoiceConfirmMap, recordPendingVoiceConfirm,
  } = usage;

  // ── POST /turn ──
  const DECL_LABEL_SLOTS = new Set(['answer_length', 'conclusion_order', 'answer_structure']);
  function receiptLabel(ev) {
    if (ev.kind === 'safe_boundary_added') return ev.payload?.text || null;
    if (ev.kind !== 'core_declared') return null;
    const slot = ev.payload?.slot_key;
    if (DECL_LABEL_SLOTS.has(slot)) return `${MOTIF_CORE.humanSlotLabel(slot)} 선호`;
    return MOTIF_CORE.humanSlotLabel(slot);
  }
  async function turn(req, who, input) {
    onlyKeys(input, ['compartment', 'text', 'inputMode', 'confidence', 'backgroundNoise', 'ephemeral', 'vessel', 'localHour', 'clientRequestId', 'expectedWipeEpoch'], ['text']);
    const compartment = compartmentOf(input.compartment);
    const text = textOf(input.text);
    const inputMode = input.inputMode === undefined ? 'text' : input.inputMode;
    if (!['text', 'voice'].includes(inputMode)) throw invalid();
    const confidence = input.confidence === undefined ? null : input.confidence;
    if (confidence !== null && (typeof confidence !== 'number' || !Number.isFinite(confidence) || confidence < 0 || confidence > 1)) throw invalid();
    const backgroundNoise = optBool(input.backgroundNoise);
    const ephemeral = optBool(input.ephemeral);
    const vessel = input.vessel === undefined ? 'voice' : input.vessel;
    if (!['voice', 'education'].includes(vessel)) throw invalid();
    const localHour = input.localHour === undefined ? kstHour(now()) : input.localHour;
    if (!Number.isSafeInteger(localHour) || localHour < 0 || localHour > 23) throw invalid();
    const clientRequestId = input.clientRequestId === undefined ? null : input.clientRequestId;
    if (clientRequestId !== null && (typeof clientRequestId !== 'string' || !UUID.test(clientRequestId))) throw invalid();
    const expectedWipeEpoch = input.expectedWipeEpoch === undefined ? null : input.expectedWipeEpoch;
    if (expectedWipeEpoch !== null && (!Number.isSafeInteger(expectedWipeEpoch) || expectedWipeEpoch < 0)) throw invalid();

    const ctx = context(who, compartment);
    // srv5 GD3: 호출자가 실은 파기 세대가 현재 서버 세대와 다르면 파기 전 재시도로 간주해 재시도 불가 409로 차단한다
    if (expectedWipeEpoch !== null && expectedWipeEpoch !== ctx.wipeEpoch) {
      throw fault(409, 'STATE_CHANGED_RETRY', { retryable: false });
    }
    // CA3: E2E 봉인 칸은 이번만 대화로만 쓸 수 있다(영구 쓰기는 409)
    if (ctx.e2e && !ephemeral) throw fault(409, 'E2E_SEALED_LOCAL_ONLY');

    const idemKey = clientRequestId ? `${who.subject}:${compartment}:${clientRequestId.toLowerCase()}` : null;
    // r5 GA1: 입력 원문 대신 HMAC 서명만 비교 키로 사용해 민감 발화 원문이 메모리에 남지 않게 한다
    const idemFingerprint = idemKey
      ? keyed('motif-turn-idem-fp', who.subject, compartment, text, inputMode, vessel, String(ephemeral), String(confidence ?? ''), String(Boolean(input.backgroundNoise)), String(input.localHour ?? ''))
      : null;
    const buildRedactedReplay = (meta, currentCtx, reasonTag = 'idempotent_sensitive_dedupe') => ({
      ok: true,
      ...(meta || { compartment, vessel, action: 'respond', reason: 'IDEMPOTENT_DEDUPE', sensitive_raw_not_stored: false, ephemeral, e2e_sealed_local_only: currentCtx.e2e }),
      reply_text: '이미 처리된 요청입니다.',
      memory_receipt: null,
      stored_event_ids: [],
      pending_action: null,
      confirmation_prompt: null,
      choices: null,
      safety_notice: null,
      suggest_category_cards: false,
      under_14_detected: false,
      unverified_fact_guard: false,
      minor_safe_track: currentCtx.state.age_status !== 'adult' || currentCtx.state.minor_relocked === true,
      voice: null,
      gear: null,
      explore: null,
      language_barrier: null,
      persona_vector: null,
      strata: null,
      weekly_card: null,
      budget_tier: null,
      model_tier: null,
      llm_used: false,
      llm_fallback: null,
      llm_block_reasons: [reasonTag],
      auto_model_note: MOTIF_CORE.VOICE_TEXT.autoModelNote,
      idempotent_replay: true,
      ...(isOwnUnder14Pending(meta, currentCtx.state) ? under14ReplayOf(meta, currentCtx.state) : {}),
    });
    const under14ReplayOf = (meta, state) => {
      const T = MOTIF_CORE.VOICE_TEXT;
      const notice = meta.action === 'safety_notice' ? MOTIF_CORE.runDeterministicGate({ text, channel: 'in_app', ageStatus: effectiveAgeStatus(state) }).safety_notice : null;
      return {
        reply_text: notice ? `${notice} ${T.under14ConfirmPrompt}` : T.under14ConfirmPrompt,
        choices: [{ id: 'confirm_under_14', label: T.under14ConfirmYes }, { id: 'dismiss_under_14', label: T.under14ConfirmNo }],
        safety_notice: notice,
        under_14_detected: true,
      };
    };
    const isReplyBlockedByLatestPolicy = (replyText, currentState) => {
      if (typeof replyText !== 'string' || !replyText.trim()) return false;
      const chk = postCheckLlmOutput(replyText, {
        forbiddenLines: currentState.forbidden_lines,
        blockedTopics: currentState.blocked_topics,
        safeBoundaries: currentState.safe_boundaries,
        unverifiedFactGuard: false,
      });
      return chk.reason === 'FORBIDDEN_LINE' || chk.reason === 'SAFE_BOUNDARY_VIOLATION';
    };
    let bypassIdemInsert = false;
    // srv8 GE1: 같은 clientRequestId가 이미 외부 LLM 과금을 마친 요청이면 다시 부르거나 예산을 다시 차감하지 않는다
    let alreadyBilled = false;
    // srv9 GF6: 이미 최근 턴 · 심야 횟수에 센 요청이면 다시 실행해도 또 세지 않는다
    let alreadyCounted = false;
    if (idemKey) {
      const stamp = now();
      pruneTurnIdempotency(stamp);
      pruneIdemDocs(stamp);
      const hit = turnIdempotencyMap.get(idemKey) ?? loadIdemDoc(idemKey, stamp);
      if (hit && (hit.inFlight || (stamp - hit.at) <= TURN_IDEMPOTENCY_TTL_MS)) {
        // srv10 Carbon F1: 재시작 뒤 SQLite에서 읽은 표식도 기록 시점의 파기 세대(wipeEpoch · personalWipeEpoch)가 지금과 다르면 무효로 본다
        if (hit.invalidatedByWipe === true || (!hit.inFlight && ((Number.isSafeInteger(hit.wipeEpoch) && hit.wipeEpoch !== ctx.wipeEpoch)
          || (hit.personalWipeEpoch ?? 0) !== personalWipeEpochOf(ctx)))) {
          throw fault(409, 'STATE_CHANGED_RETRY', { retryable: false });
        }
        if (hit.fingerprint !== idemFingerprint) throw fault(409, 'STATE_CHANGED_RETRY', { retryable: false });
        const hitHadSideEffect = Boolean(
          hit.hadStoredEvents
          || hit.sensitiveCompleted
          || hit.llmAttempted
          || (Array.isArray(hit.response?.stored_event_ids) && hit.response.stored_event_ids.length > 0)
          || hit.response?.llm_used === true,
        );
        if (hit.llmBilled === true || (hit.inFlight && hit.llmAttempted === true)) alreadyBilled = true;
        alreadyCounted = hit.turnCounted === true;
        if (hit.pendingWipeScrubbed === true && lockReason(ctx.state)) {
          bypassIdemInsert = true;
        } else if (hit.inFlight && hit.promise) {
          const settled = await hit.promise;
          await reauth(req, who, 'POST');
          if (compartment === 'company') bridge.assertCompanyAccess(who.subject);
          const afterJoinCtx = loadContext(who.subject, compartment);
          const latestHit = turnIdempotencyMap.get(idemKey);
          if (latestHit?.invalidatedByWipe === true
            || latestHit?.pendingWipeScrubbed === true
            || !canReplayIdemHit(hit, afterJoinCtx)
            || (latestHit && !canReplayIdemHit(latestHit, afterJoinCtx))
            || (expectedWipeEpoch !== null && expectedWipeEpoch !== afterJoinCtx.wipeEpoch)) {
            throw fault(409, 'STATE_CHANGED_RETRY', { retryable: false });
          }
          // srv8 GE4: 대기 뒤 최신 캐시 표식을 다시 읽어, 정리 · 축약 · 미캐시된 요청이면 예전 본문 대신 본문 없는 축약 응답만 돌려준다
          const latest = turnIdempotencyMap.get(idemKey);
          if (!latest || latest.redactReplay === true || latest.sensitiveCompleted === true || !latest.response) {
            return buildRedactedReplay({
              compartment: settled?.compartment ?? compartment,
              vessel: settled?.vessel ?? vessel,
              action: settled?.action ?? 'respond',
              reason: settled?.reason ?? 'IDEMPOTENT_DEDUPE',
              sensitive_raw_not_stored: settled?.sensitive_raw_not_stored === true,
              ephemeral: settled?.ephemeral === true,
              e2e_sealed_local_only: settled?.e2e_sealed_local_only === true,
              under_14_detected: settled?.under_14_detected === true,
            }, afterJoinCtx, 'idempotent_inflight_redacted');
          }
          if (isReplyBlockedByLatestPolicy(latest.response.reply_text, afterJoinCtx.state)) {
            return buildRedactedReplay({
              compartment: settled.compartment,
              vessel: settled.vessel,
              action: settled.action,
              reason: settled.reason,
              sensitive_raw_not_stored: settled.sensitive_raw_not_stored === true,
              ephemeral: settled.ephemeral === true,
              e2e_sealed_local_only: settled.e2e_sealed_local_only === true,
            }, afterJoinCtx, 'idempotent_policy_redacted');
          }
          return { ...latest.response, idempotent_replay: true };
        } else if (hit.llmBilled === true && !hit.response && hit.sensitiveCompleted !== true) {
          // srv8 GE1: 과금 뒤 오류로 끝난 요청의 재시도는 외부 LLM 없이 결정론 응답으로 원장 쓰기만 안전하게 마친다
          alreadyBilled = true;
        } else if (hit.sensitiveCompleted === true || (hit.pendingWipeScrubbed === true && (hit.hadStoredEvents || hit.llmAttempted))) {
          if (canReplayIdemHit(hit, ctx)) {
            return buildRedactedReplay(hit.summaryMeta, ctx);
          }
          // srv6 CD3: 이미 저장 또는 LLM 과금이 완료된 요청의 상태가 바뀐 뒤 재시도는 재실행하지 않고 409로 거절한다
          if (!lockReason(ctx.state)) throw fault(409, 'STATE_CHANGED_RETRY', { retryable: false });
          bypassIdemInsert = true;
        } else if (hit.response) {
          // srv9 GF7: 확인창이 든 응답은 처리 · 취소됐거나 잠금 · 파기 세대가 바뀌었으면 409, 30분이 지나 만료됐으면 새 confirm_id로 바꿔 돌려준다
          const pendingAction = hit.response.pending_action?.confirm_id ? hit.response.pending_action : null;
          if (pendingAction && (hit.confirmSettled === true || lockReason(ctx.state) || (hit.personalWipeEpoch ?? 0) !== personalWipeEpochOf(ctx) || hit.mode !== ctx.mode)) {
            throw fault(409, 'STATE_CHANGED_RETRY', { retryable: false });
          }
          if (canReplayIdemHit(hit, ctx)) {
            // srv6 GD3: 재생 직전 최신 금지선 · 영구 차단 주제 · 안전 제외 경계로 본문을 재검증해 새로 차단된 주제가 새지 않게 한다
            if (isReplyBlockedByLatestPolicy(hit.response.reply_text, ctx.state)) {
              return buildRedactedReplay({
                compartment: hit.response.compartment,
                vessel: hit.response.vessel,
                action: hit.response.action,
                reason: hit.response.reason,
                sensitive_raw_not_stored: hit.response.sensitive_raw_not_stored === true,
                ephemeral: hit.response.ephemeral === true,
                e2e_sealed_local_only: hit.response.e2e_sealed_local_only === true,
              }, ctx, 'idempotent_policy_redacted');
            }
            const live = pendingAction ? pendingVoiceConfirmMap.get(pendingAction.confirm_id) : null;
            if (pendingAction && (!live || stamp - live.at > PENDING_VOICE_CONFIRM_TTL_MS)) {
              hit.response = { ...hit.response, pending_action: { ...pendingAction, confirm_id: recordPendingVoiceConfirm(who.subject, compartment, pendingAction.type, text,
                ctx.wipeEpoch, personalWipeEpochOf(ctx), { cascadeCompany: pendingAction.cascade_company === true }) } };
            }
            return { ...hit.response, idempotent_replay: true };
          }
          if (hitHadSideEffect) {
            if (!lockReason(ctx.state)) throw fault(409, 'STATE_CHANGED_RETRY', { retryable: false });
            // srv7 Carbon E3: 일시 잠금 중 재시도라도 이미 저장·과금된 항목을 삭제하지 않고 평문만 비운 완료 표식을 보존한다
            turnIdempotencyMap.set(idemKey, {
              ...hit,
              at: stamp,
              inFlight: false,
              sensitiveCompleted: true,
              hadStoredEvents: Boolean(hit.hadStoredEvents || (Array.isArray(hit.response?.stored_event_ids) && hit.response.stored_event_ids.length > 0)),
              llmAttempted: Boolean(hit.llmAttempted || hit.response?.llm_used === true),
              summaryMeta: hit.summaryMeta || {
                compartment: hit.response.compartment,
                vessel: hit.response.vessel,
                action: hit.response.action,
                reason: hit.response.reason,
                sensitive_raw_not_stored: hit.response.sensitive_raw_not_stored === true,
                ephemeral: hit.response.ephemeral === true,
                e2e_sealed_local_only: hit.response.e2e_sealed_local_only === true,
              },
              promise: null,
              response: null,
            });
            bypassIdemInsert = true;
          } else {
            turnIdempotencyMap.delete(idemKey);
          }
        }
      }
    }

    let turnClearedIdem = false;
    let turnLlmAttempted = false;
    let turnMinor1418Detected = false;
    let idemEntry = null;
    const executeTurn = async () => {
    const eduDoc = vessel === 'education' ? readEdu(who, ctx) : null;
    const profile = eduProfileOf(eduDoc);
    const eduConfig = vessel === 'education' ? { tutorId: profile.tutorId, topikLevel: profile.topikLevel, nativeLang: profile.nativeLang,
      nativeAssistAvailable: profile.nativeAssistAvailable, masteredNodeIds: profile.masteredNodeIds, weakNodeIds: profile.weakNodeIds } : null;
    const budget = readBudget(who.subject);
    // GC22 · GD18 · GD12 · C8: 최근 10턴 탐색 이력(재기동 복원 포함)과 심야 연속 턴 횟수(읽기 전용 미리보기)를 코어에 넘긴다
    const bundleEvents = Array.isArray(ctx.st?.bundle?.events) ? ctx.st.bundle.events : null;
    ctx.state.recent_turns = recentTurnsFor(who.subject, compartment, ctx.wipeEpoch, bundleEvents);
    const peekedLateNight = peekLateNightTurns(who.subject, compartment, ctx.wipeEpoch, localHour);
    const consecutiveLateNightTurns = alreadyCounted && peekedLateNight > 1 ? peekedLateNight - 1 : peekedLateNight;
    const result = MOTIF_CORE.processOneTapVoiceTurn({ state: ctx.state, text, inputMode, confidence, backgroundNoise, ephemeral, vessel, eduConfig,
      verifiedRealtimeFacts: null, budgetState: { monthlySpentKrw: budget.spentKrw }, trialTier: tier, localHour, consecutiveLateNightTurns, now: iso(), idGen: newId });
    turnMinor1418Detected = result.minor_14_18_detected === true;
    // srv9 F-2: E2E 봉인 칸의 영구 변경 의도(통째 삭제 제외)는 확인창을 만들지 않고 봉인 안내로만 답한다
    if (ctx.e2e && ['confirm_high_impact', 'ephemeral_blocked_mutation'].includes(result.action) && (result.pending_action?.type ?? result.voice?.high_impact_intent) !== 'wipe_all') {
      Object.assign(result, { action: 'ephemeral_blocked_mutation', reason: 'E2E_SEALED_LOCAL_ONLY', pending_action: null, confirmation_prompt: null, choices: [],
        reply_text: `${MOTIF_CORE.VOICE_TEXT.e2eWebNotice} 영구 설정은 웹에서 바꿀 수 없습니다.` });
    }

    // C1 · srv3 CC2 · CC3: 영구 차단 확인창인데 주제명이 없거나 비밀/PII·T1 건강·미성년/회사 민감 원문이면 400이 나는 확인 단추를 내리지 않고 바로 안내한다
    if (result.action === 'confirm_high_impact' && result.pending_action?.type === 'permanent_topic_block') {
      const candidateTopic = topicPathOf(text);
      const textNorm = text.normalize('NFKC');
      const topicNorm = candidateTopic ? candidateTopic.normalize('NFKC') : '';
      const isSecretTopic = SECRET_OR_PII_RE.test(textNorm) || (topicNorm && SECRET_OR_PII_RE.test(topicNorm));
      const isHealthTopic = MOTIF_CORE.HEALTH_SENSITIVE_RAW_RE.test(textNorm) || (topicNorm && MOTIF_CORE.HEALTH_SENSITIVE_RAW_RE.test(topicNorm));
      const isFamilyTopic = MOTIF_CORE.FAMILY_PRIVATE_SENSITIVE_RE.test(textNorm) || (topicNorm && MOTIF_CORE.FAMILY_PRIVATE_SENSITIVE_RE.test(topicNorm));
      const minorSafeNow = ctx.state.age_status !== 'adult' || ctx.state.minor_relocked === true || result.minor_safe_track === true;
      if (!candidateTopic) {
        result.action = 'reconfirm';
        result.reason = 'TOPIC_NOT_SPECIFIED';
        result.pending_action = null;
        result.confirmation_prompt = null;
        result.choices = null;
        result.reply_text = '어떤 주제를 다시 꺼내지 않을지 주제 이름을 함께 말씀해 주세요.';
      } else if (isSecretTopic) {
        result.action = 'respond';
        result.reason = 'SECRET_OR_PII_BLOCKED';
        result.pending_action = null;
        result.confirmation_prompt = null;
        result.choices = null;
        result.sensitive_raw_not_stored = true;
        result.reply_text = '비밀번호, 주민등록번호, 카드번호, 인증 키 같은 민감 정보는 저장할 수 없습니다.';
      } else if ((tier !== 'T2' || minorSafeNow || compartment === 'company') && (isHealthTopic || isFamilyTopic)) {
        result.action = 'respond';
        result.reason = (tier !== 'T2' && isHealthTopic) ? 'SENSITIVE_RAW_BLOCKED_T1' : (minorSafeNow ? 'SENSITIVE_RAW_BLOCKED_MINOR' : (compartment === 'company' ? 'SENSITIVE_RAW_BLOCKED_COMPANY' : 'SENSITIVE_RAW_BLOCKED_T1'));
        result.pending_action = null;
        result.confirmation_prompt = null;
        result.choices = null;
        result.sensitive_raw_not_stored = true;
        result.reply_text = isHealthTopic ? MOTIF_CORE.VOICE_TEXT.errSensitiveT1 : '가족의 사적인 사정 같은 민감한 내용은 저장할 수 없습니다.';
      }
    }
    if (result.action === 'confirm_high_impact' && result.pending_action?.type) {
      const confirmId = recordPendingVoiceConfirm(who.subject, compartment, result.pending_action.type, text, ctx.wipeEpoch, personalWipeEpochOf(ctx),
        { cascadeCompany: result.pending_action.cascade_company === true });
      result.pending_action = { ...result.pending_action, confirm_id: confirmId };
    }

    // 저장할 사건: 이번만 대화 · E2E는 원장 0건(GC17 · CC1: ephemeral 만 14세 미만 단서도 저장 0건 · choices null로 유지하고, 14~18세 단서만 행 평문 safetyFlags로 단조 재잠금)
    // srv5 D3: 이번만 대화 · E2E 턴에서도 당해 턴의 안전 제외 경계 · 금지선 · T1 민감 원문 차단은 메모리 안에서 추출해 외부 LLM 문맥과 사후 검증에 즉시 반영한다
    const rawDeclEvents = (ephemeral || ctx.e2e)
      ? MOTIF_CORE.extractTurnMemoryDeclarations({
        text,
        compartmentId: compartment,
        ageStatus: result.minor_safe_track && ctx.state.age_status !== 'minor_under_14' ? 'minor_14_18' : ctx.state.age_status,
        trialTier: tier,
        now: iso(),
        idGen: newId,
        subjectId: ctx.state.subject_id,
        wipeEpoch: ctx.wipeEpoch,
      })
      : null;
    const turnDeclEvents = rawDeclEvents ? rawDeclEvents.events : result.events_to_append;
    let events = ephemeral || ctx.e2e ? [] : result.events_to_append.map(ev => ({ ...ev, subject_id: ctx.state.subject_id, compartment_id: compartment, wipe_epoch: ctx.wipeEpoch }));
    let receipt = ephemeral || ctx.e2e ? null : result.memory_receipt;
    let sensitiveNotStored = result.sensitive_raw_not_stored === true || rawDeclEvents?.blocked_sensitive_raw === true;
    if (tier !== 'T2') {
      // D3 · CD3 · srv5 D3: NFKC 정규화 후 T1 민감 원사실 필터링 통일(이번만 대화 · E2E 턴의 당해 턴 선언도 외부 LLM 차단 판정에 포함)
      const isT1Sensitive = ev => ev.sensitivity_tag === 'sensitive_raw' || MOTIF_CORE.HEALTH_SENSITIVE_RAW_RE.test(JSON.stringify(ev.payload ?? {}).normalize('NFKC'));
      if (rawDeclEvents && rawDeclEvents.events.some(isT1Sensitive)) {
        sensitiveNotStored = true;
      }
      const dropped = events.filter(isT1Sensitive);
      if (dropped.length) {
        const gone = new Set(dropped.map(ev => ev.id));
        events = events.filter(ev => !gone.has(ev.id));
        sensitiveNotStored = true;
        if (receipt) {
          const keptIds = receipt.event_ids.filter(id => !gone.has(id));
          const labels = [...new Set(events.filter(ev => keptIds.includes(ev.id)).map(receiptLabel).filter(Boolean))];
          receipt = keptIds.length ? { event_ids: keptIds, summary_line: labels.join(', '), undoable: true } : null;
        }
      }
    }

    // C5 · srv5 D3: 같은 턴에 선언된 안전 제외 경계 · 금지선도(이번만 대화 · E2E 포함) 해당 턴의 외부 LLM 문맥과 사후 검증에 즉시 반영한다
    const withTurnDecl = baseState => {
      const turnBoundaries = turnDeclEvents.filter(ev => ev.kind === 'safe_boundary_added' && ev.payload?.code && ev.payload?.text).map(ev => ev.payload);
      const turnForbids = turnDeclEvents.filter(ev => ev.kind === 'core_declared' && ev.payload?.slot_key === 'forbid_list' && typeof ev.payload?.value === 'string').map(ev => ({ event_id: ev.id, text: ev.payload.value }));
      if (!turnBoundaries.length && !turnForbids.length) return baseState;
      const mergedBoundaries = [...(Array.isArray(baseState.safe_boundaries) ? baseState.safe_boundaries : [])];
      for (const b of turnBoundaries) {
        const idx = mergedBoundaries.findIndex(x => x?.code === b.code);
        if (idx >= 0) mergedBoundaries[idx] = b; else mergedBoundaries.push(b);
      }
      return {
        ...baseState,
        safe_boundaries: mergedBoundaries,
        forbidden_lines: [...(Array.isArray(baseState.forbidden_lines) ? baseState.forbidden_lines : []), ...turnForbids],
      };
    };
    const effectiveLlmState = withTurnDecl(ctx.state);
    let latestLlmState = effectiveLlmState;

    // 외부 LLM(엄격 허용 목록 + 원자 예산 선차감 + 12초 제한 + 사후 검증)
    let reply = result.reply_text;
    let llm = { used: false, attempted: false, fallback: null, block_reasons: serverLlmBlockReasons(result, ctx.state, text, { declaredEvents: rawDeclEvents?.events ?? null }) };
    // GD4: T1 민감 원문으로 분류돼 저장에서 빠진 발화(sensitive_raw_not_stored)는 외부 LLM에도 전송하지 않는다
    if (sensitiveNotStored) llm.block_reasons = [...new Set([...llm.block_reasons, 'sensitive_raw_not_stored'])];
    if (alreadyBilled) llm.block_reasons = [...new Set([...llm.block_reasons, 'idempotent_already_billed'])];
    const settings = aiSettings();
    if (!settings) llm.block_reasons = [...new Set([...llm.block_reasons, 'ai_disabled'])];
    if (settings && llm.block_reasons.length === 0) {
      const reservation = reserveBudget(who.subject, settings.costKrw,
        idemEntry ? { key: idemKey, body: idemDocOf({ ...idemEntry, llmAttempted: true, llmBilled: true }) } : null);
      if (!reservation.ok) {
        llm.fallback = 'budget_hard_cap';
      } else {
        llm.attempted = true;
        turnLlmAttempted = true;
        // srv8 GE2: 예산 예약에 성공한 즉시 처리 중 항목에 과금 사실을 남겨 정리 · 재전송이 이중 과금하지 않게 한다
        if (idemEntry) idemEntry.llmAttempted = true;
        let rawLlmText = null;
        try {
          const out = await callLlm(settings, effectiveLlmState, result, text);
          const checked = postCheckLlmOutput(out, {
            forbiddenLines: effectiveLlmState.forbidden_lines,
            blockedTopics: effectiveLlmState.blocked_topics,
            safeBoundaries: effectiveLlmState.safe_boundaries,
            unverifiedFactGuard: result.unverified_fact_guard === true,
            userText: text,
          });
          if (checked.ok) { rawLlmText = checked.text; reply = checked.text; llm.used = true; } else llm.fallback = `post_check_${checked.reason.toLowerCase()}`;
        } catch (err) {
          // GD8: 200 OK로 토큰 사용량(providerBilled)을 반환한 빈 응답은 환불하지 않는다
          if (!err?.providerBilled) {
            refundBudget(who.subject, reservation);
            turnLlmAttempted = false;
            if (idemEntry && !alreadyBilled) idemEntry.llmAttempted = false;
          }
          llm.fallback = 'provider_failed';
        }
        // A5 · GD2 · GD6 · D9: 외부 호출을 기다린 뒤 세션 · 회사 칸 권한 · 파기 에포크 · 모드 · 동결/격리/확인 대기 · 최신 금지선/재잠금을 모두 다시 확인한다
        await reauth(req, who, 'POST');
        if (compartment === 'company') bridge.assertCompanyAccess(who.subject);
        const freshCtx = loadContext(who.subject, compartment);
        const fresh = freshCtx.st;
        if ((fresh.row.wipeEpoch ?? 0) !== ctx.wipeEpoch || personalWipeEpochOf(freshCtx) !== personalWipeEpochOf(ctx) || (fresh.row.mode || 'server_encrypted') !== ctx.mode || (fresh.pendingWipe && !ctx.st.pendingWipe)) {
          throw fault(409, 'STATE_CHANGED_RETRY', { retryable: true });
        }
        const freshLock = lockReason(freshCtx.state);
        if (freshLock && freshLock !== 'pending_wipe') {
          throw fault(409, 'MOTIF_LOCKED', { body: { lock_reason: freshLock, pending_wipe: publicPending(fresh.pendingWipe) } });
        }
        // GC10: 외부 LLM 응답을 기다리는 동안 원장 판 번호(revision)가 바뀌었으면 이전 판정으로 기억을 덮어쓰지 않는다
        // srv9 GF2: 저장할 사건이 없어도 그사이 취소 · 삭제된 기억을 문맥으로 쓴 모델 답변은 돌려주지 않는다
        if ((events.length > 0 || llm.used) && (fresh.row.revision ?? 0) !== (ctx.st.row.revision ?? 0)) {
          throw fault(409, 'STATE_CHANGED_RETRY', { retryable: true });
        }
        // srv8 GE9: LLM 대기 중 14~18세 재잠금이 생기면 옛 성인 트랙 답변 · 안내를 돌려주지 않고 재시도 409로 끝낸다
        const newlyRelocked = (freshCtx.state.minor_relocked === true && ctx.state.minor_relocked !== true)
          || (freshCtx.state.age_status === 'minor_14_18' && ctx.state.age_status !== 'minor_14_18');
        if (newlyRelocked) throw fault(409, 'STATE_CHANGED_RETRY', { retryable: true });
        latestLlmState = withTurnDecl(freshCtx.state);
        // GD6 · D9 · C5: 저장할 사건이 없는 턴(이번만 대화 등)이어도 LLM 대기 중 새 금지 주제 · 안전 경계와 이번 턴 선언을 모두 반영해 다시 검증한다
        if (llm.used && rawLlmText) {
          const freshEff = latestLlmState;
          const freshCheck = postCheckLlmOutput(rawLlmText, {
              forbiddenLines: freshEff.forbidden_lines,
              blockedTopics: freshEff.blocked_topics,
              safeBoundaries: freshEff.safe_boundaries,
              unverifiedFactGuard: result.unverified_fact_guard === true,
              userText: text,
            });
          if (!freshCheck.ok) {
            reply = result.reply_text;
            llm.used = false;
            llm.fallback = `post_check_${freshCheck.reason.toLowerCase()}`;
          } else if (result.explore?.prompt && !reply.includes(result.explore.prompt)) {
            // GD17 · CD3: 외부 LLM 응답이 EVI 탐색 질문을 포함하지 않으면 미노출 explore_predicted 사건을 기록하지 않아 질문 소모와 화면 표시를 일치시킨다
            events = events.filter(ev => ev.kind !== 'explore_predicted');
          }
        }
      }
    }

    // srv8 GE10: 외부 LLM을 시도했으나 출력 검증 실패로 끝난 턴은 탐색 질문 · 말투 신호 같은 턴 파생 사건을 원장에 남기지 않는다.
    // 연령 보호 기록(minor_relocked · under_14_pending · under_14_confirmed)과, 기존 계약(LLM 결과와 무관하게 사용자가 직접 말한 선언은 저장)에 따른 명시 선언(core_declared · safe_boundary_added)만 유지한다
    const LLM_FAILED_KEEP_KINDS = new Set(['minor_relocked', 'under_14_pending', 'under_14_confirmed', 'core_declared', 'safe_boundary_added']);
    // srv8-r2 Q65: 공급자 장애(provider_failed)는 턴 자체가 실패한 것이므로 명시 선언도 남기지 않고 연령 보호 기록만 남긴다. post_check_*는 AI 출력만 버린 것이라 선언을 유지한다
    const PROVIDER_FAILED_KEEP_KINDS = new Set(['minor_relocked', 'under_14_pending', 'under_14_confirmed']);
    const keepKinds = llm.fallback === 'provider_failed' ? PROVIDER_FAILED_KEEP_KINDS : LLM_FAILED_KEEP_KINDS;
    const llmTurnFailed = llm.attempted === true && (llm.fallback === 'provider_failed' || String(llm.fallback || '').startsWith('post_check_'));
    if (llmTurnFailed) {
      const keptEvents = events.filter(ev => keepKinds.has(ev.kind));
      if (keptEvents.length !== events.length) {
        const keptIds = new Set(keptEvents.map(ev => ev.id));
        events = keptEvents;
        if (receipt) {
          const ids = receipt.event_ids.filter(id => keptIds.has(id));
          const labels = [...new Set(events.filter(ev => ids.includes(ev.id)).map(receiptLabel).filter(Boolean))];
          receipt = ids.length ? { ...receipt, event_ids: ids, summary_line: labels.join(', ') } : null;
        }
      }
      // srv9 GF12: 탐색 사건을 버렸으면 결정론 응답 끝에 붙은 탐색 질문도 함께 뺀다
      if (result.explore?.prompt) reply = reply.replace(result.explore.prompt, '').trim();
      // srv9 GF11: 되돌린 결정론 문구도 최신 금지선에 걸리면 금지어 없는 중립 문구로 바꾼다
      if (isReplyBlockedByLatestPolicy(reply, latestLlmState)) {
        reply = ['요청하신 내용은 설정하신 제외 기준을 지켜 정리해 드릴게요.', '알겠습니다. 이어서 편하게 말씀해 주세요.', '네, 확인했습니다.']
          .find(s => !isReplyBlockedByLatestPolicy(s, latestLlmState)) ?? '네.';
      }
    }
    let stored = null;
    // GC7 · D4 · GD4 · srv5 CD2: 14~18세 본인 단서가 감지되면 일반 턴은 원장 사건 + 행 평문 safetyFlags에, 이번만 대화 · E2E 턴은 대화 원문 0바이트를 지키며 행 평문 safetyFlags에만 영구 재잠금을 남긴다
    const minorRelockPatch = result.minor_14_18_detected === true && events.some(ev => ev.kind === 'minor_relocked')
      ? { age_status: 'minor_14_18', minor_relocked: true }
      : null;
    if (events.length) stored = persist(who, ctx, events, { ...(minorRelockPatch ? { safetyFlagsPatch: minorRelockPatch } : {}), excludeIdemKey: idemKey });
    if (idemEntry && Array.isArray(stored?.appendedEventIds) && stored.appendedEventIds.length > 0) idemEntry.hadStoredEvents = true;
    if (minorRelockPatch) {
      clearTurnIdempotency(who.subject, { excludeKey: idemKey });
      turnClearedIdem = true;
    } else if ((ephemeral || ctx.e2e)
      && result.minor_14_18_detected === true
      && ctx.state.age_status !== 'minor_14_18'
      && ctx.state.age_status !== 'minor_under_14'
      && ctx.state.minor_relocked !== true
      && typeof bridge.patchSafetyFlags === 'function') {
      bridge.patchSafetyFlags(who.subject, compartment, { age_status: 'minor_14_18', minor_relocked: true });
      clearTurnIdempotency(who.subject, { excludeKey: idemKey });
      turnClearedIdem = true;
    }
    const persistedExplore = Boolean(result.explore && !llmTurnFailed && (!llm.used || reply.includes(result.explore.prompt)));
    if (!alreadyCounted && !ephemeral && !ctx.e2e && result.action === 'respond') {
      if (idemEntry) idemEntry.turnCounted = true;
      recordRecentTurn(who.subject, compartment, ctx.wipeEpoch, persistedExplore, bundleEvents);
      commitLateNightTurn(who.subject, compartment, ctx.wipeEpoch, localHour);
    }
    const T = MOTIF_CORE.VOICE_TEXT;
    return {
      ok: true,
      compartment,
      vessel,
      action: result.action,
      reason: result.reason,
      reply_text: reply,
      memory_receipt: stored && receipt ? { ...receipt, prefix: T.receiptPrefix, undo_label: T.receiptUndoBtn } : null,
      stored_event_ids: stored ? stored.appendedEventIds : [],
      sensitive_raw_not_stored: sensitiveNotStored,
      ephemeral,
      e2e_sealed_local_only: ctx.e2e,
      pending_action: result.pending_action ?? null,
      // GC17 · CC1: 이번만 대화 · E2E에서 만 14세 미만 단서는 원장 저장 0건 계약이므로 확인 단추(choices)와 confirm_under_14 안내를 내리지 않는다
      confirmation_prompt: (ephemeral || ctx.e2e) && result.action === 'under_14_confirm' ? null : (result.confirmation_prompt ?? null),
      choices: (ephemeral || ctx.e2e) && result.action === 'under_14_confirm' ? null : (result.choices ?? null),
      safety_notice: result.safety_notice,
      suggest_category_cards: result.suggest_category_cards,
      under_14_detected: result.under_14_detected,
      unverified_fact_guard: result.unverified_fact_guard,
      minor_safe_track: result.minor_safe_track,
      voice: result.voice ? { input_mode: result.voice.input_mode, confidence_unavailable: result.voice.confidence_unavailable, effective_confidence: result.voice.effective_confidence,
        high_impact_intent: result.voice.high_impact_intent } : null,
      gear: result.gear,
      explore: persistedExplore && result.explore ? { question_id: result.explore.question_id, prompt: result.explore.prompt } : null,
      language_barrier: result.language_barrier,
      persona_vector: result.persona_vector,
      strata: result.strata,
      weekly_card: result.weekly_card,
      budget_tier: result.model_tier?.budget_tier ?? null,
      model_tier: result.model_tier?.tier ?? null,
      llm_used: llm.used,
      llm_fallback: llm.fallback,
      llm_block_reasons: llm.block_reasons,
      auto_model_note: T.autoModelNote,
    };
    };

    if (!idemKey || bypassIdemInsert) return executeTurn();
    // srv4 GC5 · srv5 D1 · GD5 · CD1 · srv8 GE3: 처리 중(inFlight) 항목과 24시간 완료 표식은 축출하지 않고, 본문 항목만 상한 미만(MAX-1)으로 줄인 뒤에도 표식 상한이 꽉 차면 새 턴을 429로 거절한다
    turnIdempotencyMap.delete(idemKey);
    pruneTurnIdempotency(now(), who.subject, { reserveSlot: true });
    if (idemCapacityFull(who.subject)) {
      throw fault(429, 'RATE_LIMITED', { retryable: true });
    }
    // srv8 GE2: 실행 전에 처리 중 항목을 먼저 넣어, 예산 예약 · 저장 사실을 같은 항목에 즉시 기록한다
    const entry = {
      at: now(),
      inFlight: true,
      fingerprint: idemFingerprint,
      wipeEpoch: ctx.wipeEpoch,
      personalWipeEpoch: personalWipeEpochOf(ctx),
      mode: ctx.mode,
      ageStatus: ctx.state.age_status,
      minorRelocked: ctx.state.minor_relocked === true,
      llmAttempted: alreadyBilled,
      llmBilled: alreadyBilled,
      turnCounted: alreadyCounted,
      hadStoredEvents: false,
      redactReplay: false,
      promise: null,
      response: null,
    };
    idemEntry = entry;
    turnIdempotencyMap.set(idemKey, entry);
    const pendingPromise = executeTurn();
    entry.promise = pendingPromise;
    try {
      const response = await pendingPromise;
      // r5 GA1 · srv5 D4 · GD4 · srv6 D4/GD4 · web-r7 GA5: 이번만 대화 · E2E · 민감 원문 · 고위험 · 연령 보호 응답은 평문 본문을 캐시하지 않되, 저장 또는 외부 LLM 과금이 일어난 턴은 본문 없는 완료 표식을 남겨 재시도 중복 과금·중복 쓰기를 막는다
      const normForIdem = text.normalize('NFKC');
      const blockReasons = Array.isArray(response.llm_block_reasons) ? response.llm_block_reasons : [];
      const skipIdemCache = Boolean(
        turnClearedIdem
        || ephemeral
        || ctx.e2e
        || response.sensitive_raw_not_stored === true
        || response.reason === 'SECRET_OR_PII_BLOCKED'
        || response.under_14_detected === true
        || turnMinor1418Detected
        || response.minor_safe_track === true
        || SECRET_OR_PII_RE.test(normForIdem)
        || MOTIF_CORE.HEALTH_SENSITIVE_RAW_RE.test(normForIdem)
        || MOTIF_CORE.FAMILY_PRIVATE_SENSITIVE_RE.test(normForIdem)
        || blockReasons.includes('secret_or_pii_in_text')
        || blockReasons.includes('health_sensitive_raw')
        || blockReasons.includes('sensitive_raw_not_stored')
        || blockReasons.includes('blocked_high_risk')
      );
      if (turnIdempotencyMap.get(idemKey) === entry) {
        const hadStored = entry.hadStoredEvents === true || (Array.isArray(response.stored_event_ids) && response.stored_event_ids.length > 0);
        const hadBilledLlm = turnLlmAttempted === true || response.llm_used === true || entry.llmAttempted === true;
        const finalAgeStatus = turnMinor1418Detected && ctx.state.age_status !== 'minor_under_14' ? 'minor_14_18' : ctx.state.age_status;
        const finalMinorRelocked = ctx.state.minor_relocked === true || turnMinor1418Detected;
        if (skipIdemCache || entry.redactReplay === true) {
          // srv9 GF6: 저장 · 과금 없이 횟수만 센 턴(sensitiveCompleted 아님)은 재전송 때 다시 답하되 또 세지 않는다
          if (hadStored || hadBilledLlm || entry.turnCounted === true) {
            const stamp = now();
            turnIdempotencyMap.set(idemKey, {
              at: stamp,
              inFlight: false,
              invalidatedByWipe: entry.invalidatedByWipe === true,
              pendingWipeScrubbed: entry.pendingWipeScrubbed === true,
              fingerprint: idemFingerprint,
              wipeEpoch: ctx.wipeEpoch,
              personalWipeEpoch: personalWipeEpochOf(ctx),
              mode: ctx.mode,
              ageStatus: finalAgeStatus,
              minorRelocked: finalMinorRelocked,
              sensitiveCompleted: hadStored || hadBilledLlm,
              turnCounted: entry.turnCounted === true,
              hadStoredEvents: hadStored,
              llmAttempted: hadBilledLlm,
              summaryMeta: {
                compartment,
                vessel,
                action: response.action,
                reason: response.reason,
                sensitive_raw_not_stored: response.sensitive_raw_not_stored === true,
                ephemeral,
                e2e_sealed_local_only: ctx.e2e,
                under_14_detected: response.under_14_detected === true,
              },
              promise: null,
              response: null,
            });
            entry.summaryMeta = turnIdempotencyMap.get(idemKey).summaryMeta;
            pruneTurnIdempotency(stamp, who.subject);
          } else {
            turnIdempotencyMap.delete(idemKey);
          }
        } else {
          const stamp = now();
          turnIdempotencyMap.set(idemKey, {
            at: stamp,
            inFlight: false,
            fingerprint: idemFingerprint,
            wipeEpoch: ctx.wipeEpoch,
            personalWipeEpoch: personalWipeEpochOf(ctx),
            mode: ctx.mode,
            ageStatus: ctx.state.age_status,
            minorRelocked: ctx.state.minor_relocked === true,
            hadStoredEvents: hadStored,
            llmAttempted: hadBilledLlm,
            turnCounted: entry.turnCounted === true,
            promise: null,
            response,
          });
          pruneTurnIdempotency(stamp, who.subject);
        }
        saveIdemDoc(idemKey);
      }
      return response;
    } catch (err) {
      if (turnIdempotencyMap.get(idemKey) === entry) {
        if (entry.llmAttempted === true || turnLlmAttempted === true) {
          // srv8 GE1: 외부 LLM 예산이 차감 · 미환불된 뒤 409 등으로 끝났으면 표식을 지우지 않고 과금 사실을 남겨 재시도가 다시 과금하지 않게 한다
          turnIdempotencyMap.set(idemKey, {
            at: now(),
            inFlight: false,
            fingerprint: idemFingerprint,
            wipeEpoch: ctx.wipeEpoch,
            personalWipeEpoch: personalWipeEpochOf(ctx),
            mode: ctx.mode,
            ageStatus: ctx.state.age_status,
            minorRelocked: ctx.state.minor_relocked === true,
            invalidatedByWipe: entry.invalidatedByWipe === true,
            pendingWipeScrubbed: entry.pendingWipeScrubbed === true,
            llmBilled: true,
            llmAttempted: true,
            turnCounted: entry.turnCounted === true,
            hadStoredEvents: entry.hadStoredEvents === true,
            sensitiveCompleted: entry.hadStoredEvents === true,
            summaryMeta: null,
            promise: null,
            response: null,
          });
        } else if (entry.turnCounted === true) {
          turnIdempotencyMap.set(idemKey, { ...entry, at: now(), inFlight: false, promise: null });
        } else {
          turnIdempotencyMap.delete(idemKey);
        }
        saveIdemDoc(idemKey);
      }
      throw err;
    }
  }

  return turn;
}
