// 해외 콜드메일 발송 전 가드(2026-12-09, SYNK SHIFT 해외 B2B 리드).
//
// 나중에 영업 전용 도메인(예: trysynkshift.com)과 Zoho Mail을 붙여 해외 콜드메일을 보낼 때, 보내기 직전에 반드시 통과해야 하는 검사다.
// 지금은 도메인이 정해지지 않았으므로 allowedDomains가 비어 있어 언제나 DEDICATED_OUTBOUND_DOMAIN_REQUIRED로 막힌다(초안만 허용).
//
//  - 보내는 주소: synk.im과 그 서브도메인(본 도메인 평판 보호), gmail · naver 같은 무료 · 포털 메일(원장.mjs 공용도메인인가)은 막는다.
//    allowedDomains에 정확히 있는 전용 도메인만 허용한다(서브도메인도 따로 적어야 한다).
//  - 하루 상한: dailyCap은 15~30 사이 정수만 받는다(30 초과 금지). 오늘 보낸 수가 상한에 닿으면 막는다.
//  - 첫 메일(stage initial): 제목 · 본문에 링크(https?:// · www. · mailto: · 도메인 꼴)가 있으면 막고, 인사말 · 서명을 뺀 핵심 문단이
//    2~5줄 안이고 본문이 600자를 넘지 않아야 한다. 모르는 단계 이름은 가장 엄한 initial로 본다.
//  - 출처: fiverr.com · upwork.com(서브도메인 포함)에서 모은 리드는 막는다.
//
// 이 모듈은 네트워크를 부르지 않고 메일을 보내지 않는다. 검사 결과 { ok, problems }만 돌려준다.
//
// 시험: node --test tests/해외콜드메일가드.test.mjs
import { createRequire } from 'node:module';
import { 공용도메인인가 } from './원장.mjs';

const require = createRequire(import.meta.url);
const { 링크식: 초안링크식 } = require('../../lib/시프트리드초안틀.js');

export const 본도메인 = 'synk.im';
export const 상한범위 = Object.freeze({ 최소: 15, 최대: 30, 기본: 20 });
export const 첫메일한도 = Object.freeze({ 최소줄: 2, 최대줄: 5, 최대글자: 600 });
export const 마켓플레이스호스트 = Object.freeze(['fiverr.com', 'upwork.com']);

/** 문제 코드 → 사람이 읽는 까닭. */
export const 문제설명 = Object.freeze({
  INVALID_FROM_EMAIL: '보내는 주소 꼴이 틀렸습니다.',
  MAIN_DOMAIN_FORBIDDEN: 'synk.im 주소로는 해외 콜드메일을 보내지 않습니다.',
  FREE_MAIL_FORBIDDEN: '무료 · 포털 메일 주소로는 해외 콜드메일을 보내지 않습니다.',
  DEDICATED_OUTBOUND_DOMAIN_REQUIRED: '영업 전용 도메인이 정해져 허용 목록에 오르기 전까지는 초안만 만듭니다.',
  INVALID_DAILY_CAP: '하루 상한은 15~30 사이 정수여야 합니다.',
  INVALID_SENT_COUNT: '오늘 보낸 수를 읽지 못해 보내지 않습니다.',
  DAILY_CAP_EXCEEDED: '오늘 보낼 수 있는 양을 다 썼습니다.',
  FIRST_MAIL_LINK_FORBIDDEN: '첫 메일에는 링크를 넣지 않습니다.',
  FIRST_MAIL_EMPTY: '첫 메일 핵심 문단이 비었거나 너무 짧습니다.',
  FIRST_MAIL_TOO_LONG: '첫 메일 핵심 문단이 5줄 또는 600자를 넘습니다.',
  BLOCKED_MARKETPLACE: 'Fiverr · Upwork에서 모은 리드에는 보내지 않습니다.',
});

const 결과 = (problems) => {
  const 모음 = [...new Set(problems)];
  return { ok: 모음.length === 0, problems: 모음 };
};

// 보내는 주소: 이름 · 꺾쇠 없는 맨 주소 하나. 도메인 낱말은 영문 · 숫자 · 붙임표, 마지막 낱말은 영문 2자 이상.
const 주소꼴 = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@((?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63})$/i;
const 도메인정규 = (d) => String(d ?? '').trim().toLowerCase().replace(/^@/, '').replace(/\.$/, '');

/** 도메인이 해외 발송 금지인가 → 'MAIN_DOMAIN_FORBIDDEN' | 'FREE_MAIL_FORBIDDEN' | null. */
export function 해외발송금지도메인(domain) {
  const d = 도메인정규(domain);
  if (!d) return null;
  if (d === 본도메인 || d.endsWith(`.${본도메인}`)) return 'MAIN_DOMAIN_FORBIDDEN';
  if (공용도메인인가(d)) return 'FREE_MAIL_FORBIDDEN';
  return null;
}

/**
 * 보내는 주소 검사. 금지 도메인이 아니고 allowedDomains에 정확히 있는 전용 도메인일 때만 통과한다.
 * @param {{ fromEmail?: string, allowedDomains?: string[] }} p
 */
export function 허용전용도메인검사({ fromEmail, allowedDomains = [] } = {}) {
  const m = typeof fromEmail === 'string' ? 주소꼴.exec(fromEmail.trim()) : null;
  if (!m) return 결과(['INVALID_FROM_EMAIL']);
  const domain = 도메인정규(m[1]);
  const 금지 = 해외발송금지도메인(domain);
  if (금지) return 결과([금지]);
  const 허용 = new Set((Array.isArray(allowedDomains) ? allowedDomains : []).map(도메인정규).filter((d) => d && !해외발송금지도메인(d)));
  if (!허용.has(domain)) return 결과(['DEDICATED_OUTBOUND_DOMAIN_REQUIRED']);
  return 결과([]);
}

/**
 * 하루 상한 검사. dailyCap은 15~30 정수(기본 20). 오늘 보낸 수가 상한 이상이면 한 통 더 보낼 수 없다.
 * @param {{ sentTodayCount?: number, dailyCap?: number }} p
 */
export function 일일발송상한검사({ sentTodayCount, dailyCap = 상한범위.기본 } = {}) {
  if (!Number.isInteger(dailyCap) || dailyCap < 상한범위.최소 || dailyCap > 상한범위.최대) return 결과(['INVALID_DAILY_CAP']);
  if (!Number.isInteger(sentTodayCount) || sentTodayCount < 0) return 결과(['INVALID_SENT_COUNT']);
  if (sentTodayCount >= dailyCap) return 결과(['DAILY_CAP_EXCEEDED']);
  return 결과([]);
}

/** 첫 메일 링크 판별식(시프트리드초안틀.js의 단일 정본 상수를 그대로 공유 — 두 벌 불일치 방지). */
export const 링크식 = 초안링크식;
const 인사말식 = /^(?:hi|hello|hey|dear|greetings)\b.{0,80}$/i;
const 맺음말식 = /^(?:best|best regards|kind regards|warm regards|regards|cheers|thanks|thank you|many thanks|sincerely)\b[\s,.!]*$/i;

/**
 * 본문의 핵심 문단 줄(빈 줄 · 첫 인사말 · 맺음말부터 끝까지의 서명을 뺀 줄들).
 * @returns {string[]}
 */
export function 핵심문단줄(body) {
  const 줄들 = String(body ?? '').replace(/\r\n?/g, '\n').split('\n').map((x) => x.trim()).filter(Boolean);
  let 시작 = 0;
  if (줄들.length && 인사말식.test(줄들[0])) 시작 = 1;
  let 끝 = 줄들.length;
  for (let i = 줄들.length - 1; i >= 시작; i -= 1) if (맺음말식.test(줄들[i])) { 끝 = i; break; }
  return 줄들.slice(시작, 끝);
}

/**
 * 첫 메일 본문 검사. initial(또는 모르는 단계)이면 제목 · 본문의 링크를 막고 핵심 문단 2~5줄 · 본문 600자 이하를 본다.
 * 후속 단계(followup1 · followup2)는 링크와 최소 줄 수를 보지 않고, 비었거나 너무 긴 것만 막는다.
 * @param {{ subject?: string, body?: string, stage?: string }} p
 */
export function 첫메일본문검사({ subject, body, stage = 'initial' } = {}) {
  const 후속 = stage === 'followup1' || stage === 'followup2';
  const 본문 = typeof body === 'string' ? body : '';
  const 제목 = typeof subject === 'string' ? subject : '';
  const problems = [];
  if (!후속 && (링크식.test(본문) || 링크식.test(제목))) problems.push('FIRST_MAIL_LINK_FORBIDDEN');
  const 핵심 = 핵심문단줄(본문);
  if (!핵심.length || (!후속 && 핵심.length < 첫메일한도.최소줄)) problems.push('FIRST_MAIL_EMPTY');
  if (핵심.length > 첫메일한도.최대줄 || [...본문.trim()].length > 첫메일한도.최대글자) problems.push('FIRST_MAIL_TOO_LONG');
  return 결과(problems);
}

/** 리드 출처 검사: fiverr.com · upwork.com(서브도메인 포함) 주소가 하나라도 있으면 막는다. 문자열 하나나 배열을 받는다. */
export function 스크래핑출처차단검사(sourceUrl) {
  const 목록 = (Array.isArray(sourceUrl) ? sourceUrl : [sourceUrl]).filter((x) => typeof x === 'string' && x.trim());
  for (const v of 목록) {
    let 호스트 = '';
    try { 호스트 = new URL(v.trim()).hostname.toLowerCase().replace(/\.$/, ''); } catch { /* 주소가 아니면 글로 본다 */ }
    if (호스트 && 마켓플레이스호스트.some((h) => 호스트 === h || 호스트.endsWith(`.${h}`))) return 결과(['BLOCKED_MARKETPLACE']);
    if (/(?:^|[^a-z0-9-])(?:fiverr|upwork)\.com(?![a-z0-9-])/i.test(v)) return 결과(['BLOCKED_MARKETPLACE']);
  }
  return 결과([]);
}

/**
 * 네 검사를 한꺼번에 돌린다 → { ok, problems }. 네트워크 호출도, 자동 발송도 하지 않는다.
 * @param {{ fromEmail?: string, allowedDomains?: string[], sentTodayCount?: number, dailyCap?: number,
 *           subject?: string, body?: string, stage?: string, sourceUrl?: string|string[] }} params
 */
export function 해외콜드메일검사(params = {}) {
  const p = params && typeof params === 'object' ? params : {};
  return 결과([
    ...허용전용도메인검사({ fromEmail: p.fromEmail, allowedDomains: p.allowedDomains }).problems,
    ...일일발송상한검사({ sentTodayCount: p.sentTodayCount, ...(p.dailyCap === undefined ? {} : { dailyCap: p.dailyCap }) }).problems,
    ...첫메일본문검사({ subject: p.subject, body: p.body, ...(p.stage === undefined ? {} : { stage: p.stage }) }).problems,
    ...스크래핑출처차단검사(p.sourceUrl).problems,
  ]);
}
