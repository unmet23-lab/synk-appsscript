import * as kernel from '../../packages/origin-kernel/src/index.mjs';

import { REPO, noChampion, championRef, isPosTime, loadRegisteredChampions, ledgerVersion, validCanaryRecord } from './ledgers.mjs';
import {
  strictTrue, RISK_FLAGS, normalizedTargetFiles, resolveTargetRealRel, resolvedTargetFiles, invalidTargetFiles,
  stage1Radar, stage2Compose, stage3Benchmark, nonEmpty, INITIAL_NO_CHAMPION_VERSION, canonical,
  currentApprovalBundle, stage4Route,
} from './stages.mjs';

export const CANARY_MIN_OBS = 100;
export const CANARY_EARLY_MIN = 20;
export const CANARY_MAX_MS = 72 * 3600_000;
export const CONSECUTIVE_FAIL_TRIP = 5;

/** 관측 결과 — finalized === true이고 있는 결과 칸이 모두 불리언이며 서로 맞을 때만 실패 여부, 아니면 null(GD4). */
function observationFailed(o) {
  if (!o || typeof o !== 'object' || o.finalized !== true) return null;
  const vals = [];
  for (const k of ['ok', 'isError', 'is_error']) {
    if (o[k] === undefined) continue;
    if (typeof o[k] !== 'boolean') return null;
    vals.push(k === 'ok' ? !o[k] : o[k]);
  }
  if (!vals.length || vals.some((v) => v !== vals[0])) return null;
  return vals[0];
}
export const isFinalObservation = (o) => observationFailed(o) !== null;
const failed = (o) => observationFailed(o) === true;
/**
 * GD12 · GA43 · GA48 — 고유 traceId(traceId · trace_id · id)로 확정 관측을 모은다. ID 없는 관측은 세지 않고, 같은 ID에 실패가 하나라도 있으면 실패.
 * 같은 ID의 결과가 엇갈리면 conflictingTraceIds, finalized인데 결과 칸이 빠지거나 비불리언 · 상충이면 malformedCount로 따로 센다.
 * GD11 — ID 없는 확정 실패는 성공 모수에 넣지 않되 idlessFailureCount로 센다.
 * GD8 — session({ id, startedAt, now })을 주면 다른 회차 · 회차 밖 시각의 관측은 malformedCount, 회차도 시각도 없는 관측은 ID 없는 관측과 같이 다룬다.
 */
const UNORDERED = Symbol('unordered');
export function collectFinalObservations(list, session = null) {
  const items = [];
  const byId = new Map();
  const conflicts = new Set();
  let malformedCount = 0;
  let idlessFailureCount = 0;
  for (const o of Array.isArray(list) ? list : []) {
    if (!o || typeof o !== 'object' || o.finalized !== true) continue;
    const f = observationFailed(o);
    if (f === null) { malformedCount += 1; continue; }
    const sids = [o.canary_session_id, o.canarySessionId, o.sessionId].filter((x) => x !== undefined && x !== null);
    const seen = o.observedAtMs !== undefined && o.observedAtMs !== null;
    if (session && ((session.id !== null && sids.some((x) => x !== session.id)) || (seen && !(isPosTime(o.observedAtMs) && o.observedAtMs >= session.startedAt && o.observedAtMs <= session.now)))) { malformedCount += 1; continue; }
    const v = o.traceId ?? o.trace_id ?? o.id;
    const id = typeof v === 'string' && v.trim() ? v.trim() : (typeof v === 'number' && Number.isFinite(v) ? String(v) : null);
    // GB6 — 회차 판정에서는 회차 표식이 없는 관측의 성공을 세지 않는다(실패는 롤백 집계)
    if (id === null || (session && !(session.id !== null && sids.length) && !session.assigned?.has(id))) { if (f) idlessFailureCount += 1; continue; }
    const at = byId.get(id);
    if (at === undefined) { byId.set(id, items.length); items.push({ traceId: id, finalized: true, ok: !f, at: isPosTime(o.observedAtMs) ? o.observedAtMs : null, ...(o[UNORDERED] ? { unordered: true } : {}) }); continue; }
    if (items[at].ok === f) conflicts.add(id);
    if (f) items[at].ok = false;
  }
  return { obs: items, malformedCount, idlessFailureCount, conflictingTraceIds: [...conflicts] };
}
export function uniqueFinalObservations(list) {
  return collectFinalObservations(list).obs;
}

function tailFailures(obs) {
  let n = 0;
  for (let i = obs.length - 1; i >= 0 && failed(obs[i]); i -= 1) n += 1;
  return n;
}

/**
 * 배치 관측을 순서대로 훑어 어느 시점에서든 롤백 조건(연속 실패 ≥ 5 · 누적 N ≥ 20에서 오류율 ≥ 5%)이 한 번이라도 났는지 본다.
 * 뒤의 성공 건수로 앞서 난 회귀가 희석되지 않는다.
 */
export function scanRollbackTrip(obs) {
  let run = 0; let errors = 0;
  // GC21 · r2 GA20 · A2 — 동시각 묶음 경계를 기다리지 않고 관측 한 건마다 연속 실패 · 오류율을 본다(순서는 canaryEvaluate의 전순서가 정한다)
  for (let i = 0; i < obs.length; i += 1) {
    const n = i + 1;
    if (failed(obs[i])) { errors += 1; run += 1; } else run = 0;
    if (run >= CONSECUTIVE_FAIL_TRIP) return { at: n, reason: `${n}번째 관측까지 연속 실패 ${run}건` };
    if (n >= CANARY_EARLY_MIN && errors * 100 >= n * 5) return { at: n, reason: `N=${n}에서 오류율 ≥ 5.0%(${errors}/${n})` };
    // GD10 — 100건에 닿은 뒤 어느 시점이든 2.0% 초과면 배치 끝 희석과 무관하게 롤백
    if (n >= CANARY_MIN_OBS && errors * 1000 > n * 20) return { at: n, reason: `N=${n}에서 오류율 > 2.0%(${errors}/${n})` };
  }
  return null;
}

/**
 * 카나리 판정. state: { status: 'CANARY_ASSIMILATED'|'CANARY_DRAINING', observations: [{ ok, finalized }], inFlightCount, canaryStartedAtMs, previous_champion_ref }.
 * 확정(finalized: true) 관측만 센다. 롤백 조건을 먼저 본다.
 */
export function canaryEvaluate(state, now = Date.now()) {
  // GA23 — 상태 객체가 없으면 역참조 없이 거절
  if (!state || typeof state !== 'object' || Array.isArray(state)) return { total: 0, errors: 0, consecutiveFailures: 0, previous_champion_ref: null, status: 'CANARY_STATE_INVALID', reason: '카나리 상태 객체가 없다' };
  // GA9 · GA37 · GA1 — 회차 ID가 있어야 성공을 센다. 표식 없는 관측은 이 회차에 묶인 배정 기록(assignedTraceIdsBySession[sid])에 있을 때만 이 회차 것이다(평면 목록 대체 없음)
  const sv = state.canary_session_id ?? state.canarySessionId;
  const sid = typeof sv === 'string' && sv.trim() ? sv.trim() : null, bySession = state.assignedTraceIdsBySession;
  const at = sid === null ? null : bySession && typeof bySession === 'object' && Object.hasOwn(bySession, sid) ? bySession[sid] : null;
  const assigned = at instanceof Set || Array.isArray(at) ? new Set([...at].map(String)) : null;
  // A1 · A4 · GA10 · GB7 — 순번(seq) 또는 관측 시각으로 사건 순서를 정한다. 순서를 모르는 확정 실패는 버리지 않고 ID 없는 실패로 맨 앞에서 세고,
  // 순서를 모르는 성공은 맨 뒤에 두되 승격 표본에서 뺀다(unorderedSuccessCount — 도착 순서로 초반 5% 무발생을 증명할 수 없다)
  const seqOf = (o) => o.seq ?? o.sequence;
  const inSession = (o) => isPosTime(o.observedAtMs) && o.observedAtMs >= state.canaryStartedAtMs && o.observedAtMs <= now;
  // 같은 회차, traceId, 순번, 결과의 재수집은 한 건으로 합치되 회차 안의 시각이 보완된 행을 우선한다.
  const raw = [], dup = new Map();
  for (const o of Array.isArray(state.observations) ? state.observations : []) {
    if (!o || typeof o !== 'object' || o.finalized !== true) continue;
    const v = o.traceId ?? o.trace_id ?? o.id, id = typeof v === 'string' ? v.trim() : typeof v === 'number' && Number.isFinite(v) ? String(v) : '';
    const k = id && JSON.stringify([id, seqOf(o) ?? null, observationFailed(o), [o.canary_session_id, o.canarySessionId, o.sessionId].filter((x) => x != null)]);
    const index = dup.get(k);
    if (index === undefined) {
      if (k) dup.set(k, raw.length);
      raw.push(o);
    } else if (inSession(o) && !inSession(raw[index])) {
      raw[index] = o;
    }
  }
  // GC20 · r2 GA19 — 순수 seq 정렬은 모든 행에 유효 seq가 있을 때만. 일부만 seq이고 모든 행에 시각이 있으면 공통 시각으로 정렬한다
  // (실패 행의 ID를 지워 무식별 실패로 만들지 않는다). 시각도 빠진 행이 있으면 seq가 있는 행만 순서를 안다
  const goodSeq = (o) => Number.isSafeInteger(seqOf(o)) && seqOf(o) >= 0, allTimed = raw.every((o) => isPosTime(o.observedAtMs));
  // r3 GA5 · GA16 · GA26 — 순수 순번 모드는 모든 행의 seq가 유효하고 서로 유일할 때(또는 시각이 빠진 행이 있어 시각으로 정렬할 수 없을 때)만.
  // 중복 seq가 있고 모든 행에 시각이 있으면 공통 시각 3단 버킷으로 넘어간다. 순번 모드 안의 중복 seq는 선착순으로 자리를 주지 않고
  // 그 seq 자리를 실패가 먼저 차지하고(내용 순 정렬), 남은 실패는 식별된 채 같은 자리 앞(버킷 0)에서 세며, 남은 성공은 순번 손상(malformed)으로 센다.
  // 입력 배열 순서와 무관하게 같은 결과를 낸다
  const contentKey = (o) => JSON.stringify([String(o.traceId ?? o.trace_id ?? o.id ?? ''), [o.canary_session_id, o.canarySessionId, o.sessionId].map((x) => (x == null ? '' : String(x)))]);
  const uniqueSeqs = raw.every(goodSeq) && new Set(raw.map(seqOf)).size === raw.length;
  const useSeq = raw.some((o) => seqOf(o) != null) && (uniqueSeqs || !allTimed), keyed = [], unordered = [];
  let seqBad = 0;
  const groups = new Map();
  raw.forEach((o, i) => {
    const q = seqOf(o);
    if (useSeq && q != null) {
      if (Number.isSafeInteger(q) && q >= 0) { if (!groups.has(q)) groups.set(q, []); groups.get(q).push({ o, i, t: q, k: contentKey(o) }); } else if (failed(o)) unordered.push(o); else seqBad += 1;
    } else if (!useSeq && isPosTime(o.observedAtMs)) keyed.push({ o, i, t: o.observedAtMs }); else unordered.push(o);
  });
  for (const g of groups.values()) {
    g.sort((a, b) => Number(failed(b.o)) - Number(failed(a.o)) || (a.k < b.k ? -1 : a.k > b.k ? 1 : 0) || a.i - b.i);
    g.forEach((x, n) => { if (n === 0) { x.seat = true; keyed.push(x); } else if (failed(x.o)) keyed.push(x); else seqBad += 1; });
  }
  // GC21 · r2 GA20 · A2 — 3단 버킷 사전식 전순서 (t, bucket, seq|0, i). 시각 정렬 모드에서 같은 시각 안에 그 값이 하나뿐인 유효 seq가 있는 행만 순번을 믿는다.
  // bucket 0: 순번 없거나 중복된 동시각 실패(맨 앞 — 초반 5% 우회 차단), 1: 유일한 유효 seq(seq 오름차순), 2: 순번 없거나 중복된 동시각 성공(맨 뒤 — 실패 희석 차단)
  const seqCount = new Map();
  if (!useSeq) for (const x of keyed) if (goodSeq(x.o)) { const k = `${x.t}:${seqOf(x.o)}`; seqCount.set(k, (seqCount.get(k) ?? 0) + 1); }
  for (const x of keyed) {
    const uniq = useSeq ? x.seat === true : goodSeq(x.o) && seqCount.get(`${x.t}:${seqOf(x.o)}`) === 1;
    x.bucket = uniq ? 1 : failed(x.o) ? 0 : 2;
    // 같은 (t, bucket) 안의 낱건 순서는 입력 위치가 아니라 내용(traceId · 회차 표식)으로 정한다 — 입력 순열과 무관한 전순서
    x.k = x.k ?? contentKey(x.o);
  }
  keyed.sort((a, b) => a.t - b.t || a.bucket - b.bucket || (a.bucket === 1 && !useSeq ? seqOf(a.o) - seqOf(b.o) : 0) || (a.k < b.k ? -1 : a.k > b.k ? 1 : 0) || a.i - b.i);
  const ordered = keyed.map((x) => x.o);
  const lateFails = unordered.filter(failed).map((o) => ({ ...o, traceId: undefined, trace_id: undefined, id: undefined }));
  const lateRest = unordered.filter((o) => !failed(o)).map((o) => ({ ...o, [UNORDERED]: true }));
  const col = collectFinalObservations([...lateFails, ...ordered, ...lateRest], { id: sid, assigned, startedAt: state.canaryStartedAtMs, now });
  const { idlessFailureCount, conflictingTraceIds } = col;
  const obs = col.obs.filter((o) => !o.unordered), unorderedSuccessCount = col.obs.length - obs.length;
  const malformedCount = col.malformedCount + seqBad;
  const total = obs.length;
  const errors = obs.filter(failed).length + idlessFailureCount;
  const tail = tailFailures(obs);
  const ref = typeof state.previous_champion_ref === 'string' && state.previous_champion_ref.trim() ? state.previous_champion_ref : null;
  const base = { total, errors, consecutiveFailures: tail, previous_champion_ref: ref, malformedCount, idlessFailureCount, unorderedSuccessCount, conflictingTraceIds };
  const rollback = (reason) => ({ ...base, status: 'ROLLED_BACK', reason, restore: ref });
  if (!['CANARY_ASSIMILATED', 'CANARY_DRAINING'].includes(state.status)) return { ...base, status: 'CANARY_STATE_INVALID', reason: `카나리 상태가 아니다(${state.status ?? '없음'})` };
  if (!ref) return { ...base, status: 'CANARY_STATE_INVALID', reason: '롤백 대상(previous_champion_ref)이 없다' };
  // GA47 — 시작 시각은 유한한 양수 숫자이고 지금보다 미래가 아니어야 한다. 0으로 메워 진행시키지 않는다
  const st = state.canaryStartedAtMs;
  if (st === undefined || st === null) return { ...base, status: 'CANARY_STATE_INVALID', reason: 'MISSING_CANARY_STARTED_AT' };
  if (!isPosTime(st) || st > now) return { ...base, status: 'CANARY_STATE_INVALID', reason: 'INVALID_CANARY_STARTED_AT' };
  const elapsed = now - st;
  // GA48 · GA43 — 같은 traceId 결과 상충 · 결과 칸이 잘못된 확정 관측은 오류 0건으로 넘기지 않고 즉시 롤백
  if (conflictingTraceIds.length) return rollback('동일 traceId 관측 결과 상충');
  if (malformedCount > 0) return rollback(`결과 칸이 잘못된 확정 관측 ${malformedCount}건`);
  if (idlessFailureCount > 0) return rollback(`trace ID · 회차 표식이 없는 확정 실패 ${idlessFailureCount}건`);
  const trip = scanRollbackTrip(obs);
  if (trip) return rollback(trip.reason);
  // GB8 — 72시간 경계까지의 누적 관측도 따로 본다(경계 뒤 성공으로 희석되지 않게)
  if (elapsed >= CANARY_MAX_MS) {
    // GC22 — 시각 없는 실패 앞의 성공도 분모에
    // r2 GA21 — 순서상 앞선 관측의 최대 시각을 시각 없는 뒤 관측의 최소 시각으로 물려준다(경계 뒤 성공 99건 다음 무시간 실패 1건이 홀로 1/1이 되지 않게)
    // r3 GA6 · GA27 — 순방향 하한 minAt[i](0..i의 최대 시각)와 역방향 상한 maxAt[i](i..끝의 최소 시각)를 함께 본다.
    // 자기 시각이 없어도 뒤에 경계 안 관측이 있으면(maxAt ≤ 경계) 그 관측보다 앞선 일이므로 경계 안이다. 앞에 경계 뒤 관측이 있으면(minAt > 경계) 경계 뒤다.
    // 둘 다 아닌 무시간 관측은 마지막 무시간 실패까지를 경계 안으로 넣는다(그 실패보다 앞선 무시간 성공도 함께 분모에)
    const B = st + CANARY_MAX_MS, minAt = [], maxAt = new Array(obs.length).fill(null);
    let lo = null;
    obs.forEach((o, i) => { if (o.at !== null) lo = lo === null ? o.at : Math.max(lo, o.at); minAt[i] = lo; });
    let hi = null;
    for (let i = obs.length - 1; i >= 0; i -= 1) { if (obs[i].at !== null) hi = hi === null ? obs[i].at : Math.min(hi, obs[i].at); maxAt[i] = hi; }
    const side = obs.map((o, i) => (o.at !== null ? (o.at <= B ? 'pre' : 'post') : maxAt[i] !== null && maxAt[i] <= B ? 'pre' : minAt[i] !== null && minAt[i] > B ? 'post' : 'unknown'));
    const lastIdx = obs.reduce((m, o, i) => (side[i] === 'unknown' && failed(o) ? i : m), -1);
    const pre = obs.filter((o, i) => side[i] === 'pre' || (side[i] === 'unknown' && i <= lastIdx));
    const pe = pre.filter(failed).length;
    if (pre.length && pe * 1000 > pre.length * 20) return rollback(`72시간 경계에 오류율 > 2.0% 고착(${pe}/${pre.length})`);
  }
  if ((total >= CANARY_MIN_OBS || elapsed >= CANARY_MAX_MS) && errors * 1000 > total * 20) return rollback(`${total >= CANARY_MIN_OBS ? `N=${total}` : '72시간'}에 오류율 > 2.0% 고착(${errors}/${total})`);
  // GA9 — 회차를 모르면 롤백만 할 수 있고 배정 · 승격은 하지 않는다
  if (sid === null) return { ...base, status: 'CANARY_DRAINING', reason: 'MISSING_CANARY_SESSION_ID' };
  if (state.status === 'CANARY_ASSIMILATED') {
    // 표본이 차면 새 배정을 마감하고 드레인으로 넘어간다
    if (total >= CANARY_MIN_OBS) return { ...base, status: 'CANARY_DRAINING', reason: '신규 카나리 배정 마감 — 비행 중 trace 확정을 기다린다' };
    return { ...base, status: 'CANARY_ASSIMILATED', reason: `관측 ${total}/${CANARY_MIN_OBS}` };
  }
  if (state.status === 'CANARY_DRAINING') {
    const inFlight = state.inFlightCount;
    if (!(Number.isInteger(inFlight) && inFlight === 0)) return { ...base, status: 'CANARY_DRAINING', reason: `비행 중 미확정 trace가 0으로 확인되지 않았다(${inFlight ?? '없음'})` };
    if (total < CANARY_MIN_OBS) return { ...base, status: 'CANARY_DRAINING', reason: 'INSUFFICIENT_FRONTIER_CANARY_OBSERVATIONS' };
    if (errors * 1000 > total * 20) return { ...base, status: 'CANARY_DRAINING', reason: 'FRONTIER_CANARY_ERROR_RATE_EXCEEDED' };
    if (unorderedSuccessCount > 0) return { ...base, status: 'CANARY_DRAINING', reason: 'ORDER_UNVERIFIED' };
    // 드레인 · 표본 · 오류율 · 연속 실패 무발생을 모두 넘었을 때만 ACTIVE_ASSIMILATED
    return { ...base, status: 'ACTIVE_ASSIMILATED', reason: `확정 관측 ${total}건 · 오류 ${errors}건(≤ 2.0%)` };
  }
  return { ...base, status: 'CANARY_STATE_INVALID', reason: '카나리 상태가 아니다' };
}

/** 1~4단계를 차례로. bench가 없으면 Stage 2까지(SANDBOX_BENCHMARKING). */
export function evaluateCandidate(c, {
  bench = null, canary = null, now = Date.now(), benchmarkApproval = null, ownerSecret = null, allowEnvSecret = true, currentChampionId = null,
  registeredChampions = null, championRegistryFile = null, canarySessionId = null, canaryStartedAtMs = null,
  approvedBundleSha256 = null, ownerApproval = null, repoRoot = REPO, activeCanary = null, currentChampionVersion = null, assignedTraceIdsBySession = null,
  trustedEvalManifest = null,
} = {}) {
  const trail = [];
  // C1 · GC14 · GC15 — 후속 판정은 Stage 1 ~ 4 없이 원장 회차 기록으로 본다
  if (canary) {
    if (!c || typeof c !== 'object' || !validCanaryRecord(activeCanary, c.assimilation_id)) return { status: 'CANARY_STATE_INVALID', reason: activeCanary == null ? 'CANARY_BINDING_MISMATCH' : 'CANARY_STATE_INVALID', assimilation_id: c?.assimilation_id, distillation_allowed: false, trail };
    return followupCanary(c, canary, activeCanary, { bench, now, repoRoot, currentChampionId, currentChampionVersion, championRegistryFile, assigned: assignedTraceIdsBySession ?? activeCanary.assignedTraceIdsBySession ?? null });
  }
  const s1 = stage1Radar(c, { benchmarkApproval, ownerSecret, allowEnvSecret, repoRoot });
  trail.push({ stage: 1, ...s1 });
  if (s1.status !== 'SANDBOX_BENCHMARKING') return { status: s1.status, ...(s1.reason ? { reason: s1.reason, reopen_trigger: s1.reopen_trigger } : {}), distillation_allowed: s1.distillation_allowed ?? false, trail };
  const s2 = stage2Compose(c);
  trail.push({ stage: 2, ...s2 });
  if (!s2.ok) return { status: s2.status, reason: s2.reason, reopen_trigger: s2.reopen_trigger, distillation_allowed: s1.distillation_allowed, trail };
  if (!bench) return { status: 'SANDBOX_BENCHMARKING', distillation_allowed: s1.distillation_allowed, trail };
  // GA3 — 챔피언 원장 파일을 주면 그 현역 판본으로 대조한다(현역이 있는데 판본을 확인할 수 없으면 빈 판본으로 거절)
  const led = currentChampionVersion === null && championRegistryFile != null ? loadRegisteredChampions(championRegistryFile) : null;
  const s3 = stage3Benchmark(bench, c, { currentChampionVersion: currentChampionVersion ?? ledgerVersion(led, c), repoRoot, trustedEvalManifest });
  trail.push({ stage: 3, ...s3 });
  if (!s3.ok) return { status: s3.status, reason: s3.reason, reopen_trigger: s3.reopen_trigger, distillation_allowed: s1.distillation_allowed, trail };
  const s4 = stage4Route(c, bench, s3.gate, { currentChampionId, now, registeredChampions, championRegistryFile, canarySessionId, canaryStartedAtMs, approvedBundleSha256, ownerApproval, ownerSecret, repoRoot, championVersion: s3.championVersion });
  trail.push({ stage: 4, ...s4 });
  // r2 GA1 · GA2 — 카나리를 여는 응답에는 Stage 1 ~ 4를 통과한 후보 스펙 봉인을 함께 싣는다(원장 항목에 그대로 기록)
  return { ...s4, distillation_allowed: s1.distillation_allowed, ...(s4.status === 'CANARY_ASSIMILATED' ? { canary_seal: canarySealOf(c, s4, s1.distillation_allowed, repoRoot) } : {}), trail };
}

/**
 * GC18 · r2 GA6 — 회차 확정 관측을 같은 모양 한 번씩 합친다(원장 누적 · 후속 보고 병합). 결과 칸이 잘못된 확정 행도 malformed로 남겨 다음 판정까지 승격을 막는다.
 * r3 GA7 · GA21 — 같은 회차 표식 · 같은 traceId(seq는 같거나 한쪽이 빠짐)의 유효한 확정 결과가 들어오면 그 손상 행을 대체한다.
 * traceId가 없는 손상 행은 정정할 대상이 없으므로 그대로 남는다.
 */
export function mergeCanaryObservations(...lists) {
  const out = [], seen = new Set();
  for (const o of lists.flatMap((l) => (Array.isArray(l) ? l : []))) {
    if (!o || typeof o !== 'object' || o.finalized !== true) continue;
    const f = observationFailed(o);
    const v = o.traceId ?? o.trace_id ?? o.id;
    const k = JSON.stringify({ traceId: typeof v === 'string' ? v.trim() || undefined : typeof v === 'number' && Number.isFinite(v) ? String(v) : undefined, seq: o.seq ?? o.sequence, observedAtMs: o.observedAtMs, ...(f === null ? { malformed: true } : { ok: !f }), finalized: true, canary_session_id: o.canary_session_id, canarySessionId: o.canarySessionId, sessionId: o.sessionId });
    if (!seen.has(k)) { seen.add(k); out.push(JSON.parse(k)); }
  }
  const ident = (r) => JSON.stringify([r.traceId, r.canary_session_id ?? null, r.canarySessionId ?? null, r.sessionId ?? null]);
  const fixes = new Map();
  for (const r of out) if (!r.malformed && r.traceId !== undefined) { const id = ident(r); if (!fixes.has(id)) fixes.set(id, []); fixes.get(id).push(r.seq); }
  return out.filter((r) => !(r.malformed && r.traceId !== undefined && (fixes.get(ident(r)) ?? []).some((q) => q === undefined || r.seq === undefined || q === r.seq)));
}
/** r2 GA7 — 이 회차 것이 아닌 확정 행: 다른 회차 ID가 명시됐거나 회차 시작 전(또는 잘못된) 시각이 명시된 행. */
export const foreignCanaryRow = (ac, o) => [o.canary_session_id, o.canarySessionId, o.sessionId].some((x) => x != null && x !== ac.canary_session_id)
  || (o.observedAtMs != null && !(isPosTime(o.observedAtMs) && o.observedAtMs >= ac.canaryStartedAtMs));
/** 후속 보고에서 이 회차에 속한 확정 행만(원장 병합도 이것만). */
export const ownCanaryRows = (ac, rows) => (Array.isArray(rows) ? rows : []).filter((o) => o && typeof o === 'object' && o.finalized === true && !foreignCanaryRow(ac, o));
const canaryObsFor = (ac, canary) => mergeCanaryObservations(ac.observations, ownCanaryRows(ac, canary.observations));

/** r2 GA1 · GA2 · CA8 — 카나리 개시 봉인(Stage 1 ~ 4를 통과한 후보 스펙). 후속 판정은 후속 입력이 아니라 이 봉인만 믿는다. */
// r3 GA1 · GA19 — 3판: 개시 시점에 저장소에서 실제로 풀린 대상 경로(resolved_target_files)도 봉인한다
export const CANARY_SEAL_SCHEMA_VERSION = 3;
const SEAL_FLAGS = [...RISK_FLAGS, 'license_and_tos_verified', 'distillation_allowed'];
export function canarySealOf(c, r, distillationAllowed, repoRoot = REPO) {
  const targets = normalizedTargetFiles(c.target_files);
  return {
    seal_schema_version: CANARY_SEAL_SCHEMA_VERSION, bundle_sha256: r.canary_bundle_sha256, assimilation_id: c.assimilation_id,
    candidate_version: c.candidate_version ?? null, baseline_champion_id: c.baseline_champion_id ?? null, baseline_champion_version: r.baseline_champion_version ?? null,
    target_files: targets, resolved_target_files: resolvedTargetFiles(targets, repoRoot),
    ...Object.fromEntries(SEAL_FLAGS.map((k) => [k, strictTrue(c[k])])), distillation_allowed: strictTrue(distillationAllowed),
  };
}
/**
 * r3 GA1 · GA19 — 봉인된 대상 경로를 지금 저장소에서 다시 링크 순회 · 해석한다. 외부 · 풀 수 없는 경로가 되었거나, 개시 때 없던 성역 접촉이 생겼거나,
 * 실제 경로가 개시 때와 달라졌으면 그 까닭(문자열), 그대로면 null. 봉인에 실제 경로가 없으면 확인할 수 없으므로 까닭을 돌려준다.
 */
function sealTargetDrift(seal, repoRoot) {
  if (!Array.isArray(seal.target_files) || !Array.isArray(seal.resolved_target_files)) return 'RESOLVED_TARGETS_NOT_SEALED';
  const now = seal.target_files.map((f) => resolveTargetRealRel(f, repoRoot));
  if (now.some((r) => !r.ok || r.escaped || r.realRel === null)) return 'INVALID_OR_EXTERNAL_TARGET_PATH';
  // 링크를 지나는 입력 경로는 그 자체로 성역 취급(소유자 승인)이므로, 성역 여부는 실제 경로끼리 비교한다(개시 때 실제 경로가 성역이 아니었는데 지금 성역)
  const sealedReal = new Map(seal.resolved_target_files.map((x) => (Array.isArray(x) ? [x[0], x[1]] : [null, null])));
  const realSanctuary = (rel) => typeof rel !== 'string' || !rel || kernel.isSanctuaryPath(rel, { repoRoot });
  if (seal.target_files.some((f, i) => realSanctuary(now[i].realRel) && !realSanctuary(sealedReal.get(f)))) return 'SANCTUARY_TARGET_AFTER_SEAL';
  if (canonical(seal.target_files.map((f, i) => [f, now[i].realRel])) !== canonical(seal.resolved_target_files)) return 'RESOLVED_TARGET_CHANGED';
  return null;
}
const sealOf = (ac) => { const s = ac?.canary_seal; return s && typeof s === 'object' && !Array.isArray(s) && s.seal_schema_version === CANARY_SEAL_SCHEMA_VERSION && s.bundle_sha256 === ac.canary_bundle_sha256 && s.assimilation_id === ac.assimilation_id ? s : null; };
/** 후속 후보 입력에 든 스펙 칸이 봉인과 다른가(빠진 칸은 대조하지 않는다). */
function sealMismatch(c, seal) {
  try {
    if (c.target_files !== undefined && (invalidTargetFiles(c) || canonical(normalizedTargetFiles(c.target_files)) !== canonical(seal.target_files))) return 'target_files';
  } catch { return 'target_files'; }
  for (const k of SEAL_FLAGS) if (c[k] !== undefined && strictTrue(c[k]) !== seal[k]) return k;
  for (const k of ['candidate_version', 'baseline_champion_id']) if (c[k] !== undefined && c[k] !== seal[k]) return k;
  return null;
}

/**
 * C1 · C2 · GC14 ~ GC24 · r2 — 원장 회차의 후속 판정. 종결 상태 고정, 출발 상태는 ac.status, 현역 변경(증명된 변경)은 ROLLED_BACK,
 * 현역을 확인하지 못하면 관측 롤백만 하고 나머지는 비종결 BLOCKED(CHAMPION_STATE_UNVERIFIED), 복귀 대상 미상은 restore: null.
 */
// r3 GA3 · GA17 — 역증류 허용은 유효한 활성 카나리(CANARY_ASSIMILATED · CANARY_DRAINING) · ACTIVE_ASSIMILATED 응답에서만 봉인값이 나간다.
// 롤백 · 보류 · 무효(이미 롤백된 회차 재조회 포함)는 언제나 false
const DISTILLATION_LIVE = Object.freeze(['CANARY_ASSIMILATED', 'CANARY_DRAINING', 'ACTIVE_ASSIMILATED']);
function followupCanary(c, canary, ac, opts) {
  const r = followupCanaryCore(c, canary, ac, opts);
  return { ...r, distillation_allowed: DISTILLATION_LIVE.includes(r.status) && r.distillation_allowed === true && ac.distillation_allowed !== false };
}
function followupCanaryCore(c, canary, ac, { bench, now, repoRoot, currentChampionId, currentChampionVersion, championRegistryFile, assigned }) {
  const seal = sealOf(ac);
  // GA2 · CA8 — 응답의 역증류 허용은 개시 때 Stage 1을 거쳐 봉인한 값만(후속 입력 c.distillation_allowed는 보지 않는다)
  const extra = { distillation_allowed: seal ? strictTrue(seal.distillation_allowed) : false, trail: [] };
  const csid = canary.canary_session_id ?? canary.canarySessionId ?? null, prior = canary.canaryStartedAtMs ?? canary.canary_started_at_ms ?? canary.startedAtMs ?? null;
  const ref = nonEmpty(ac.previous_champion_ref) ? ac.previous_champion_ref : null, baseRef = ref ?? championRef(c);
  const invalid = (reason, o = {}) => ({ status: 'CANARY_STATE_INVALID', reason, assimilation_id: c.assimilation_id, previous_champion_ref: ref, ...o, ...extra });
  if (csid === ac.canary_session_id && (prior === null || !isPosTime(prior) || prior > now)) return invalid('MISSING_CANARY_STARTED_AT');
  if (canary.assimilation_id !== c.assimilation_id || csid !== ac.canary_session_id || prior !== ac.canaryStartedAtMs || canary.canary_bundle_sha256 !== ac.canary_bundle_sha256) return invalid('CANARY_BINDING_MISMATCH');
  // GC23 — 미확정 행 먼저 제외. r2 GA7 — 다른 회차 · 회차 전 시각 행은 따로 떼어 두고, 이 회차 행만으로 롤백을 먼저 본다
  const finals = (Array.isArray(canary.observations) ? canary.observations : []).filter((o) => o && typeof o === 'object' && o.finalized === true);
  const foreignCount = finals.filter((o) => foreignCanaryRow(ac, o)).length;
  const base = { assimilation_id: c.assimilation_id, previous_champion_ref: ref, canaryStartedAtMs: ac.canaryStartedAtMs, canary_session_id: ac.canary_session_id, canary_bundle_sha256: ac.canary_bundle_sha256, ...extra };
  const close = (reason, o = {}) => ({ ...o, ...base, status: 'ROLLED_BACK', restore: ref, reason: ref ? reason : `${reason} · RESTORE_TARGET_UNVERIFIED` });
  if (ac.status === 'ROLLED_BACK') return close('이미 롤백된 카나리 회차');
  if (ac.status === 'ACTIVE_ASSIMILATED') return { ...base, status: 'ACTIVE_ASSIMILATED', reason: '이미 승격된 카나리 회차' };
  // GC10 · C1 · r2 GA3 · GA14 · CA1 — 현역 { id, version }(원장 파일 우선)을 개시 당시 기준과 대조. 「확인 못 함」은 「바뀜」이 아니다
  const ledgerGiven = championRegistryFile != null, led = ledgerGiven ? loadRegisteredChampions(championRegistryFile) : null;
  const ids = ledgerGiven ? (led ? [led.active] : null) : currentChampionId == null ? null : Array.isArray(currentChampionId) ? currentChampionId : [currentChampionId];
  const acVer = nonEmpty(ac.baseline_champion_version) ? ac.baseline_champion_version : null;
  const curVer = noChampion(baseRef) === null ? INITIAL_NO_CHAMPION_VERSION : led ? led.activeVersion : ledgerGiven ? null : currentChampionVersion;
  let champion = 'same';
  if (!ids || !ids.length) champion = 'unverified';
  else if (!ids.some((x) => noChampion(x) === noChampion(baseRef))) champion = 'changed';
  else if (acVer === null || !nonEmpty(curVer)) champion = 'unverified';
  else if (curVer !== acVer) champion = 'changed';
  if (champion === 'changed') return close('CHAMPION_CHANGED_DURING_CANARY — 승격을 막고 개시 당시 기준 챔피언으로 되돌린다');
  // r3 GA2 · GA22 — 이 회차(ID · 시작 시각 · 묶음 지문 일치)에 귀속된 관측의 롤백 조건을 후보 칸 대조보다 먼저 본다
  const cv = canaryEvaluate({ status: ac.status, previous_champion_ref: baseRef, observations: canaryObsFor(ac, canary), inFlightCount: canary.inFlightCount, canaryStartedAtMs: ac.canaryStartedAtMs, canary_session_id: ac.canary_session_id, assignedTraceIdsBySession: assigned }, now);
  // GA1 — 후속 후보 입력의 스펙 칸(대상 파일 · 위험 · 허가 플래그 · 판본)이 개시 봉인과 다르면 이 회차 보고가 아니다(롤백 사유가 있으면 먼저 닫는다)
  const diff = seal ? sealMismatch(c, seal) : null;
  if (diff) return cv.status === 'ROLLED_BACK' ? close(cv.reason, cv) : invalid('CANARY_CANDIDATE_MISMATCH', { mismatch_field: diff });
  // r3 GA1 · GA19 — 벤치 유무와 무관하게 봉인된 대상 경로를 지금 저장소에서 다시 풀어 본다. 외부 · 성역으로 바뀌었거나 실제 경로가 달라졌으면 승격하지 않고 닫는다
  const drift = seal ? sealTargetDrift(seal, repoRoot) : null;
  if (drift) return cv.status === 'ROLLED_BACK' ? close(cv.reason, cv) : close(`CANARY_TARGET_DRIFT — ${drift} · 개시 때 승인 범위의 대상이 아니다`, { ...cv, target_drift: drift });
  let benchVerified = false;
  if (bench) {
    let sha = null;
    try { sha = currentApprovalBundle({ ...c, baseline_champion_version: acVer ?? (nonEmpty(curVer) ? curVer : c.baseline_champion_version ?? null) }, bench, kernel.evaluateParetoGate({ challenger: bench.challenger, champion: bench.champion }), repoRoot)?.sha ?? null; } catch { /* 계산할 수 없음 */ }
    if (sha !== ac.canary_bundle_sha256) {
      if (seal) return cv.status === 'ROLLED_BACK' ? close(cv.reason, cv) : invalid('CANARY_BUNDLE_MISMATCH');
      const lv = legacyCanaryVerdict(c, bench, canary, ac, now, repoRoot, extra, { assigned });
      if (!lv) return invalid('CANARY_BINDING_MISMATCH');
      if (lv.status === 'ROLLED_BACK') return lv;
      return champion === 'unverified' ? { ...lv, status: 'BLOCKED', reason: 'CHAMPION_STATE_UNVERIFIED' } : foreignCount ? invalid('CANARY_BINDING_MISMATCH', { foreign_observation_count: foreignCount }) : lv;
    }
    benchVerified = true;
  }
  extra.trail.push({ stage: 4, canary: cv });
  // 이 회차 관측으로 롤백 조건에 닿았으면 현역 미확인 · 다른 회차 혼입과 무관하게 롤백한다
  if (cv.status === 'ROLLED_BACK') return close(cv.reason, cv);
  if (foreignCount) return invalid('CANARY_BINDING_MISMATCH', { foreign_observation_count: foreignCount });
  if (champion === 'unverified') return { ...cv, ...base, status: 'BLOCKED', reason: 'CHAMPION_STATE_UNVERIFIED', canary_status: cv.status };
  // GA1 — 봉인이 없는(구판 지문 · 봉인 전 판) 회차는 지금 판 벤치로 묶음 지문을 다시 증명하지 않으면 승격하지 않는다
  if (cv.status === 'ACTIVE_ASSIMILATED' && !seal && !benchVerified) return { ...cv, ...base, status: 'CANARY_DRAINING', reason: 'CANARY_SEAL_UNVERIFIED — 봉인 없는 회차는 지금 판 벤치로 묶음 지문을 다시 증명해야 승격한다' };
  return { ...cv, ...base };
}

/**
 * GA12 — 새 판 바인딩(벤치 · 승인 묶음 해시 입력이 바뀐 판)에 맞지 않는 활성 카나리. 회차 ID · 시작 시각 · 원장 묶음 지문이 원장 레코드와 먼저 맞아야 한다
 * (아니면 null — 무관한 입력으로 현행 회차를 롤백하지 못한다). 구판 묶음 지문과 맞으면 관측으로 롤백을 판정하되 승격은 롤백으로 닫고,
 * 새 판 묶음 지문이 원장과 다른데 구판 지문과도 맞지 않으면 직전 챔피언으로 롤백해 새 판 기준 재벤치마크를 요구한다(requireCompatible이면 null).
 */
function legacyCanaryVerdict(c, bench, canary, ac, now, repoRoot, extra, { newBundle = null, requireCompatible = false, assigned = null } = {}) {
  if (!validCanaryRecord(ac, c.assimilation_id) || !['CANARY_ASSIMILATED', 'CANARY_DRAINING'].includes(ac.status) || (newBundle !== null && newBundle === ac.canary_bundle_sha256)) return null;
  const csid = canary.canary_session_id ?? canary.canarySessionId ?? null, prior = canary.canaryStartedAtMs ?? canary.canary_started_at_ms ?? canary.startedAtMs ?? null;
  if (canary.assimilation_id !== c.assimilation_id || csid !== ac.canary_session_id || prior !== ac.canaryStartedAtMs || canary.canary_bundle_sha256 !== ac.canary_bundle_sha256) return null;
  // GC24 — 복귀 대상은 원장 기록에서만
  const ref = nonEmpty(ac.previous_champion_ref) ? ac.previous_champion_ref : null, evalRef = ref ?? championRef(c);
  const base = { assimilation_id: c.assimilation_id, previous_champion_ref: ref, canaryStartedAtMs: ac.canaryStartedAtMs, canary_session_id: ac.canary_session_id, canary_bundle_sha256: ac.canary_bundle_sha256, ...extra };
  if (!evalRef) return { ...base, status: 'CANARY_STATE_INVALID', reason: '롤백 대상(previous_champion_ref)이 없다' };
  const close = (reason, o = {}) => ({ ...o, ...base, status: 'ROLLED_BACK', restore: ref, reason: ref ? reason : `${reason} · RESTORE_TARGET_UNVERIFIED` });
  let compatible = false;
  try {
    const gate = kernel.evaluateParetoGate({ challenger: bench.challenger, champion: bench.champion });
    compatible = [1, 2].some((lv) => currentApprovalBundle(c, bench, gate, repoRoot, lv)?.sha === ac.canary_bundle_sha256);
  } catch { /* 계산할 수 없으면 호환 아님 */ }
  if (!compatible) return requireCompatible ? null : close('LEGACY_CANARY_BUNDLE_INCOMPATIBLE — 직전 챔피언으로 되돌리고 새 판 기준으로 다시 맞대결');
  const cv = canaryEvaluate({
    status: ac.status, previous_champion_ref: evalRef, // GC16 — 출발 상태는 원장만
    observations: canaryObsFor(ac, canary), inFlightCount: canary.inFlightCount, canaryStartedAtMs: ac.canaryStartedAtMs, canary_session_id: ac.canary_session_id, assignedTraceIdsBySession: assigned,
  }, now);
  if (cv.status === 'ACTIVE_ASSIMILATED') return close('LEGACY_CANARY_PROMOTION_BLOCKED — 구판 회차는 승격하지 않는다. 새 판 기준으로 다시 맞대결', cv);
  return cv.status === 'ROLLED_BACK' ? close(cv.reason, cv) : { ...cv, ...base };
}
