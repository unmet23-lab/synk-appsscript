// SYNK Filter Hard Cap 3과 안심 버림함 (WaveC v0.6 2.4절)
// select(scored, drops, { today, now, prevDecisions, unreadable, blocked, pending, allItemIds, goalsChanged })
//   → { main, drawer, decisions, notices, stats }
// rescue(state, itemId, { replaceCardId, targetGoalId, goals, profile, now }) → { state, profile, needChoice, needGoalChoice, candidates, event }
// - 메인은 어떤 입력에서도 3장 이하(MAIN_CAP 고정, 옵션 무시), 출처당 2장(sourceKey null 제외)
// - pinnedByUser 유지, user_discard 비부활, 피드백 받은 카드 유지, 피드백 없는 기존 카드는 새 후보가 0.10 넘게 높을 때만 교체
// - 집합 분할 불변식: 모든 itemId가 {main, 5묶음, unreadable, blocked, pending} 가운데 정확히 한 곳
// 순수 함수. DOM · Node 의존 없음.

import { titleSim } from './dedupe.mjs';
import { scoreSingle, applyFeedback, revertFeedback, representativeTerms } from './relevance-scorer.mjs';
import { dayKeyOf } from './budget.mjs';

export const CAP = Object.freeze({ MAIN_CAP: 3, THETA_MAIN: 0.45, MMR_LAMBDA: 0.70, PER_SOURCE_MAX: 2, SWAP_MARGIN: 0.10 });
export const DRAWER_GROUPS = Object.freeze(['over_cap', 'off_goal', 'duplicate', 'promo_lowq', 'user_discard', 'unreadable', 'blocked', 'pending']);
const GROUP_OF_REASON = Object.freeze({
  kept: 'main', rescued: 'main',
  over_cap_score: 'over_cap', over_cap_source: 'over_cap', over_cap_diversity: 'over_cap', swapped_out: 'over_cap', swapped_by_rescue: 'over_cap', recovered: 'over_cap',
  off_goal: 'off_goal', excluded_term: 'off_goal', low_score: 'off_goal',
  dup_url: 'duplicate', dup_title: 'duplicate', seen_before: 'duplicate',
  promo_wire: 'promo_lowq', promo_disclosure: 'promo_lowq', promo_affiliate: 'promo_lowq', lowq_clickbait: 'promo_lowq', lowq_thin: 'promo_lowq',
  user_discard: 'user_discard',
  fetch_failed: 'unreadable', fetch_timeout: 'unreadable', rate_limited: 'unreadable', empty_text: 'unreadable', too_large: 'unreadable',
  scheme_blocked: 'blocked', port_blocked: 'blocked', private_network: 'blocked', credentials_in_url: 'blocked', nonstandard_ip: 'blocked', url_pii_or_token: 'blocked', one_shot_action_url: 'blocked', redirect_blocked: 'blocked', phishing_listed: 'blocked',
  pending: 'pending',
});
export const groupOf = (reasonCode) => GROUP_OF_REASON[reasonCode] || null;

const cmpId = (a, b) => (a.itemId < b.itemId ? -1 : a.itemId > b.itemId ? 1 : 0);
const pubOf = (d) => { const t = d.publishedAt ? Date.parse(d.publishedAt) : NaN; return Number.isFinite(t) ? t : -Infinity; };
/** 동점: S, U, 발행 시각(새 것 먼저), itemId */
export function rankCmp(a, b) {
  return (b.score?.S ?? 0) - (a.score?.S ?? 0) || (b.score?.U ?? 0) - (a.score?.U ?? 0) || pubOf(b) - pubOf(a) || cmpId(a, b);
}

function itemFields(it) {
  return {
    itemKind: it.kind, sourceKey: it.sourceKey ?? null, title: it.title || it.titleHint || '', siteName: it.siteName || '', url: it.url || null, displayUrl: it.displayUrl || it.url || null,
    publishedAt: it.publishedAt || null, sensitivity: it.sensitivity || 'daily_taste', thirdParty: it.thirdParty === true, urlVerdict: it.urlVerdict || 'safe', fetchState: it.fetchState || 'ok',
    dayKey: it.dayKey, enteredAt: it.enteredAt ?? null,
  };
}
function decisionFromScored(s, prev) {
  const it = s.item;
  return {
    itemId: s.itemId, decision: null, reasonCode: null, ruleIds: [], clusterRef: null, score: s.score, goalId: s.goalId, kind: s.kind,
    userAction: prev?.userAction ?? null, pinnedByUser: !!prev?.pinnedByUser, wasMainToday: !!prev?.wasMainToday, explain: s.explain, perGoal: s.perGoal,
    scoreTerms: it.scoreTerms, cardPreview: it.cardPreview || { kind: s.kind, facts: [] }, n: null, ...itemFields(it),
  };
}
function decisionFromDrop(d, prev) {
  const it = d.item || {};
  return {
    itemId: d.itemId, decision: d.decision, reasonCode: d.reasonCode, ruleIds: d.ruleIds || [], clusterRef: d.clusterRef || null, score: null, goalId: null, kind: d.cardPreview?.kind || 'none',
    userAction: prev?.userAction ?? null, pinnedByUser: !!prev?.pinnedByUser, wasMainToday: !!prev?.wasMainToday, explain: null, perGoal: null,
    scoreTerms: d.scoreTerms, cardPreview: d.cardPreview, n: d.n ?? null, ...itemFields(it),
  };
}
/** prev: 같은 날 앞선 결정. 직접 치움 · 살리기 표시는 읽는 중이나 읽기 실패를 거쳐도 남긴다. */
function decisionFromOther(it, decision, reasonCode, prev = null) {
  return {
    itemId: it.itemId, decision, reasonCode, ruleIds: [], clusterRef: null, score: null, goalId: null, kind: 'none', userAction: prev?.userAction ?? null, pinnedByUser: !!prev?.pinnedByUser, wasMainToday: !!prev?.wasMainToday,
    explain: null, perGoal: null, scoreTerms: null, cardPreview: null, n: null, ...itemFields(it),
  };
}

function similarity(a, b, grams) {
  let s = titleSim(a, b, grams);
  if (a.goalId && a.goalId === b.goalId && a.kind === b.kind) s += 0.3;
  return s;
}
const sourceCount = (list, key) => (key == null ? 0 : list.filter((d) => d.sourceKey === key).length);

const mainOrder = (a, b) => (b.pinnedByUser - a.pinnedByUser) || rankCmp(a, b);
/** 메인 후보(정렬됨)를 3장 · 출처당 2장 안으로 자른다 → { keep, over: [{ d, reasonCode }] } */
function capMains(sorted) {
  const keep = [], over = [];
  for (const d of sorted) {
    if (keep.length >= CAP.MAIN_CAP) over.push({ d, reasonCode: 'over_cap_score' });
    else if (d.sourceKey != null && sourceCount(keep, d.sourceKey) >= CAP.PER_SOURCE_MAX) over.push({ d, reasonCode: 'over_cap_source' });
    else keep.push(d);
  }
  return { keep, over };
}

/** 저장값의 메인이 3장 또는 출처당 2장을 넘으면 위에서부터 상한 안만 남기고 나머지를 over_cap으로 내린다. */
export function normalizeStoredMains(decisions) {
  const list = Object.values(decisions || {});
  const { over } = capMains(list.filter((d) => d.decision === 'main').sort(mainOrder));
  const out = { ...decisions };
  for (const { d, reasonCode } of over) out[d.itemId] = { ...d, decision: 'over_cap', reasonCode, pinnedByUser: false };
  return out;
}

/** 집합 분할 불변식 검사 → { ok, missing, duplicated, mainCount, sourceOver } */
export function checkPartition(result, allItemIds) {
  const seen = new Map();
  const add = (id, g) => seen.set(id, [...(seen.get(id) || []), g]);
  for (const d of result.main) add(d.itemId, 'main');
  for (const g of DRAWER_GROUPS) for (const d of result.drawer[g] || []) add(d.itemId, g);
  const missing = allItemIds.filter((id) => !seen.has(id));
  const duplicated = [...seen.entries()].filter(([, gs]) => gs.length > 1).map(([id]) => id);
  const counts = {};
  for (const d of result.main) if (d.sourceKey != null) counts[d.sourceKey] = (counts[d.sourceKey] || 0) + 1;
  const sourceOver = Object.values(counts).some((n) => n > CAP.PER_SOURCE_MAX);
  const extra = [...seen.keys()].filter((id) => !allItemIds.includes(id));
  return { ok: !missing.length && !duplicated.length && !extra.length && result.main.length <= CAP.MAIN_CAP && !sourceOver, missing, duplicated, extra, mainCount: result.main.length, sourceOver };
}

/**
 * select(scored, drops, ctx)
 * ctx.prevDecisions: { [itemId]: 앞선 거르기의 Decision(오늘) }
 * ctx.unreadable / blocked / pending: 항목 배열(읽기 실패, 막음, 읽는 중)
 * ctx.allItemIds: 이번 묶음의 모든 itemId (불변식 검사용, 없으면 입력에서 모은다)
 * ctx.goalsChanged: 목표가 바뀌었으면 앞선 버림 항목도 다시 후보가 된다
 * options.cap 같은 값이 들어와도 쓰지 않는다.
 */
export function select(scored, drops, ctx = {}) {
  const { now = Date.now(), prevDecisions = {}, unreadable = [], blocked = [], pending = [], goalsChanged = false } = ctx;
  const today = ctx.today || dayKeyOf(now);
  const prevToday = (id) => { const p = prevDecisions[id]; return p && p.dayKey === today ? p : null; };
  const decisions = new Map();
  for (const s of scored) decisions.set(s.itemId, decisionFromScored(s, prevToday(s.itemId)));
  for (const d of drops) decisions.set(d.itemId, decisionFromDrop(d, prevToday(d.itemId)));
  for (const it of unreadable) decisions.set(it.itemId, decisionFromOther(it, 'unreadable', it.reasonCode || 'fetch_failed', prevToday(it.itemId)));
  for (const it of blocked) decisions.set(it.itemId, decisionFromOther(it, 'blocked', it.reasonCode || 'redirect_blocked', prevToday(it.itemId)));
  for (const it of pending) decisions.set(it.itemId, decisionFromOther(it, 'pending', 'pending', prevToday(it.itemId)));
  const notices = [];

  const all = [...decisions.values()].sort(cmpId);
  const fixedMain = [];
  // 1. 고정과 제외 선처리
  for (const d of all) {
    if (['unreadable', 'blocked', 'pending'].includes(d.decision)) continue;
    const p = prevToday(d.itemId);
    if (p?.userAction === 'user_discard') { Object.assign(d, { decision: 'user_discard', reasonCode: 'user_discard' }); continue; }
    if (p?.pinnedByUser) { Object.assign(d, { decision: 'main', reasonCode: 'rescued', pinnedByUser: true }); if (!d.score && p.score) Object.assign(d, { score: p.score, goalId: p.goalId, kind: p.kind, explain: p.explain }); fixedMain.push(d); continue; }
    if (p?.decision === 'main' && p?.userAction === 'useful' && d.score) { Object.assign(d, { decision: 'main', reasonCode: 'kept', wasMainToday: true }); fixedMain.push(d); }
  }
  fixedMain.sort((a, b) => (b.pinnedByUser - a.pinnedByUser) || rankCmp(a, b));
  // 저장값이 어긋나도(같은 출처 고정 3장 등) 3장 · 출처당 2장 상한을 지킨다
  const main = [];
  for (const d of fixedMain) {
    if (main.length >= CAP.MAIN_CAP) { Object.assign(d, { decision: 'over_cap', reasonCode: 'over_cap_score', pinnedByUser: false }); continue; }
    if (d.sourceKey != null && sourceCount(main, d.sourceKey) >= CAP.PER_SOURCE_MAX) { Object.assign(d, { decision: 'over_cap', reasonCode: 'over_cap_source', pinnedByUser: false }); continue; }
    main.push(d);
  }

  // 2. 후보: user_discard · off_goal 아님, S ≥ θ
  const open = all.filter((d) => d.decision == null);
  for (const d of open) {
    const pre = scored.find((s) => s.itemId === d.itemId)?.pre;
    if (pre === 'off_goal' || pre === 'excluded_term') Object.assign(d, { decision: 'off_goal', reasonCode: pre });
  }
  const incumbents = [], fresh = [];
  for (const d of open) {
    if (d.decision) continue;
    const p = prevToday(d.itemId);
    if (d.score.S < CAP.THETA_MAIN) { Object.assign(d, { decision: 'off_goal', reasonCode: 'low_score' }); continue; }
    if (p && p.decision === 'main' && !goalsChanged) incumbents.push(d);
    else if (p && p.decision && !['main', 'pending', 'unreadable'].includes(p.decision) && !goalsChanged) {
      // 읽는 중이었거나 읽기에 실패했다가 이번에 읽힌 글은 버림이 아니므로 새 후보로 본다(아래 else).
      // 앞선 거르기에서 버림함에 간 글은 자동으로 올리지 않는다(직접 치운 빈자리를 기존 버림함으로 메우지 않음)
      Object.assign(d, { decision: p.decision === 'off_goal' ? 'off_goal' : 'over_cap', reasonCode: p.decision === 'off_goal' ? (p.reasonCode || 'low_score') : (p.reasonCode && groupOf(p.reasonCode) === 'over_cap' ? p.reasonCode : 'over_cap_score') });
    } else fresh.push(d);
  }
  // 3. 기존 카드(피드백 없음)는 그대로 앉히고, 새 후보는 MMR 순서로 빈자리 또는 0.10 넘는 교체
  incumbents.sort(rankCmp);
  for (const d of incumbents) {
    if (main.length < CAP.MAIN_CAP && sourceCount(main, d.sourceKey) < CAP.PER_SOURCE_MAX) { Object.assign(d, { decision: 'main', reasonCode: 'kept', wasMainToday: true }); main.push(d); }
    else fresh.push(d);
  }
  const pool = [...fresh].sort(rankCmp);
  const grams = new Map();
  const sourceBlocked = new Set();
  const chosen = [];
  while (pool.length) {
    let bestIdx = -1, bestVal = -Infinity;
    for (let i = 0; i < pool.length; i += 1) {
      const d = pool[i];
      if (d.sourceKey != null && sourceCount(main, d.sourceKey) >= CAP.PER_SOURCE_MAX) {
        // 출처 상한: 교체로도 같은 출처 카드끼리만 바꿀 수 있다
        const weakSame = main.filter((m) => m.sourceKey === d.sourceKey && !m.pinnedByUser && m.userAction !== 'useful' && m.reasonCode === 'kept' && m.wasMainToday && !chosen.includes(m)).sort(rankCmp).pop();
        if (!(weakSame && d.score.S > weakSame.score.S + CAP.SWAP_MARGIN)) { sourceBlocked.add(d.itemId); continue; }
      }
      const maxSim = main.length ? Math.max(...main.map((m) => similarity(d, m, grams))) : 0;
      const v = CAP.MMR_LAMBDA * d.score.S - (1 - CAP.MMR_LAMBDA) * maxSim;
      if (v > bestVal + 1e-12) { bestVal = v; bestIdx = i; }
    }
    if (bestIdx < 0) break;
    const d = pool.splice(bestIdx, 1)[0];
    sourceBlocked.delete(d.itemId);
    if (main.length < CAP.MAIN_CAP && sourceCount(main, d.sourceKey) < CAP.PER_SOURCE_MAX) {
      Object.assign(d, { decision: 'main', reasonCode: 'kept', wasMainToday: true }); main.push(d); chosen.push(d); continue;
    }
    // 가득 찼으면 피드백 없는 기존 카드 가운데 가장 약한 것과 0.10 넘게 높을 때만 교체
    const swappable = main.filter((m) => !m.pinnedByUser && m.userAction !== 'useful' && !chosen.includes(m) && (d.sourceKey == null || sourceCount(main, d.sourceKey) < CAP.PER_SOURCE_MAX || m.sourceKey === d.sourceKey)).sort(rankCmp);
    const weakest = swappable[swappable.length - 1];
    if (weakest && d.score.S > weakest.score.S + CAP.SWAP_MARGIN) {
      main.splice(main.indexOf(weakest), 1);
      Object.assign(weakest, { decision: 'over_cap', reasonCode: 'swapped_out' });
      Object.assign(d, { decision: 'main', reasonCode: 'kept', wasMainToday: true }); main.push(d); chosen.push(d);
      notices.push({ code: 'SWAPPED' });
      continue;
    }
    const outranked = chosen.some((c) => c.score.S < d.score.S);
    Object.assign(d, { decision: 'over_cap', reasonCode: outranked ? 'over_cap_diversity' : 'over_cap_score' });
  }
  for (const d of pool) if (!d.decision) Object.assign(d, { decision: 'over_cap', reasonCode: sourceBlocked.has(d.itemId) ? 'over_cap_source' : 'over_cap_score' });
  for (const d of fresh) if (!d.decision) Object.assign(d, { decision: 'over_cap', reasonCode: sourceBlocked.has(d.itemId) ? 'over_cap_source' : 'over_cap_score' });
  // 출처 상한으로 밀린 글 이유 보정
  for (const d of all) if (d.decision === 'over_cap' && d.reasonCode === 'over_cap_score' && sourceBlocked.has(d.itemId)) d.reasonCode = 'over_cap_source';

  // 4. 끝 정리: 빠진 itemId 복구, 그리기용 3장 자르기
  main.sort((a, b) => (b.pinnedByUser - a.pinnedByUser) || rankCmp(a, b));
  for (const d of main.slice(CAP.MAIN_CAP)) Object.assign(d, { decision: 'over_cap', reasonCode: 'over_cap_score' });
  const finalMain = main.slice(0, CAP.MAIN_CAP);
  for (const d of all) if (!d.decision) {
    const fs = d.fetchState;
    if (fs === 'blocked') Object.assign(d, { decision: 'blocked', reasonCode: d.reasonCode || 'redirect_blocked' });
    else if (fs === 'unreadable') Object.assign(d, { decision: 'unreadable', reasonCode: 'fetch_failed' });
    else if (fs === 'pending') Object.assign(d, { decision: 'pending', reasonCode: 'pending' });
    else Object.assign(d, { decision: 'over_cap', reasonCode: 'recovered' });
    notices.push({ code: 'RECOVERED' });
  }
  // 입력 어디에도 없던 itemId는 숫자(N · D · drawerTotal)와 알림을 계산하기 전에 복구한다.
  const ids = ctx.allItemIds || all.map((d) => d.itemId);
  const have = new Set(all.map((d) => d.itemId));
  const missing = ids.filter((id) => !have.has(id));
  for (const id of missing) { all.push(decisionFromOther({ itemId: id }, 'over_cap', 'recovered')); have.add(id); }
  if (missing.length) notices.push({ code: 'RECOVERED' });
  const result = buildResult(all, finalMain, ctx, notices);
  result.check = checkPartition(result, ids);
  return result;
}

function buildResult(all, finalMain, ctx, notices) {
  const drawer = Object.fromEntries(DRAWER_GROUPS.map((g) => [g, []]));
  const mainIds = new Set(finalMain.map((d) => d.itemId));
  const decisions = {};
  for (const d of all) {
    decisions[d.itemId] = d;
    if (mainIds.has(d.itemId)) continue;
    if (d.decision === 'main') Object.assign(d, { decision: 'over_cap', reasonCode: 'over_cap_score' });
    const g = d.decision === 'over_cap' ? 'over_cap' : d.decision;
    (drawer[g] || drawer.over_cap).push(d);
  }
  for (const g of DRAWER_GROUPS) drawer[g].sort((a, b) => (a.score && b.score ? rankCmp(a, b) : cmpId(a, b)));
  const readCount = all.filter((d) => !['unreadable', 'blocked', 'pending'].includes(d.decision)).length;
  const K = finalMain.length, D = readCount - K;
  const drawerTotal = ['over_cap', 'off_goal', 'duplicate', 'promo_lowq', 'user_discard'].reduce((n, g) => n + drawer[g].length, 0);
  if (!all.length) notices.push({ code: 'EMPTY' });
  else if (K === 0) notices.push({ code: drawerTotal > 0 ? 'NONE_WITH_DRAWER' : 'NOTHING_READABLE' });
  else if (K < CAP.MAIN_CAP) notices.push({ code: 'FEW', K });
  const merged = drawer.duplicate.filter((d) => d.reasonCode === 'dup_title');
  if (merged.length) notices.push({ code: 'MERGED', n: merged.length + new Set(merged.map((d) => d.clusterRef)).size });
  return { main: finalMain, drawer, decisions, notices, stats: { N: readCount, K, D, drawerTotal, unreadable: drawer.unreadable.length, blocked: drawer.blocked.length, pending: drawer.pending.length } };
}

/** 민감 항목 · 제3자 글에서 나온 피드백은 기기에 쓰지 않는다(목표의 민감도는 applyFeedback이 본다) */
const diskSafe = (d) => d.diskSafe !== false && d.thirdParty !== true && !/^sensitive_/.test(d.sensitivity || '');

/** 메인 카드의 「유용함」 */
export function markUseful(state, itemId, { goals = [], profile = {}, now = Date.now() } = {}) {
  const d = state.decisions[itemId];
  if (!d || d.decision !== 'main') return { state, profile, error: 'VALUE' };
  const r = applyFeedback(profile, { kind: 'useful', itemId, goalId: d.goalId, sourceKey: d.sourceKey, terms: d.explain?.goalTerms || [], cardKind: d.kind, prevDecision: 'main', diskSafe: diskSafe(d) }, { now, goals });
  const nd = { ...d, userAction: r.reverted ? null : 'useful' };
  return { state: rebuildState(state, { ...state.decisions, [itemId]: nd }), profile: r.profile, event: r.event, applied: r.applied };
}

/** 메인 카드의 「다음엔 이런 글 버리기」. 빈자리는 기존 버림함에서 자동으로 채우지 않는다. */
export function discardCard(state, itemId, { goals = [], profile = {}, now = Date.now() } = {}) {
  const d = state.decisions[itemId];
  if (!d || d.decision !== 'main') return { state, profile, error: 'VALUE' };
  const r = applyFeedback(profile, { kind: 'discard', itemId, goalId: d.goalId, sourceKey: d.sourceKey, terms: d.explain?.goalTerms || [], cardKind: d.kind, prevDecision: 'main', diskSafe: diskSafe(d) }, { now, goals });
  const nd = { ...d, decision: 'user_discard', reasonCode: 'user_discard', userAction: 'user_discard', pinnedByUser: false };
  const decisions = { ...state.decisions, [itemId]: nd };
  return { state: rebuildState(state, decisions), profile: r.profile, event: r.event, applied: r.applied, notice: 'afterDiscard' };
}

/** decisions 표에서 main · drawer를 다시 만든다(점수 재계산 없음). */
export function rebuildState(state, decisions) {
  // 받은 decisions 객체는 건드리지 않도록 얕게 복사해 쓴다.
  const all = Object.values(decisions).map((d) => ({ ...d }));
  const { keep, over } = capMains(all.filter((d) => d.decision === 'main').sort(mainOrder));
  for (const { d, reasonCode } of over) Object.assign(d, { decision: 'over_cap', reasonCode, pinnedByUser: false });
  const r = buildResult(all, keep, {}, []);
  r.check = checkPartition(r, all.map((d) => d.itemId));
  return { ...state, ...r };
}

/**
 * 버림함 살리기.
 * - user_discard: 신규 rescue 사건 대신 당일 discard 사건을 reverted: true로 원복
 * - 1~4묶음: scoreSingle로 단건 채점, 복수 목표에서 모든 G_g === 0이고 targetGoalId가 없으면 needGoalChoice
 * - 같은 출처 2장이면 그 두 장만 교체 후보, 메인 3장이면 세 장 가운데 고르기(점수 낮은 카드를 미리 고름)
 */
export function rescue(state, itemId, { replaceCardId = null, targetGoalId = null, goals = [], profile = {}, seen = [], now = Date.now() } = {}) {
  const d = state.decisions[itemId];
  const group = d ? groupOf(d.reasonCode) : null;
  if (!d || !['over_cap', 'off_goal', 'duplicate', 'promo_lowq', 'user_discard'].includes(group)) return { state, profile, error: 'VALUE' };
  const wasDiscard = group === 'user_discard';
  let scoredOne = null;
  if (!wasDiscard || !d.score) {
    scoredOne = scoreSingle({ itemId, title: d.title, publishedAt: d.publishedAt, sourceKey: d.sourceKey, scoreTerms: d.scoreTerms || { terms: [] } }, { goals, profile, seen, now, targetGoalId });
    if (scoredOne.error) return { state, profile, error: scoredOne.error };
    if (!targetGoalId && goals.length > 1 && Object.values(scoredOne.perGoal).every((g) => g === 0)) {
      return { state, profile, needChoice: false, needGoalChoice: true, candidates: goals.map((g) => g.goalId), notice: 'rescueChoice.goal' };
    }
  }
  const mains = state.main.filter((m) => m.itemId !== itemId);
  const sameSource = d.sourceKey != null ? mains.filter((m) => m.sourceKey === d.sourceKey) : [];
  let replaced = null;
  if (sameSource.length >= 2) {
    if (!replaceCardId || !sameSource.some((m) => m.itemId === replaceCardId)) {
      return { state, profile, needChoice: true, reason: 'source', candidates: sameSource.map((m) => m.itemId), preselect: [...sameSource].sort(rankCmp).pop().itemId, notice: 'rescueChoice.source' };
    }
    replaced = replaceCardId;
  } else if (mains.length >= 3) {
    if (!replaceCardId || !mains.some((m) => m.itemId === replaceCardId)) {
      return { state, profile, needChoice: true, reason: 'full', candidates: mains.map((m) => m.itemId), preselect: [...mains].sort(rankCmp).pop().itemId, notice: 'rescueChoice.full' };
    }
    replaced = replaceCardId;
  }
  let nextProfile = profile, event = null;
  if (wasDiscard) {
    const r = revertFeedback(profile, { itemId, kind: 'discard', dayKey: dayKeyOf(now) });
    nextProfile = r.profile; event = r.event;
  } else {
    const terms = scoredOne.explain.goalTerms;
    const pairKey = group === 'duplicate' && d.clusterRef ? [itemId, d.clusterRef].sort().join('|') : null;
    const rep = d.clusterRef ? state.decisions[d.clusterRef] : null;
    const r = applyFeedback(profile, {
      kind: 'rescue', itemId, goalId: scoredOne.goalId, sourceKey: d.sourceKey, terms, newTerms: terms.length ? [] : representativeTerms(d.scoreTerms, 2),
      cardKind: scoredOne.kind, prevDecision: group, ruleIds: d.ruleIds || [], pairKey, pairSources: rep ? [d.sourceKey || '-', rep.sourceKey || '-'] : null, diskSafe: diskSafe(d) && (!rep || diskSafe(rep)),
    }, { now, goals });
    nextProfile = r.profile; event = r.event;
  }
  const decisions = { ...state.decisions };
  if (replaced) decisions[replaced] = { ...decisions[replaced], decision: 'over_cap', reasonCode: 'swapped_by_rescue', pinnedByUser: false };
  const base = scoredOne ? { score: scoredOne.score, goalId: scoredOne.goalId, kind: scoredOne.kind, explain: scoredOne.explain, perGoal: scoredOne.perGoal } : {};
  decisions[itemId] = { ...d, ...base, decision: 'main', reasonCode: 'rescued', pinnedByUser: true, userAction: null, wasMainToday: true };
  return { state: rebuildState(state, decisions), profile: nextProfile, needChoice: false, needGoalChoice: false, event, replaced };
}
