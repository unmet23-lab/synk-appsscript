// SYNK Proof 독자 렌즈: 고른 독자가 읽다가 멈출 문장을 최대 3곳 짚는다(로컬, 0원).
// 점수는 문장 특징 × 독자별 가중치로 정하고, 같은 점수면 앞 문장이 먼저다(결정적).

import { mask } from './pii-mask.mjs';

export const PERSONAS = Object.freeze([
  { id: 'partner', label: '거래처 대표' },
  { id: 'team', label: '상사와 동료' },
  { id: 'customer', label: '고객과 구독자' },
  { id: 'judge', label: '심사위원과 면접관' },
  { id: 'general', label: '일반 독자' },
]);
export const PERSONA_IDS = Object.freeze(PERSONAS.map((p) => p.id));
export const DEFAULT_PERSONA = 'partner';
export const MAX_READER_STOPS = 3;

/* 멈춤 이유 문구(화면 보조 설명) */
export const STOP_REASONS = Object.freeze({
  long: '한 문장에 내용이 많습니다. 둘로 나누면 읽기 쉽습니다.',
  jargon: '처음 보는 사람에게 낯선 약어나 영어 표현이 있습니다.',
  superlative: '근거 없이 최고, 최초 같은 표현을 썼습니다.',
  numbers: '숫자가 몰려 있어 핵심 숫자 하나가 묻힙니다.',
  hedge: '결론이 흐려서 무엇을 하겠다는 것인지 다시 읽게 됩니다.',
  abstract: '추상적인 낱말이 겹쳐 구체적인 장면이 떠오르지 않습니다.',
});

const WEIGHTS = Object.freeze({
  partner: { long: 1.0, jargon: 0.8, superlative: 1.2, numbers: 1.3, hedge: 1.6, abstract: 1.0 },
  team: { long: 1.5, jargon: 0.5, superlative: 0.8, numbers: 1.0, hedge: 1.4, abstract: 1.2 },
  customer: { long: 1.2, jargon: 1.6, superlative: 1.0, numbers: 0.8, hedge: 0.8, abstract: 1.4 },
  judge: { long: 0.9, jargon: 0.7, superlative: 1.8, numbers: 1.1, hedge: 1.3, abstract: 1.5 },
  general: { long: 1.3, jargon: 1.8, superlative: 0.9, numbers: 1.0, hedge: 0.9, abstract: 1.3 },
});

const KNOWN_ACRONYMS = new Set(['SYNK', 'AI', 'PC', 'TV', 'OK', 'Proof']);
/* 약어: 대문자 약어(7자 이상, 숫자 섞인 B2B 포함), 대소문자 섞인 업계 표기(SaaS, PoC, DevOps) */
const ACRONYM_RE = /(?<![A-Za-z0-9])(?:[A-Z][A-Z0-9]{1,15}|[A-Z][a-z]{1,6}[A-Z][A-Za-z]{0,10})(?![A-Za-z0-9])/g;
/* 영어 낱말: 소문자 낱말과 첫 글자만 대문자인 낱말(Platform, Dashboard) */
const ENGLISH_RE = /(?<![A-Za-z0-9])[A-Z]?[a-z]{3,}(?![A-Za-z0-9])/g;
/* 날짜, 시각 덩어리(2026년 1월 15일 오후 3시)는 일정 하나로 센다 */
const SCHEDULE_RE = /(?:\d{4}\s?년(?:\s?\d{1,2}\s?월)?(?:\s?\d{1,2}\s?일)?|\d{1,2}\s?월(?:\s?\d{1,2}\s?일)?|\d{4}[.\-/]\s?\d{1,2}[.\-/]\s?\d{1,2}\.?)(?:\s?(?:\([월화수목금토일]\)))?(?:\s?(?:오전|오후|새벽|저녁|밤)?\s?\d{1,2}\s?시(?:\s?\d{1,2}\s?분|\s?반)?)?|(?:오전|오후|새벽|저녁|밤)\s?\d{1,2}\s?시(?:\s?\d{1,2}\s?분|\s?반)?|\d{1,2}:\d{2}(?::\d{2})?/g;
/* 최상급: 최고기온, 최고경영자, 최고치 같은 측정, 직책 복합어는 뺀다 */
const SUPERLATIVE_RE = /최고(?!기온|경영자|치|위원|책임자|재무|기술|운영)|최초|유일(?!하게)|독보적|압도적|완벽/;

export function sentenceFeatures(text) {
  // 연락처, 번호, 주소 같은 개인정보 패턴은 문장 특징에서 뺀다
  const s = mask(String(text ?? '')).masked.replace(/⟪[^⟫]{1,40}⟫/g, ' ').replace(/\S{1,64}@\S{1,255}|(?:https?:\/\/|www\.)\S{1,2048}/gi, ' ');
  const len = [...s].length;
  const acronyms = (s.match(ACRONYM_RE) || []).filter((a) => !KNOWN_ACRONYMS.has(a));
  const english = (s.match(ENGLISH_RE) || []).filter((w) => !KNOWN_ACRONYMS.has(w));
  let schedules = 0;
  const noSchedule = s.replace(SCHEDULE_RE, () => { schedules++; return ' '; });
  const nums = (noSchedule.match(/\d+(?:[.,]\d+)?/g) || []).length + schedules;
  return {
    long: len > 110 ? 2 : len > 75 ? 1 : 0,
    jargon: Math.min(2, acronyms.length + english.length),
    // 근거 수치가 없는 최상급만 짚는다. 연도, 날짜 숫자는 근거로 치지 않는다
    superlative: SUPERLATIVE_RE.test(s) && !/\d/.test(noSchedule) ? 1 : 0,
    numbers: nums >= 4 ? 1 : 0,
    hedge: /것 같습니다|듯합니다|수도 있습니다|않을까 싶습니다|생각됩니다|여겨집니다/.test(s) ? 1 : 0,
    abstract: (s.match(/[가-힣]{2,}(?:적|성|화)(?:인|으로|이며|이고|을|를|의)?(?=\s|$|[.,])/g) || []).length >= 3 ? 1 : 0,
  };
}

/**
 * @param {{sid:string,text:string}[]} segments
 * @param {string} persona
 * @returns {{ sid:string, reason:string, reasonText:string, score:number }[]}
 */
export function findReaderStops(segments, persona = DEFAULT_PERSONA) {
  const w = WEIGHTS[persona] || WEIGHTS[DEFAULT_PERSONA];
  const scored = [];
  (segments || []).forEach((seg, i) => {
    const f = sentenceFeatures(seg.text);
    let best = null;
    let score = 0;
    for (const k of Object.keys(f)) {
      const v = f[k] * w[k];
      score += v;
      if (v > 0 && (!best || v > best.v)) best = { k, v };
    }
    if (best && score >= 1) scored.push({ sid: seg.sid, reason: best.k, reasonText: STOP_REASONS[best.k], score: Math.round(score * 100) / 100, i });
  });
  scored.sort((a, b) => b.score - a.score || a.i - b.i);
  return scored.slice(0, MAX_READER_STOPS).map(({ i, ...rest }) => rest);
}
