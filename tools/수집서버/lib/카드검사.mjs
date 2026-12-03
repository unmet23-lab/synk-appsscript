// 수집 카드 검사(설계 6-6). 세 도구의 답을 같은 꼴로 맞춘다. GPT · 그록은 도구가 스키마를 강제하지만
// Gemini 문서는 남이 쓴 글이라 여기서 꼴을 다시 본다(믿지 않는 입력). 모르는 칸은 버리고, 길이를 자르고, 주소를 정리한다.
import { createRequire } from 'node:module';
import { 한줄, 여러줄, 칸들 } from './바탕.mjs';

const require = createRequire(import.meta.url);
const 그록 = require('../../lib/grok-contests.cjs');

export const 카드한도 = Object.freeze({ cards: 60, facts: 16, title: 200, name: 40, value: 300, quote: 300, summary: 400, whyUs: 200, organizer: 120, round: 80, eligibility: 300, report: 20000, unavailable: 40 });
export const AI판정 = Object.freeze(['allowed', 'conditional', 'prohibited', 'unconfirmed']);

/** 주소 정리(grok-contests와 같은 규칙: http · https, 추적 꼬리 · # 지움, 질의 정렬). 안 되면 null. */
export function 주소(value) {
  if (typeof value !== 'string' || !value.trim()) return null;
  return 그록.주소(value) || null;
}

/** 'YYYY-MM-DD'(또는 그 날짜로 시작하는 시각)에서 날짜만. 없는 날이면 null. */
export function 날짜만(value) {
  if (typeof value !== 'string') return null;
  const m = /^\s*(\d{4}-\d{2}-\d{2})/.exec(value);
  return m && 그록.날짜(m[1]) ? m[1] : null;
}

// 사실 이름을 한 꼴로(공모 지도 · 1단계 거르기가 이름으로 찾는다).
const 이름표 = [
  ['마감', /^(마감|마감일|마감일시|접수마감|신청마감|모집마감|deadline)$/],
  ['AI 조항', /^(ai조항|ai사용|생성형ai|ai사용조항|aiclause|ai)$/],
  ['제출물', /^(제출물|제출서류|제출서류목록|deliverables)$/],
  ['공고번호', /^(공고번호|noticeid)$/],
  ['응모 자격', /^(응모자격|신청자격|참가자격|자격|eligibility)$/],
  ['갈래', /^(갈래|종류|kind)$/],
  ['영상', /^(영상|영상공모|video)$/],
  ['권리', /^(권리|저작권|rights)$/],
];
export function 사실이름(name) {
  const s = 한줄(name, 카드한도.name);
  if (!s) return null;
  const key = s.normalize('NFKC').toLowerCase().replace(/[\s·_-]+/g, '');
  for (const [이름, 꼴] of 이름표) if (꼴.test(key)) return 이름;
  return s;
}

/** 카드 하나를 맞춘다. 쓸 수 없으면 null. */
export function 카드맞추기(raw, 칸) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  if (raw.section != null && raw.section !== 칸) return null;
  const title = 한줄(raw.title, 카드한도.title);
  if (!title) return null;
  const facts = [];
  for (const f of Array.isArray(raw.facts) ? raw.facts : []) {
    if (!f || typeof f !== 'object') continue;
    const name = 사실이름(f.name);
    if (!name) continue;
    const fact = { name, value: 한줄(typeof f.value === 'number' ? String(f.value) : f.value, 카드한도.value), sourceUrl: 주소(f.sourceUrl), quote: 한줄(f.quote, 카드한도.quote) };
    if (fact.value == null && fact.sourceUrl == null) continue;
    facts.push(fact);
    if (facts.length >= 카드한도.facts) break;
  }
  const ai = typeof raw.aiClause === 'string' ? raw.aiClause.trim().toLowerCase() : null;
  return {
    section: 칸,
    title,
    url: 주소(raw.url),
    officialUrl: 주소(raw.officialUrl),
    organizer: 한줄(raw.organizer, 카드한도.organizer),
    round: 한줄(raw.round, 카드한도.round),
    summary: 여러줄(raw.summary, 카드한도.summary),
    facts,
    deadline: 날짜만(raw.deadline),
    eligibility: 한줄(raw.eligibility, 카드한도.eligibility),
    aiClause: AI판정.includes(ai) ? ai : null,
    whyUs: 여러줄(raw.whyUs, 카드한도.whyUs),
  };
}

/** 답 하나(카드스키마 꼴)를 검사한다 → { 됨, 까닭, report, unavailable, cards, 버린수 }. */
export function 답검사(raw, 칸) {
  if (!칸들.includes(칸)) throw Error('모르는 칸: ' + 칸);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || !Array.isArray(raw.cards)) return { 됨: false, 까닭: 'cards 배열이 없다', report: null, unavailable: [], cards: [], 버린수: 0 };
  const cards = [];
  let 버린수 = 0;
  for (const c of raw.cards) {
    const card = cards.length < 카드한도.cards ? 카드맞추기(c, 칸) : null;
    if (card) cards.push(card); else 버린수 += 1;
  }
  const unavailable = (Array.isArray(raw.unavailable) ? raw.unavailable : []).map((x) => 한줄(x, 300)).filter(Boolean).slice(0, 카드한도.unavailable);
  return { 됨: true, 까닭: null, report: 여러줄(raw.report, 카드한도.report), unavailable, cards, 버린수 };
}
