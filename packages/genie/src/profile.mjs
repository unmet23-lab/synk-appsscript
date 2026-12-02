// 결정적 접기: 사건 배열 → 6층 프로필. 시계(Date.now)와 난수(Math.random)를 쓰지 않는다.
// 정본: docs/지니/설계_v1.md §2-1, §2-2.

import {
  AXIS_LABELS, DOMAIN_LABELS, EXCERPT_MAX, LAYERS, REJECT_TAGS, SKILL_LEVELS, SOURCE_LABELS,
  TENSION_DIMENSIONS, findDilemma, findDilemmaOption, hasKey, isKnownRejectTag,
} from './schema.mjs';
import {
  evidenceStatus, followupNoteOf, indexRounds, memoryId, orderedValidEvents, roundKey, taskKey, taskKeyCanonicalizer, tombstoneState,
} from './events.mjs';
import { computeAxisDetails, evaluatePredictions } from './predict.mjs';
import { clipExcerpt, cmp, ensureSentence, isValidDateString, josa, oneLine, round } from './text.mjs';

export const TASK_CONDITION = '이 주제 관련 질문일 때만 참고';
const SOURCE_RANK = Object.freeze({ corrected: 3, declared: 2, observed: 1 });
/** 축 가중치 차이가 이 값 이상이면 소통의 결 규칙으로 올린다. */
export const AXIS_RULE_THRESHOLD = 0.5;

const AXIS_RULES = Object.freeze({
  tone: {
    1: {
      ruleText: '부드러운 도입 대신 첫 문장에 결론을 단호하게 말한다 (A/B 선택에서 결론이 앞에 오는 쪽을 꾸준히 골랐기 때문)',
      shortText: '부드러운 도입 대신 첫 문장에 결론을 단호하게 말한다.',
    },
    '-1': {
      ruleText: '딱딱한 통보 대신 상황을 먼저 짚는 따뜻한 말투로 쓴다 (A/B 선택에서 사람 말투가 살아 있는 쪽을 꾸준히 골랐기 때문)',
      shortText: '딱딱한 통보 대신 상황을 먼저 짚는 따뜻한 말투로 쓴다.',
    },
  },
  density: {
    1: {
      ruleText: '추상적인 요약 대신 구체적인 예시와 숫자를 곁들여 설명한다 (A/B 선택에서 근거가 많은 쪽을 꾸준히 골랐기 때문)',
      shortText: '추상적인 요약 대신 구체적인 예시와 숫자를 곁들인다.',
    },
    '-1': {
      ruleText: '군더더기 설명 대신 핵심만 압축해서 쓴다 (A/B 선택에서 짧고 압축된 쪽을 꾸준히 골랐기 때문)',
      shortText: '군더더기 설명 대신 핵심만 압축해서 쓴다.',
    },
  },
  boldness: {
    1: {
      ruleText: '무난한 첫 문장 대신 눈길을 끄는 과감한 첫 문장을 쓴다 (A/B 선택에서 과감한 쪽을 꾸준히 골랐기 때문)',
      shortText: '무난한 첫 문장 대신 눈길을 끄는 과감한 첫 문장을 쓴다.',
    },
    '-1': {
      ruleText: '과장된 표현 대신 차분하고 담백하게 쓴다 (A/B 선택에서 차분한 쪽을 꾸준히 골랐기 때문)',
      shortText: '과장된 표현 대신 차분하고 담백하게 쓴다.',
    },
  },
});

/** 모순 차원별로 「상황에 따라」 해소 규칙이 들어갈 층. */
const DIMENSION_LAYER = Object.freeze({
  length: 'voice', tone: 'voice', decisiveness: 'voice', formality: 'voice', options: 'voice', critique: 'collaboration', pace: 'philosophy',
});

function axisReason(chosenAxes, rejectedAxes) {
  let best = null;
  for (const axis of Object.keys(AXIS_LABELS)) {
    const d = (chosenAxes?.[axis] ?? 0) - (rejectedAxes?.[axis] ?? 0);
    if (d > 0 && (!best || d > best.d)) best = { axis, d };
  }
  if (!best) return '이쪽이 더 나에게 맞았다.';
  const label = AXIS_LABELS[best.axis];
  return `${label}${josa(label, '이/가')} 더 살아 있는 쪽을 골랐다.`;
}

function exemplarShortText(approved, reason) {
  return `좋은 예 「${approved}」 (고른 이유: ${ensureSentence(reason)})`;
}

function avoidShortText(rejected, rejectReason) {
  return `피할 예 「${rejected}」 (피한 이유: ${ensureSentence(rejectReason)})`;
}

// ─── 근거(contribution) 모으기 ────────────────────────────────────────

/** 정정 사건의 본문 칸. 모두 비었으면 파기된 정정이다. */
const CORRECTION_TEXT_FIELDS = Object.freeze(['ruleText', 'shortText', 'approvedExcerpt', 'rejectedExcerpt', 'reason', 'text']);

/** 서랍에서 고친 과제 글(「지금 하는 일: …. 막힌 점: …」)에서 새 과제 이름을 꺼낸다. */
function editedTaskTopic(text) {
  const t = oneLine(text).replace(/^지금\s*하는\s*일\s*:\s*/u, '').split(/\s*막힌\s*점\s*:/u)[0].replace(/[.。!?\s]+$/u, '').trim();
  return t;
}

function collectContributions(list, canonTask = (k) => k) {
  const contribs = [];
  const push = (layer, key, e, source, kind, data, extraIds = []) => {
    contribs.push({ layer, key, seq: e.seq, id: e.id, ids: [...extraIds, e.id], source, kind, data });
  };

  const latestDilemma = new Map();
  for (const e of list) if (e.type === 'dilemma.answered') latestDilemma.set(e.payload.dilemmaId, e.id);

  for (const e of list) {
    const p = e.payload;
    switch (e.type) {
      case 'session.started':
      case 'domain.changed':
        push('context', 'domain', e, 'declared', 'base', { kind: 'domain', value: p.domain });
        break;
      case 'context.stated': {
        const skill = oneLine(p.skillLevel);
        if (skill) push('context', 'skill', e, 'declared', 'base', { kind: 'skill', value: skill });
        const topic = oneLine(p.topic);
        if (topic) {
          push('context', taskKey(topic), e, 'declared', 'base', {
            kind: 'task',
            topic,
            frustration: oneLine(p.frustration),
            capturedDate: isValidDateString(oneLine(p.capturedDate)) ? oneLine(p.capturedDate) : String(e.timestamp).slice(0, 10),
            inputMethod: p.inputMethod === 'voice' ? 'voice' : 'text',
          });
        }
        break;
      }
      case 'dilemma.answered': {
        if (latestDilemma.get(p.dilemmaId) !== e.id) break;
        const dilemma = findDilemma(p.dilemmaId);
        const option = findDilemmaOption(p.dilemmaId, p.choiceId);
        if (!dilemma || !option) break;
        push(dilemma.layer, `dilemma:${dilemma.id}`, e, 'declared', 'base', {
          kind: 'dilemma',
          dilemmaId: dilemma.id,
          choiceId: option.id,
          label: oneLine(p.label) || option.label,
          ruleText: oneLine(p.ruleText) || option.ruleText,
          shortText: ensureSentence(p.shortRule) || option.shortText,
          note: oneLine(p.note),
          dimension: option.dimension ?? null,
          mode: option.mode ?? null,
        });
        break;
      }
      case 'feedback.corrected':
      case 'memory.edited':
        // 과제 철회로 원문이 파기된(본문이 모두 빈) 정정은 방향(polarity)만 남은 빈 껍데기라 덮어쓰기 근거로 쓰지 않는다.
        if (e.type === 'feedback.corrected' && (e.redacted === true || CORRECTION_TEXT_FIELDS.every((f) => !oneLine(p[f])))) break;
        push(p.targetLayer, p.canonicalKey, e, e.type === 'feedback.corrected' ? 'corrected' : 'declared', 'override', {
          ruleText: oneLine(p.ruleText),
          shortText: oneLine(p.shortText),
          approvedExcerpt: oneLine(p.approvedExcerpt),
          rejectedExcerpt: oneLine(p.rejectedExcerpt),
          reason: oneLine(p.reason),
          polarity: p.polarity === 1 || p.polarity === -1 ? p.polarity : null,
        });
        break;
      default:
        break;
    }
  }

  // A/B 라운드: 사례 기억과 기각 태그 규칙.
  const rounds = indexRounds(list);
  for (const r of rounds.values()) {
    if (!r.choice) continue;
    const c = r.choice;
    const chosen = c.payload.chosenId === 'A' ? r.presented.payload.optionA : r.presented.payload.optionB;
    const rejected = c.payload.chosenId === 'A' ? r.presented.payload.optionB : r.presented.payload.optionA;
    const followNote = followupNoteOf(r);
    const tags = [...new Set((c.payload.rejectTags ?? []).filter(isKnownRejectTag))].sort();
    const note = oneLine(c.payload.note);
    const extraIds = [r.presented.id];
    if (r.followup) extraIds.push(r.followup.id);
    const presentedTask = r.presented.payload.taskKey;
    // 한 줄 메모(note)는 「고르지 않은 글이 무엇이 아쉬웠나」에 대한 답이라 피한 이유에만 쓴다.
    // 고른 이유에는 빗나감 확인 답(missNote)이나 고른 축 요약만 넣는다.
    push('exemplars', roundKey(r.roundId), c, followNote ? 'corrected' : 'observed', 'base', {
      kind: 'exemplar',
      roundId: r.roundId,
      roundIndex: r.presented.payload.roundIndex,
      taskKey: typeof presentedTask === 'string' ? canonTask(presentedTask) : null,
      approvedExcerpt: clipExcerpt(oneLine(chosen.excerpt) || chosen.text, EXCERPT_MAX),
      rejectedExcerpt: clipExcerpt(oneLine(rejected.excerpt) || rejected.text, EXCERPT_MAX),
      hasRejectReason: tags.length > 0 || Boolean(note),
      rejectReason: note || tags.map((t) => REJECT_TAGS[t].label).join(', '),
      reason: followNote || axisReason(chosen.axes, rejected.axes),
      reasonKind: followNote ? 'miss_explain' : 'axis',
    }, extraIds);
    for (const tag of tags) {
      push('styleRules', `tag:${tag}`, c, 'observed', 'base', {
        kind: 'tag',
        tag,
        ruleText: REJECT_TAGS[tag].ruleText,
        shortText: REJECT_TAGS[tag].shortText,
        dimension: REJECT_TAGS[tag].dimension,
      });
    }
  }
  return contribs;
}

function axisContributions(details) {
  const out = [];
  const w = details.weights;
  const derived = [
    { key: 'axis:tone', rule: 'tone', diff: w.directness - w.warmth, axes: ['directness', 'warmth'], dimension: 'tone' },
    { key: 'axis:density', rule: 'density', diff: w.evidence - w.conciseness, axes: ['evidence', 'conciseness'], dimension: 'length' },
    { key: 'axis:boldness', rule: 'boldness', diff: w.boldness, axes: ['boldness'], dimension: null },
  ];
  for (const d of derived) {
    if (Math.abs(d.diff) < AXIS_RULE_THRESHOLD) continue;
    const polarity = d.diff > 0 ? 1 : -1;
    const text = AXIS_RULES[d.rule][String(polarity)];
    // 사건마다 이 규칙 방향으로 얼마나 밀었는지 모은다(앞 축은 +, 뒤 축은 -).
    const ev = new Map();
    d.axes.forEach((a, i) => {
      const sign = i === 0 ? 1 : -1;
      for (const x of details.evidence[a]) {
        const prev = ev.get(x.id) ?? { id: x.id, seq: x.seq, source: x.source, push: 0 };
        prev.push += sign * (typeof x.delta === 'number' ? x.delta : 1);
        if (x.source === 'corrected' || (x.source === 'declared' && prev.source === 'observed')) prev.source = x.source;
        ev.set(x.id, prev);
      }
    });
    // 규칙 방향을 실제로 받친 근거만 이 규칙의 근거로 센다(반대로 민 선택은 이 규칙의 최신 근거가 아니다).
    const evidence = [...ev.values()].filter((x) => x.push * polarity > 0).sort((a, b) => a.seq - b.seq);
    if (evidence.length === 0) continue;
    // 근거마다 실제 출처를 그대로 둔다. 예전 딜레마(declared) 하나 때문에 뒤의 A/B 관찰까지
    // declared로 둔갑하면, 직접 고친 말투 규칙을 단순 관찰이 덮어써 버린다.
    for (const x of evidence) {
      out.push({
        layer: 'voice', key: d.key, seq: x.seq, id: x.id, ids: [x.id], source: x.source, kind: 'base',
        data: {
          kind: 'axis', axisRule: d.rule, polarity, weightDiff: round(d.diff, 4),
          ruleText: text.ruleText, shortText: text.shortText,
          dimension: d.dimension ? { name: d.dimension, polarity } : null,
        },
      });
    }
  }
  return out;
}

// ─── 항목 만들기 ─────────────────────────────────────────────────────

/**
 * 키가 가리키는 모순 차원. 직접 고친 항목도 키에서 차원을 물려받아 이후 반대 방향 선언과 부딪히면 모순으로 잡힌다.
 * polarity가 없으면(방향을 알 수 없으면) 기각 태그처럼 방향이 고정된 키만 차원을 돌려준다.
 */
function keyDimension(key, polarity) {
  if (key.startsWith('tag:')) {
    const tag = key.slice('tag:'.length);
    return isKnownRejectTag(tag) ? REJECT_TAGS[tag].dimension ?? null : null;
  }
  if (!polarity) return null;
  if (key.startsWith('dilemma:')) {
    const d = findDilemma(key.slice('dilemma:'.length));
    const option = d?.options.find((o) => o.dimension?.polarity === polarity);
    return option?.dimension ?? null;
  }
  if (key === 'axis:tone') return { name: 'tone', polarity };
  if (key === 'axis:density') return { name: 'length', polarity };
  return null;
}

/**
 * 직접 고친 내용(override)과 바탕 근거(base) 가운데 무엇을 쓸지.
 * 고친 뒤에 새로 직접 답한 근거(딜레마 다시 답하기처럼 declared 이상)가 오면 새 답을 따른다.
 * 고친 뒤의 관찰(observed)만으로는 직접 고친 내용을 덮지 않는다.
 */
function overrideWins(over, lastBase) {
  if (!over) return false;
  if (!lastBase || lastBase.seq < over.seq) return true;
  return !(lastBase.source === 'declared' || lastBase.source === 'corrected');
}

function buildItem(layer, key, active) {
  const overrides = active.filter((c) => c.kind === 'override').sort((a, b) => a.seq - b.seq);
  const bases = active.filter((c) => c.kind === 'base').sort((a, b) => a.seq - b.seq);
  const lastBase = bases.at(-1) ?? null;
  const base = lastBase?.data ?? null;
  const latestOver = overrides.at(-1) ?? null;
  const useOver = layer === 'exemplars' ? Boolean(latestOver) : overrideWins(latestOver, lastBase);
  const over = useOver ? latestOver : null;
  const chosen = over ?? lastBase;
  const evidenceIds = [...new Set(active.flatMap((c) => c.ids))].sort(cmp);
  const lastSeq = Math.max(...active.map((c) => c.seq));
  // 근거마다의 실제 출처와 최신 seq를 따로 남긴다(항목 출처는 실제로 쓴 근거의 출처).
  const sourceSeqs = {};
  for (const c of active) sourceSeqs[c.source] = Math.max(sourceSeqs[c.source] ?? 0, c.seq);
  const common = {
    layer, canonicalKey: key, source: chosen.source, sourceLabel: SOURCE_LABELS[chosen.source], evidenceIds, lastSeq, sourceSeqs,
  };

  if (layer === 'exemplars') {
    const o = over?.data ?? {};
    const approvedExcerpt = clipExcerpt(o.approvedExcerpt || base?.approvedExcerpt || '', EXCERPT_MAX);
    if (!approvedExcerpt) return null;
    const reason = ensureSentence(o.reason || base?.reason || '');
    const reasonKind = o.reason ? 'edited' : base?.reasonKind ?? 'axis';
    let rejectedExcerpt = null;
    let rejectReason = null;
    if (base?.hasRejectReason && (o.rejectedExcerpt || base.rejectedExcerpt)) {
      rejectedExcerpt = o.rejectedExcerpt ? clipExcerpt(o.rejectedExcerpt, EXCERPT_MAX) : base.rejectedExcerpt;
      rejectReason = base.rejectReason;
    }
    // 빗나감 확인 질문에 이유만 알려 준 사례는 「직접 고침」이 아니라 「이유를 알려 줌」으로 적는다.
    const sourceLabel = !over && reasonKind === 'miss_explain' ? SOURCE_LABELS.miss_explain : common.sourceLabel;
    const item = {
      ...common,
      sourceLabel,
      roundId: base?.roundId ?? null,
      taskKey: base?.taskKey ?? null,
      approvedExcerpt,
      reason,
      reasonKind,
      rejectedExcerpt,
      rejectReason,
      ruleText: '',
      shortText: exemplarShortText(approvedExcerpt, reason),
    };
    if (rejectedExcerpt) item.avoidShortText = avoidShortText(rejectedExcerpt, rejectReason);
    return item;
  }

  if (layer === 'context' && base && (base.kind === 'domain' || base.kind === 'skill' || base.kind === 'task') && !over) {
    if (base.kind === 'domain') {
      const t = `주로 ${DOMAIN_LABELS[base.value]} 분야에서 AI를 쓴다.`;
      return { ...common, kind: 'persistent', value: base.value, ruleText: t, shortText: t };
    }
    if (base.kind === 'skill') {
      const t = ensureSentence(SKILL_LEVELS[base.value] ?? `AI 숙련도는 ${base.value}`);
      return { ...common, kind: 'persistent', value: base.value, ruleText: t, shortText: t };
    }
    const parts = [`지금 하는 일: ${ensureSentence(base.topic)}`];
    if (base.frustration) parts.push(`막힌 점: ${ensureSentence(base.frustration)}`);
    const t = parts.join(' ');
    return {
      ...common,
      kind: 'task',
      topic: base.topic,
      frustration: base.frustration,
      capturedDate: base.capturedDate,
      inputMethod: base.inputMethod,
      condition: TASK_CONDITION,
      ruleText: t,
      shortText: t,
    };
  }

  const o = over?.data ?? {};
  const ruleText = o.ruleText || base?.ruleText || '';
  const shortText = ensureSentence(o.shortText || o.ruleText || base?.shortText || base?.ruleText || '');
  if (!ruleText && !shortText) return null;
  let dimension = base?.dimension ?? null;
  if (over) {
    const pol = over.data.polarity ?? base?.dimension?.polarity ?? null;
    dimension = keyDimension(key, pol) ?? (over.data.polarity ? null : base?.dimension ?? null);
  }
  const item = {
    ...common,
    ruleText: ruleText || shortText,
    shortText,
    note: over ? '' : base?.note ?? '',
    dimension,
    overridden: Boolean(over),
  };
  if (layer === 'context') item.kind = key.startsWith('task:') ? 'task' : 'persistent';
  if (base?.kind === 'tag') item.tag = base.tag;
  if (base?.kind === 'dilemma') {
    item.dilemmaId = base.dilemmaId;
    item.choiceId = base.choiceId;
    item.mode = base.mode;
  }
  if (base?.kind === 'axis') {
    item.axisRule = base.axisRule;
    item.axisPolarity = base.polarity;
  }
  if (item.kind === 'task') {
    item.capturedDate = base?.capturedDate ?? '';
    item.condition = TASK_CONDITION;
    // 서랍에서 고친 과제도 원래 과제 이름을 지녀야 스위치를 끈 컴파일에서 사례 속 과제 이름을 가린다.
    item.topic = base?.topic ?? '';
    item.frustration = base?.frustration ?? '';
    if (base?.inputMethod) item.inputMethod = base.inputMethod;
    if (over) {
      const edited = editedTaskTopic(o.shortText || o.ruleText);
      const aliases = [edited].filter((t) => t && t !== item.topic);
      if (aliases.length) item.topicAliases = aliases;
    }
  }
  return item;
}

function itemOrder(a, b) {
  return (SOURCE_RANK[b.source] ?? 0) - (SOURCE_RANK[a.source] ?? 0) || b.lastSeq - a.lastSeq || cmp(a.canonicalKey, b.canonicalKey);
}

// ─── 모순 ───────────────────────────────────────────────────────────

function detectTensions(items, resolutions, seqsOf = () => []) {
  const byDim = new Map();
  for (const item of items) {
    const dim = item.dimension;
    if (!dim) continue;
    if (!byDim.has(dim.name)) byDim.set(dim.name, []);
    byDim.get(dim.name).push({ item, polarity: dim.polarity });
  }
  // 「상황에 따라」 조건 규칙이 지금 살아 있는 모순 키(철회되면 다시 연다).
  const contextualAlive = new Set(items.filter((it) => it.canonicalKey.startsWith('tension:')).map((it) => it.canonicalKey));
  const removed = new Set();
  const tensions = [];
  const applied = [];
  const situations = [];
  const latest = (list) => [...list].sort((a, b) => b.item.lastSeq - a.item.lastSeq)[0];
  /** limit 이하에서 이 항목의 가장 늦은 근거 seq(없으면 0). */
  const seqAt = (s, limit) => seqsOf(s.item).filter((x) => x <= limit).reduce((m, x) => Math.max(m, x), 0);
  const isDeclared = (s) => s.item.source === 'declared' || s.item.source === 'corrected';
  for (const dimName of [...byDim.keys()].sort()) {
    const signals = byDim.get(dimName);
    const polarities = new Set(signals.map((s) => s.polarity));
    if (polarities.size < 2) continue;
    const key = `tension:${dimName}`;
    if (!hasKey(TENSION_DIMENSIONS, dimName)) continue;
    const meta = TENSION_DIMENSIONS[dimName];
    const strongest = (list) => [...list].sort((a, b) => (SOURCE_RANK[b.item.source] - SOURCE_RANK[a.item.source]) || b.item.lastSeq - a.item.lastSeq)[0];
    const auto = strongest(signals).polarity;
    const resolution = resolutions.get(key);
    // 해소하기 전에는 어느 쪽도 지침에서 빼지 않는다(묻기 전에 한쪽을 지우지 않는다).
    let winner = null;
    let resolved = false;
    let reopened = false;
    if (resolution) {
      const findRule = (rid) => (typeof rid === 'string' && rid
        ? signals.find((s) => memoryId(s.item.layer, s.item.canonicalKey) === rid || s.item.canonicalKey === rid) ?? null
        : null);
      const chosenWinner = findRule(resolution.winnerRuleId);
      const chosenLoser = findRule(resolution.loserRuleId);
      // 해소 시점에 있던 근거로 승자를 정한다(뒤에 새로 들어온 근거는 다시 열지 판단하는 데 쓴다).
      const pool = signals.filter((s) => seqAt(s, resolution.seq) > 0);
      const latestBefore = (list) => [...list].sort((a, b) => seqAt(b, resolution.seq) - seqAt(a, resolution.seq))[0];
      if (chosenWinner) {
        winner = chosenWinner.polarity;
      } else if (chosenLoser) {
        winner = -chosenLoser.polarity;
      } else if (resolution.resolution === 'keep_observed') {
        const obs = pool.filter((s) => s.item.source === 'observed');
        const all = signals.filter((s) => s.item.source === 'observed');
        if (obs.length) winner = latestBefore(obs).polarity;
        else if (all.length) winner = latest(all).polarity;
      } else if (resolution.resolution === 'keep_declared') {
        const dec = pool.filter(isDeclared);
        const all = signals.filter(isDeclared);
        if (dec.length) winner = latestBefore(dec).polarity;
        else if (all.length) winner = latest(all).polarity;
      }
      if (winner !== null) {
        resolved = true;
        // 해소 뒤에 반대쪽 근거가 새로 들어오면 다시 묻는다.
        if (signals.some((s) => s.polarity !== winner && s.item.lastSeq > resolution.seq)) {
          resolved = false;
          reopened = true;
          winner = null;
        }
      } else if (resolution.resolution === 'contextual' && !chosenWinner && !chosenLoser) {
        resolved = contextualAlive.has(key);
        reopened = !resolved;
        if (resolved && resolution.conditionText) situations.push({ items: signals.map((s) => s.item), condition: resolution.conditionText });
      }
      // keep_observed · keep_declared인데 그 출처의 규칙이 없으면 해소되지 않은 채로 둔다.
      if (resolved) applied.push(key);
    }
    if (winner !== null) {
      for (const s of signals) if (s.polarity !== winner) removed.add(memoryId(s.item.layer, s.item.canonicalKey));
    }
    if (!resolved) {
      const side = (pol) => {
        const members = signals.filter((s) => s.polarity === pol);
        const labels = [...new Set(members.map((s) => s.item.dimension?.label).filter(Boolean))];
        const allLabelled = members.every((s) => s.item.dimension?.label);
        return {
          polarity: pol,
          description: allLabelled && labels.length ? labels.join(', ') : pol > 0 ? meta.positive : meta.negative,
          items: members.map((s) => ({
            layer: s.item.layer, canonicalKey: s.item.canonicalKey, ruleId: memoryId(s.item.layer, s.item.canonicalKey),
            source: s.item.source, sourceLabel: s.item.sourceLabel,
          })),
        };
      };
      const sides = [side(1), side(-1)];
      const [pos, neg] = sides.map((x) => x.description);
      const tension = {
        key,
        dimension: dimName,
        label: meta.label,
        sides,
        autoWinner: auto,
        question: `${meta.label}에서 「${pos}」${josa(pos, '과/와')} 「${neg}」${josa(neg, '이/가')} 함께 보여요. 어느 쪽을 따를까요, 아니면 상황에 따라 나눌까요?`,
      };
      if (reopened) tension.reopened = true;
      tensions.push(tension);
    }
  }
  return { removed, tensions, applied, situations };
}

// ─── 접기 ───────────────────────────────────────────────────────────

/**
 * 사건 배열을 6층 프로필로 접는다. 같은 사건 배열이면 언제나 같은 결과다.
 */
export function foldEvents(events) {
  const { events: list, skipped } = orderedValidEvents(events);
  // 옛 8자리 과제 키와 새 16자리 키를 하나로 모은다.
  const canonTask = taskKeyCanonicalizer(list);
  const tombs = tombstoneState(list, canonTask);

  // 세션 상태(최신).
  let character = null;
  let domain = null;
  const origins = { live: 0, demo: 0 };
  for (const e of list) {
    origins[e.origin] += 1;
    if (e.type === 'session.started') {
      character = e.payload.character;
      domain = e.payload.domain;
    } else if (e.type === 'character.changed') character = e.payload.character;
    else if (e.type === 'domain.changed') domain = e.payload.domain;
  }

  // 모순 해소(키별 마지막).
  const resolutions = new Map();
  for (const e of list) {
    if (e.type === 'tension.resolved') {
      const conditionText = oneLine(e.payload.conditionText) || oneLine(e.payload.condition);
      resolutions.set(e.payload.tensionKey, { ...e.payload, conditionText, id: e.id, seq: e.seq });
    }
  }

  const details = computeAxisDetails(list);
  const contribs = [...collectContributions(list, canonTask), ...axisContributions(details)];

  // 해소 「상황에 따라」 규칙도 하나의 근거로 넣는다.
  for (const r of [...resolutions.values()].sort((a, b) => a.seq - b.seq)) {
    if (r.resolution !== 'contextual') continue;
    const dimName = r.tensionKey.startsWith('tension:') ? r.tensionKey.slice('tension:'.length) : null;
    if (!hasKey(TENSION_DIMENSIONS, dimName)) continue;
    const meta = TENSION_DIMENSIONS[dimName];
    const text = r.conditionText
      ? ensureSentence(r.conditionText)
      : `${meta.label}은 상황에 따라 「${meta.positive}」와 「${meta.negative}」를 나눠 쓴다.`;
    contribs.push({
      layer: DIMENSION_LAYER[dimName], key: r.tensionKey, seq: r.seq, id: r.id, ids: [r.id], source: 'declared', kind: 'override',
      data: { ruleText: text, shortText: text },
    });
  }

  // 키별로 묶고 묘비를 적용한다.
  const groups = new Map();
  for (const c of contribs) {
    const id = memoryId(c.layer, c.key);
    if (!groups.has(id)) groups.set(id, { layer: c.layer, key: c.key, list: [] });
    groups.get(id).list.push(c);
  }
  // 라운드 → 그 라운드를 만든 과제 키(철회 뒤 같은 주제로 다시 시작한 과제의 사례를 함께 보류하려고).
  const roundTask = new Map();
  for (const r of indexRounds(list).values()) {
    const k = r.presented.payload.taskKey;
    if (typeof k === 'string') roundTask.set(roundKey(r.roundId), canonTask(k));
  }
  const items = [];
  /** 항목별 근거 seq 목록(모순을 해소한 뒤 새 근거가 왔는지 보려고). */
  const itemSeqs = new Map();
  const pendingRevivals = [];
  /** 과제 키 → 승인 전까지 보류한 사례 근거. */
  const heldByTask = new Map();
  for (const id of [...groups.keys()].sort(cmp)) {
    const g = groups.get(id);
    const active = [];
    const pending = [];
    const linkedTask = g.layer === 'exemplars' ? roundTask.get(g.key) ?? null : null;
    for (const c of g.list) {
      const st = evidenceStatus(tombs, g.layer, g.key, c.seq);
      if (st === 'dropped') continue;
      if (linkedTask) {
        // 과제가 철회된 뒤 같은 주제로 다시 만든 사례는 과제 복구를 승인할 때까지 지침에 넣지 않는다.
        const taskSt = evidenceStatus(tombs, 'context', linkedTask, c.seq);
        if (taskSt === 'dropped') continue;
        if (taskSt === 'pending') {
          if (!heldByTask.has(linkedTask)) heldByTask.set(linkedTask, { ids: new Set(), exemplars: new Set() });
          const held = heldByTask.get(linkedTask);
          for (const x of c.ids) held.ids.add(x);
          held.exemplars.add(g.key);
          continue;
        }
      }
      if (st === 'active') active.push(c);
      else if (st === 'pending') pending.push(c);
    }
    if (active.length > 0) {
      const item = buildItem(g.layer, g.key, active);
      if (item) {
        items.push(item);
        itemSeqs.set(id, active.map((c) => c.seq));
      }
    } else if (pending.length > 0) {
      const preview = buildItem(g.layer, g.key, pending);
      pendingRevivals.push({
        targetLayer: g.layer,
        canonicalKey: g.key,
        evidenceIds: [...new Set(pending.flatMap((c) => c.ids))].sort(cmp),
        preview: preview ? preview.shortText : '',
        status: 'pending_revival',
      });
    }
  }
  for (const [key, held] of [...heldByTask.entries()].sort((a, b) => cmp(a[0], b[0]))) {
    let entry = pendingRevivals.find((r) => r.targetLayer === 'context' && r.canonicalKey === key);
    if (!entry) {
      entry = { targetLayer: 'context', canonicalKey: key, evidenceIds: [], preview: '', status: 'pending_revival' };
      pendingRevivals.push(entry);
    }
    entry.evidenceIds = [...new Set([...entry.evidenceIds, ...held.ids])].sort(cmp);
    entry.linkedExemplars = [...held.exemplars].sort(cmp);
  }
  pendingRevivals.sort((a, b) => cmp(memoryId(a.targetLayer, a.canonicalKey), memoryId(b.targetLayer, b.canonicalKey)));

  const { removed, tensions, applied, situations } = detectTensions(items, resolutions, (it) => itemSeqs.get(memoryId(it.layer, it.canonicalKey)) ?? [it.lastSeq]);
  // 「상황에 따라」로 나눈 두 규칙에는 상황 조건을 붙인다.
  const situated = new Map();
  for (const s of situations) {
    for (const it of s.items) {
      const id = memoryId(it.layer, it.canonicalKey);
      const prev = situated.get(id);
      situated.set(id, prev ? `${prev}; ${s.condition}` : s.condition);
    }
  }
  const kept = items
    .filter((it) => !removed.has(memoryId(it.layer, it.canonicalKey)))
    .map((it) => {
      const condition = situated.get(memoryId(it.layer, it.canonicalKey));
      if (!condition) return it;
      const base = ensureSentence(it.ruleText).replace(/[.!?…。]$/u, '');
      return { ...it, situation: condition, ruleText: `${base} (상황 조건: ${ensureSentence(condition).replace(/[.!?…。]$/u, '')}).` };
    });

  const layers = { exemplars: [], philosophy: [], context: { persistent: [], tasks: [] }, styleRules: [], collaboration: [], voice: [] };
  for (const it of [...kept].sort(itemOrder)) {
    if (it.layer === 'context') {
      if (it.kind === 'task') layers.context.tasks.push(it);
      else layers.context.persistent.push(it);
    } else {
      layers[it.layer].push(it);
    }
  }

  const retractedKeys = [];
  for (const [id, s] of tombs) {
    if (s.revivedSeq !== null) continue;
    const [targetLayer, ...rest] = id.split('::');
    retractedKeys.push({ targetLayer, canonicalKey: rest.join('::'), retractedSeq: s.retractedSeq });
  }
  retractedKeys.sort((a, b) => a.retractedSeq - b.retractedSeq || cmp(a.canonicalKey, b.canonicalKey));

  const resolvedTensions = [...resolutions.values()]
    .sort((a, b) => a.seq - b.seq)
    .map((r) => ({
      key: r.tensionKey, resolution: r.resolution, conditionText: r.conditionText, resolvedSeq: r.seq, appliedToConflict: applied.includes(r.tensionKey),
    }));

  const collabItem = layers.collaboration.find((it) => it.dilemmaId === 'dilemma_collab_mode');
  const prediction = evaluatePredictions(list);

  return {
    schemaVersion: 1,
    updatedAt: list.length ? list.at(-1).timestamp : null,
    eventCount: list.length,
    skippedEventCount: skipped.length,
    origins,
    session: { character, domain },
    collabPreference: collabItem ? collabItem.choiceId : null,
    layers,
    axisWeights: details.weights,
    predictionStats: { liveStats: prediction.liveStats, demoStats: prediction.demoStats },
    proofStats: computeProofStats(list),
    retractedKeys,
    pendingRevivals,
    tensions,
    resolvedTensions,
  };
}

/** 블라인드 증명 집계. 라이브와 데모를 섞지 않는다. 같은 proofId는 첫 판정만. */
export function computeProofStats(events) {
  const list = Array.isArray(events) && events.every((e) => e && typeof e === 'object') ? events : [];
  const seen = new Set();
  const acc = { live: { total: 0, choseGenie: 0, revisions: 0 }, demo: { total: 0, choseGenie: 0, revisions: 0 } };
  for (const e of list) {
    if (e.type !== 'proof.judged' || e.payload?.blind !== true) continue;
    if (seen.has(e.payload.proofId)) continue;
    seen.add(e.payload.proofId);
    const bucket = acc[e.payload.pairOrigin === 'live' ? 'live' : 'demo'];
    bucket.total += 1;
    if (e.payload.choseGenie) bucket.choseGenie += 1;
    bucket.revisions += e.payload.revisionCount;
  }
  const finish = (b) => ({ total: b.total, choseGenie: b.choseGenie, avgRevisions: b.total ? round(b.revisions / b.total, 2) : 0 });
  return { live: finish(acc.live), demo: finish(acc.demo) };
}

/** 층이 비었는지(context는 지속 맥락과 일회성 과제 모두 비어야 빈 층). */
export function isLayerEmpty(profile, layer, { includeCurrentTask = false } = {}) {
  const l = profile?.layers?.[layer];
  if (layer === 'context') return !l || (l.persistent.length === 0 && (!includeCurrentTask || l.tasks.length === 0));
  return !Array.isArray(l) || l.length === 0;
}

export { LAYERS };
