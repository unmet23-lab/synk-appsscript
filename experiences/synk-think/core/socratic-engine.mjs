// SYNK Think 소크라테스 엔진 (오프라인 순수 규칙)
// 필러 제거 → 핵심 명제 최대 3줄 → 트레이드오프 갈림길 질문 정확히 2개.
// 답을 대신 쓰지 않는다(Anti-Crutch). 질문과 선택지는 assertNoSpoiler로 해답 제시 표현을 막고 정규화한다.

import { COPY } from './copy.mjs';

export const MAX_PROPOSITIONS = 3;
export const FORK_COUNT = 2;
export const MAX_LINE_CHARS = 70;

// 단독 어절로 나올 때만 지우는 말버릇
const FILLER_WORDS = new Set([
  '음', '음음', '어', '어어', '으음', '흠', '아', '저', '그', '뭐', '뭐랄까', '뭐지', '뭐냐면', '그니까', '그러니까',
  '막', '약간', '이제', '진짜', '그냥', '뭔가', '있잖아', '있잖아요', '솔직히', '사실', '좀', '일단은', '대충', '아무튼', '어쨌든',
]);

export function stripFillers(input) {
  const text = String(input ?? '').replace(/\r\n?/g, '\n');
  const lines = text.split('\n').map((line) => {
    const tokens = line.split(/[ \t]+/).filter(Boolean);
    const kept = [];
    for (const tok of tokens) {
      const bare = tok.replace(/[.,!?…~]+$/u, '').replace(/^[.,!?…~]+/u, '');
      if (FILLER_WORDS.has(bare)) {
        // 말버릇 뒤에 붙은 문장 부호는 앞 어절로 옮겨 문장 경계를 잃지 않는다.
        const tail = tok.slice(tok.indexOf(bare) + bare.length).replace(/[,~…]/gu, '');
        if (tail && kept.length) kept[kept.length - 1] += tail;
        continue;
      }
      // 같은 어절을 바로 되풀이하면 하나만 남긴다(말 더듬기).
      if (kept.length && kept[kept.length - 1] === tok) continue;
      kept.push(tok);
    }
    return kept.join(' ');
  });
  return lines.join('\n').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
}

// 말로 한 글은 문장 부호가 없을 때가 많아 이음말에서도 끊는다.
const BREAK_CONNECTIVES = ['그리고', '근데', '그런데', '그래서', '하지만', '그러면', '그럼', '아니면', '왜냐하면'];

export function splitSentences(input) {
  const text = String(input ?? '').trim();
  if (!text) return [];
  const rough = text
    .split(/(?<=[.!?。？！…])\s+|\n+/u)
    .map((s) => s.trim())
    .filter(Boolean);
  const out = [];
  for (const sentence of rough) {
    const tokens = sentence.split(/\s+/);
    let cur = [];
    for (const tok of tokens) {
      const bare = tok.replace(/[,.]$/u, '');
      if (cur.length >= 4 && BREAK_CONNECTIVES.includes(bare) && bare !== '아니면') {
        out.push(cur.join(' '));
        cur = [tok];
        continue;
      }
      cur.push(tok);
    }
    if (cur.length) out.push(cur.join(' '));
  }
  return out.map((s) => s.replace(/^(그리고|근데|그런데|그래서|하지만|그러면|그럼|왜냐하면),?\s+/u, '').trim()).filter(Boolean);
}

const TENSION_MARKERS = [
  /고민/u, /할지/u, /말지/u, /아니면/u, /\bvs\b/iu, /인데/u, /지만/u, /해야/u, /싶/u, /걱정/u, /목표/u, /중요/u,
  /결정/u, /선택/u, /문제/u, /때문/u, /원하/u, /필요/u, /어떻게/u, /까\?*$/u, /나을/u, /좋을/u,
];

function scoreSentence(s) {
  let score = 0;
  for (const re of TENSION_MARKERS) if (re.test(s)) score += 2;
  const len = s.length;
  if (len >= 8) score += 1;
  if (len >= 16) score += 1;
  if (len > 120) score -= 1;
  return score;
}

export function clipLine(s, max = MAX_LINE_CHARS) {
  const t = String(s ?? '').trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const space = cut.lastIndexOf(' ');
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).trim()}…`;
}

export function extractPropositions(input, max = MAX_PROPOSITIONS) {
  const cleaned = stripFillers(input);
  const sentences = splitSentences(cleaned).filter((s) => s.replace(/[\s.,!?…]/gu, '').length >= 2);
  if (!sentences.length) return [];
  const seen = new Set();
  const unique = [];
  sentences.forEach((s, idx) => {
    const key = s.replace(/[\s.,!?…]/gu, '');
    if (seen.has(key)) return;
    seen.add(key);
    unique.push({ s, idx, score: scoreSentence(s) });
  });
  const top = [...unique].sort((a, b) => b.score - a.score || a.idx - b.idx).slice(0, Math.max(1, Math.min(max, MAX_PROPOSITIONS)));
  return top.sort((a, b) => a.idx - b.idx).map((x) => clipLine(x.s));
}

// 갈래로 볼 수 없는 단독 어절("할지 말지", "될지 알지 못해"의 뒤쪽 말)
const NON_ALTERNATIVE_WORDS = new Set(['말지', '알지', '일지', '될지', '할지']);

// 갈래 구절에 이 의문사가 있으면 "뭘 할지 어떻게 할지"처럼 대안이 아니라 물음이므로 갈래로 보지 않는다.
const QUESTION_WORDS_EXACT = new Set(['뭘', '왜', '누가', '어떻게', '얼마나']);
const QUESTION_WORD_PREFIXES = ['무엇', '언제', '누구', '어디'];
function hasQuestionWord(phrase) {
  return String(phrase ?? '').split(/\s+/).some((w) => {
    const bare = w.replace(/[,.?!]+$/u, '');
    return QUESTION_WORDS_EXACT.has(bare) || QUESTION_WORD_PREFIXES.some((q) => bare.startsWith(q));
  });
}

const CHOICE_CONNECTIVES = new Set(['아니면', '아님', '또는', '혹은']);
function dropConnectives(words) {
  let i = 0;
  while (i < words.length && CHOICE_CONNECTIVES.has(words[i])) i += 1;
  return words.slice(i);
}

// 구절이 비었거나 "말지 고민이에요"처럼 비대안 어절로 시작하면 갈래로 보지 않는다.
function isAlternative(phrase) {
  const words = dropConnectives(String(phrase ?? '').replace(/[,.?!]+/gu, ' ').trim().split(/\s+/).filter(Boolean));
  if (!words.length || hasQuestionWord(words.join(' '))) return false;
  return !NON_ALTERNATIVE_WORDS.has(words[0]);
}

// 사용자가 직접 말한 두 갈래("A 아니면 B", "A vs B", "A할지 B할지", "A와 B 중")를 찾는다.
// "할지 말지", "될지 알지"처럼 한쪽이 대안이 아닌 말이거나 의문사가 든 물음이면 갈래로 뽑지 않고 상황별 질문으로 넘긴다.
// 구절은 사용자가 쓴 그대로 두고 끝의 쉼표, 마침표, 물음표만 정리한다(어미를 바꾸지 않는다).
export function detectTension(input) {
  const text = stripFillers(input).replace(/\n/g, ' ');
  const trim = (s) => String(s).replace(/^[\s,.]+|[\s,.?!]+$/gu, '').replace(/(을|를|이|가|은|는)$/u, '');
  const tidy = (s) => clipLine(trim(s), 28);
  const pick = (rawA, rawB) => {
    if (!isAlternative(trim(rawA)) || !isAlternative(trim(rawB))) return null;
    const a = tidy(rawA);
    const b = tidy(rawB);
    return a && b && a !== b ? { a, b } : null;
  };
  const patterns = [
    /([^\s,.?!]+(?:\s[^\s,.?!]+)?)\s+vs\.?\s+([^\s,.?!]+(?:\s[^\s,.?!]+)?)/iu,
    /([^\s,.?!]+(?:\s[^\s,.?!]+)?)(?:과|와)\s+([^\s,.?!]+(?:\s[^\s,.?!]+)?)\s*중(?:에|에서)?/u,
    /([^\s,.?!]+(?:\s[^\s,.?!]+)?)\s+아니면\s+([^\s,.?!]+(?:\s[^\s,.?!]+)?)/u,
  ];
  for (const re of patterns) {
    const m = text.match(re);
    if (m) {
      const got = pick(m[1], m[2]);
      if (got) return got;
    }
  }
  // "신규 앱을 낼지 기존 고객 관리를 할지"처럼 ㄹ받침 + 지 어절이 이어지는 두 갈래.
  // 두 번째 갈래는 첫 갈래 끝 다음 어절부터 두 번째 표지까지 최대 4어절을 지켜 앞쪽 꾸밈말("기존")을 자르지 않는다.
  const words = text.split(/\s+/);
  const isRJi = (w) => {
    const bare = w.replace(/[,.?!]+$/u, '');
    if (bare.length < 2 || !bare.endsWith('지')) return false;
    const code = bare.charCodeAt(bare.length - 2) - 0xac00;
    return code >= 0 && code < 11172 && code % 28 === 8;
  };
  const marks = [];
  words.forEach((w, i) => { if (isRJi(w)) marks.push(i); });
  for (let k = 0; k + 1 < marks.length; k += 1) {
    const i = marks[k];
    const j = marks[k + 1];
    if (j - i > 4) continue;
    const startA = Math.max(0, i - 2, k > 0 ? marks[k - 1] + 1 : 0);
    const got = pick(words.slice(startA, i + 1).join(' '), dropConnectives(words.slice(Math.max(i + 1, j - 3), j + 1)).join(' '));
    if (got) return got;
  }
  return null;
}

// 상황별 트레이드오프 축. 질문은 기준을 묻기만 하고 답을 고르지 않는다.
const AXES = Object.freeze({
  free: [
    { axis: 'speed-quality', question: '지금 이 고민에서 가장 먼저 지키고 싶은 것은 무엇인가요?', a: '조금 거칠어도 빨리 움직이는 쪽', b: '조금 늦어도 제대로 하는 쪽' },
    { axis: 'loss', question: '이 일이 틀어진다면 어느 쪽 손실이 더 견디기 어려운가요?', a: '시간과 돈을 잃는 쪽', b: '사람과 신뢰를 잃는 쪽' },
  ],
  plan: [
    { axis: 'proof', question: '이 기획이 첫 달에 반드시 증명해야 하는 한 가지는 무엇인가요?', a: '누군가 실제로 쓴다는 것', b: '돈을 낼 사람이 있다는 것' },
    { axis: 'scope', question: '범위를 줄여야 한다면 어느 쪽을 먼저 덜어내야 할까요?', a: '기능의 수', b: '대상 고객의 범위' },
  ],
  decision: [
    { axis: 'reversibility', question: '이 결정에서 되돌리기 더 어려운 쪽은 어디인가요?', a: '지금 하는 쪽', b: '지금 하지 않는 쪽' },
    { axis: 'regret', question: '1년 뒤의 내가 더 아쉬워할 것은 무엇일까요?', a: '해 보지 않은 것', b: '무리하다 잃은 것' },
  ],
  talk: [
    { axis: 'message', question: '듣는 사람이 끝나고 기억할 한 문장은 어느 쪽에 가까운가요?', a: '내가 원하는 것', b: '상대가 얻는 것' },
    { axis: 'cut', question: '시간이 절반으로 줄면 무엇을 남겨야 할까요?', a: '근거와 숫자', b: '이야기와 사례' },
  ],
});

const SAFE_QUESTION = '이 선택에서 내가 끝까지 지키고 싶은 기준은 무엇인가요?';

function makeFork(id, { axis, question, a, b }) {
  return {
    id,
    axis,
    question,
    options: [
      { id: 'A', label: COPY.forkOptions.A, detail: a },
      { id: 'B', label: COPY.forkOptions.B, detail: b },
      { id: 'custom', label: COPY.forkOptions.custom, detail: '' },
    ],
  };
}

// 해답을 제시하거나 지시하는 표현
const SPOILER_PATTERNS = [
  /정답은/u, /해답은/u, /결론은/u, /제\s*생각에는/u, /제\s*추천은/u,
  /추천(?:합니다|드립니다|해요|드려요)/u, /권(?:장)?(?:합니다|드립니다|해요)/u,
  /하는\s*(?:것이|게)\s*(?:좋습니다|좋아요|낫습니다|낫겠습니다|맞습니다|바람직)/u,
  /(?:해야|하셔야)\s*(?:합니다|해요|됩니다)/u,
  /(?:하세요|하십시오|해\s*보세요|하시면\s*됩니다|하면\s*됩니다)[.!]?\s*$/u,
  /이렇게\s*하(?:면|세요)/u, /다음과\s*같이/u, /답은\s/u, /정답/u,
  /(?:^|\s)\d+[.)]\s/u, /먼저.+그\s*다음/u,
];

export function containsSpoiler(text) {
  const t = String(text ?? '');
  return SPOILER_PATTERNS.some((re) => re.test(t));
}

export class SpoilerError extends Error {
  constructor(found) {
    super('질문에 해답 제시 표현이 들어 있습니다.');
    this.name = 'SpoilerError';
    this.code = 'SPOILER_BLOCKED';
    this.found = found;
  }
}

// 질문 목록을 Anti-Crutch 기준으로 검사한다.
// mode 'normalize'(기본): 해답 표현이 든 질문은 중립 질문으로 바꾸고, 해답 표현이 든 선택지 설명은 비우며, 물음표로 끝나게 맞춘다. 개수는 정확히 2개.
// mode 'throw': 하나라도 걸리면 SpoilerError.
export function assertNoSpoiler(questions, { mode = 'normalize' } = {}) {
  const list = Array.isArray(questions) ? questions : [];
  const found = [];
  const normalized = list.slice(0, FORK_COUNT).map((q, i) => {
    const fork = q && typeof q === 'object' ? q : { question: String(q ?? '') };
    let question = String(fork.question ?? '').trim();
    if (!question || containsSpoiler(question)) {
      if (question) found.push({ index: i, field: 'question', text: question });
      question = SAFE_QUESTION;
    }
    if (!/[?？]$/u.test(question)) question = `${question.replace(/[.!。]+$/u, '')}?`;
    const options = (Array.isArray(fork.options) ? fork.options : []).map((o) => {
      const detail = String(o.detail ?? '');
      if (detail && containsSpoiler(detail)) {
        found.push({ index: i, field: `option:${o.id}`, text: detail });
        return { ...o, detail: '' };
      }
      return { ...o };
    });
    return { ...fork, id: fork.id || `fork${i + 1}`, question, options: ensureOptions(options) };
  });
  while (normalized.length < FORK_COUNT) {
    normalized.push(makeFork(`fork${normalized.length + 1}`, { axis: 'criterion', question: SAFE_QUESTION, a: '', b: '' }));
  }
  if (found.length && mode === 'throw') throw new SpoilerError(found);
  if (list.length > FORK_COUNT) found.push({ index: FORK_COUNT, field: 'count', text: String(list.length) });
  return { questions: normalized, blocked: found };
}

function ensureOptions(options) {
  const byId = new Map(options.map((o) => [o.id, o]));
  return ['A', 'B', 'custom'].map((id) => ({
    id,
    label: COPY.forkOptions[id],
    detail: byId.has(id) ? String(byId.get(id).detail ?? '') : '',
  }));
}

export function buildForks(input, preset = 'free') {
  const axes = AXES[preset] || AXES.free;
  const tension = detectTension(input);
  const raw = [];
  if (tension) {
    raw.push(makeFork('fork1', {
      axis: 'user-tension',
      question: `‘${tension.a}’와 ‘${tension.b}’ 중 하나만 남긴다면 어느 쪽을 남기시겠어요?`,
      a: `‘${tension.a}’ 쪽`,
      b: `‘${tension.b}’ 쪽`,
    }));
    raw.push(makeFork('fork2', axes[0]));
  } else {
    raw.push(makeFork('fork1', axes[0]));
    raw.push(makeFork('fork2', axes[1]));
  }
  return assertNoSpoiler(raw).questions;
}

export function runSocratic(input, preset = 'free') {
  const cleaned = stripFillers(input);
  let propositions = extractPropositions(cleaned);
  // "음 그냥 뭐랄까"처럼 말버릇만 있으면 지운 뒤 비므로, 원문을 핵심 판단 후보로 남겨 카드까지 멈추지 않게 한다.
  if (!propositions.length) {
    const raw = String(input ?? '').replace(/\s+/g, ' ').trim();
    if (raw) propositions = [clipLine(raw)];
  }
  const forks = buildForks(cleaned, preset);
  return { cleaned, propositions, forks, notice: COPY.notices.antiSpoiler };
}
