// SYNK Filter 특징 꾸러미 추출 (WaveC v0.6 2.1절 extractFeatures)
// - 본문은 이 함수 안에서만 쓰고 밖으로 내보내지 않는다. 돌려주는 것은 특징 꾸러미뿐이다.
// - terms: 글자 위치(firstPos) 없이 { term, zones, count } 상위 120개
// - lede: min(160자, 원문 15%) + 64비트 ledeSimHash
// - factSentences: 외부 기사 · thirdParty 글은 원문 250자 이상, 전체 15% 이내, 최대 3개 각 60자. 직접 메모(thirdParty:false text)는 80자 이상
// - meta_only · nosnippet · 외부 250자 미만 · youtube는 본문을 넣지 않고 title · siteName만 처리한다.
// 서버 · 브라우저 · PC 공용. DOM · Node 의존 없음.

import { maskFilterText, sha256Hex } from '../vendor/synk-pii-rules.mjs';

export const TERM_CAP = 120;
export const COTERM_CAP = 32;
export const FACT_MAX = 3;
export const FACT_CHARS = 60;
export const LEDE_MAX = 160;
export const EXTERNAL_MIN_BODY = 250;
export const MEMO_MIN_BODY = 80;
/** 본문을 쓰지 않는 짧은 제3자 글의 고정 표시 제목(원문을 옮기지 않는다) */
export const PASTE_TITLE = '붙여 넣은 글';

// ── 낱말 모형: NFKC, 소문자, 닫힌 조사 목록 떼기, 한글 2 · 3-gram, 영어 낱말, 숫자 ──
const JOSA = ['으로부터', '에서부터', '까지는', '에게서', '으로는', '으로써', '으로서', '에서는', '에서도', '이라는', '이라고', '라는', '라고', '에서', '에게', '으로', '까지', '부터', '처럼', '보다', '마저', '조차', '이나', '이며', '하고', '한테', '께서', '은', '는', '이', '가', '을', '를', '의', '에', '와', '과', '도', '만', '로', '나', '며', '께'];
const STOP = new Set(['그리고', '하지만', '그러나', '또한', '이번', '지난', '오늘', '내일', '관련', '대한', '대해', '통해', '위해', '있다', '없다', '했다', '한다', '하는', '있는', '없는', '것이', '것은', '수도', '등의', '때문', '이런', '저런', '그런', '모든', '여러', '정도', '경우', '이후', '이전', '현재', '기자', '뉴스', '합니다', '입니다', '있습니다', '했습니다', '됩니다', '된다', '되는', '되어',
  'the', 'a', 'an', 'of', 'to', 'in', 'on', 'and', 'or', 'for', 'is', 'are', 'was', 'be', 'by', 'with', 'at', 'as', 'it', 'this', 'that', 'from', 'will', 'has', 'have', 'its', 'new']);

export function normText(s) {
  return String(s ?? '').normalize('NFKC').toLowerCase();
}
export function stripJosa(word) {
  for (const j of JOSA) if (word.length > j.length + 1 && word.endsWith(j)) return word.slice(0, -j.length);
  return word;
}
/** 한 덩이 글 → 낱말 목록(중복 포함). 한글 낱말은 조사를 떼고, 4자 이상이면 2 · 3-gram도 붙인다. */
export function termsOf(text) {
  const out = [];
  const s = normText(text).replace(/\[[^\]]{1,12}\s[0-9a-z]{1,3}\]/g, ' ');
  for (const m of s.matchAll(/[가-힣]+|[a-z][a-z0-9+#.-]*[a-z0-9+#]|[a-z]|\d+(?:[.,]\d+)*%?/g)) {
    let w = m[0];
    if (/^[가-힣]+$/.test(w)) {
      w = stripJosa(w);
      if (w.length < 2 || STOP.has(w)) continue;
      out.push(w);
      if (w.length >= 4) {
        for (let i = 0; i + 2 <= w.length; i += 1) out.push(w.slice(i, i + 2));
        for (let i = 0; i + 3 <= w.length; i += 1) out.push(w.slice(i, i + 3));
      }
    } else if (/^\d/.test(w)) {
      out.push(w.replace(/,/g, ''));
    } else {
      if (w.length < 2 || STOP.has(w)) continue;
      out.push(w);
    }
  }
  return out;
}
/** 명사 근사: 조사를 뗀 한글 낱말(2자 이상)과 영어 낱말. 문장 공출현 coTerms에 쓴다. */
export function nounsOf(text) {
  const seen = new Set();
  const out = [];
  for (const m of normText(text).matchAll(/[가-힣]+|[a-z][a-z0-9+#.-]*[a-z0-9+#]/g)) {
    let w = m[0];
    if (/^[가-힣]+$/.test(w)) w = stripJosa(w);
    if (w.length < 2 || STOP.has(w) || seen.has(w)) continue;
    seen.add(w);
    out.push(w);
  }
  return out;
}

// ── 행동 사전 (relevance-scorer와 공유) ──
export const ACTION_DICT = Object.freeze({
  opportunity: ['출시', '공개', '베타', '신청', '모집', '지원사업', '공모', '무료', '인하', '신규 기능', '신기능', '연동', '오픈', '할인', 'api', 'launch', 'launches', 'release', 'released', 'free tier', 'beta'],
  risk: ['규제', '법안', '시행', '개정', '금지', '의무화', '과징금', '소송', '중단', '종료', '인상', '유출', '취약점', '약관 변경', '약관', 'deprecation', 'deprecated', 'ban', 'breach', 'regulation'],
  evidence: ['조사', '연구', '보고서', '통계', '데이터', '사례', '실험', '설문', 'benchmark', 'survey', 'report', 'study'],
});
export function actionKindsIn(text) {
  const s = normText(text);
  const kinds = [];
  for (const [kind, words] of Object.entries(ACTION_DICT)) {
    if (words.some((w) => (/^[a-z ]+$/.test(w) ? new RegExp(`(?<![a-z])${w}(?![a-z])`).test(s) : s.includes(w)))) kinds.push(kind);
  }
  return kinds;
}
export const ACTION_TERMS = Object.freeze(new Set(Object.values(ACTION_DICT).flat().map((w) => w.replace(/\s+/g, ''))));

// ── 고위험 조언 (매수 · 매도 · 투자 · 복용 · 처방 권유, 소송 결과 단정) ──
export const HIGH_RISK_RE = /(?:매수|매도)[^.!?\n]{0,20}?(?:추천|권유|하세요|해야)|투자[^.!?\n]{0,20}?(?:권유|추천)|(?:복용|처방)[^.!?\n]{0,20}?(?:추천|권장|권유|하세요)|(?:승소|패소)[^.!?\n]{0,20}?(?:확실|보장|단정)|(?:매수|매도|투자|매입|손절|익절)\s*(?:하세요|하십시오|하라|해야|할 것을 권|를 권|을 권|를 추천|을 추천|추천합니다|적기)|(?:사세요|파세요|사야 합니다|팔아야 합니다|담으세요)|(?:복용|투약|섭취)\s*(?:하세요|하십시오|하라|해야|을 권|를 권)|처방\s*(?:받으세요|하세요|을 받아야|해야)|(?:승소|패소|무죄|유죄)\s*(?:합니다|할 것입니다|가 확실|이 확실|는 확실|은 확실|를 장담|을 장담)|(?:반드시|무조건)\s*(?:이깁니다|오릅니다|내립니다)|buy now|sell now|you should (?:buy|sell|invest|take)/i;
export const isHighRisk = (s) => HIGH_RISK_RE.test(String(s ?? ''));

// ── 광고 고지, 판촉, AI 상투구 (dedupe와 공유) ──
/* 주제어 「광고 시장 동향」은 고지가 아니다: 괄호 표지 또는 분명한 고지 문구만 본다 */
export const PROMO_DISCLOSURE_RE = /[[(【<]\s*(?:유료\s?)?(?:광고|협찬|AD|PR)\s*[\])】>]|^\s*(?:광고|협찬)\s*(?:[)|:：]|$)|유료\s?광고|(?:광고|협찬)\s?(?:입니다|이며|임(?![가-힣])|글(?![가-힣])|글입니다|포함|표시|비를)|협찬을?\s?(?:받|제공)|소정의 (?:원고료|수수료|대가)|제공받아 작성|보도자료|sponsored|#(?:ad|광고|협찬)(?![a-z가-힣])/i;
export const PROMO_VOCAB = Object.freeze(['특가', '쿠폰', '증정', '최저가', '사전예약', '혜택']);
export const AI_FILLER = Object.freeze(['결론적으로', '요약하자면', '종합하면', '궁극적으로', '혁신적인', '획기적인', '혁명적인', '시너지', '게임 체인저', '패러다임', '새로운 지평', '여정', '살펴보겠습니다', '알아보겠습니다', '살펴보도록', '중요합니다', '한 단계 더', '눈여겨볼', '주목할 만한', '좋은 질문입니다']);

// ── 64비트 SimHash (글자 3-gram, FNV-1a 64) ──
const FNV_OFF = 0xcbf29ce484222325n, FNV_PRIME = 0x100000001b3n, MASK64 = (1n << 64n) - 1n;
function fnv64(s) {
  let h = FNV_OFF;
  for (const ch of s) { h ^= BigInt(ch.codePointAt(0)); h = (h * FNV_PRIME) & MASK64; }
  return h;
}
export function gramsOf(text, n = 3) {
  const s = normText(text).replace(/[\s\p{P}\p{S}]+/gu, '');
  const out = [];
  for (let i = 0; i + n <= s.length; i += 1) out.push(s.slice(i, i + n));
  if (!out.length && s.length) out.push(s);
  return out;
}
export function simHash64(text) {
  const grams = gramsOf(text, 3);
  if (!grams.length) return null;
  const v = new Array(64).fill(0);
  for (const g of grams) {
    const h = fnv64(g);
    for (let i = 0; i < 64; i += 1) v[i] += (h >> BigInt(i)) & 1n ? 1 : -1;
  }
  let out = 0n;
  for (let i = 0; i < 64; i += 1) if (v[i] > 0) out |= 1n << BigInt(i);
  return out.toString(16).padStart(16, '0');
}
export function hamming(a, b) {
  if (!a || !b) return 64;
  let x = BigInt(`0x${a}`) ^ BigInt(`0x${b}`), c = 0;
  while (x) { c += Number(x & 1n); x >>= 1n; }
  return c;
}
export function jaccard(a, b) {
  const A = new Set(a), B = new Set(b);
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const x of A) if (B.has(x)) inter += 1;
  return inter / (A.size + B.size - inter);
}

// ── HTML 메타 읽기 ──
const attr = (tag, name) => new RegExp(`(?<![-\\w])${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag)?.slice(2).find((x) => x !== undefined) ?? null;
/** 유효한 유니코드 스칼라 값(0..0x10FFFF, 서로게이트 제외)만 글자로 바꾸고, 아니면 U+FFFD로 둔다. */
function codePointOr(cp, raw) {
  if (!Number.isFinite(cp) || cp < 0 || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff)) return raw ? '\uFFFD' : '';
  return String.fromCodePoint(cp);
}
export function decodeEntities(s) {
  return String(s ?? '').replace(/&#(\d+);/g, (m, n) => codePointOr(Number(n), m)).replace(/&#x([0-9a-f]+);/gi, (m, n) => codePointOr(parseInt(n, 16), m))
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
}
const stripTags = (s) => decodeEntities(String(s).replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

export function readHtmlMeta(html) {
  const s = String(html ?? '');
  const meta = {};
  const robotsParts = [];
  for (const tag of s.match(/<meta\b[^>]*>/gi) || []) {
    const k = (attr(tag, 'property') || attr(tag, 'name') || '').toLowerCase();
    const v = attr(tag, 'content');
    if (!k || v == null) continue;
    // robots · googlebot은 여러 태그를 쉼표로 모두 합친다(둘째 태그의 nosnippet · noindex도 지킨다).
    if (k === 'robots' || k === 'googlebot') { robotsParts.push(decodeEntities(v).trim()); continue; }
    if (!(k in meta)) meta[k] = decodeEntities(v).trim();
  }
  let canonical = null;
  for (const tag of s.match(/<link\b[^>]*>/gi) || []) if (/\brel\s*=\s*["']?canonical/i.test(tag)) { canonical = attr(tag, 'href'); break; }
  let ld = null;
  let paywalled = false;
  const isFalse = (v) => v === false || String(v).trim().toLowerCase() === 'false';
  for (const m of s.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    let j;
    try { j = JSON.parse(m[1]); } catch { continue; /* 깨진 JSON-LD는 무시한다 */ }
    // 배열 · @graph · 중첩 노드까지 모두 훑는다. 어느 노드든 isAccessibleForFree가 false면 유료 벽이다.
    const stack = [j];
    let guard = 0;
    while (stack.length && guard < 2000) {
      guard += 1;
      const x = stack.pop();
      if (Array.isArray(x)) { for (const y of x) stack.push(y); continue; }
      if (!x || typeof x !== 'object') continue;
      if ('isAccessibleForFree' in x && isFalse(x.isAccessibleForFree)) paywalled = true;
      if (!ld && /NewsArticle|Article|BlogPosting/.test(String(x['@type']))) ld = x;
      for (const v of Object.values(x)) if (v && typeof v === 'object') stack.push(v);
    }
  }
  ld = ld || {};
  const titleTag = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(s)?.[1];
  const robots = robotsParts.join(',').toLowerCase();
  return {
    title: meta['og:title'] || (ld.headline ? String(ld.headline) : '') || (titleTag ? stripTags(titleTag) : ''),
    siteName: meta['og:site_name'] || '',
    description: meta['og:description'] || meta.description || '',
    publishedAt: meta['article:published_time'] || (ld.datePublished ? String(ld.datePublished) : '') || null,
    canonical: canonical ? decodeEntities(canonical) : null,
    author: meta.author || meta['article:author'] || (ld.author ? (ld.author.name || String(ld.author)) : ''),
    isAccessibleForFree: !paywalled,
    nosnippet: /nosnippet|noindex|(?:^|[\s,])none(?:$|[\s,])/.test(robots),
  };
}
const pOf = (scope) => [...scope.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)].map((m) => stripTags(m[1])).filter(Boolean);
const blocksOf = (s) => s.replace(/<(script|style|header|nav|footer|aside|noscript|template)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<(?:br|\/p|\/div|\/li|\/h[1-6]|\/section|\/tr|\/blockquote)\b[^>]*>/gi, '\n').split('\n').map((x) => stripTags(x)).filter(Boolean);
/** article · main 안 문단만 꺼낸다(p가 없으면 그 안의 div · 줄 단위). 없으면 body의 p, 그것도 없으면 머리 · 탐색 · 꼬리 · 곁가지를 뺀 문서 글을 줄 단위로. */
export function readParagraphs(html) {
  const s = String(html ?? '');
  const scope = /<article\b[\s\S]*?<\/article>/i.exec(s)?.[0] || /<main\b[\s\S]*?<\/main>/i.exec(s)?.[0] || '';
  const inScope = scope ? pOf(scope) : [];
  if (inScope.length) return inScope;
  if (blocksOf(scope).length) return blocksOf(scope);
  const body = /<body\b[^>]*>([\s\S]*?)(?:<\/body>|$)/i.exec(s)?.[1] ?? s;
  const cleaned = body.replace(/<(script|style|header|nav|footer|aside|noscript|template)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<head\b[\s\S]*?<\/head>/gi, ' ');
  const ps = pOf(cleaned);
  if (ps.length) return ps;
  return blocksOf(cleaned);
}

// ── 문장, 날짜 ──
export function sentencesOf(text) {
  return String(text ?? '').split(/(?<=[.!?。])\s+|\n+/).map((x) => x.trim()).filter(Boolean);
}
const KST = 9 * 3600 * 1000;
const DAY = 86400000;
function kstYMD(t) { const d = new Date(t + KST); return [d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()]; }
const DEADLINE_WORDS = /마감|신청|접수|까지|deadline|until|by\s/i;
const EFFECTIVE_WORDS = /시행|적용|발효|부터|effective|from\s/i;
const EN_MONTH = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
/** 글에서 날짜(년 생략 가능)를 찾는다. { y, m, d, index }[] */
export function findDates(text, now) {
  const s = String(text ?? '');
  const [ny] = kstYMD(now);
  const out = [];
  const push = (y, m, d, index, len) => { if (m >= 1 && m <= 12 && d >= 1 && d <= 31) out.push({ y: y || ny, m, d, index, len, yearGiven: !!y }); };
  for (const x of s.matchAll(/(?:(\d{4})년\s*)?(\d{1,2})월\s*(\d{1,2})일/g)) push(x[1] && Number(x[1]), Number(x[2]), Number(x[3]), x.index, x[0].length);
  for (const x of s.matchAll(/(?<!\d)(\d{4})[-.](\d{1,2})[-.](\d{1,2})(?!\d)/g)) push(Number(x[1]), Number(x[2]), Number(x[3]), x.index, x[0].length);
  for (const x of s.matchAll(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:,\s*(\d{4}))?/gi)) push(x[3] && Number(x[3]), EN_MONTH[x[1].toLowerCase()], Number(x[2]), x.index, x[0].length);
  return out.sort((a, b) => a.index - b.index);
}
function daysBetween(now, { y, m, d }) {
  const [ny, nm, nd] = kstYMD(now);
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(ny, nm - 1, nd)) / DAY);
}
const START_WORDS = /시작|개시|오픈/;
const NEAR_WORDS = [['deadline', /마감|까지|종료|deadline|until/gi], ['effective', /시행|적용|발효|부터|effective/gi], ['start', /시작|개시|오픈/g]];
/** 날짜마다 곁 절(앞뒤 12자, 구두점 · 이웃 날짜에서 끊음)만 보고, 한쪽에 여러 낱말이 있으면 날짜와 가장 가까운 것으로 가린다. 시작 · 마감이 양쪽에 같은 거리로 있으면 'unclear', 모르면 null */
function nearKind(sent, dates, i) {
  const { index, len } = dates[i], end = index + len, prev = dates[i - 1], next = dates[i + 1];
  const before = sent.slice(Math.max(prev ? prev.index + prev.len : 0, index - 12), index).split(/[,;:·/()]/).pop();
  const tail = sent.slice(end, Math.min(next ? next.index : sent.length, end + 12)), after = tail.split(/[,;·/()]/)[0];
  const nearest = (s, distOf) => {
    let best = null;
    for (const [kind, re] of NEAR_WORDS) for (const m of s.matchAll(re)) { const dist = distOf(m); if (!best || dist < best.dist) best = { kind, dist }; }
    return best;
  };
  const a = nearest(after, (m) => m.index), b = nearest(before, (m) => before.length - m.index - m[0].length);
  if (a && b && a.kind !== b.kind) {
    if (next && after === tail) return null;
    if (a.dist === b.dist && [a.kind, b.kind].sort().join() === 'deadline,start') return 'unclear';
    if (b.dist < a.dist) return b.kind;
  }
  return (a || b)?.kind ?? null;
}
/** 마감 · 시행 곁의 가장 가까운 앞날(또는 14일 안에 이미 시행된 변화). { iso, daysDiff, kind } | null */
export function dateHitOf(text, now) {
  let best = null;
  for (const sent of sentencesOf(text)) {
    const dates = findDates(sent, now);
    if (!dates.length) continue;
    const deadline = DEADLINE_WORDS.test(sent), effective = EFFECTIVE_WORDS.test(sent);
    if (!deadline && !effective) continue;
    for (const [i, dt] of dates.entries()) {
      let diff = daysBetween(now, dt);
      if (!dt.yearGiven && diff < -180) { dt.y += 1; diff = daysBetween(now, dt); }
      const iso = `${String(dt.y).padStart(4, '0')}-${String(dt.m).padStart(2, '0')}-${String(dt.d).padStart(2, '0')}`;
      const after = sent.slice(dt.index + dt.len, dt.index + dt.len + 8);
      const near = /^\s*(?:까지|마감)/.test(after) ? 'deadline' : /^\s*(?:부터|시행|적용)/.test(after) ? 'effective' : null;
      const single = START_WORDS.test(sent) && !effective && !/마감|까지/.test(sent) ? 'start' : deadline ? 'deadline' : 'effective';
      // 날짜가 하나여도 시작 · 마감 낱말이 함께 있으면 가까운 쪽으로 가린다
      const mixed = START_WORDS.test(sent) && /마감|까지|종료/.test(sent);
      const kind = dates.length > 1 ? nearKind(sent, dates, i) : near || (mixed && nearKind(sent, dates, i)) || single;
      // 「10일부터 20일까지 신청」의 10일은 시작일이다(시행 · 적용이 아니면)
      if (kind === 'effective' && !/시행|적용|발효|effective/i.test(sent) && dates.some((_, j) => j !== i && nearKind(sent, dates, j) === 'deadline')) continue;
      if (!kind || kind === 'start' || kind === 'unclear') continue; // 시작일 · 모호한 날짜는 마감 안내에 쓰지 않는다
      if (diff >= 0) {
        if (!best || best.daysDiff < 0 || diff < best.daysDiff) best = { iso, daysDiff: diff, kind };
      } else if (diff >= -14 && kind === 'effective' && (!best || (best.daysDiff < 0 && diff > best.daysDiff))) {
        best = { iso, daysDiff: diff, kind: 'past_effective' };
      }
    }
  }
  return best;
}

function cutLede(text, total) {
  const cap = Math.min(LEDE_MAX, Math.floor(total * 0.15));
  if (cap <= 0) return '';
  const s = String(text).trim();
  if (s.length <= cap) return s;
  const cut = s.slice(0, cap);
  const sp = cut.lastIndexOf(' ');
  return (sp > cap * 0.6 ? cut.slice(0, sp) : cut).trim();
}
const entityCount = (text) => {
  const s = String(text ?? '');
  const nums = (s.match(/\d+(?:[.,]\d+)*/g) || []).length;
  const dates = findDates(s, Date.UTC(2026, 0, 1)).length;
  const names = (s.match(/\b[A-Z][a-zA-Z0-9]+/g) || []).length + (s.match(/「[^」]+」|‘[^’]+’|"[^"]+"/g) || []).length;
  return nums + dates + names;
};

/** 고위험 문장을 빼고, 숫자 · 날짜 · 행동 낱말이 든 짧은 문장을 고른다. */
function pickFacts(sentences, budgetChars, now) {
  const out = [];
  let used = 0;
  for (const raw of sentences) {
    if (out.length >= FACT_MAX) break;
    const s = raw.trim();
    if (s.length < 8 || s.length > FACT_CHARS || isHighRisk(s)) continue;
    const bare = s.replace(/\[[^\]]{1,12}\s[0-9A-Z]{1,3}\]|\[주민번호\]/g, '');
    if (/\[[^\]]{1,12}\s[0-9A-Z]{1,3}\]/.test(s)) continue;
    if (!/\d/.test(bare) && !findDates(bare, now).length && !actionKindsIn(bare).length) continue;
    if (used + s.length > budgetChars) continue;
    out.push(s);
    used += s.length;
  }
  return out;
}

const MASK_LABEL_RE = /^\[(?:사람|대표|인물|회사|고객사|거래처|주소|전화|연락처|이메일|계좌|주민번호|사업자번호|카드|기관|프로젝트|문서|가림)(?:\s[0-9A-Z]{1,3})?\]$/;
/** 가림 표기([연락처 1]) 한가운데를 자르지 않는다. 보통 대괄호 제목([2026년 하반기 …])은 그냥 자른다. */
function sliceLabels(text, cap) {
  const s = String(text);
  if (s.length <= cap) return s;
  const open = s.lastIndexOf('[', cap - 1);
  if (open >= 0) { const close = s.indexOf(']', open); if (close >= cap && MASK_LABEL_RE.test(s.slice(open, close + 1))) return s.slice(0, open).trimEnd(); }
  return s.slice(0, cap);
}

const ZONE_ORDER = { title: 0, lede: 1, body: 2 };

/**
 * extractFeatures({ html | text, url, kind, thirdParty, fetchState, meta, nosnippet, now })
 * → { title, siteName, publishedAt, canonicalUrl, lede, sensitivity, thirdParty, bodyUsed, author, features }
 * meta: 유튜브 oEmbed처럼 제목과 채널명만 있을 때 { title, siteName }.
 */
export function extractFeatures({ html = null, text = null, url = null, kind = 'url', thirdParty = false, fetchState = 'ok', meta = null, nosnippet = false, now = Date.now() } = {}) {
  let title = '', siteName = '', publishedAt = null, canonicalUrl = null, author = '', description = '', free = true, snip = !!nosnippet;
  let paragraphs = [];
  if (kind === 'youtube') {
    title = meta?.title || ''; siteName = meta?.siteName || '';
  } else if (kind === 'text') {
    const body = String(text ?? '').replace(/\r\n?/g, '\n').trim();
    paragraphs = body.split(/\n\s*\n|\n/).map((p) => p.trim()).filter(Boolean);
    // 자르기 전에 가린다(잘린 연락처 조각이 가림을 피하지 않게). 60자 자르기는 가린 뒤에 한다.
    title = paragraphs[0] || '';
    siteName = '';
  } else if (html != null) {
    const m = readHtmlMeta(html);
    title = m.title; siteName = m.siteName; publishedAt = m.publishedAt; canonicalUrl = m.canonical; author = m.author; description = m.description;
    free = m.isAccessibleForFree; snip = snip || m.nosnippet;
    paragraphs = readParagraphs(html);
  } else if (meta) {
    title = meta.title || ''; siteName = meta.siteName || '';
  }
  const bodyText = paragraphs.join('\n');
  const chars = bodyText.replace(/\s+/g, '').length;
  const metaOnly = fetchState === 'meta_only' || free === false;
  const minBody = kind === 'text' && thirdParty === false ? MEMO_MIN_BODY : EXTERNAL_MIN_BODY;
  const bodyUsed = kind !== 'youtube' && !metaOnly && !snip && chars >= minBody;

  // 개인정보 가림(사람 표기) + 신원 번호 검출
  let sensitive = false;
  // 한 줄 값(title · siteName)은 공백을 하나로, 본문은 줄바꿈을 문장 경계로 남긴다.
  const mask = (s, cap) => { const r = maskFilterText(String(s ?? '').replace(/\s+/g, ' ').trim()); if (r.hasIdNumber) sensitive = true; return cap ? sliceLabels(r.text, cap) : r.text; };
  const maskLines = (s) => { const r = maskFilterText(String(s ?? '').replace(/[^\S\n]+/g, ' ').replace(/ *\n[\s]*/g, '\n').trim()); if (r.hasIdNumber) sensitive = true; return r.text; };
  if (maskFilterText(bodyText).hasIdNumber) sensitive = true;
  const fullTitle = mask(title, kind === 'text' ? 60 : 160);
  // 본문을 쓰지 않는 짧은 제3자 글은 원문을 한 글자도 제목에 옮기지 않는다: 보이는 제목은 고정 문구, 채점 낱말은 그대로
  const shortPaste = kind === 'text' && thirdParty === true && !bodyUsed;
  const mTitle = shortPaste ? PASTE_TITLE : fullTitle;
  const mSite = mask(siteName, 40);

  let lede = '', ledeSimHash = null, facts = [];
  let zones = [['title', fullTitle]];
  const sentenceSource = [fullTitle];
  if (shortPaste) ledeSimHash = simHash64(maskLines(bodyText)); // 제목이 고정 문구라 같은 글인지는 글 전체 해시로 가린다
  let promoFlags = { inTitle: PROMO_DISCLOSURE_RE.test(fullTitle), inLead: false, inTail: false };
  let stats = { chars: 0, uniq3Ratio: 1, fillerPer1k: 0, hasByline: false, hasDate: !!publishedAt, citations: 0, isAccessibleForFree: free, nosnippet: snip, promoFlags };
  if (bodyUsed) {
    const maskedBody = maskLines(bodyText);
    const maskedParas = paragraphs.map((p) => mask(p));
    const leadSrc = kind === 'text' ? (maskedParas[1] || maskedParas[0] || '') : (description ? mask(description) : maskedParas[0] || '');
    lede = cutLede(leadSrc, chars);
    ledeSimHash = simHash64(maskedParas[0] || leadSrc);
    zones = [['title', mTitle], ['lede', lede], ['body', maskedBody]];
    sentenceSource.push(maskedBody);
    const factBudget = kind === 'text' && thirdParty === false ? Math.max(FACT_CHARS, Math.floor(chars * 0.15)) : Math.floor(chars * 0.15);
    const factMax = kind === 'text' && thirdParty === false && chars < EXTERNAL_MIN_BODY ? 2 : FACT_MAX;
    facts = pickFacts(sentencesOf(maskedBody), factBudget, now).slice(0, factMax);
    const grams = gramsOf(maskedBody, 3);
    const filler = AI_FILLER.reduce((n, f) => n + maskedBody.split(f).length - 1, 0);
    const tail = maskedParas.slice(-3).join(' ');
    promoFlags = { inTitle: PROMO_DISCLOSURE_RE.test(mTitle), inLead: PROMO_DISCLOSURE_RE.test(maskedParas[0] || ''), inTail: PROMO_DISCLOSURE_RE.test(tail) };
    stats = {
      chars,
      uniq3Ratio: grams.length ? Number((new Set(grams).size / grams.length).toFixed(4)) : 1,
      fillerPer1k: Number(((filler * 1000) / Math.max(1, chars)).toFixed(3)),
      hasByline: !!author || /기자|reporter|by\s+[A-Z]/.test(bodyText.slice(0, 200)),
      hasDate: !!publishedAt || findDates(maskedBody, now).length > 0,
      citations: (maskedBody.match(/에 따르면|according to|밝혔다|발표했다|출처/gi) || []).length,
      isAccessibleForFree: free,
      nosnippet: snip,
      promoFlags,
    };
  }

  // 구역별 낱말 빈도 (firstPos 없음)
  const map = new Map();
  for (const [zone, txt] of zones) for (const t of termsOf(txt)) {
    const e = map.get(t) || { term: t, zones: new Set(), count: 0 };
    e.zones.add(zone); e.count += 1; map.set(t, e);
  }
  const terms = [...map.values()]
    .map((e) => ({ term: e.term, zones: [...e.zones].sort((a, b) => ZONE_ORDER[a] - ZONE_ORDER[b]), count: e.count }))
    .sort((a, b) => ZONE_ORDER[a.zones[0]] - ZONE_ORDER[b.zones[0]] || b.count - a.count || (a.term < b.term ? -1 : a.term > b.term ? 1 : 0))
    .slice(0, TERM_CAP);

  // 문장 신호: 같은 문장 안 행동 낱말 종류와 명사(최대 32)
  const sentenceActionTerms = [];
  for (const sent of sentenceSource.flatMap(sentencesOf)) {
    const kinds = actionKindsIn(sent);
    if (!kinds.length) continue;
    const coTerms = nounsOf(sent).filter((w) => !ACTION_TERMS.has(w)).slice(0, COTERM_CAP);
    for (const k of kinds) sentenceActionTerms.push({ kind: k, coTerms });
    if (sentenceActionTerms.length >= 48) break;
  }
  const signalText = sentenceSource.join('\n');
  const signals = { sentenceActionTerms, dateHit: dateHitOf(signalText, now), has3Entities: entityCount(signalText) >= 3 };

  return {
    title: mTitle,
    siteName: mSite,
    publishedAt: publishedAt || null,
    canonicalUrl: canonicalUrl || null,
    lede,
    author: author ? 'yes' : '',
    sensitivity: sensitive ? 'sensitive_raw' : 'daily_taste',
    thirdParty: thirdParty === true,
    bodyUsed,
    features: { terms, factSentences: facts, ledeSimHash, signals, stats },
  };
}

/** 7일 저장용 채점 꾸러미: 상위 120낱말 { term, zones } + signals + stats + ledeSimHash (원문 문장 0바이트) */
export function toScoreTerms(features) {
  if (!features) return { terms: [], signals: { sentenceActionTerms: [], dateHit: null, has3Entities: false }, stats: null, ledeSimHash: null };
  return {
    terms: (features.terms || []).slice(0, TERM_CAP).map((t) => ({ term: t.term, zones: [...t.zones] })),
    signals: features.signals,
    stats: features.stats,
    ledeSimHash: features.ledeSimHash ?? null,
  };
}

/** 카드 미리보기: 종류 근사와 사실 0~2줄(개인정보 가림, 고위험 필터 통과) */
export function buildCardPreview(item) {
  const st = item.scoreTerms || toScoreTerms(item.features);
  const counts = { opportunity: 0, risk: 0, evidence: 0 };
  for (const s of st.signals?.sentenceActionTerms || []) counts[s.kind] += 1;
  const best = Object.entries(counts).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0];
  const facts = (item.features?.factSentences || item.cardPreview?.facts || []).filter((f) => !isHighRisk(f) && f.length <= FACT_CHARS).slice(0, 2);
  return { kind: best && best[1] > 0 ? best[0] : 'none', facts };
}

/** 사건 · 판본 해시 도우미 (SHA-256 앞 n자) */
export function shortHash(s, n = 12) { return sha256Hex(String(s)).slice(0, n); }
