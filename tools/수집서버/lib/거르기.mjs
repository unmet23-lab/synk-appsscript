// 1단계 거르기(설계 6-7 3, 코드): 사람이 「안 씀」으로 고른 것(별칭 포함)은 다시 추천하지 않고, 근거 주소가 하나도 없는 것은 거른다.
// 마감이 지난 것과 AI 사용을 금하는 공모(11-10 기준)는 그 사실이 공식 원문에서 「확인됨」일 때만 자동으로 거르고,
// 아니면 「확인 필요」 딱지를 단다(작년 공고의 조항이 올해 공고에 붙는 실수를 막으려고). 확인된 마감이 지난 공모는 지우지 않고 「지남」으로 둔다.
// 「확인됨」은 인용이 원문에 있다는 뜻뿐이라, 인용이 이번 회차의 그 사실을 말하는지도 본다: 마감 인용에는 카드의 마감 날짜가 연도까지,
// AI 금지 인용에는 AI라는 말이 있고 그 인용을 공식 공고 쪽 자체에서 확인했어야 한다(같은 기관의 작년 공고 쪽이 아니게).
import { createRequire } from 'node:module';
import { 공식원문인가 } from './근거확인.mjs';

const require = createRequire(import.meta.url);
const 그록 = require('../../lib/grok-contests.cjs');

const 사실 = (card, 이름) => card.facts?.find((f) => f.name === 이름) || null;
const 공식확인 = (card, f) => Boolean(f) && f.check === '확인됨' && 공식원문인가(card, f.checkedUrl || f.sourceUrl);

const 달 = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
/** 인용에 그 날짜(YYYY-MM-DD)가 연도까지 적혔나: 2026-11-30 · 2026. 11. 30. · 2026년 11월 30일 · Nov 30, 2026 · 30 November 2026. */
export function 날짜적힘(quote, 날) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(날 || '');
  if (!m) return false;
  const [y, mo, d] = [m[1], Number(m[2]), Number(m[3])];
  const 달글 = `${달[mo - 1]}[a-z]*\\.?`;
  const 꼴 = [
    `(?<!\\d)${y}\\s*(?:[-./]|년)\\s*0?${mo}\\s*(?:[-./]|월)\\s*0?${d}(?!\\d)`,
    `\\b${달글}\\s*0?${d}(?:st|nd|rd|th)?,?\\s*${y}(?!\\d)`,
    `(?<!\\d)0?${d}(?:st|nd|rd|th)?\\s+${달글},?\\s*${y}(?!\\d)`,
  ];
  const 글 = 그록.본문(quote || '');
  return 꼴.some((x) => new RegExp(x, 'i').test(글));
}

const AI말 = /\bAI\b|인공\s*지능|생성형|artificial intelligence|人工知能|人工智能/i;
/** 근거 쪽이 카드의 공식 공고 쪽 그 자체인가(넘기기 전 · 뒤 주소 어느 쪽이든). */
function 공식쪽인가(card, f) {
  const 공식 = 그록.주소(card.officialUrl || '');
  return Boolean(공식) && [f.sourceUrl, f.checkedUrl].some((u) => 그록.주소(u || '') === 공식);
}
const 마감확인 = (card, f) => 공식확인(card, f) && 날짜적힘(f.quote, card.deadline);
const AI금지확인 = (card, f) => 공식확인(card, f) && AI말.test(그록.본문(f.quote || '')) && 공식쪽인가(card, f);

/** 근거 주소가 하나라도 있나(카드 주소 · 공식 주소 · 사실의 근거 주소). */
export const 근거있나 = (card) => Boolean(card.url || card.officialUrl || card.facts?.some((f) => f.sourceUrl));

/**
 * 카드 하나의 1단계 결과 → { status: 'pending' | 'filtered' | 'expired' | null(그대로), reason, labels }.
 * null은 사람이 「안 씀」으로 고른 카드다(판정에 보내지 않고 다시 올리지 않는다).
 */
export function 일단계(card, { 오늘 }) {
  if (card.decision?.status === '안 씀') return { status: null, reason: null, labels: [] };
  if (!근거있나(card)) return { status: 'filtered', reason: '근거 주소가 하나도 없어요.', labels: [] };
  const labels = [];
  if (card.section === 'contest') {
    const 마감 = 사실(card, '마감');
    if (card.deadline && card.deadline < 오늘) {
      if (마감확인(card, 마감)) return { status: 'expired', reason: '공식 원문에서 확인한 마감이 지났어요.', labels };
      labels.push('마감이 지난 것으로 보이나 공식 원문에서 확인하지 못했어요.');
    }
    if (card.aiClause === 'prohibited') {
      if (AI금지확인(card, 사실(card, 'AI 조항'))) return { status: 'filtered', reason: '공식 원문이 생성형 AI 사용을 금지해요.', labels };
      labels.push('AI 사용 금지로 보이나 공식 원문에서 확인하지 못했어요.');
    }
  }
  return { status: 'pending', reason: null, labels };
}
