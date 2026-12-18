// 1단계 거르기(설계 6-7 3, 코드): 사람이 「안 씀」으로 고른 것(별칭 포함)은 다시 추천하지 않고, 근거 주소가 하나도 없는 것은 거른다.
// 코드가 내용으로 스스로 거르는 것은 마감 칸(공모전 · 강사 모집)의 「지남」 하나다. 마감이 이틀 넘게 지났고(아래 일단계), 그 마감 사실이 공식 원문에서 「확인됨」이며,
// 인용이 아래 닫힌 낱말로만 되어 있을 때만 「지남」으로 둔다(줄을 지우지 않고, 바퀴마다 다시 재므로 다음 수집이 새 마감을 가져오면 풀린다).
// 그 밖의 문장은 모두 「확인 필요」 딱지를 달고 판정(GPT)으로 간다 — 놓쳐도 드는 것은 판정 한 번이다.
// AI 사용 금지는 코드가 거르지 않는다. 금지의 대상(지원자의 AI 사용인가, 저작권 침해인가)과 범위는 정규식으로 가를 수 없어서,
// 딱지만 달고(공식 공고 쪽에서 확인한 인용이 있는지를 함께 적는다) 판정이 AI 조항 인용을 직접 읽는다(판정.mjs 눈가림).
import { createRequire } from 'node:module';
import { 공식원문인가, 여럿이쓰는곳인가 } from './근거확인.mjs';
import { 마감칸들 } from './바탕.mjs';

const require = createRequire(import.meta.url);
const 그록 = require('../../lib/grok-contests.cjs');

const 사실 = (card, 이름) => card.facts?.find((f) => f.name === 이름) || null;

/** 근거 쪽이 카드의 공식 공고 쪽 그 자체인가(넘기기 전 · 뒤 주소 어느 쪽이든). */
function 공식쪽인가(card, f) {
  const 공식 = 그록.주소(card.officialUrl || '');
  return Boolean(공식) && [f.sourceUrl, f.checkedUrl].some((u) => 그록.주소(u || '') === 공식);
}

/** 공식 주소와 같은 사이트에서 확인했나. 네이버 블로그처럼 여럿이 쓰는 곳은 공식 공고 쪽 그 자체여야 한다(남이 옮겨 적은 글을 공식으로 치지 않게). */
const 공식확인 = (card, f) => Boolean(f) && f.check === '확인됨' && 공식원문인가(card, f.checkedUrl || f.sourceUrl)
  && (!여럿이쓰는곳인가(card.officialUrl) || 공식쪽인가(card, f));

/**
 * 사실의 인용을 공식 원문에서 확인했나(1단계 딱지와 판정 묶음의 official이 함께 쓴다). 공식 주소와 같은 사이트에서 확인한 것이고,
 * AI 조항은 같은 사이트의 작년 공고일 수 있어 공식 공고 쪽 자체에서 확인했을 때만 참이다(마감은 인용의 연도로 가린다).
 */
export const 공식근거인가 = (card, f) => 공식확인(card, f) && (f.name !== 'AI 조항' || 공식쪽인가(card, f));

const 달 = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
/** 그 날짜(YYYY-MM-DD)를 연도까지 적은 꼴들: 2026-11-30 · 2026. 11. 30. · 2026년 11월 30일 · Nov 30, 2026 · 30 November 2026. */
function 날짜꼴들(날) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(날 || '');
  if (!m) return null;
  const [y, mo, d] = [m[1], Number(m[2]), Number(m[3])];
  const 달글 = `${달[mo - 1]}[a-z]*\\.?`;
  return [
    `(?<!\\d)${y}\\s*(?:[-./]|년)\\s*0?${mo}\\s*(?:[-./]|월)\\s*0?${d}(?!\\d)`,
    `\\b${달글}\\s*0?${d}(?:st|nd|rd|th)?,?\\s*${y}(?!\\d)`,
    `(?<!\\d)0?${d}(?:st|nd|rd|th)?\\s+${달글},?\\s*${y}(?!\\d)`,
  ];
}
/** 인용에 그 날짜(YYYY-MM-DD)가 연도까지 적혔나. */
export function 날짜적힘(quote, 날) {
  const 꼴 = 날짜꼴들(날);
  if (!꼴) return false;
  const 글 = 그록.본문(quote || '');
  return 꼴.some((x) => new RegExp(x, 'i').test(글));
}

// 마감 인용의 닫힌 낱말 — 인용 전체가 (1) 카드의 마감 날짜 하나, 또는 그 날짜로 끝나는 기간 하나와 (2) 요일 · 시각 · 시간대와 (3) 아래 낱말만으로
// 되어 있고, 그 안에 내는 일의 말(접수 · 제출 · applications …)과 끝나는 말(마감 · 까지 · due …, 기간이면 없어도 된다)이 다 있을 때만 참이다.
// 다른 낱말이 하나라도 있으면(환불 · 1차 · 연장 · 않습니다 · payment · early · not …) 무엇의 날짜인지 코드가 가르지 않고 판정이 읽는다.
// 공식 인용이 실제 접수 마감과 다른 경우(같은 쪽의 다른 항목, 다른 곳에 적힌 연장)는 인용 한 토막으로 가를 수 없어 한계로 둔다.
const 달이름 = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?![a-z])\\.?';
const 아무날짜 = new RegExp([
  '(?<!\\d)\\d{4}\\s*(?:[-./]|년)\\s*\\d{1,2}\\s*(?:[-./]|월)\\s*\\d{1,2}(?!\\d)(?:\\s*일(?!요일))?',
  `\\b${달이름}\\s*\\d{1,2}(?:st|nd|rd|th)?,?\\s*\\d{4}(?!\\d)`,
  `(?<!\\d)\\d{1,2}(?:st|nd|rd|th)?\\s+${달이름},?\\s*\\d{4}(?!\\d)`,
].join('|'), 'gi');
const 시각들 = new RegExp([
  '(?:utc|gmt)\\s*[+-]\\s*\\d{1,2}(?::\\d{2})?',
  '(?<!\\d)\\d{1,2}\\s*:\\s*\\d{2}(?:\\s*:\\s*\\d{2})?',
  '(?<!\\d)\\d{1,2}\\s*시(?:\\s*\\d{1,2}\\s*분)?',
  '(?<!\\d)\\d{1,2}(?=\\s*[ap]\\.?\\s?m\\b)',
  '\\b[ap]\\.\\s?m\\.?',
].join('|'), 'gi');
const 범위말 = /^\s*(?:부터|[~〜∼\-–—]|to|until|through)\s*$/i;
const 내는말 = '접수|신청|제출|응모|원서|모집';
const 한글낱말 = new RegExp(`^(?:(?:${내는말}|참가|마감|기한|기간|시한|일시|일자|날짜|일)+(?:은|는|까지|입니다|합니다|받습니다)?|까지|입니다|합니다|받습니다|가능(?:합니다)?`
  + '|(?:[월화수목금토일])(?:요일)?|오전|오후|자정|정오|한국|시간)$');
const 영어낱말 = new RegExp('^(?:the|for|of|is|are|by|on|at|must|be|received|submitted|accepted|applications?|submissions?|submission|entry|entries|registrations?'
  + '|deadline|due|date|close[sd]?|closing|period|midnight|noon|am|pm|kst|utc|gmt|korea|time'
  + '|mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:rs?(?:day)?)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)$', 'i');
const 내는일 = new RegExp(`${내는말}|\\b(?:applications?|submissions?|entry|entries|registrations?)\\b`, 'i');
// 날짜의 이름표가 되는 말(접수일 · 마감일 · 제출 기한 …). 요일(월요일 · 일)은 아니다.
const 이름말 = /^(?!.*요일$)(?:.+일|.*(?:일시|일자|날짜|기한|시한|기간))$/;
const 끝나는일 = /마감|기한|시한|까지|\b(?:deadline|due|by|close[sd]?|closing)\b/i;

/** 인용이 닫힌 낱말로만 되어 있고, 카드의 마감 날짜(YYYY-MM-DD)를 연도까지 적은 접수 마감인가. */
export function 마감인용(quote, 날) {
  const 꼴들 = 날짜꼴들(날);
  if (!꼴들) return false;
  const 글 = 그록.본문(quote || '').replace(시각들, ' ');
  const 날짜들 = [...글.matchAll(아무날짜)].map((m) => ({ s: m.index, e: m.index + m[0].length, 글: m[0] }));
  const 마감 = 날짜들.at(-1);
  if (!마감 || 날짜들.length > 2 || !꼴들.some((x) => new RegExp(x, 'i').test(마감.글))) return false;
  let 앞 = 글.slice(0, 날짜들[0].s);
  const 뒤 = 글.slice(마감.e);
  if (날짜들.length === 2) {
    // 두 날짜 사이는 요일과 이음말(부터 · ~ · until)뿐이어야 기간 하나다. 기간 앞의 from은 뺀다.
    if (!범위말.test(글.slice(날짜들[0].e, 마감.s).replace(/\(\s*[월화수목금토일](?:요일)?\s*\)|[.,]/g, ' '))) return false;
    앞 = 앞.replace(/\bfrom\s*$/i, ' ');
  }
  // ~는 가르지 않고 낱말로 남겨 거짓이 되게 한다(끝이 잘린 기간 「2026. 11. 30. ~」의 첫날은 마감이 아니다).
  const 나누기 = (x) => x.split(/[\s.,:;()[\]「」『』'"“”‘’\-–—/*•·※]+/).filter(Boolean);
  const 앞말 = 나누기(앞), 뒤말 = 나누기(뒤), 낱말들 = [...앞말, ...뒤말];
  // 이름표는 날짜 앞에 하나뿐이어야 한다 — 「접수일: 2026-11-30 / 마감일: —」처럼 또 있으면 그 날짜가 마감인지 코드가 가르지 않는다.
  if (뒤.includes(':') || 앞.split(':').length > 2 || 뒤말.some((w) => 이름말.test(w)) || 앞말.filter((w) => 이름말.test(w)).length > 1) return false;
  if (!낱말들.every((w) => 한글낱말.test(w) || 영어낱말.test(w))) return false;
  const 말 = 낱말들.join(' ');
  return 내는일.test(말) && (날짜들.length === 2 || 끝나는일.test(말));
}

/** 근거 주소가 하나라도 있나(카드 주소 · 공식 주소 · 사실의 근거 주소). */
export const 근거있나 = (card) => Boolean(card.url || card.officialUrl || card.facts?.some((f) => f.sourceUrl));

/** 서울 날짜(YYYY-MM-DD)의 하루 앞. */
export const 전날 = (날) => new Date(Date.parse(날) - 24 * 3600e3).toISOString().slice(0, 10);

/**
 * 카드 하나의 1단계 결과 → { status: 'pending' | 'filtered' | 'expired' | null(그대로), reason, labels }.
 * null은 사람이 「안 씀」으로 고른 카드다(판정에 보내지 않고 다시 올리지 않는다).
 */
export function 일단계(card, { 오늘 }) {
  if (card.decision?.status === '안 씀') return { status: null, reason: null, labels: [] };
  if (!근거있나(card)) return { status: 'filtered', reason: '근거 주소가 하나도 없어요.', labels: [] };
  const labels = [];
  if (마감칸들.includes(card.section)) {
    const 마감 = 사실(card, '마감');
    if (card.deadline && card.deadline < 오늘) {
      // 공식 원문에서 확인한 인용에 그 마감 날짜가 연도까지 적혔으면 「확인은 했으나 낱말 밖」, 아니면 「확인하지 못함」이다.
      if (!공식근거인가(card, 마감) || !날짜적힘(마감.quote, card.deadline)) labels.push('마감이 지난 것으로 보이나 공식 원문에서 확인하지 못했어요.');
      else if (!마감인용(마감.quote, card.deadline)) labels.push('마감이 지난 것으로 보이나, 공식 원문의 인용만으로는 그 날짜가 접수 마감인지 가를 수 없어요.');
      // 마감 다음 날(서울)까지는 다른 나라 시각으로 아직 열려 있을 수 있어 그대로 둔다(지구에서 가장 늦은 시간대도 서울보다 21시간 늦다).
      else if (card.deadline < 전날(오늘)) return { status: 'expired', reason: '공식 원문에서 확인한 마감이 지났어요.', labels };
    }
  }
  if (card.section === 'contest') {
    if (card.aiClause === 'prohibited') {
      labels.push(공식근거인가(card, 사실(card, 'AI 조항'))
        ? 'AI 사용 금지로 보여요(공식 공고 쪽에서 인용을 확인했어요). 무엇을 금지하는지는 판정이 인용을 읽고 가려요.'
        : 'AI 사용 금지로 보이나 공식 원문에서 확인하지 못했어요.');
    }
  }
  return { status: 'pending', reason: null, labels };
}
