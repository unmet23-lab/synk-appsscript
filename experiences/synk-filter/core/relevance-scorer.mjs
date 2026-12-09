// SYNK Filter 목표 3개 대조 채점과 학습 (WaveC v0.6 2.3절)
// score(keep, { goals, profile, seen, now, penalties }) → scored | { error: 'NO_GOALS' }
// applyFeedback(profile, event, { now, goals }) → { profile, applied, skipReason?, reverted? }
// - G_g = 1 − exp(−Σ w_t × hit_t ÷ 2.5), hit_t: 제목 2.0 + 첫 문단 1.2 + 본문 0.6 (구역마다 한 번)
// - A: 같은 문장 coTerms(최대 32)에 목표 낱말이 있으면 온전히, 아니면 절반. has3Entities +0.10
// - U = max(U_날짜, 0.8 × U_최신), N: 고리 해밍 4~8이면 0.4
// - S = clamp(0.30G + 0.30A + 0.25U + 0.15N + b_출처 + p_조합 − 감점, 0, 1)
// - 위험 바닥선: kind risk && G_base ≥ 0.40 && U ≥ 0.70 이면 학습 음수 몫을 쓰지 않는다.
// - 학습은 사건 로그를 처음부터 결정적으로 재생한다(내용 해시 goalVersion, rate_capped 영구 표시, 출발값 기준 지수 감쇠).
// 순수 함수. DOM · Node 의존 없음.

import { nounsOf, normText, stripJosa, hamming, ACTION_TERMS } from './extract.mjs';
import { titleHash } from './dedupe.mjs';
import { dayKeyOf, dayDiff } from './budget.mjs';
import { sha256Hex } from '../vendor/synk-pii-rules.mjs';

export const SCORE = Object.freeze({
  ZONE: Object.freeze({ title: 2.0, lede: 1.2, body: 0.6 }),
  G_SCALE: 2.5, G_MIN: 0.20, RISK_G_BASE: 0.40, RISK_U: 0.70,
  W: Object.freeze({ G: 0.30, A: 0.30, U: 0.25, N: 0.15 }),
  BASE: Object.freeze({ declared: 1.0, noun: 0.7, synonym: 0.5, learned: 0.0 }),
  RANGE: Object.freeze({ declared: [0.5, 2.0], noun: [0.3, 2.0], synonym: [0.3, 2.0], learned: [0.0, 1.5] }),
  LEARN: Object.freeze({ useful: 0.04, discard: 0.08, rescue: 0.12, newTerm: 0.20, newTermMax: 2, termsPerEvent: 3 }),
  SOURCE: Object.freeze({ useful: 0.02, discard: 0.03, cap: 0.10, windowDays: 14, distinctDays: 2 }),
  COMBO: Object.freeze({ penalty: -0.10, days: 3, windowDays: 30 }),
  DAY_CAP: 0.80, HALF_LIFE_DAYS: 30, LEARNED_MIN: 0.10, LEARNED_PER_GOAL: 40,
  EVENTS_MAX: 500, EVENT_MAX_AGE_DAYS: 180, EXCEPTIONS_MAX: 50, PAIRS_MAX: 200, PAIR_DAYS: 14, MASS_RELEASE_DAYS: 7,
});

const DAY = 86400000;
const GOAL_STOP = new Set(['높이기', '높이', '대응', '관리', '줄이기', '늘리기', '만들기', '준비', '개선', '하기', '위한', '개인', '변화', '전략', '방법', '찾기', '정리']);
/** 닫힌 동의어 사전(1단계 일부, 300개 상한 안) */
export const SYNONYMS = Object.freeze({
  구독: ['멤버십', '정기결제', 'subscription'], 전환: ['컨버전', 'conversion', '유료화'], 유료: ['결제', 'paid'],
  정책: ['규제', '법안', '가이드라인', '정책안'], 규제: ['정책', '법안'], 영상: ['동영상', '비디오', 'video', '숏폼', '쇼츠'], 숏폼: ['쇼츠', '릴스', 'shorts'],
  ai: ['인공지능', '생성형', 'llm', 'genai'], 투자: ['주식', '증시', '포트폴리오', '자산'], 리스크: ['위험', 'risk', '손실'],
  솔리오: ['solio'], 앱: ['애플리케이션', 'app'], 마케팅: ['광고', '홍보'], 가격: ['요금', '구독료', 'pricing'], 저작권: ['라이선스', '권리'],
});

const round = (x) => Math.round(x * 1e9) / 1e9;
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

// ── 목표 모형 ──
function goalWords(text) { return nounsOf(text).filter((w) => !GOAL_STOP.has(w)); }

/** 목표 하나의 기본 낱말 가중(선언 1.0 · 명사 0.7 · 동의어 0.5) */
export function baseGoalTerms(goal) {
  const m = new Map();
  const put = (t, origin) => { if (t && !m.has(t)) m.set(t, origin); };
  for (const k of goal.keywords || []) for (const w of nounsOf(k)) put(w, 'declared');
  for (const w of goalWords(goal.text || '')) put(w, 'noun');
  for (const [t, origin] of [...m.entries()]) for (const s of SYNONYMS[t] || []) put(normText(s), origin === 'synonym' ? 'synonym' : 'synonym');
  return m;
}

// ── 사건 로그 재생 ──
const activeEvent = (e, now) => e && e.applied === true && e.reverted !== true && now - e.ts <= SCORE.EVENT_MAX_AGE_DAYS * DAY;
const decay = (e, now) => 0.5 ** (Math.max(0, (now - e.ts) / DAY) / SCORE.HALF_LIFE_DAYS);
const sortEvents = (list) => [...list].sort((a, b) => a.ts - b.ts || (a.eventId < b.eventId ? -1 : a.eventId > b.eventId ? 1 : 0));

/** 대량 버림 가드: 목표에 배정된 메인 카드를 전부 버린 날이 2일 연속이면 그 목표의 음수 학습을 멈춘다. */
export function massDiscardState(profile = {}, goals = [], now = Date.now()) {
  const events = sortEvents(profile.feedback || []);
  const out = {};
  for (const g of goals) {
    const days = new Map();
    for (const r of profile.mainLog || []) if (r.goalId === g.goalId && r.count > 0) days.set(r.dayKey, { mains: r.count, discards: 0 });
    for (const e of events) if (e.kind === 'discard' && e.goalId === g.goalId && e.reverted !== true && days.has(e.dayKey)) days.get(e.dayKey).discards += 1;
    const full = [...days.entries()].filter(([, v]) => v.discards >= v.mains).map(([d]) => d).sort();
    let trigger = null;
    for (let i = 1; i < full.length; i += 1) if (dayDiff(full[i], full[i - 1]) === 1) trigger = full[i];
    if (!trigger) { out[g.goalId] = { frozen: false }; continue; }
    // r1 GB25 · B11: 되돌린 버림은 정지 시각을 정하지 않는다
    const triggerTs = Math.max(...events.filter((e) => e.kind === 'discard' && e.goalId === g.goalId && e.dayKey === trigger && e.reverted !== true).map((e) => e.ts));
    const editedAfter = Date.parse(g.updatedAt || 0) > triggerTs;
    const usefulAfter = events.some((e) => e.kind === 'useful' && e.goalId === g.goalId && e.ts > triggerTs && e.reverted !== true);
    const expired = now - triggerTs > SCORE.MASS_RELEASE_DAYS * DAY;
    out[g.goalId] = { frozen: !(editedAfter || usefulAfter || expired), triggerTs, triggerDay: trigger };
  }
  return out;
}

/**
 * 프로필 재생 → { goals: { [goalId]: { terms: Map<term,{weight, base, origin}> } }, sourceBias, combo, frozen }
 * 기본 선언 가중 + 활성 사건(applied && !reverted, 현재 goalVersion)만 순서대로 더한다.
 */
export function replayProfile(profile = {}, goals = [], now = Date.now()) {
  const events = sortEvents((profile.feedback || []).filter((e) => activeEvent(e, now)));
  const frozen = massDiscardState(profile, goals, now);
  const result = { goals: {}, sourceBias: {}, combo: {}, frozen };
  for (const g of goals) {
    const base = baseGoalTerms(g);
    const delta = new Map(), learned = new Map();
    for (const e of events) {
      if (e.goalId !== g.goalId || e.goalVersion !== g.goalVersion) continue;
      const f = decay(e, now);
      const terms = (e.terms || []).slice(0, SCORE.LEARN.termsPerEvent);
      if (e.kind === 'useful') for (const t of terms) delta.set(t, (delta.get(t) || 0) + SCORE.LEARN.useful * f);
      else if (e.kind === 'discard') {
        if (frozen[g.goalId]?.frozen && e.ts >= frozen[g.goalId].triggerTs) continue;
        for (const t of terms) delta.set(t, (delta.get(t) || 0) - SCORE.LEARN.discard * f);
      } else if (e.kind === 'rescue') {
        for (const t of terms) delta.set(t, (delta.get(t) || 0) + SCORE.LEARN.rescue * f);
        for (const t of (e.newTerms || []).slice(0, SCORE.LEARN.newTermMax)) learned.set(t, (learned.get(t) || 0) + SCORE.LEARN.newTerm * f);
      }
    }
    const terms = new Map();
    for (const [t, origin] of base) {
      const [lo, hi] = SCORE.RANGE[origin];
      terms.set(t, { base: SCORE.BASE[origin], origin, weight: round(clamp(SCORE.BASE[origin] + (delta.get(t) || 0), lo, hi)) });
    }
    for (const [t, d] of delta) if (!terms.has(t)) learned.set(t, (learned.get(t) || 0) + d);
    const learnedList = [...learned.entries()].map(([t, v]) => [t, round(clamp(v, ...SCORE.RANGE.learned))]).filter(([, v]) => v >= SCORE.LEARNED_MIN)
      .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, SCORE.LEARNED_PER_GOAL);
    for (const [t, v] of learnedList) if (!terms.has(t)) terms.set(t, { base: 0, origin: 'learned', weight: v });
    result.goals[g.goalId] = { terms, excludeTerms: (g.excludeTerms || []).flatMap((x) => nounsOf(x)) };
  }
  // 출처 편향: 같은 방향 신호가 14일 안 서로 다른 날 2번 이상일 때만
  const bySource = new Map();
  for (const e of events) {
    if (!e.sourceKey || (e.kind !== 'useful' && e.kind !== 'discard')) continue;
    if (now - e.ts > SCORE.SOURCE.windowDays * DAY) continue;
    const k = `${e.sourceKey}\u0001${e.kind}`;
    if (!bySource.has(k)) bySource.set(k, []);
    bySource.get(k).push(e);
  }
  // r1 GB25 · B11: 유용함 · 버림 몫을 모두 더한 뒤 한 번만 ±0.10으로 자른다(방향마다 자르면 차례에 따라 값이 달라진다)
  const rawBias = new Map();
  for (const [k, list] of bySource) {
    const [sourceKey, kind] = k.split('\u0001');
    if (new Set(list.map((e) => e.dayKey)).size < SCORE.SOURCE.distinctDays) continue;
    const amt = list.reduce((n, e) => n + (kind === 'useful' ? SCORE.SOURCE.useful : -SCORE.SOURCE.discard) * decay(e, now), 0);
    rawBias.set(sourceKey, (rawBias.get(sourceKey) || 0) + amt);
  }
  for (const [sourceKey, amt] of rawBias) result.sourceBias[sourceKey] = round(clamp(amt, -SCORE.SOURCE.cap, SCORE.SOURCE.cap));
  // 조합 감점: 같은 출처와 종류를 서로 다른 날 3번 버리면 −0.10
  const combo = new Map();
  for (const e of events) {
    if (e.kind !== 'discard' || !e.sourceKey || now - e.ts > SCORE.COMBO.windowDays * DAY) continue;
    const k = `${e.sourceKey}|${e.cardKind || 'none'}`;
    if (!combo.has(k)) combo.set(k, new Set());
    combo.get(k).add(e.dayKey);
  }
  for (const [k, days] of combo) if (days.size >= SCORE.COMBO.days) result.combo[k] = SCORE.COMBO.penalty;
  return result;
}

// ── 채점 ──
function termIndex(scoreTerms) {
  const m = new Map();
  for (const t of scoreTerms?.terms || []) m.set(t.term, t.zones);
  return m;
}
function zonesFor(idx, w) {
  if (idx.has(w)) return idx.get(w);
  if (w.length >= 4) {
    const a = idx.get(w.slice(0, 2)), b = idx.get(w.slice(-2));
    if (a && b) return a.filter((z) => b.includes(z));
  }
  return null;
}
const hitOf = (zones) => (zones || []).reduce((n, z) => n + (SCORE.ZONE[z] || 0), 0);
const coHas = (coTerms, w) => coTerms.some((c) => c === w || (w.length >= 2 && c.includes(w)));

function goalMatch(idx, goalModel, { useBase }) {
  let sum = 0;
  const parts = [];
  for (const [t, info] of goalModel.terms) {
    const z = zonesFor(idx, t);
    if (!z || !z.length) continue;
    const w = useBase ? (info.origin === 'learned' ? 0 : info.base) : info.weight;
    if (w <= 0) continue;
    const h = hitOf(z);
    sum += w * h;
    parts.push({ term: t, v: w * h });
  }
  let G = 1 - Math.exp(-sum / SCORE.G_SCALE);
  let excluded = false, factor = 1;
  for (const x of goalModel.excludeTerms) {
    const z = zonesFor(idx, x);
    if (!z || !z.length) continue;
    excluded = true;
    factor = Math.min(factor, z.includes('title') ? 0.2 : 0.7);
  }
  G *= factor;
  parts.sort((a, b) => b.v - a.v || (a.term < b.term ? -1 : 1));
  return { G: round(G), excluded, goalTerms: parts.map((p) => p.term) };
}

/** 저장된 날짜 신호를 오늘(서비스 날짜) 기준으로 다시 센다. 어제 계산한 남은 일수를 그대로 쓰지 않는다. */
function liveDateHit(dh, now) {
  if (!dh || !/^\d{4}-\d{2}-\d{2}$/.test(dh.iso || '')) return dh || null;
  const daysDiff = dayDiff(dh.iso, dayKeyOf(now));
  return { ...dh, daysDiff, kind: daysDiff < 0 && dh.kind === 'effective' ? 'past_effective' : daysDiff >= 0 && dh.kind === 'past_effective' ? 'effective' : dh.kind };
}
function uOf(scoreTerms, publishedAt, now) {
  const dh = liveDateHit(scoreTerms?.signals?.dateHit, now);
  let uDate = 0;
  if (dh) {
    if (dh.daysDiff >= 0) uDate = dh.daysDiff <= 3 ? 1.0 : dh.daysDiff <= 7 ? 0.7 : dh.daysDiff <= 30 ? 0.4 : 0.1;
    else if (dh.kind === 'past_effective' && dh.daysDiff >= -14) uDate = 0.6;
  }
  let uNew = 0.4;
  const t = publishedAt ? Date.parse(publishedAt) : NaN;
  if (Number.isFinite(t)) {
    const age = (now - t) / 3600000;
    uNew = age <= 24 ? 1.0 : age <= 72 ? 0.7 : age <= 168 ? 0.4 : age <= 720 ? 0.15 : 0.05;
  }
  return round(Math.max(uDate, 0.8 * uNew));
}

/** 항목 하나를 채점한다. targetGoalId가 있으면 그 목표로 귀속한다. */
export function scoreSingle(item, { goals = [], profile = {}, seen = [], now = Date.now(), penalties = {}, model = null, targetGoalId = null } = {}) {
  if (!goals.length) return { error: 'NO_GOALS' };
  const m = model || replayProfile(profile, goals, now);
  const st = item.scoreTerms || { terms: [], signals: null };
  const idx = termIndex(st);
  const perGoal = {};
  const U = uOf(st, item.publishedAt, now);
  // 행동 영향도(목표 낱말에 따라 문장 몫이 달라 목표마다 따로 센다)
  const actionOf = (gm) => {
    const goalTermsAll = [...gm.terms.keys()];
    const hits = { opportunity: 0, risk: 0, evidence: 0 };
    for (const s of st.signals?.sentenceActionTerms || []) hits[s.kind] += goalTermsAll.some((w) => coHas(s.coTerms || [], w)) ? 1 : 0.5;
    let kind = 'none', A = 0;
    for (const k of ['opportunity', 'risk', 'evidence']) { const a = 1 - Math.exp(-hits[k] / 2.0); if (a > A) { A = a; kind = k; } }
    if (A < 0.15) kind = 'none';
    if (st.signals?.has3Entities) A = Math.min(1, A + 0.10);
    return { kind, A: round(A) };
  };
  // r1 B8: 목표마다 위험 바닥선을 먼저 적용한 최종 G로 고른다(학습 음수 몫으로 깎인 위험 목표가 다른 목표에 밀리지 않게)
  let best = null;
  for (const g of goals) {
    const gm = m.goals[g.goalId];
    const r = goalMatch(idx, gm, { useBase: false });
    const rb = goalMatch(idx, gm, { useBase: true });
    perGoal[g.goalId] = r.G;
    const { kind, A } = actionOf(gm);
    const riskFloor = kind === 'risk' && rb.G >= SCORE.RISK_G_BASE && U >= SCORE.RISK_U;
    const cand = { goalId: g.goalId, ...r, G_base: rb.G, gm, kind, A, riskFloor, Gf: riskFloor ? Math.max(r.G, rb.G) : r.G };
    if (targetGoalId) { if (g.goalId === targetGoalId) best = cand; } else if (!best || cand.Gf > best.Gf) best = cand;
  }
  if (!best) return { error: 'VALUE' };
  const { kind, A, riskFloor } = best;
  const h = titleHash(item.title || '', item);
  const ring = (seen || []).filter((s) => s?.hash);
  const N = h && ring.some((s) => { const d = hamming(h, s.hash); return d >= 4 && d <= 8; }) ? 0.4 : 1.0;
  let b = item.sourceKey ? (m.sourceBias[item.sourceKey] || 0) : 0;
  let p = item.sourceKey ? (m.combo[`${item.sourceKey}|${kind}`] || 0) : 0;
  const G = best.Gf;
  if (riskFloor) { b = Math.max(0, b); p = 0; }
  const pen = penalties[item.itemId]?.soft || 0;
  const S = round(clamp(SCORE.W.G * G + SCORE.W.A * A + SCORE.W.U * U + SCORE.W.N * N + b + p - pen, 0, 1));
  const pre = G < SCORE.G_MIN ? (best.excluded ? 'excluded_term' : 'off_goal') : 'candidate';
  const actionTerms = (st.terms || []).map((t) => t.term).filter((t) => ACTION_TERMS.has(t)).slice(0, 2);
  return {
    itemId: item.itemId, item, goalId: best.goalId, kind, pre, riskFloor, perGoal,
    score: { S, G: round(G), G_base: best.G_base, A, U, N },
    parts: { b, p, pen },
    explain: { goalTerms: best.goalTerms.slice(0, 3), actionTerms, topTerms: (st.terms || []).slice(0, 5).map((t) => t.term), dateHit: liveDateHit(st.signals?.dateHit, now) },
  };
}

/** 채점. 목표 0개면 NO_GOALS를 돌려주고 거르기를 시작하지 않는다. */
export function score(keep, { goals = [], profile = {}, seen = [], now = Date.now(), penalties = {} } = {}) {
  if (!goals.length) return { error: 'NO_GOALS', scored: [] };
  const model = replayProfile(profile, goals, now);
  const scored = [...keep].sort((a, b) => (a.itemId < b.itemId ? -1 : 1)).map((it) => scoreSingle(it, { goals, profile, seen, now, penalties, model }));
  return { scored, model };
}

// ── 피드백 학습 ──
function eventIdOf(ev) { return `ev_${sha256Hex(JSON.stringify([ev.ts, ev.kind, ev.itemId, ev.goalId, ev.seq || 0])).slice(0, 12)}`; }
function magnitude(ev) {
  const n = Math.min(SCORE.LEARN.termsPerEvent, (ev.terms || []).length);
  if (ev.kind === 'useful') return SCORE.LEARN.useful * n;
  if (ev.kind === 'discard') return SCORE.LEARN.discard * n;
  if (ev.kind === 'rescue') return SCORE.LEARN.rescue * n + SCORE.LEARN.newTerm * Math.min(SCORE.LEARN.newTermMax, (ev.newTerms || []).length);
  return 0;
}
/** 오늘 그 목표에 이미 쓴 낱말 가중 변화량 합 */
export function dayUsage(profile, goalId, dayKey) {
  return round((profile.feedback || []).filter((e) => e.goalId === goalId && e.dayKey === dayKey && e.applied && !e.reverted).reduce((n, e) => n + magnitude(e), 0));
}
const cleanTerms = (list, max) => [...new Set((list || []).map((t) => String(t)).filter((t) => t && !/^\d+(?:[.,]\d+)*%?$/.test(t) && !/^\[.*\]$/.test(t) && !['이메일', '주민번호', '사업자번호', '계좌', '연락처', '주소', '회사', '고객사', '대표', '사람', '가림'].includes(t)))].slice(0, max);

/**
 * applyFeedback(profile, event, { now, goals })
 * event: { kind: 'useful'|'discard'|'rescue', itemId, goalId, sourceKey, terms, newTerms?, cardKind, prevDecision, ruleIds, pairKey? }
 * 같은 항목 · 같은 날 · 같은 신호를 다시 누르면 reverted: true로 되돌린다(멱등).
 */
export function applyFeedback(profile = {}, event, { now = Date.now(), goals = [] } = {}) {
  const dayKey = dayKeyOf(now);
  const feedback = [...(profile.feedback || [])];
  const same = feedback.findIndex((e) => e.itemId === event.itemId && e.kind === event.kind && e.dayKey === dayKey && e.reverted !== true);
  if (same >= 0) {
    feedback[same] = { ...feedback[same], reverted: true };
    // r1 GB24: 다시 눌러 취소하면 그 사건이 만든 예외 · 분리 쌍 · 쌍 횟수 · 가산도 함께 거둔다
    return { profile: { ...profile, ...rescueState(profile, feedback, now), feedback }, applied: false, reverted: true, event: feedback[same] };
  }
  const goal = goals.find((g) => g.goalId === event.goalId);
  const ev = {
    eventId: '', ts: now, dayKey, kind: event.kind, applied: true, reverted: false,
    itemId: event.itemId, goalId: event.goalId || null, goalVersion: goal ? goal.goalVersion : (event.goalVersion || null), sourceKey: event.sourceKey ?? null,
    terms: cleanTerms(event.terms, SCORE.LEARN.termsPerEvent), cardKind: event.cardKind || 'none', prevDecision: event.prevDecision || null, ruleIds: [...(event.ruleIds || [])],
  };
  if (event.kind === 'rescue' && !ev.terms.length) ev.newTerms = cleanTerms(event.newTerms, SCORE.LEARN.newTermMax);
  if (event.pairKey) ev.pairKey = event.pairKey;
  // 민감 항목 · 민감 목표에서 나온 사건은 만들 때 표시해, 목표나 하루치 기록이 사라진 뒤에도 기기에 쓰지 않는다
  if (event.diskSafe === false || goal?.sensitive === true || /^sensitive_/.test(goal?.sensitivity || '')) ev.diskSafe = false;
  ev.seq = feedback.length;
  ev.eventId = eventIdOf(ev);
  delete ev.seq;
  const used = ev.goalId ? dayUsage({ feedback }, ev.goalId, dayKey) : 0;
  if (ev.goalId && round(used + magnitude(ev)) > SCORE.DAY_CAP + 1e-9) {
    ev.applied = false;
    ev.skipReason = 'rate_capped';
  }
  if (Array.isArray(event.pairSources) && event.pairSources.length) ev.pairSources = [...event.pairSources].map(String);
  feedback.push(ev);
  // 광고 · 낚시 살리기 → (출처, ruleId) 예외, 같은 소식 살리기 → 14일 분리 쌍 (일반 피드백과 분리된 전용 배열)
  const next = { ...profile, ...rescueState(profile, feedback, now) };
  next.feedback = compactEvents(feedback, now);
  return { profile: next, applied: ev.applied, skipReason: ev.skipReason, event: ev };
}

/* r1 GB24 · B10: 살리기 전용 배열(ruleExceptions · rescuedPairs · pairCounts · pairBumps)을 기록의 유효 사건(applied && reverted !== true)에서 다시 맞춘다.
   - 유효 사건이 받치는 항목은 더하고, 되돌린 사건만 받치던 항목은 걷는다.
   - 기록에서 이미 정리된(180일 · 500건) 옛 항목은 받칠 사건이 없어도 그대로 둔다(전용 배열은 일반 피드백 정리와 따로 산다).
   - pairCounts는 출처 쌍마다 서로 다른 pairKey 수다(같은 쌍을 다시 살려도 두 번 세지 않는다). */
const unsafe = (e) => (e.diskSafe === false ? { diskSafe: false } : {});
const validRescue = (e, prev) => e && e.kind === 'rescue' && e.prevDecision === prev && e.applied === true;
function rescueState(profile, feedback, now) {
  const out = {};
  const exKey = (sourceKey, ruleId) => `${sourceKey ?? ''}\u0001${ruleId}`;
  const exValid = new Map(), exTouched = new Set();
  for (const e of sortEvents(feedback)) {
    if (!validRescue(e, 'promo_lowq')) continue;
    for (const r of e.ruleIds || []) {
      const k = exKey(e.sourceKey, r);
      exTouched.add(k);
      if (e.reverted !== true && (!exValid.has(k) || (exValid.get(k).diskSafe === false && e.diskSafe !== false))) exValid.set(k, { sourceKey: e.sourceKey, ruleId: r, ts: e.ts, ...unsafe(e) });
    }
  }
  if (exTouched.size || profile.ruleExceptions) {
    const ex = (profile.ruleExceptions || []).filter((x) => !x || !exTouched.has(exKey(x.sourceKey, x.ruleId)) || exValid.has(exKey(x.sourceKey, x.ruleId))).map((x) => (x && exValid.get(exKey(x.sourceKey, x.ruleId))) || x);
    for (const [k, x] of exValid) if (!ex.some((y) => y && exKey(y.sourceKey, y.ruleId) === k)) ex.push(x);
    out.ruleExceptions = ex.slice(-SCORE.EXCEPTIONS_MAX);
  }
  const pairValid = new Map(), pairTouched = new Set(), skPairs = new Map();
  for (const e of sortEvents(feedback)) {
    if (!validRescue(e, 'duplicate') || !e.pairKey) continue;
    pairTouched.add(e.pairKey);
    const sk = e.pairSources?.length ? [...e.pairSources].sort().join('|') : null;
    if (sk && !skPairs.has(sk)) skPairs.set(sk, new Set());
    if (e.reverted === true) continue;
    // 같은 쌍을 다시 살렸으면 가장 최근 살리기부터 14일이다(시각 순으로 돌아 마지막 것이 남는다)
    pairValid.set(e.pairKey, { pairKey: e.pairKey, ts: e.ts, until: e.ts + SCORE.PAIR_DAYS * DAY, sources: e.pairSources || null, ...unsafe(e.diskSafe === false ? e : pairValid.get(e.pairKey) || e) });
    if (sk) skPairs.get(sk).add(e.pairKey);
  }
  if (pairTouched.size || profile.rescuedPairs) {
    const pairs = (profile.rescuedPairs || []).map((p) => (p && pairValid.get(p.pairKey)) || p).filter((p) => p && p.until > now && (!pairTouched.has(p.pairKey) || pairValid.has(p.pairKey)));
    for (const [k, p] of pairValid) if (p.until > now && !pairs.some((x) => x.pairKey === k)) pairs.push(p);
    out.rescuedPairs = pairs.slice(-SCORE.PAIRS_MAX);
  }
  if (skPairs.size) {
    const counts = { ...(profile.pairCounts || {}) }, bumps = { ...(profile.pairBumps || {}) };
    for (const [sk, set] of skPairs) {
      if (set.size) counts[sk] = set.size; else delete counts[sk];
      if (set.size >= 3) bumps[sk] = 0.10; else delete bumps[sk];
    }
    out.pairCounts = counts;
    out.pairBumps = bumps;
  }
  return out;
}

/** 같은 날 안에서 해당 사건을 되돌린다(reverted: true). 살리기 전용 배열도 함께 되돌린다. */
export function revertFeedback(profile = {}, { itemId, kind, dayKey, now = Date.now() }) {
  let hit = null;
  const feedback = (profile.feedback || []).map((e) => {
    if (!hit && e.itemId === itemId && e.kind === kind && e.dayKey === dayKey && e.reverted !== true) { hit = { ...e, reverted: true }; return hit; }
    return e;
  });
  if (!hit) return { profile: { ...profile, feedback }, reverted: false, event: null };
  return { profile: { ...profile, ...rescueState(profile, feedback, now), feedback }, reverted: true, event: hit };
}

/** 180일 넘은 사건과 500건 초과분 정리(예외 · 분리 쌍은 전용 배열이라 영향 없음) */
export function compactEvents(list, now) {
  const fresh = list.filter((e) => now - e.ts <= SCORE.EVENT_MAX_AGE_DAYS * DAY);
  return fresh.slice(-SCORE.EVENTS_MAX);
}

/** 학습에 쓸 수 있는 대표 낱말(개인정보 치환 표기와 숫자만인 낱말 제외) */
export function representativeTerms(scoreTerms, n = 2) {
  return cleanTerms((scoreTerms?.terms || []).filter((t) => t.term.length >= 2 && !ACTION_TERMS.has(t.term)).map((t) => t.term), n);
}

export { stripJosa };
