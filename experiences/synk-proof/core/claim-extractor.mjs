// SYNK Proof 검증 대상 주장 추출 + 검색어 만들기 + 출처 3상태 판정
//
// - 검색어: 외부 검색 어댑터로 나가기 전에 pii-mask 9종 전체(회사명, 고객사명, 사업자번호, 대표 / 사람 이름, 이메일,
//   전화번호, 주민번호, 계좌번호, 주소)를 예외 없이 지운다. 끄는 옵션은 없다.
// - 출처 링크는 http:, https:만 받는다(javascript:, data:, file:, vbscript:, blob: 등 전면 차단).
// - 출처 3상태:
//   안전한 http(s) URL이 없으면 발췌문이 무엇이든 무조건 unverified다(가장 먼저 검사).
//   verified     : verdict === 'supported' + 안전 URL + evidenceSnippet 안의 핵심 수치, 연도 일치 + 방향(+/-) 비모순
//                  (최상급 낱말이 발췌에 들어 있다는 것만으로는 verified가 되지 않는다)
//   contradicted : verdict === 'contradicted' + 안전 URL, 또는 evidenceSnippet의 수치, 방향이 본문 주장과 정면 모순,
//                  또는 최상급 주장을 발췌가 정면으로 부정(아닙니다, 아니며, 아니다, 못)
//   unverified   : 그 밖의 모든 경우(오프라인 1차 기본값, 발췌 불충분, 다른 지표의 수치)

import { mask } from './pii-mask.mjs';
import { extractFacts } from './fact-lock.mjs';

export const SOURCE_STATUS = Object.freeze({ VERIFIED: 'verified', CONTRADICTED: 'contradicted', UNVERIFIED: 'unverified' });
export const SOURCE_LABEL = Object.freeze({ verified: '출처 확인됨', contradicted: '출처와 불일치', unverified: '출처 확인 필요' });
export const MAX_QUERY_CHARS = 120;

/* 최상급: 11위, 21위는 아니고(숫자 비경계), 최고경영자, 최고기온, 최대한, 유일하게 같은 직책, 측정명, 부사는 뺀다 */
export const SUPERLATIVE = /최초|최대(?!한|치)|최고(?!경영자|기온|기록|치|위원|책임자|재무|기술|운영)|유일(?!하게)|(?<!\d)1위/;
const NEGATION = /아닙니다|아니며|아니다|아니라|아닌|못(?:했|한|하|합)|없(?:습니다|다|으며)/;

/**
 * http(s) 절대 URL만 안전하다. 앞뒤 빈칸, 제어 문자, 계정 정보(user:pass@)가 있으면 거부한다.
 */
export function isSafeHttpUrl(value) {
  if (typeof value !== 'string') return false;
  if (!value || value.length > 2048) return false;
  if (/[\s\u0000-\u001f\u007f\u2028\u2029]/.test(value)) return false;
  if (!/^https?:\/\//i.test(value)) return false;
  let u;
  try { u = new URL(value); } catch { return false; }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
  if (!u.hostname) return false;
  if (u.username || u.password) return false;
  return true;
}

/** 문장에서 연도(4자리)만 뽑는다 */
function yearsOf(dates) {
  const out = [];
  for (const d of dates) {
    const m = /^(\d{4})/.exec(d);
    if (m) out.push(m[1]);
  }
  return out;
}

/**
 * 세그먼트 중 확인할 주장(수치, 연도, 최상급 표현이 든 문장)을 뽑는다.
 * @returns {{ id:string, sid:string, text:string, keys:string[], years:string[], status:string, label:string }[]}
 */
export function extractClaims(segments) {
  const claims = [];
  for (const seg of segments || []) {
    const f = extractFacts(seg.text);
    const keys = f.nums.filter((n) => n.unit).map((n) => n.core);
    const years = yearsOf(f.dates);
    const superlative = SUPERLATIVE.test(seg.text);
    if (!keys.length && !years.length && !superlative) continue;
    claims.push({
      id: `c${claims.length + 1}`,
      sid: seg.sid,
      text: seg.text,
      keys,
      years,
      status: SOURCE_STATUS.UNVERIFIED,
      label: SOURCE_LABEL.unverified,
    });
  }
  return claims;
}

/**
 * 외부 검색어. 9종 개인정보를 예외 없이 지운다(가림 토큰째 지움). 옵션 없음.
 */
/* 검색어에서 지키는 조각: 날짜(2024. 12. 31., 2025-12-31)와 퍼센트(15%). 식별 번호 안전망이 이들을 한 덩어리로 지우지 않게 한다 */
const PROTECT_RE = /(?<![\d-])\d{4}[ \t]?[.\-/][ \t]?\d{1,2}[ \t]?[.\-/][ \t]?\d{1,2}(?![\d-])\.?|(?<![\d.])\d{1,3}(?:\.\d{1,3})?[ \t]?(?:%p|%|퍼센트)/g;
const toLetters = (n) => { let s = ''; do { s = String.fromCharCode(97 + (n % 26)) + s; n = Math.floor(n / 26); } while (n > 0); return s; };

export function buildSearchQuery(text) {
  // 옵션 인자는 받지 않는다(넘겨도 무시된다). 9종 가림은 끌 수 없다.
  const { masked, prefix } = mask(String(text ?? ''));
  const tokenRe = new RegExp(`${prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}:[가-힣]{1,8}:\\d{1,5}⟫`, 'g');
  let q = masked.replace(tokenRe, ' ');
  // 날짜, 퍼센트를 잠시 글자 자리표로 바꿔 둔다(자리표에는 숫자가 없다)
  const kept = [];
  q = q.replace(PROTECT_RE, (m) => { kept.push(m); return ` \uE000${toLetters(kept.length - 1)}\uE001 `; });
  // 이중 안전망: 남은 메일꼴, URL, 식별 번호꼴(구분자 없는 9자리 이상, 전화, 계좌, 사업자, 주민번호꼴)을 지운다
  q = q
    .replace(/\S{1,64}@\S{1,255}/g, ' ')
    .replace(/(?:https?:\/\/|www\.)\S{1,2048}/gi, ' ')
    .replace(/\d{9,}/g, ' ')
    .replace(/\+?\(?\d[\d \t().-]{7,40}\d/g, (m) => (m.replace(/\D/g, '').length >= 9 ? ' ' : m))
    .replace(/\uE000([a-z]{1,4})\uE001/g, (m, k) => { let n = 0; for (const c of k) n = n * 26 + (c.charCodeAt(0) - 97); return kept[n] ?? ' '; })
    .replace(/[\uE000\uE001]/g, ' ')
    .replace(/(?:\(주\)|㈜|주식회사|유한회사)/g, ' ')
    .replace(/[⟪⟫]/g, ' ')
    .replace(/[“”"'‘’「」『』()[\]{}<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return [...q].slice(0, MAX_QUERY_CHARS).join('').trim();
}

/** 두 앵커가 같은 지표인가: 한쪽이 비었으면 판단할 수 없어 같은 것으로 본다. 둘 다 있으면 낱말 하나라도 겹쳐야 같다 */
function sameMetric(a, b) {
  if (!a || !b) return true;
  const wa = new Set(String(a).split(/\s+/));
  return String(b).split(/\s+/).some((w) => wa.has(w));
}

/** fact-lock 방향 문자열(+, -, neg+, 「명사 부호:서술어 방향」 +:-)을 { noun, verb }로 나눈다 */
export function splitDir(dir) {
  const d = String(dir || '');
  const i = d.indexOf(':');
  return i < 0 ? { noun: '', verb: d } : { noun: d.slice(0, i), verb: d.slice(i + 1) };
}
/* 방향 정책: 양쪽 모두 서술어 방향이 있는데 반대이거나, 양쪽 모두 지표 명사 부호가 있는데 반대일 때만 불일치다.
 * 한쪽에만 명사 부호가 있으면(주장 「영업이익이 20% 증가」 +:+ ↔ 발췌 「전년 대비 20% 증가」 +) 서술어 방향이 같을 때 일치로 본다 */
function dirOppose(a, b) {
  const x = splitDir(a);
  const y = splitDir(b);
  return Boolean((x.verb && y.verb && x.verb !== y.verb) || (x.noun && y.noun && x.noun !== y.noun));
}
function dirAgree(a, b) {
  if (a === b) return true;
  const x = splitDir(a);
  const y = splitDir(b);
  return Boolean(x.verb && x.verb === y.verb && !dirOppose(a, b));
}

/**
 * 발췌문(evidenceSnippet)과 주장 문장의 수치, 연도, 방향을 대조한다.
 * @returns {{ hasKeys:boolean, match:boolean, contradiction:boolean, reason:string }}
 */
export function compareSnippet(claimText, snippet) {
  const a = extractFacts(String(claimText ?? ''));
  const b = extractFacts(String(snippet ?? ''));
  const aNums = a.nums.filter((n) => n.unit);
  const bNums = b.nums.filter((n) => n.unit);
  const aYears = yearsOf(a.dates);
  const bYears = yearsOf(b.dates);
  const hasKeys = aNums.length + aYears.length > 0;
  let contradiction = false;
  let reason = '';
  let match = hasKeys;
  const aCores = new Set(aNums.map((n) => n.core));
  for (const n of aNums) {
    const same = bNums.filter((x) => x.core === n.core);
    if (!same.length) {
      match = false;
      // 같은 단위의 다른 수치만 있으면 정면 모순(40% ↔ 4%).
      // 단, 주장의 다른 수치와 이미 맞은 발췌 수치(20%에서 40%로 ↔ 40% 기록)와 다른 지표(매출 ↔ 비용)의 수치는 모순 후보에서 뺀다
      const rivals = bNums.filter((x) => x.unit === n.unit && !aCores.has(x.core) && sameMetric(n.anchor, x.anchor));
      if (rivals.length) { contradiction = true; reason = 'VALUE'; }
      continue;
    }
    if (n.direction) {
      const agree = same.some((x) => dirAgree(n.direction, x.direction));
      const oppose = same.some((x) => dirOppose(n.direction, x.direction));
      if (oppose && !agree) { contradiction = true; match = false; reason = 'DIRECTION'; }
      else if (!agree) match = false; // 발췌에 방향이 없으면 확인되지 않은 것으로 둔다
    }
  }
  for (const y of aYears) if (!bYears.includes(y)) match = false;
  return { hasKeys, match: match && !contradiction, contradiction, reason };
}

/**
 * 외부 검증 어댑터 결과를 3상태로 판정한다.
 * @param {{text:string}} claim
 * @param {{ verdict?:string, sourceUrl?:string, evidenceSnippet?:string } | null | undefined} result
 * @returns {{ status:string, label:string, sourceUrl:string|null, reason:string }}
 */
export function classifySource(claim, result) {
  const r = result && typeof result === 'object' ? result : {};
  // 계약서 2.1절: 안전한 http(s) 출처 링크가 없으면 발췌문 내용과 상관없이 무조건 확인 필요
  if (!isSafeHttpUrl(r.sourceUrl)) {
    return { status: SOURCE_STATUS.UNVERIFIED, label: SOURCE_LABEL.unverified, sourceUrl: null, reason: r.verdict || r.sourceUrl ? 'UNSAFE_URL' : 'OFFLINE' };
  }
  const sourceUrl = new URL(r.sourceUrl).href;
  const out = (status, reason) => ({ status, label: SOURCE_LABEL[status], sourceUrl, reason });
  const snippet = typeof r.evidenceSnippet === 'string' ? r.evidenceSnippet : '';
  const cmp = snippet ? compareSnippet(claim && claim.text, snippet) : { hasKeys: false, match: false, contradiction: false, reason: '' };
  if (cmp.contradiction) return out(SOURCE_STATUS.CONTRADICTED, `SNIPPET_${cmp.reason}`);
  if (r.verdict === 'contradicted') return out(SOURCE_STATUS.CONTRADICTED, 'VERDICT');
  // 최상급 주장을 발췌가 정면으로 부정하면 불일치(업계 최초가 아닙니다)
  const word = claim && typeof claim.text === 'string' ? (claim.text.match(SUPERLATIVE) || [''])[0] : '';
  if (word && snippet.includes(word) && NEGATION.test(snippet)) return out(SOURCE_STATUS.CONTRADICTED, 'SNIPPET_NEGATION');
  if (r.verdict === 'supported' && cmp.hasKeys && cmp.match && !NEGATION.test(snippet)) return out(SOURCE_STATUS.VERIFIED, 'MATCH');
  return out(SOURCE_STATUS.UNVERIFIED, r.verdict ? 'NO_EVIDENCE' : 'OFFLINE');
}
