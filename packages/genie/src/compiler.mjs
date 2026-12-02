// 예산 배분식 다중 플랫폼 컴파일러. 프로필 → GENIE.md · Claude · ChatGPT · Gemini, 그리고 라이브용 경량 지침.
// 순수 결정적 함수이며 시계와 난수를 쓰지 않는다. 정본: docs/지니/설계_v1.md §2-5.

import { CHATGPT_MAX_CHARS, containsMascotVoice } from './schema.mjs';
import { allSpeechLines } from './modes.mjs';
import { NO_PREDICTION_LABEL } from './predict.mjs';
import { charCount, ensureSentence, escapeXml, oneLine } from './text.mjs';

export const EXEMPLAR_GUARDRAIL = '아래 사례는 형식과 톤 참고용이며 구체적인 주제를 다른 질문에 끌어오지 말 것.';
export const MAX_EXEMPLARS = 3;
/** 꺼 둔 과제 이름 자리에 넣는 중립 표현. */
export const TASK_PLACEHOLDER = '이 작업';
/** 라이브 대화용 경량 지침의 글자 예산. */
export const LIVE_MAX_CHARS = 12000;
const INTRO = '아래는 내 작업 방식과 취향이다. 기본값으로 따르고, 대화에서 내가 다르게 말하면 그 말을 우선한다.';

const SPEECH_LINES = allSpeechLines().map((l) => l.text);
const TEXT_FIELDS = Object.freeze([
  'ruleText', 'shortText', 'note', 'approvedExcerpt', 'rejectedExcerpt', 'reason', 'rejectReason', 'avoidShortText', 'topic', 'frustration',
  'condition', 'situation',
]);
const SOURCE_RANK = Object.freeze({ corrected: 3, declared: 2, observed: 1 });

function itemTexts(item) {
  return TEXT_FIELDS.map((k) => item[k]).filter((v) => typeof v === 'string' && v.length > 0);
}

/**
 * 캐릭터 대사 문장이 통째로 들어 있거나 분명한 캐릭터 발화 꼴(이름을 부르는 말, 입버릇)이 있는 항목만 뺀다.
 * 「마린룩 쇼핑몰」, 「몽글몽글한 문체」처럼 낱말 일부만 겹치는 보통 주제는 그대로 둔다.
 */
function isClean(item) {
  return itemTexts(item).every((t) => !containsMascotVoice(t) && !SPEECH_LINES.some((line) => t.includes(line)));
}

function neutralizeComment(text) {
  return String(text).replace(/<!--/g, '<! --').replace(/-->/g, '-- >');
}

function taskPrefix(item) {
  return `(${item.capturedDate} 기록, ${item.condition})`;
}

function longRule(item) {
  const base = ensureSentence(item.ruleText || item.shortText);
  return item.note ? `${base} 덧붙인 말: ${ensureSentence(item.note)}` : base;
}

// ─── 과제 격리 ──────────────────────────────────────────────────────

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** 「이 작업」 뒤에 붙는 조사(받침 있는 꼴). */
const PLACEHOLDER_JOSA = Object.freeze({ 은: '은', 는: '은', 이: '이', 가: '이', 을: '을', 를: '을', 과: '과', 와: '과', 으로: '으로', 로: '으로' });

const TOPIC_TAIL_RE = /\s*(?:쓰기|정리하기|정리|잡기|세우기|만들기|짜기|작성하기|작성|준비하기|준비|다듬기|고치기)$/u;

/** 과제 이름을 「이 작업」으로 바꾸는 함수. 띄어쓰기나 끝 동명사가 달라도 같은 이름으로 보고, 뒤 조사도 받침에 맞춘다. */
function topicNeutralizer(topics) {
  const expanded = [];
  for (const raw of topics) {
    const clean = oneLine(raw);
    if (!clean) continue;
    expanded.push(clean);
    const stem = clean.replace(TOPIC_TAIL_RE, '').trim();
    if (stem && stem !== clean && [...stem.replace(/\s+/g, '')].length >= 4) expanded.push(stem);
  }
  const patterns = [...new Set(expanded.filter((t) => [...t.replace(/\s+/g, '')].length >= 2))]
    .sort((a, b) => charCount(b) - charCount(a))
    .map((t) => new RegExp(`${t.split(/\s+/).map(escapeRegExp).join('\\s*')}(으로|로|은|는|이|가|을|를|과|와)?`, 'giu'));
  if (patterns.length === 0) return null;
  const swap = (_m, josaWord) => `${TASK_PLACEHOLDER}${josaWord ? PLACEHOLDER_JOSA[josaWord] : ''}`;
  return (text) => patterns.reduce((acc, re) => acc.replace(re, swap), text);
}

function neutralizeItem(item, fix) {
  let changed = false;
  const out = { ...item };
  for (const k of TEXT_FIELDS) {
    if (typeof out[k] !== 'string' || !out[k]) continue;
    const next = fix(out[k]);
    if (next !== out[k]) {
      out[k] = next;
      changed = true;
    }
  }
  return changed ? out : item;
}

/** 지금 넣을 과제 1건: currentTaskKey로 고른 과제, 없으면 가장 최근 과제. */
function pickCurrentTask(tasks, currentTaskKey) {
  if (!tasks.length) return null;
  if (typeof currentTaskKey === 'string' && currentTaskKey) {
    const found = tasks.find((t) => t.canonicalKey === currentTaskKey);
    if (found) return found;
  }
  return [...tasks].sort((a, b) => (b.lastSeq ?? 0) - (a.lastSeq ?? 0))[0];
}

// ─── 규칙 중복 제거 ─────────────────────────────────────────────────

/** 같은 뜻의 규칙을 하나로 묶는 의미군. */
const TAG_GROUPS = Object.freeze({
  too_long: 'concise', too_vague: 'evidence', cliche_intro: 'lead', too_cold: 'warm', too_many_options: 'recommend',
});
const AXIS_GROUPS = Object.freeze({
  tone: { 1: 'lead', '-1': 'warm' },
  density: { 1: 'evidence', '-1': 'concise' },
});
const DILEMMA_GROUPS = Object.freeze({ 'dilemma_voice_format:single': 'recommend' });

function semanticGroup(item) {
  if (item.tag && TAG_GROUPS[item.tag]) return TAG_GROUPS[item.tag];
  if (item.axisRule && AXIS_GROUPS[item.axisRule]) {
    const pol = item.axisPolarity ?? item.dimension?.polarity;
    return AXIS_GROUPS[item.axisRule][String(pol)] ?? null;
  }
  if (item.dilemmaId && item.choiceId) return DILEMMA_GROUPS[`${item.dilemmaId}:${item.choiceId}`] ?? null;
  return null;
}

/** 의미군마다 한 줄만 남긴다. 직접 고친 규칙 → 출처가 강한 규칙 → 먼저 나온 규칙 순으로 남긴다. */
function dedupeRules(lists) {
  const best = new Map();
  let index = 0;
  for (const list of lists) {
    for (const item of list) {
      const g = semanticGroup(item);
      const rank = [item.overridden ? 1 : 0, SOURCE_RANK[item.source] ?? 0, -index];
      index += 1;
      if (!g) continue;
      const prev = best.get(g);
      const better = !prev || rank[0] > prev.rank[0] || (rank[0] === prev.rank[0] && (rank[1] > prev.rank[1] || (rank[1] === prev.rank[1] && rank[2] > prev.rank[2])));
      if (better) best.set(g, { item, rank });
    }
  }
  const keep = new Set([...best.values()].map((x) => x.item));
  let removed = 0;
  const out = lists.map((list) => list.filter((item) => {
    const ok = !semanticGroup(item) || keep.has(item);
    if (!ok) removed += 1;
    return ok;
  }));
  return { lists: out, removed };
}

/** 프로필에서 출력에 쓸 항목을 층별로 고른다(빈 층은 빈 배열). */
function selectSections(profile, { includeCurrentTask, currentTaskKey }) {
  const L = profile?.layers ?? {};
  let filteredCount = 0;
  const arr = (x) => (Array.isArray(x) ? x : []);
  const allTasks = arr(L.context?.tasks);
  const current = includeCurrentTask ? pickCurrentTask(allTasks, currentTaskKey) : null;
  // 꺼 둔 과제(켜도 고르지 않은 과제)의 이름은 사례와 메모에서도 「이 작업」으로 바꾼다.
  // 서랍에서 고친 과제는 원래 이름(topic)과 고친 이름(topicAliases)을 모두 가린다.
  const hidden = allTasks.filter((t) => t !== current).flatMap((t) => [t.topic, ...arr(t.topicAliases)]).filter(Boolean);
  const fix = topicNeutralizer(hidden);
  const prep = (list) => {
    const items = fix ? list.map((it) => neutralizeItem(it, fix)) : list;
    const clean = items.filter(isClean);
    filteredCount += items.length - clean.length;
    return clean;
  };
  const persistent = prep(arr(L.context?.persistent));
  const tasks = current ? prep([current]) : [];
  const exemplarPool = prep(arr(L.exemplars));
  // 피할 예(기각 이유)가 있는 사례를 먼저 고른다. 같으면 프로필 순서를 지킨다.
  const exemplars = exemplarPool
    .map((it, i) => ({ it, i }))
    .sort((a, b) => (b.it.rejectedExcerpt ? 1 : 0) - (a.it.rejectedExcerpt ? 1 : 0) || a.i - b.i)
    .slice(0, MAX_EXEMPLARS)
    .map((x) => x.it);
  const deduped = dedupeRules([prep(arr(L.styleRules)), prep(arr(L.voice)), prep(arr(L.collaboration)), prep(arr(L.philosophy))]);
  const [styleRules, voice, collaboration, philosophy] = deduped.lists;
  return {
    context: [...persistent, ...tasks],
    persistent,
    tasks,
    philosophy,
    style: [...styleRules, ...voice],
    styleRules,
    voice,
    exemplars,
    collaboration,
    dedupedCount: deduped.removed,
    get filteredCount() { return filteredCount; },
  };
}

function contextLine(item) {
  return item.kind === 'task' ? `${taskPrefix(item)} ${ensureSentence(item.shortText)}` : ensureSentence(item.shortText);
}

// ─── GENIE.md ──────────────────────────────────────────────────────

function buildGenieMd(profile, s) {
  const parts = ['# GENIE.md', '', INTRO];
  const sections = [];
  if (s.context.length) sections.push(['나에 대해', s.context.map((it) => `- ${contextLine(it)}`)]);
  if (s.philosophy.length) sections.push(['판단 원칙', s.philosophy.map((it) => `- ${longRule(it)}`)]);
  if (s.style.length) sections.push(['답하는 방식', s.style.map((it) => `- ${longRule(it)}`)]);
  if (s.exemplars.length) {
    const lines = [EXEMPLAR_GUARDRAIL];
    s.exemplars.forEach((ex, i) => {
      lines.push('', `### 사례 ${i + 1}`, `- 좋은 예: 「${ex.approvedExcerpt}」`, `- 고른 이유: ${ensureSentence(ex.reason)}`);
      if (ex.rejectedExcerpt) lines.push(`- 피할 예: 「${ex.rejectedExcerpt}」`, `- 피한 이유: ${ensureSentence(ex.rejectReason)}`);
    });
    sections.push(['형식과 톤 사례', lines]);
  }
  if (s.collaboration.length) sections.push(['협업 방식', s.collaboration.map((it) => `- ${longRule(it)}`)]);
  sections.forEach(([title, lines], i) => {
    parts.push('', `## ${i + 1}. ${title}`, '', ...lines);
  });
  const p = profile?.predictionStats ?? {};
  const meta = {
    schemaVersion: 1,
    events: profile?.eventCount ?? 0,
    liveEvents: profile?.origins?.live ?? 0,
    demoEvents: profile?.origins?.demo ?? 0,
    predictionLive: p.liveStats?.label ?? NO_PREDICTION_LABEL,
    predictionDemo: p.demoStats?.label ?? NO_PREDICTION_LABEL,
    proofLive: profile?.proofStats?.live ?? null,
    proofDemo: profile?.proofStats?.demo ?? null,
    updatedAt: profile?.updatedAt ?? null,
  };
  parts.push('', `<!-- genie-meta ${JSON.stringify(meta).replace(/--/g, '- -')} -->`, '');
  return neutralizeBody(parts.join('\n'));
}

/** 본문(마지막 메타 주석 앞)에 들어간 사용자 글의 주석 기호를 무력화한다. */
function neutralizeBody(md) {
  const idx = md.lastIndexOf('<!-- genie-meta');
  return neutralizeComment(md.slice(0, idx)) + md.slice(idx);
}

// ─── Claude ─────────────────────────────────────────────────────────

function xmlList(items, render) {
  return items.map((it) => `- ${escapeXml(render(it))}`).join('\n');
}

function buildClaude(s) {
  const blocks = [escapeXml(INTRO)];
  if (s.context.length) blocks.push(`<user_context>\n${xmlList(s.context, contextLine)}\n</user_context>`);
  if (s.philosophy.length) blocks.push(`<core_philosophy>\n${xmlList(s.philosophy, longRule)}\n</core_philosophy>`);
  if (s.style.length) blocks.push(`<style_rules>\n${xmlList(s.style, longRule)}\n</style_rules>`);
  if (s.exemplars.length) {
    const exs = s.exemplars.map((ex) => {
      const rows = [
        '<example>',
        `<preferred>${escapeXml(ex.approvedExcerpt)}</preferred>`,
        `<why>${escapeXml(ensureSentence(ex.reason))}</why>`,
      ];
      if (ex.rejectedExcerpt) {
        rows.push(`<avoid>${escapeXml(ex.rejectedExcerpt)}</avoid>`, `<avoid_reason>${escapeXml(ensureSentence(ex.rejectReason))}</avoid_reason>`);
      }
      rows.push('</example>');
      return rows.join('\n');
    });
    blocks.push(`<exemplars>\n${escapeXml(EXEMPLAR_GUARDRAIL)}\n${exs.join('\n')}\n</exemplars>`);
  }
  if (s.collaboration.length) blocks.push(`<collaboration>\n${xmlList(s.collaboration, longRule)}\n</collaboration>`);
  const text = `${blocks.join('\n\n')}\n`;
  return {
    text,
    length: charCount(text),
    target: 'Claude 프로젝트 지침 또는 개인 선호 칸',
    instructions: [
      '30초면 끝나요.',
      '1. 아래 「복사」 단추를 누르세요.',
      '2. Claude에서 쓰고 있는 프로젝트를 열고 「프로젝트 지침」 칸에 붙여 넣으세요.',
      '3. 모든 대화에 적용하고 싶다면 설정의 개인 선호 칸에 붙여 넣어도 돼요.',
    ].join('\n'),
  };
}

// ─── ChatGPT(예산 배분) ─────────────────────────────────────────────

/**
 * 우선순위 순으로 줄을 통째로 넣거나 뺀다. 줄 사이 줄바꿈 한 글자도 예산에 넣는다.
 * candidate: { text, group?, prefix? } — prefix는 같은 group의 첫 줄 앞에 한 번만 붙는 줄.
 */
export function allocateBudget(candidates, maxChars, { trackGroups = false } = {}) {
  const lines = [];
  const groups = [];
  const openedGroups = new Set();
  let used = 0;
  let omitted = 0;
  for (const c of candidates) {
    const add = [];
    if (c.prefix && !openedGroups.has(c.group)) add.push(c.prefix);
    add.push(c.text);
    const cost = add.reduce((sum, line) => sum + charCount(line), 0) + add.length - (lines.length === 0 ? 1 : 0);
    if (used + cost <= maxChars) {
      lines.push(...add);
      if (trackGroups) for (const line of add) groups.push(c.group);
      used += cost;
      if (c.group) openedGroups.add(c.group);
    } else {
      omitted += 1;
    }
  }
  return { text: lines.join('\n'), lines, omitted, ...(trackGroups ? { groups } : {}) };
}

function buildChatGpt(s) {
  // 칸 1: 나에 대해 알 것 — 중요도 순(가치관과 철학 → 현재 맥락).
  const aboutCandidates = [
    ...s.philosophy.map((it) => ({ text: `- ${ensureSentence(it.shortText)}` })),
    ...s.persistent.map((it) => ({ text: `- ${contextLine(it)}` })),
    ...s.tasks.map((it) => ({ text: `- ${contextLine(it)}` })),
  ];
  // 칸 2: 응답 방식 — 중요도 순(사례와 피할 예 → 취향과 기각 기준 → 협업 → 소통의 결).
  const exemplarLines = [];
  for (const ex of s.exemplars) {
    exemplarLines.push({ text: `- ${ensureSentence(ex.shortText)}`, group: 'exemplars', prefix: EXEMPLAR_GUARDRAIL });
    if (ex.avoidShortText) exemplarLines.push({ text: `- ${ensureSentence(ex.avoidShortText)}`, group: 'exemplars', prefix: EXEMPLAR_GUARDRAIL });
  }
  const howCandidates = [
    ...exemplarLines,
    ...s.styleRules.map((it) => ({ text: `- ${ensureSentence(it.shortText)}` })),
    ...s.collaboration.map((it) => ({ text: `- ${ensureSentence(it.shortText)}` })),
    ...s.voice.map((it) => ({ text: `- ${ensureSentence(it.shortText)}` })),
  ];
  const about = allocateBudget(aboutCandidates, CHATGPT_MAX_CHARS);
  const how = allocateBudget(howCandidates, CHATGPT_MAX_CHARS);
  return {
    aboutMe: about.text,
    howToRespond: how.text,
    aboutMeLength: charCount(about.text),
    howToRespondLength: charCount(how.text),
    maxChars: CHATGPT_MAX_CHARS,
    /** 예산을 넘어 통째로 뺀 줄 수(칸 1, 칸 2, 합계). */
    box1Omitted: about.omitted,
    box2Omitted: how.omitted,
    omittedCount: about.omitted + how.omitted,
    omittedItems: about.omitted + how.omitted,
    instructions: [
      '30초면 끝나요.',
      '1. ChatGPT 설정에서 「개인 맞춤 설정」의 맞춤형 지침을 여세요.',
      '2. 「ChatGPT가 당신에 대해 알아야 할 것」 칸에 첫 번째 글을 붙여 넣으세요.',
      '3. 「ChatGPT가 어떻게 응답하면 좋을까요」 칸에 두 번째 글을 붙여 넣고 저장하세요.',
      `두 칸 모두 ${String(CHATGPT_MAX_CHARS).replace(/\B(?=(\d{3})+$)/g, ',')}자 안에 들어가도록 중요한 순서대로 골라 담았어요.`,
    ].join('\n'),
  };
}

// ─── Gemini ─────────────────────────────────────────────────────────

function buildGemini(s) {
  const parts = ['# 역할', '', `너는 내 일을 돕는 AI 조수다. ${INTRO}`];
  if (s.context.length) parts.push('', '# 나에 대해', '', ...s.context.map((it) => `- ${contextLine(it)}`));
  if (s.philosophy.length) parts.push('', '# 판단 원칙', '', ...s.philosophy.map((it) => `- ${longRule(it)}`));
  if (s.style.length) parts.push('', '# 행동 규칙', '', ...s.style.map((it) => `- ${longRule(it)}`));
  if (s.exemplars.length) {
    parts.push('', '# 좋은 예와 피할 예', '', EXEMPLAR_GUARDRAIL);
    for (const ex of s.exemplars) {
      parts.push('', `- 좋은 예: 「${ex.approvedExcerpt}」 (고른 이유: ${ensureSentence(ex.reason)})`);
      if (ex.rejectedExcerpt) parts.push(`- 피할 예: 「${ex.rejectedExcerpt}」 (피한 이유: ${ensureSentence(ex.rejectReason)})`);
    }
  }
  if (s.collaboration.length) parts.push('', '# 협업 방식', '', ...s.collaboration.map((it) => `- ${longRule(it)}`));
  const text = `${neutralizeComment(parts.join('\n'))}\n`;
  return {
    text,
    length: charCount(text),
    target: 'Gemini Gem 지침',
    instructions: [
      '30초면 끝나요.',
      '1. 아래 「복사」 단추를 누르세요.',
      '2. Gemini에서 Gem 관리자를 열고 새 Gem을 만드세요.',
      '3. Gem의 지침 칸에 붙여 넣고 저장하세요.',
    ].join('\n'),
  };
}

// ─── 공개 함수 ──────────────────────────────────────────────────────

function compileOptions(options) {
  return {
    includeCurrentTask: Boolean(options?.includeCurrentTask),
    currentTaskKey: typeof options?.currentTaskKey === 'string' ? options.currentTaskKey : null,
  };
}

/**
 * 프로필을 네 가지 출력으로 컴파일한다.
 * @param profile foldEvents 결과
 * @param options { includeCurrentTask?: boolean, currentTaskKey?: string }
 *   기본은 일회성 과제를 빼고, 사례와 메모 속 과제 이름도 「이 작업」으로 바꾼다.
 *   켜면 가장 최근 과제(또는 currentTaskKey로 고른 과제) 1건만 넣는다.
 */
export function compileAll(profile, options = { includeCurrentTask: false }) {
  const opts = compileOptions(options);
  const s = selectSections(profile, opts);
  const isEmpty = !s.context.length && !s.philosophy.length && !s.style.length && !s.exemplars.length && !s.collaboration.length;
  return {
    isEmpty,
    includeCurrentTask: opts.includeCurrentTask,
    /** 캐릭터 말투가 섞여 지침에서 뺀 기억 수(화면에 알린다). */
    filteredCount: s.filteredCount,
    /** 같은 뜻이라 한 줄로 합친 규칙 수. */
    dedupedCount: s.dedupedCount,
    genieMd: buildGenieMd(profile, s),
    claude: buildClaude(s),
    chatgpt: buildChatGpt(s),
    gemini: buildGemini(s),
  };
}

function liveExemplar(ex) {
  const lines = [`- 좋은 예: 「${ex.approvedExcerpt}」 (고른 이유: ${ensureSentence(ex.reason)})`];
  if (ex.rejectedExcerpt) lines.push(`  피할 예: 「${ex.rejectedExcerpt}」 (피한 이유: ${ensureSentence(ex.rejectReason)})`);
  return lines.join('\n');
}

/**
 * 라이브 대화에 바로 쓰는 경량 지침. 항목 단위로 예산을 배분해 넘치는 항목은 통째로 빼고,
 * 중요도 순(사례 → 철학 → 맥락 → 규칙 → 협업 → 말투)으로 채워 핵심 사례가 뒤에서 잘리지 않게 한다.
 * @param options { maxChars?: number, includeCurrentTask?: boolean, currentTaskKey?: string, separateExamples?: boolean }
 * @returns {{ text, length, maxChars, omittedCount, includedCount, filteredCount }}
 */
export function compileForLive(profile, options = {}) {
  const maxChars = Number.isInteger(options?.maxChars) && options.maxChars > 0 ? options.maxChars : LIVE_MAX_CHARS;
  const s = selectSections(profile, compileOptions(options));
  const section = (group, title, items, render) => items.map((it) => ({ text: render(it), group, prefix: `\n## ${title}` }));
  const candidates = [
    { text: INTRO },
    ...section('exemplars', `형식과 톤 사례 (${EXEMPLAR_GUARDRAIL})`, s.exemplars, liveExemplar),
    ...section('philosophy', '판단 원칙', s.philosophy, (it) => `- ${longRule(it)}`),
    ...section('context', '나에 대해', s.context, (it) => `- ${contextLine(it)}`),
    ...section('styleRules', '답하는 방식', s.styleRules, (it) => `- ${longRule(it)}`),
    ...section('collaboration', '협업 방식', s.collaboration, (it) => `- ${longRule(it)}`),
    ...section('voice', '소통의 결', s.voice, (it) => `- ${longRule(it)}`),
  ];
  // 주석 기호를 먼저 무력화해 글자 수가 예산 뒤에 늘지 않게 한다.
  const safe = candidates.map((c) => ({ ...c, text: neutralizeComment(c.text), prefix: c.prefix && neutralizeComment(c.prefix) }));
  const separate = options.separateExamples === true;
  const r = allocateBudget(safe, maxChars, { trackGroups: separate });
  const text = r.text;
  return {
    text,
    length: charCount(text),
    maxChars,
    omittedCount: r.omitted,
    includedCount: candidates.length - r.omitted,
    filteredCount: s.filteredCount,
    // Keep source attribution through budgeting. A heading in an excerpt is still example data.
    ...(separate ? { sections: {
      examples: r.lines.filter((_, i) => r.groups[i] === 'exemplars').join('\n').trim(),
      preferences: r.lines.filter((_, i) => r.groups[i] !== 'exemplars').join('\n').trim(),
    } } : {}),
  };
}
