import { randomUUID } from 'node:crypto';
import { SOLIO_MOTIF_KINDS } from './solio-motif-sync.mjs';
import { COMPARTMENTS, isObject } from './solio-motif-phase3-state.mjs';

const kstMonth = ms => new Date(ms + 9 * 3600 * 1000).toISOString().slice(0, 7);
const prevKstMonth = ms => {
  const cur = new Date(ms + 9 * 3600 * 1000);
  const prevEnd = Date.UTC(cur.getUTCFullYear(), cur.getUTCMonth(), 0);
  return new Date(prevEnd).toISOString().slice(0, 7);
};

// 예산과 재시도 기록은 같은 저장소를 쓰고, 진행 중인 요청과 음성 확인은 서버 인스턴스별로 보관한다.
export function createPhase3Usage({ store, now, iso, keyed, L }) {
  // ── 월 예산 원자 선차감(CA5 · GA6 · GC14 · srv4 GC4: 미존재 null/undefined만 0원, false/비객체/손상 문서는 fail-closed 상한 처리) ──
  const usageIdOf = (subject, month) => keyed('solio-motif-phase3-usage', subject, month);
  const safeSpentOf = doc => {
    if (doc === null || doc === undefined) return 0;
    if (!isObject(doc) || typeof doc.spentKrw !== 'number' || !Number.isFinite(doc.spentKrw) || doc.spentKrw < 0) return L.budgetHardKrw;
    return doc.spentKrw;
  };
  function readBudget(subject) {
    const month = kstMonth(now());
    const doc = store.get(SOLIO_MOTIF_KINDS.phase3Usage, usageIdOf(subject, month));
    return { month, spentKrw: safeSpentOf(doc) };
  }
  // srv9 GE1 · GF1: 예산 선차감과 같은 트랜잭션에 과금 표식(원문 없음)을 남겨, 호출 도중 재시작해도 같은 요청을 다시 과금하지 않는다
  const IDEM_KIND = 'solioMotifPhase3Idem';
  function reserveBudget(subject, costKrw, idemMarker = null) {
    const month = kstMonth(now());
    const id = usageIdOf(subject, month);
    return store.transaction(() => {
      const doc = store.get(SOLIO_MOTIF_KINDS.phase3Usage, id);
      const spent = safeSpentOf(doc);
      if (spent >= L.budgetHardKrw || spent + costKrw > L.budgetHardKrw) return { ok: false, month, spentKrw: spent };
      const next = {
        v: 1,
        month,
        spentKrw: spent + costKrw,
        calls: (Number.isSafeInteger(doc?.calls) ? doc.calls : 0) + 1,
        refunds: Number.isSafeInteger(doc?.refunds) ? doc.refunds : 0,
        ...(isObject(doc?.recentTurnsByScope) ? { recentTurnsByScope: doc.recentTurnsByScope } : {}),
        updatedAt: iso(),
      };
      store.put(SOLIO_MOTIF_KINDS.phase3Usage, id, next);
      if (idemMarker) store.put(IDEM_KIND, idemMarker.key, idemMarker.body);
      return { ok: true, month, costKrw, spentKrw: next.spentKrw };
    });
  }
  function refundBudget(subject, reservation) {
    if (!reservation?.ok) return;
    const id = usageIdOf(subject, reservation.month);
    store.transaction(() => {
      const doc = store.get(SOLIO_MOTIF_KINDS.phase3Usage, id);
      if (!isObject(doc) || typeof doc.spentKrw !== 'number' || !Number.isFinite(doc.spentKrw)) return;
      store.put(SOLIO_MOTIF_KINDS.phase3Usage, id, { ...doc, spentKrw: Math.max(0, doc.spentKrw - reservation.costKrw),
        refunds: (Number.isSafeInteger(doc.refunds) ? doc.refunds : 0) + 1, updatedAt: iso() });
    });
  }
  // GC22 · GD18 · GD12: 계정 · 칸 · 파기 에포크별 최근 10턴 탐색 이력(재기동 시 월별 usage 문서 내 불리언 기록 · 원장 꼬리 복원) 및 심야 연속 턴 추적
  const RECENT_TURNS_MAX_KEYS = 4000;
  const recentTurnsMap = new Map();
  const lateNightTurnsMap = new Map();
  const recentTurnsKey = (subject, compartment, wipeEpoch) => `${subject}:${compartment}:${wipeEpoch}`;
  const scopeTurnsKey = (compartment, wipeEpoch) => `${compartment}:${wipeEpoch}`;
  const TURN_HISTORY_KINDS = new Set([
    'explore_predicted', 'explore_answered', 'core_declared', 'safe_boundary_added',
    'overlay_upserted', 'persona_feedback', 'persona_slow_signal',
  ]);
  // srv5 GD7: 최근 10턴 탐색 이력은 복원과 기록 모두 같은 상한 삽입 함수로 4,000키 이내를 유지한다
  function setRecentTurns(key, list) {
    recentTurnsMap.delete(key);
    recentTurnsMap.set(key, list);
    while (recentTurnsMap.size > RECENT_TURNS_MAX_KEYS) {
      const oldest = recentTurnsMap.keys().next().value;
      if (oldest === undefined) break;
      recentTurnsMap.delete(oldest);
    }
  }
  function recentTurnsFor(subject, compartment, wipeEpoch, bundleEvents = null) {
    const key = recentTurnsKey(subject, compartment, wipeEpoch);
    const cached = recentTurnsMap.get(key);
    if (Array.isArray(cached)) return cached.slice(-10);
    // GC9 · GD18 · srv3 GC12: 재시작 직후 현재 월(없으면 직전 월)의 phase3Usage 단일 문서 안 최근 10턴 기록을 우선 복원하고, 없을 때만 원장 꼬리에서 복원한다
    try {
      const sKey = scopeTurnsKey(compartment, wipeEpoch);
      const curMs = now();
      const curDoc = store.get(SOLIO_MOTIF_KINDS.phase3Usage, usageIdOf(subject, kstMonth(curMs)));
      let savedTurns = curDoc?.recentTurnsByScope?.[sKey];
      if (!Array.isArray(savedTurns)) {
        const prevDoc = store.get(SOLIO_MOTIF_KINDS.phase3Usage, usageIdOf(subject, prevKstMonth(curMs)));
        savedTurns = prevDoc?.recentTurnsByScope?.[sKey];
      }
      if (Array.isArray(savedTurns)) {
        const restored = savedTurns.slice(-10).map(t => ({ isExplore: Boolean(t?.isExplore) }));
        setRecentTurns(key, restored);
        return restored.slice();
      }
    } catch { /* 저장소 읽기 오류 시 원장 꼬리 복원으로 진행 */ }
    if (Array.isArray(bundleEvents) && bundleEvents.length) {
      const seeded = [];
      for (const ev of bundleEvents) {
        if (!isObject(ev) || ev.purged === true || ev.payload === null) continue;
        if (wipeEpoch > 0 && Number.isFinite(Number(ev.wipe_epoch)) && Number(ev.wipe_epoch) < wipeEpoch) continue;
        if (TURN_HISTORY_KINDS.has(ev.kind)) seeded.push({ isExplore: ev.kind === 'explore_predicted' });
      }
      const tail = seeded.slice(-10);
      if (tail.length) {
        setRecentTurns(key, tail);
        return tail.slice();
      }
    }
    return [];
  }
  function recordRecentTurn(subject, compartment, wipeEpoch, isExplore, bundleEvents = null) {
    const key = recentTurnsKey(subject, compartment, wipeEpoch);
    const prev = recentTurnsFor(subject, compartment, wipeEpoch, bundleEvents);
    const next = [...prev.slice(-9), { isExplore: Boolean(isExplore) }];
    setRecentTurns(key, next);
    try {
      const month = kstMonth(now());
      const id = usageIdOf(subject, month);
      const sKey = scopeTurnsKey(compartment, wipeEpoch);
      store.transaction(() => {
        const doc = store.get(SOLIO_MOTIF_KINDS.phase3Usage, id);
        // CC4: 기존 예산 문서가 비객체 값으로 손상돼 fail-closed 상태일 때 0원으로 덮어쓰지 않고 보존한다
        if (doc !== null && doc !== undefined && !isObject(doc)) return;
        const scopes = isObject(doc?.recentTurnsByScope) ? { ...doc.recentTurnsByScope } : {};
        scopes[sKey] = next;
        // 칸별 최신 에포크 중심으로 최근 8개 키만 유지해 문서 크기를 작게 묶는다
        const sKeys = Object.keys(scopes);
        if (sKeys.length > 8) {
          for (const drop of sKeys.slice(0, sKeys.length - 8)) delete scopes[drop];
        }
        const nextDoc = isObject(doc)
          ? { ...doc, recentTurnsByScope: scopes, updatedAt: iso() }
          : { v: 1, month, spentKrw: 0, calls: 0, refunds: 0, recentTurnsByScope: scopes, updatedAt: iso() };
        store.put(SOLIO_MOTIF_KINDS.phase3Usage, id, nextDoc);
      });
    } catch { /* 메모리 캐시는 이미 갱신됨 */ }
  }
  // CC3 · C8: 판정 시점에는 심야 카운터를 읽기만 하고(peek), 정상 응답 턴(!ephemeral && !e2e && action==='respond') 완료 시점에만 갱신(commit)한다
  function peekLateNightTurns(subject, compartment, wipeEpoch, localHour) {
    if (localHour < 0 || localHour > 4) return 0;
    const key = recentTurnsKey(subject, compartment, wipeEpoch);
    const curMs = now();
    const prev = lateNightTurnsMap.get(key);
    return prev && Number.isFinite(prev.at) && (curMs - prev.at) <= 6 * 3600 * 1000 ? prev.count + 1 : 1;
  }
  function commitLateNightTurn(subject, compartment, wipeEpoch, localHour) {
    const key = recentTurnsKey(subject, compartment, wipeEpoch);
    if (localHour >= 0 && localHour <= 4) {
      const curMs = now();
      const prev = lateNightTurnsMap.get(key);
      const nextCount = prev && Number.isFinite(prev.at) && (curMs - prev.at) <= 6 * 3600 * 1000 ? prev.count + 1 : 1;
      lateNightTurnsMap.delete(key);
      lateNightTurnsMap.set(key, { count: nextCount, at: curMs });
      if (lateNightTurnsMap.size > RECENT_TURNS_MAX_KEYS) {
        const oldest = lateNightTurnsMap.keys().next().value;
        if (oldest !== undefined) lateNightTurnsMap.delete(oldest);
      }
      return nextCount;
    }
    lateNightTurnsMap.delete(key);
    return 0;
  }

  // r4 Q7 · r5 GA1 · r5 GA8: 응답 유실 뒤 동일 clientRequestId 재전송 시 중복 LLM 과금과 중복 원장 쓰기를 막는 프로세스 내 24시간 멱등 캐시(평문 미보관 · 민감 차단 응답 미캐시 · 새 표 없음)
  const TURN_IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000;
  const TURN_IDEMPOTENCY_PER_SUBJECT_MAX = 50;
  const TURN_IDEMPOTENCY_MAX = 2000;
  // srv8 GE3: 본문 없는 24시간 과금 · 저장 완료 표식은 본문 상한과 따로 계정당 500건 · 전체 10,000건까지 보존하고, 꽉 차면 조용히 밀어내지 않고 새 턴을 429로 거절한다
  const TURN_IDEMPOTENCY_MARKER_PER_SUBJECT_MAX = 500;
  const TURN_IDEMPOTENCY_MARKER_MAX = 10_000;
  const turnIdempotencyMap = new Map();
  // srv6-r2 CA13/GA23: /turn이 발급한 고영향 음성 확인창의 세대(wipeEpoch)를 서버 메모리(30분 TTL, 최대 2,000건)에 묶어 구형 클라이언트(expectedWipeEpoch 생략)가 파기 후 새 세대에 낡은 확인을 저장하는 것을 차단한다
  const PENDING_VOICE_CONFIRM_TTL_MS = 30 * 60 * 1000;
  const pendingVoiceConfirmMap = new Map();
  // srv8 GE5 · GE6: 확인창마다 1회용 confirm_id를 발급하고 발화 지문(HMAC) · 발급 세대 · wipe_all의 wipeId를 confirm_id 기준으로 따로 보관해, 같은 의도의 다른 확인창끼리 덮어쓰거나 세대를 섞지 않는다
  const voiceConfirmTextHash = (subject, compartment, text) => keyed('motif-voice-confirm', subject, compartment, String(text ?? '').normalize('NFKC').replace(/\s+/g, ' ').trim());
  const prunePendingVoiceConfirms = stamp => {
    for (const [k, v] of pendingVoiceConfirmMap.entries()) {
      if (stamp - v.at > PENDING_VOICE_CONFIRM_TTL_MS) pendingVoiceConfirmMap.delete(k);
    }
    while (pendingVoiceConfirmMap.size > TURN_IDEMPOTENCY_MAX) {
      const oldest = pendingVoiceConfirmMap.keys().next().value;
      if (!oldest) break;
      pendingVoiceConfirmMap.delete(oldest);
    }
  };
  const recordPendingVoiceConfirm = (subject, compartment, intent, text, wipeEpoch, personalWipeEpoch = 0, { cascadeCompany = false } = {}) => {
    const stamp = now();
    const confirmId = randomUUID();
    pendingVoiceConfirmMap.set(confirmId, {
      confirmId,
      subject,
      compartment,
      intent,
      textHash: voiceConfirmTextHash(subject, compartment, text),
      wipeEpoch,
      personalWipeEpoch,
      wipeId: intent === 'wipe_all' ? randomUUID() : null,
      cascadeCompany: intent === 'wipe_all' && compartment === 'personal' && cascadeCompany === true,
      consumed: false,
      at: stamp,
    });
    prunePendingVoiceConfirms(stamp);
    return confirmId;
  };
  // srv9 GF7: 이미 확인하거나 취소한 창이 담긴 턴 응답은 재전송 때 새 confirm_id로 되살리지 않는다
  const settleVoiceConfirm = issued => {
    for (const v of turnIdempotencyMap.values()) if (v.response?.pending_action?.confirm_id === issued.confirmId) v.confirmSettled = true;
  };
  const listPendingVoiceConfirms = (subject, compartment, intent, text) => {
    const stamp = now();
    const hash = typeof text === 'string' && text.trim() ? voiceConfirmTextHash(subject, compartment, text) : null;
    return [...pendingVoiceConfirmMap.values()].filter(v => v.subject === subject && v.compartment === compartment && v.intent === intent
      && stamp - v.at <= PENDING_VOICE_CONFIRM_TTL_MS && (hash === null || v.textHash === hash));
  };
  // srv8-r2 Q61: confirm_id가 없는 구형 확인은 같은 발화의 확인창이 서로 다른 파기 세대(이미 쓴 통째 삭제 창 포함)에 걸쳐 있으면 어느 창인지 고르지 않고 ambiguous로 돌려준다
  const findPendingVoiceConfirm = (subject, compartment, intent, text, expectedWipeEpoch = null) => {
    const all = listPendingVoiceConfirms(subject, compartment, intent, text);
    const narrowed = expectedWipeEpoch === null ? all : all.filter(v => v.wipeEpoch === expectedWipeEpoch);
    const pool = narrowed.length ? narrowed : all;
    const active = pool.filter(v => !v.consumed && !v.cancelled);
    const ambiguous = active.length > 0 && (new Set(pool.map(v => `${v.wipeEpoch}:${v.personalWipeEpoch ?? 0}`)).size > 1
      || new Set(active.map(v => v.cascadeCompany === true)).size > 1);
    // srv9 GF4: 열린 창은 없고 취소한 창만 남았으면 늦게 도착한 확인으로 보고 거절하게 알린다
    return { ambiguous, cancelled: active.length === 0 && pool.some(v => v.cancelled), issued: ambiguous ? null : active.reduce((best, v) => (!best || v.at >= best.at ? v : best), null) };
  };
  // Fable 5.2 설계 검토 #1 · srv5 D2 · GD3 · srv6 D3/GD2/GE1/GE2/E1 · srv6-r2 GA4 · srv7 Carbon E3: 개인 연쇄 파기 시 회사 칸 항목은 personalWipeEpoch 기준으로 무효화하고, 일반 정리에서도 이미 저장·과금된 항목은 평문만 비워 완료 표식을 보존한다
  const clearTurnIdempotency = (subject, { compartment = null, cascadeCompany = false, wiped = false, pendingWipe = false, wipedEpoch = null, excludeKey = null } = {}) => {
    const targetComps = !compartment
      ? COMPARTMENTS
      : (compartment === 'personal' && cascadeCompany ? ['personal', 'company'] : [compartment]);
    const prefixes = targetComps.map(c => `${subject}:${c}:`);
    const stamp = now();
    // 항목 하나에 정리 규칙을 적용한다. undefined는 그대로 두기, null은 삭제, 객체는 본문을 비운 새 표식이다
    const scrub = (k, v) => {
      const isCompanyCascade = compartment === 'personal' && cascadeCompany && k.startsWith(`${subject}:company:`);
      if (wiped && Number.isSafeInteger(wipedEpoch)) {
        if (isCompanyCascade) {
          if (Number.isSafeInteger(v.personalWipeEpoch) && v.personalWipeEpoch >= wipedEpoch) return undefined;
        } else if (Number.isSafeInteger(v.wipeEpoch) && v.wipeEpoch >= wipedEpoch) {
          return undefined;
        }
      }
      // srv8 GE2: 처리 중(inFlight) 유료 요청 항목은 지우지 않고 같은 entry.promise를 공유하게 둔 채 완료 시 본문만 비우도록 표시한다
      if (v.inFlight === true) {
        v.redactReplay = true;
        if (wiped) v.invalidatedByWipe = true;
        else if (pendingWipe) v.pendingWipeScrubbed = true;
        return undefined;
      }
      // srv8 GE1: 과금 뒤 오류로 원장 쓰기만 남은 표식(llmBilled)은 평문이 없으므로 일반 정리에서 그대로 보존한다
      if (v.llmBilled === true && !v.response && !wiped && !pendingWipe) return undefined;
      const hadStored = Boolean(v.hadStoredEvents || v.sensitiveCompleted || (Array.isArray(v.response?.stored_event_ids) && v.response.stored_event_ids.length > 0));
      const hadBilled = Boolean(v.llmAttempted || v.llmBilled || v.response?.llm_used === true);
      const summaryMeta = v.summaryMeta || (v.response ? {
        compartment: v.response.compartment,
        vessel: v.response.vessel,
        action: v.response.action,
        reason: v.response.reason,
        sensitive_raw_not_stored: v.response.sensitive_raw_not_stored === true,
        ephemeral: v.response.ephemeral === true,
        e2e_sealed_local_only: v.response.e2e_sealed_local_only === true,
      } : null);
      if (wiped || pendingWipe) {
        return {
          at: stamp,
          inFlight: false,
          fingerprint: v.fingerprint,
          invalidatedByWipe: wiped || v.invalidatedByWipe === true,
          pendingWipeScrubbed: pendingWipe && !wiped && v.invalidatedByWipe !== true,
          hadStoredEvents: hadStored,
          llmAttempted: hadBilled,
          llmBilled: v.llmBilled === true,
          turnCounted: v.turnCounted === true,
          summaryMeta,
          wipeEpoch: v.wipeEpoch,
          personalWipeEpoch: v.personalWipeEpoch ?? 0,
          mode: v.mode,
          ageStatus: v.ageStatus,
          minorRelocked: v.minorRelocked,
          promise: null,
          response: null,
        };
      }
      if (hadStored || hadBilled) {
        return {
          at: stamp,
          inFlight: false,
          fingerprint: v.fingerprint,
          invalidatedByWipe: v.invalidatedByWipe === true,
          pendingWipeScrubbed: v.pendingWipeScrubbed === true,
          sensitiveCompleted: true,
          hadStoredEvents: hadStored,
          llmAttempted: hadBilled,
          summaryMeta,
          wipeEpoch: v.wipeEpoch,
          personalWipeEpoch: v.personalWipeEpoch ?? 0,
          mode: v.mode,
          ageStatus: v.ageStatus,
          minorRelocked: v.minorRelocked,
          promise: null,
          response: null,
        };
      }
      return null;
    };
    for (const [k, v] of turnIdempotencyMap.entries()) {
      if (k === excludeKey || !prefixes.some(p => k.startsWith(p))) continue;
      const next = scrub(k, v);
      if (next === undefined) continue;
      if (next) turnIdempotencyMap.set(k, next);
      else turnIdempotencyMap.delete(k);
      // srv10 Carbon F1: SQLite 영속 멱등 문서도 같은 조건으로 갱신(무효화) · 삭제한다
      saveIdemDoc(k);
    }
    // srv11 G1: 재시작이나 메모리 정리로 SQLite에만 남은 멱등 문서에도 같은 규칙을 적용한다. 기록 시각(at)은 지켜 보관 기한을 늘리지 않는다
    for (const prefix of prefixes) {
      try {
        for (const { id: k, body } of idemDocsByPrefix(prefix)) {
          if (k === excludeKey || turnIdempotencyMap.has(k)) continue;
          const doc = JSON.parse(body);
          if (!isObject(doc)) continue;
          const next = scrub(k, { ...doc, inFlight: false, promise: null, response: null });
          if (next === undefined) continue;
          if (!next || !(idemHasSideEffect(next) || next.turnCounted === true)) { store.remove(IDEM_KIND, k); continue; }
          const nextDoc = idemDocOf({ ...next, at: doc.at });
          if (JSON.stringify(nextDoc) !== body) store.put(IDEM_KIND, k, nextDoc);
        }
      } catch { /* 파기 세대 비교(wipeEpoch)가 재전송을 한 번 더 막는다 */ }
    }
  };
  // 키는 '계정:칸:요청 ID'라 접두어 범위를 기본 키 색인으로 읽는다(';'는 ':' 바로 다음 글자)
  const idemDocsByPrefix = prefix => store.db.prepare('SELECT id, body FROM documents WHERE kind=? AND id>=? AND id<?')
    .all(IDEM_KIND, prefix, `${prefix.slice(0, -1)};`);
  const idemHasSideEffect = v => Boolean(v.hadStoredEvents || v.sensitiveCompleted || v.llmAttempted || v.llmBilled
    || (Array.isArray(v.response?.stored_event_ids) && v.response.stored_event_ids.length > 0) || v.response?.llm_used === true);
  const idemSummaryMetaOf = v => v.summaryMeta || (v.response ? {
    compartment: v.response.compartment,
    vessel: v.response.vessel,
    action: v.response.action,
    reason: v.response.reason,
    sensitive_raw_not_stored: v.response.sensitive_raw_not_stored === true,
    ephemeral: v.response.ephemeral === true,
    e2e_sealed_local_only: v.response.e2e_sealed_local_only === true,
  } : null);
  // srv9 GE1 · GF1 · GF6: 완료 표식은 발화 · 답변 원문 없이 지문과 상태만 documents에 남겨 재시작 뒤 24시간에도 중복 과금 · 중복 집계를 막는다
  const idemDocOf = v => ({
    v: 1, at: v.at, fingerprint: v.fingerprint, wipeEpoch: v.wipeEpoch, personalWipeEpoch: v.personalWipeEpoch ?? 0, mode: v.mode, ageStatus: v.ageStatus,
    minorRelocked: v.minorRelocked === true, invalidatedByWipe: v.invalidatedByWipe === true, hadStoredEvents: v.hadStoredEvents === true,
    llmAttempted: v.llmAttempted === true, llmBilled: v.llmBilled === true, turnCounted: v.turnCounted === true,
    pendingWipeScrubbed: v.pendingWipeScrubbed === true,
    sensitiveCompleted: v.sensitiveCompleted === true || (Boolean(v.response) && idemHasSideEffect(v)), summaryMeta: idemSummaryMetaOf(v),
  });
  const saveIdemDoc = k => {
    const v = turnIdempotencyMap.get(k);
    try {
      if (v && (idemHasSideEffect(v) || v.turnCounted === true)) store.put(IDEM_KIND, k, idemDocOf(v));
      else store.remove(IDEM_KIND, k);
    } catch { /* 메모리 표식은 이미 남아 있음 */ }
  };
  const loadIdemDoc = (k, stamp) => {
    const doc = store.get(IDEM_KIND, k);
    if (!isObject(doc) || typeof doc.fingerprint !== 'string' || !Number.isFinite(doc.at) || stamp - doc.at > TURN_IDEMPOTENCY_TTL_MS) return undefined;
    const v = { ...doc, inFlight: false, promise: null, response: null };
    turnIdempotencyMap.set(k, v);
    return v;
  };
  let idemDocsPrunedAt = -Infinity;
  const pruneIdemDocs = stamp => {
    if (Math.abs(stamp - idemDocsPrunedAt) < 60 * 60 * 1000) return;
    idemDocsPrunedAt = stamp;
    try { store.removeWhere(IDEM_KIND, "json_extract(body,'$.at') < ?", stamp - TURN_IDEMPOTENCY_TTL_MS); } catch { /* 다음 시간에 다시 정리 */ }
  };
  // srv8 GE3: 본문 상한을 넘는 오래된 완료 항목은 본문만 비운 완료 표식으로 줄이고(부작용 없는 항목만 삭제), 표식 자체는 24시간 TTL 전에는 지우지 않는다
  const compactIdemEntry = (k, v) => {
    if (!idemHasSideEffect(v)) { turnIdempotencyMap.delete(k); return; }
    turnIdempotencyMap.set(k, {
      ...v,
      inFlight: false,
      sensitiveCompleted: true,
      hadStoredEvents: Boolean(v.hadStoredEvents || (Array.isArray(v.response?.stored_event_ids) && v.response.stored_event_ids.length > 0)),
      llmAttempted: Boolean(v.llmAttempted || v.response?.llm_used === true),
      summaryMeta: idemSummaryMetaOf(v),
      promise: null,
      response: null,
    });
  };
  const pruneTurnIdempotency = (stamp, subject = null, { reserveSlot = false } = {}) => {
    const maxTotal = reserveSlot ? Math.max(0, TURN_IDEMPOTENCY_MAX - 1) : TURN_IDEMPOTENCY_MAX;
    const maxPerSubject = reserveSlot ? Math.max(0, TURN_IDEMPOTENCY_PER_SUBJECT_MAX - 1) : TURN_IDEMPOTENCY_PER_SUBJECT_MAX;
    for (const [k, v] of turnIdempotencyMap.entries()) {
      if (!v.inFlight && (stamp - v.at) > TURN_IDEMPOTENCY_TTL_MS) turnIdempotencyMap.delete(k);
    }
    if (subject) {
      const prefix = `${subject}:`;
      const withBody = [];
      for (const [k, v] of turnIdempotencyMap.entries()) {
        if (!v.inFlight && v.response && k.startsWith(prefix)) withBody.push(k);
      }
      while (withBody.length > maxPerSubject) {
        const k = withBody.shift();
        const v = turnIdempotencyMap.get(k);
        if (v) compactIdemEntry(k, v);
      }
    }
    const allWithBody = [];
    for (const [k, v] of turnIdempotencyMap.entries()) if (!v.inFlight && v.response) allWithBody.push(k);
    while (allWithBody.length > maxTotal) {
      const k = allWithBody.shift();
      const v = turnIdempotencyMap.get(k);
      if (v) compactIdemEntry(k, v);
    }
  };
  const idemCapacityFull = subject => {
    const prefix = `${subject}:`;
    let mine = 0, spare = null;
    for (const [k, v] of turnIdempotencyMap.entries()) {
      if (!k.startsWith(prefix)) continue;
      mine += 1;
      if (spare === null && !v.inFlight && !v.response && !idemHasSideEffect(v)) spare = k;
    }
    if (mine < TURN_IDEMPOTENCY_MARKER_PER_SUBJECT_MAX && turnIdempotencyMap.size < TURN_IDEMPOTENCY_MARKER_MAX) return false;
    // 집계 표식만 있는 항목은 documents에 남아 있으므로 메모리에서 먼저 비운다
    return spare === null || !turnIdempotencyMap.delete(spare);
  };

  return {
    readBudget, reserveBudget, refundBudget,
    recentTurnsFor, recordRecentTurn, peekLateNightTurns, commitLateNightTurn,
    TURN_IDEMPOTENCY_TTL_MS, turnIdempotencyMap, clearTurnIdempotency,
    idemDocOf, saveIdemDoc, loadIdemDoc, pruneIdemDocs, pruneTurnIdempotency, idemCapacityFull,
    PENDING_VOICE_CONFIRM_TTL_MS, pendingVoiceConfirmMap, voiceConfirmTextHash,
    recordPendingVoiceConfirm, settleVoiceConfirm, listPendingVoiceConfirms, findPendingVoiceConfirm,
  };
}
