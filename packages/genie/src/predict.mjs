// 축 가중치(가산 보정), 봉인 예측, 예측 대조 집계, 3라운드 트레이드오프 명세.
// 정본: docs/지니/설계_v1.md §2-3.

import { AXES, AXIS_LABELS, REJECT_TAGS, TIE_THRESHOLD, findDilemma, findDilemmaOption, isKnownRejectTag } from './schema.mjs';
import {
  evidenceStatus, followupNoteOf, indexRounds, isPredictionMiss, orderedValidEvents, roundKey, tombstoneState,
} from './events.mjs';
import { clamp, josa, round } from './text.mjs';

/** 출처별 보정 폭. 정정(빗나감 뒤 확인 답) > 선언 > 관찰. */
export const SOURCE_STEP = Object.freeze({ declared: 0.75, observed: 0.5, corrected: 1.0 });
export const WEIGHT_MIN = -2;
export const WEIGHT_MAX = 2;

/**
 * 기각 태그가 가리키는 축 가산치. 고르지 않은 글에 「너무 길다」를 달았다면 압축을 더 중요하게 본다는 뜻이다.
 * 같은 분야에서 1·2라운드를 똑같이 골라도 아쉬움 태그에 따라 3라운드 예측이 달라진다.
 */
export const REJECT_TAG_AXIS_BONUS = Object.freeze({
  too_long: Object.freeze({ conciseness: 0.35 }),
  too_short: Object.freeze({ evidence: 0.35 }),
  too_vague: Object.freeze({ evidence: 0.35 }),
  cliche_intro: Object.freeze({ directness: 0.35 }),
  too_stiff: Object.freeze({ warmth: 0.35 }),
  too_cold: Object.freeze({ warmth: 0.35 }),
  too_flattering: Object.freeze({ directness: 0.25 }),
  over_hedging: Object.freeze({ directness: 0.25 }),
  too_many_options: Object.freeze({ directness: 0.25 }),
});

function zeroWeights() {
  return Object.fromEntries(AXES.map((a) => [a, 0]));
}

function axisValue(axes, axis) {
  const v = axes?.[axis];
  return typeof v === 'number' && Number.isFinite(v) ? v : 0;
}

/** 가산 보정 한 걸음: w = clamp(w + step * (chosen - rejected), -2, 2). 곱셈 보정은 쓰지 않는다. */
export function applyAdditiveUpdate(weights, chosenAxes, rejectedAxes, step) {
  const next = { ...weights };
  for (const a of AXES) {
    const delta = axisValue(chosenAxes, a) - axisValue(rejectedAxes, a);
    next[a] = round(clamp(next[a] + step * delta, WEIGHT_MIN, WEIGHT_MAX));
  }
  return next;
}

function meanAxes(list) {
  const out = {};
  if (list.length === 0) return out;
  for (const a of AXES) out[a] = list.reduce((s, x) => s + axisValue(x, a), 0) / list.length;
  return out;
}

/**
 * 축 가중치와 축별 근거를 계산한다.
 * - A/B 선택: observed(빗나감 뒤 확인 답이 있으면 corrected)
 * - 고르지 않은 글에 단 기각 태그: 태그가 가리키는 축에 조금 더한다
 * - 딜레마 답: declared(같은 딜레마는 마지막 답만)
 * - 철회된 라운드·딜레마는 빼고, 묘비 뒤의 새 근거는 승인 전까지 넣지 않는다.
 * 근거 항목에는 그 사건이 축을 어느 쪽으로 밀었는지(delta)를 함께 남긴다.
 */
export function computeAxisDetails(events) {
  const { events: list } = orderedValidEvents(events);
  const rounds = indexRounds(list);
  const tombs = tombstoneState(list);
  const latestDilemma = new Map();
  for (const e of list) if (e.type === 'dilemma.answered') latestDilemma.set(e.payload.dilemmaId, e.id);

  let weights = zeroWeights();
  const evidence = Object.fromEntries(AXES.map((a) => [a, []]));

  const note = (chosenAxes, rejectedAxes, e, source, kind) => {
    for (const a of AXES) {
      const delta = axisValue(chosenAxes, a) - axisValue(rejectedAxes, a);
      if (delta !== 0) evidence[a].push({ id: e.id, seq: e.seq, source, kind, delta: round(delta) });
    }
  };

  for (const e of list) {
    if (e.type === 'ab.chosen') {
      const r = rounds.get(e.payload.roundId);
      if (!r || r.choice !== e) continue;
      if (evidenceStatus(tombs, 'exemplars', roundKey(r.roundId), e.seq) !== 'active') continue;
      const chosen = e.payload.chosenId === 'A' ? r.presented.payload.optionA : r.presented.payload.optionB;
      const rejected = e.payload.chosenId === 'A' ? r.presented.payload.optionB : r.presented.payload.optionA;
      const source = followupNoteOf(r) ? 'corrected' : 'observed';
      weights = applyAdditiveUpdate(weights, chosen.axes, rejected.axes, SOURCE_STEP[source]);
      note(chosen.axes, rejected.axes, e, source, 'choice');
      const tags = [...new Set((e.payload.rejectTags ?? []).filter(isKnownRejectTag))].sort();
      for (const tag of tags) {
        const bonus = REJECT_TAG_AXIS_BONUS[tag];
        if (!bonus) continue;
        for (const [axis, value] of Object.entries(bonus)) {
          weights = { ...weights, [axis]: round(clamp(weights[axis] + value, WEIGHT_MIN, WEIGHT_MAX)) };
          evidence[axis].push({ id: e.id, seq: e.seq, source, kind: 'tag', tag, delta: value });
        }
      }
    } else if (e.type === 'dilemma.answered') {
      if (latestDilemma.get(e.payload.dilemmaId) !== e.id) continue;
      // 사전에 없는 딜레마나 보기는 예외 없이 건너뛴다.
      const dilemma = findDilemma(e.payload.dilemmaId);
      const chosen = dilemma ? findDilemmaOption(dilemma.id, e.payload.choiceId) : null;
      if (!dilemma || !chosen) continue;
      if (evidenceStatus(tombs, dilemma.layer, `dilemma:${dilemma.id}`, e.seq) !== 'active') continue;
      const others = dilemma.options.filter((o) => o.id !== chosen.id).map((o) => o.axes);
      const rejected = meanAxes(others);
      weights = applyAdditiveUpdate(weights, chosen.axes, rejected, SOURCE_STEP.declared);
      note(chosen.axes, rejected, e, 'declared', 'dilemma');
    }
  }
  return { weights, evidence };
}

/** 축 가중치만 돌려준다. */
export function computeAxisWeights(events) {
  return computeAxisDetails(events).weights;
}

function score(weights, option) {
  const axes = option?.axes ?? option ?? {};
  return AXES.reduce((s, a) => s + (weights?.[a] ?? 0) * axisValue(axes, a), 0);
}

/** 화면에 바로 쓰는 예측 이유 낱말. */
const AXIS_REASON_PHRASE = Object.freeze({
  directness: '결론부터 단호하게 말하는',
  warmth: '상황을 먼저 짚는 따뜻한 말투의',
  evidence: '예시와 근거를 자세히 드는',
  conciseness: '핵심만 짧게 압축하는',
  boldness: '눈길을 끄는 과감한',
});
const AXIS_KEEP_PHRASE = Object.freeze({
  directness: '말투를 지킨',
  warmth: '말투를 지킨',
  evidence: '자세함을 지킨',
  conciseness: '짧은 압축을 지킨',
  boldness: '과감함을 지킨',
});
const AXIS_GROUP = Object.freeze({
  directness: '말투', warmth: '말투', evidence: '자세함', conciseness: '자세함', boldness: '과감함',
});

function tieReason(weights, a, b) {
  const groups = [];
  for (const axis of AXES) {
    if (axisValue(a, axis) === axisValue(b, axis)) continue;
    if ((weights?.[axis] ?? 0) === 0) continue;
    const g = AXIS_GROUP[axis];
    if (!groups.includes(g)) groups.push(g);
  }
  if (groups.length >= 2) {
    const [g1, g2] = groups;
    return `${g1}${josa(g1, '과/와')} ${g2}${josa(g2, '을/를')} 비슷하게 중요하게 보셔서 이번엔 반반이라고 적었어요.`;
  }
  if (groups.length === 1) return `${groups[0]}에서 두 글을 비슷하게 보셔서 이번엔 반반이라고 적었어요.`;
  return '아직 어느 쪽이 더 맞을지 단서가 부족해서 이번엔 반반이라고 적었어요.';
}

/**
 * 봉인 예측. 반올림 전 원점수 차이가 0.05 미만이면 억지로 찍지 않고 'tie'.
 * options.details(computeAxisDetails 결과)를 주면 이유 문장에 앞선 기각 태그를 짚는다.
 * @returns {{ sealed: true, pick: 'A'|'B'|'tie', scoreDiff: number, rationale: string, reason: string, reasonAxis: string|null }}
 */
export function predictChoice(axisWeights, optionA, optionB, options = {}) {
  const rawDiff = score(axisWeights, optionA) - score(axisWeights, optionB);
  const diff = round(rawDiff);
  const a = optionA?.axes ?? optionA ?? {};
  const b = optionB?.axes ?? optionB ?? {};
  if (Math.abs(rawDiff) < TIE_THRESHOLD) {
    return {
      sealed: true,
      pick: 'tie',
      scoreDiff: diff,
      rationale: '두 시안의 점수 차이가 작아 어느 한쪽이라고 단정하지 않는다.',
      reason: tieReason(axisWeights, a, b),
      reasonAxis: null,
    };
  }
  const pick = rawDiff > 0 ? 'A' : 'B';
  const sign = rawDiff > 0 ? 1 : -1;
  let best = null;
  for (const axis of AXES) {
    const contrib = sign * (axisWeights?.[axis] ?? 0) * (axisValue(a, axis) - axisValue(b, axis));
    if (contrib > 0 && (!best || contrib > best.contrib)) best = { axis, contrib };
  }
  const rationale = best
    ? `지금까지의 선택에서 ${AXIS_LABELS[best.axis]} 쪽을 더 골라 ${pick} 시안을 고를 것으로 본다.`
    : `지금까지의 선택 점수가 ${pick} 시안 쪽으로 기운다.`;
  let reason = '앞선 선택들을 모아 보니 이쪽이 조금 더 가까워서 골랐어요.';
  if (best) {
    const positive = (axisWeights?.[best.axis] ?? 0) > 0;
    const tagEvidence = (options?.details?.evidence?.[best.axis] ?? []).filter((x) => x.kind === 'tag' && x.delta * (positive ? 1 : -1) > 0);
    const tag = tagEvidence.at(-1)?.tag;
    const phrase = AXIS_REASON_PHRASE[best.axis];
    const keep = AXIS_KEEP_PHRASE[best.axis];
    if (!positive) {
      reason = `앞선 선택에서 ${phrase} 글을 덜 고르셔서, 그 반대쪽을 지킨 글을 골랐어요.`;
    } else if (tag && isKnownRejectTag(tag)) {
      const label = REJECT_TAGS[tag].label;
      reason = `앞서 「${label}」${josa(label, '이/가')} 아쉽다고 하셔서 ${phrase} 쪽이 더 뚜렷했고, 그래서 ${keep} 쪽을 골랐어요.`;
    } else {
      reason = `앞선 선택에서 ${phrase} 쪽이 더 뚜렷해서, ${keep} 쪽을 골랐어요.`;
    }
  }
  return { sealed: true, pick, scoreDiff: diff, rationale, reason, reasonAxis: best?.axis ?? null };
}

function emptyStats() {
  return { total: 0, hits: 0, ties: 0, misses: 0 };
}

/**
 * 예측 대조 집계. 라이브와 데모를 섞지 않는다.
 * 라운드의 출처 모드는 제시 사건(ab.presented)의 origin을 따른다.
 */
export function evaluatePredictions(events) {
  const { events: list } = orderedValidEvents(events);
  const rounds = indexRounds(list);
  const liveStats = emptyStats();
  const demoStats = emptyStats();
  const results = [];
  for (const r of rounds.values()) {
    const pred = r.presented.payload.prediction;
    if (!pred || !r.choice) continue;
    const stats = r.presented.origin === 'live' ? liveStats : demoStats;
    const chosenId = r.choice.payload.chosenId;
    stats.total += 1;
    let outcome;
    if (pred.pick === 'tie') {
      stats.ties += 1;
      outcome = 'tie';
    } else if (pred.pick === chosenId) {
      stats.hits += 1;
      outcome = 'hit';
    } else {
      stats.misses += 1;
      outcome = 'miss';
    }
    results.push({
      roundId: r.roundId,
      origin: r.presented.origin,
      pick: pred.pick,
      chosenId,
      outcome,
      followedUp: outcome === 'miss' && Boolean(followupNoteOf(r)),
    });
  }
  liveStats.label = formatPredictionLabel(liveStats);
  demoStats.label = formatPredictionLabel(demoStats);
  return { liveStats, demoStats, rounds: results };
}

export const NO_PREDICTION_LABEL = '아직 예측 기록이 없어요';

/**
 * 정직한 적중 표기. 동점(판단 보류)은 맞힘·빗나감 수에서 뺀다.
 * 찍은 횟수가 5번 미만이면 「N번 중 M번 맞힘」, 5번 이상이면 퍼센트를 함께 적는다.
 * 찍은 적 없이 판단 보류만 있으면 「판단 보류 N번」만 적는다.
 */
export function formatPredictionLabel(stats) {
  const total = stats?.total ?? 0;
  const ties = stats?.ties ?? 0;
  const hits = stats?.hits ?? 0;
  if (total === 0) return NO_PREDICTION_LABEL;
  const decided = total - ties;
  if (decided <= 0) return `판단 보류 ${ties}번`;
  let label = `${decided}번 중 ${hits}번 맞힘`;
  if (decided >= 5) label += ` (${Math.round((hits / decided) * 100)}%)`;
  if (ties > 0) label += `, 판단 보류 ${ties}번`;
  return label;
}

const TONE_AXES = ['directness', 'warmth'];
const DENSITY_AXES = ['evidence', 'conciseness'];

const AXIS_BRIEF = Object.freeze({
  directness: '첫 문장에 결론을 단호하게 꺼내는',
  warmth: '상황을 먼저 짚으며 부드럽게 들어가는',
  evidence: '구체적인 예시와 숫자를 곁들인',
  conciseness: '군더더기 없이 핵심만 압축한',
});

function pickAxis(choice, allowed, name) {
  const axis = typeof choice === 'string' ? choice : choice?.chosenAxis ?? choice?.axis ?? choice?.preferredAxis;
  if (!allowed.includes(axis)) throw new TypeError(`${name}는 ${allowed.join(' 또는 ')} 중 하나여야 한다`);
  return axis;
}

function vector(...axes) {
  const v = Object.fromEntries(AXES.map((a) => [a, 0]));
  for (const a of axes) v[a] = 1;
  return v;
}

/**
 * 3라운드 중립 생성 명세. 1라운드(말투)와 2라운드(밀도)에서 드러난 선호가 서로 부딪히도록
 * 「1R 선호 말투 + 2R 비선호 밀도」 대 「1R 비선호 말투 + 2R 선호 밀도」를 만든다.
 * 생성기는 사용자 프로필을 받지 않으며, 좌우 배치는 화면에서 무작위로 섞는다.
 */
export function buildTradeoffPairSpec(round1Choice, round2Choice) {
  const toneWin = pickAxis(round1Choice, TONE_AXES, 'round1Choice');
  const toneLose = TONE_AXES.find((a) => a !== toneWin);
  const densWin = pickAxis(round2Choice, DENSITY_AXES, 'round2Choice');
  const densLose = DENSITY_AXES.find((a) => a !== densWin);
  return {
    roundIndex: 3,
    neutralGeneration: true,
    includeProfile: false,
    randomizeDisplayOrder: true,
    lengthRange: [160, 220],
    conflict: {
      tone: { preferred: toneWin, other: toneLose },
      density: { preferred: densWin, other: densLose },
    },
    optionA: {
      key: 'tone_preferred',
      tone: toneWin,
      density: densLose,
      axes: vector(toneWin, densLose),
      brief: `${AXIS_BRIEF[toneWin]} 말투로, ${AXIS_BRIEF[densLose]} 밀도로 쓴다.`,
    },
    optionB: {
      key: 'density_preferred',
      tone: toneLose,
      density: densWin,
      axes: vector(toneLose, densWin),
      brief: `${AXIS_BRIEF[toneLose]} 말투로, ${AXIS_BRIEF[densWin]} 밀도로 쓴다.`,
    },
    generationNote: '두 시안은 사용자 프로필 없이 같은 과제로 만들고, 말투와 밀도의 조합만 서로 엇갈리게 한다. 길이는 160~220자로 맞춘다.',
  };
}

export { isPredictionMiss };
