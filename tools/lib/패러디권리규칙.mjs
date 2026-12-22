// 패러디·숏폼 콘텐츠 5중 권리 판정 엔진 (파일 IO 없음 — 순수 함수만).
// 1층 원본미디어0 · 2층 작품인물명차단 · 3층 금칙어및도구명 · 4층 유사성점검 · 5층 AI표시.
// 원칙: 항목이 없거나 형식이 깨졌거나 기준을 넘으면 통과시키지 않는다(Fail-Closed).
import { parseRightsDate } from './권리날짜.mjs';

export const LAYERS = Object.freeze([
  { id: '원본미디어0', no: 1, title: '원본 음원·영상 0%' },
  { id: '작품인물명차단', no: 2, title: '가수명·작품명·가사·명대사 금지' },
  { id: '금칙어및도구명', no: 3, title: '금칙어·내부 AI 도구명' },
  { id: '유사성점검', no: 4, title: '멜로디·장면 구도 유사성' },
  { id: 'AI표시', no: 5, title: '3대 플랫폼 AI 표시' },
]);

export const ALLOWED_AUDIO_SOURCES = Object.freeze(['original_inhouse', 'original_suno_licensed', 'original_tts_licensed']);
export const ALLOWED_VIDEO_SOURCES = Object.freeze(['original_inhouse', 'original_ai_generated']);
export const ALLOWED_PLATFORMS = Object.freeze(['youtube', 'tiktok', 'meta']);
export const DEFAULT_SIMILARITY_THRESHOLD = 0.35;
export const AUDIT_MAX_AGE_DAYS = 90;

// ── 정규화 ────────────────────────────────────────────────────────────
// 보이지 않는 문자는 종류째 걷는다: 유니코드 기본 무시 코드 포인트(\p{Default_Ignorable_Code_Point}: 한글 채움 문자
// U+115F · U+1160 · U+3164 · U+FFA0, 이체 선택자 등), Format 범주(\p{Cf}: 제로폭, 방향 제어, 단어 결합, BOM, 소프트 하이픈, 태그 문자),
// 이체 선택자(Variation Selectors U+FE00~U+FE0F, 보충 U+E0100~U+E01EF).
const INVISIBLE = /[\p{Default_Ignorable_Code_Point}\p{Cf}\u{115F}\u{1160}\u{3164}\u{FFA0}\u{FE00}-\u{FE0F}\u{E0100}-\u{E01EF}]/gu;
export const stripInvisible = (s) => String(s ?? '').replace(INVISIBLE, '');
// 제어문자(\p{Cc}: C0 · C1, BEL U+0007 등)는 글자로 치지 않는다. 본문 정규화에서는 줄바꿈 · 탭이 낱말 경계로 쓰이므로
// stripInvisible에 넣지 않고, 비어 있음 판정에서만 함께 걷는다.
const CONTROL = /\p{Cc}/gu;
/** 보이지 않는 문자와 제어문자를 걷고도 글자가 남는지 본다(BEL 한 글자 · 제로폭 한 글자로 빈 칸 검사를 넘지 못한다). */
export const hasVisibleText = (s) => typeof s === 'string' && stripInvisible(s).replace(CONTROL, '').trim().length > 0;
// 압축본(compact)은 글자와 숫자만 남긴다. 이모지, 별, 콜론, 별표, 공백, 제어문자 등 나머지는 모두 걷는다(화이트리스트).
const NON_WORD = /[^\p{L}\p{N}]+/gu;
// 안전 합성어를 걷은 자리의 칸막이(|)만 더 남기는 압축. 사용자 글 속 |는 압축 전에 /로 바꿔 칸막이로 쓰지 못하고,
// 안전 합성어의 공백 자리로도 읽히지 않는다(「로제|와인」은 「로제 와인」이 아니다).
const NON_WORD_KEEP_MASK = /[^\p{L}\p{N}|]+/gu;

// NFKD로 나뉘지 않는 확장 라틴 문자(ø · æ · œ · ß · đ · ł · þ · ð · ı · ħ · ŧ · ŋ · ĸ · ſ)를 기본 라틴 글자로 바꾼다(대소문자 모두).
// 터키어 점 없는 ı와 점 있는 İ는 모두 i로 본다(Sıla · SILA · Sila가 같은 이름).
const EXTENDED_LATIN = Object.freeze({
  'ø': 'o', 'Ø': 'O', 'æ': 'ae', 'Æ': 'AE', 'œ': 'oe', 'Œ': 'OE',
  'ß': 'ss', 'ẞ': 'SS', 'đ': 'd', 'Đ': 'D', 'ł': 'l', 'Ł': 'L',
  'þ': 'th', 'Þ': 'TH', 'ð': 'd', 'Ð': 'D',
  '\u{131}': 'i', '\u{130}': 'I', 'ħ': 'h', 'Ħ': 'H', 'ŧ': 't', 'Ŧ': 'T', 'ŋ': 'ng', 'Ŋ': 'NG', 'ĸ': 'k', 'ſ': 's',
});
const EXTENDED_LATIN_RE = /[øØæÆœŒßẞđĐłŁþÞðÐ\u{131}\u{130}ħĦŧŦŋŊĸſ]/gu;

/** 라틴 결합 악센트를 걷는다(é → e, Pokémon → Pokemon, Søren → Soren, MØ → MO). 한글은 다시 모아 음절 그대로 둔다. */
export function foldDiacritics(s) {
  return String(s ?? '').replace(EXTENDED_LATIN_RE, (c) => EXTENDED_LATIN[c])
    .normalize('NFKD').replace(/[\u0300-\u036f]/g, '').normalize('NFC');
}

/**
 * 카멜케이스·해시태그 경계를 띄운다(#BTSCover → bts cover, NewJeansStyle → new jeans style).
 * map[i]는 결과 i번째 UTF-16 단위가 원문 몇 번째 단위에서 왔는지 적는다(무오탐 예외 판정에 쓴다).
 */
function splitWordBoundaries(s) {
  const chars = [...s];
  let out = '';
  const map = [];
  // 라틴 문자 전체(확장 라틴 포함)의 대소문자로 경계를 본다(HaɗizaCover → haɗiza cover).
  const isLowOrDigit = (c) => c !== undefined && /[\p{Ll}\p{N}]/u.test(c);
  const isUp = (c) => c !== undefined && /\p{Lu}/u.test(c) && /\p{Script=Latin}/u.test(c);
  let pos = 0;
  for (let k = 0; k < chars.length; k++) {
    const c = chars[k];
    const prev = chars[k - 1];
    if (isUp(c) && (isLowOrDigit(prev) || (isUp(prev) && /\p{Ll}/u.test(chars[k + 1] ?? '')))) { out += ' '; map.push(pos); }
    const piece = c === '#' ? ' ' : c.toLowerCase();
    for (let j = 0; j < piece.length; j++) map.push(pos);
    out += piece;
    pos += c.length;
  }
  return { text: out, map };
}

/**
 * 해시태그 토큰 하나에서 라틴 문자(확장 라틴 포함) · 숫자 조각과 구분자(_ · -)를 걷어 낸 조각을 모은다
 * (#kpop_btscover → kpop, btscover, kpopbtscover · #패러디haɗizacover → haɗizacover).
 */
const LATIN_PIECE = /[\p{Script=Latin}\p{N}]+/gu;
function hashtagPieces(token) {
  const pieces = token.match(LATIN_PIECE) ?? [];
  const joined = token.replace(/[_-]+/g, '').match(LATIN_PIECE) ?? [];
  return [...pieces, ...joined];
}

export function normalizeForRights(text) {
  const base = stripInvisible(stripInvisible(text).normalize('NFKC'));
  const folded = foldDiacritics(base);
  const lower = folded.toLowerCase();
  const sp = splitWordBoundaries(folded);
  return {
    raw: base,
    folded,
    lower,
    split: sp.text,
    splitMap: sp.map,
    compact: lower.replace(NON_WORD, ''),
    spaced: lower.replace(NON_WORD, ' ').replace(/\s+/g, ' ').trim(),
    // 본문 속 해시태그(# 뒤 공백·# 전까지 전체 토큰) 안의 영숫자 조각(#패러디btscover → btscover, #kpop_btscover → btscover).
    tags: [...new Set([...lower.matchAll(/#([^\s#]+)/gu)].flatMap((m) => hashtagPieces(m[1])))],
  };
}

/** 해시태그 칸(hashtags, hashtags[i])의 글은 # 없이 적어도 모두 해시태그로 본다. */
export function normalizeField(field, text) {
  const norm = normalizeForRights(text);
  if (/^hashtags(\[\d+\])?$/.test(field)) {
    const tokens = norm.lower.split(/[\s#]+/).filter(Boolean);
    norm.tags = [...new Set([...norm.tags, ...tokens.flatMap(hashtagPieces)])];
  }
  return norm;
}

// 해시태그 결합(#btscover, #coverbts, #ivefan) 탐지에 쓰는 영문 보호 이름(3글자 이상).
// 방향(prefix/suffix)을 좁힌 이름은 일반 영단어와 겹치는 쪽을 뺀 것이다(#creative·#live는 ive로, #distinct는 nct로, #tipsy는 psy로 끝나도 둔다).
export const HASHTAG_NAMES = Object.freeze({
  bts: 'both', blackpink: 'both', newjeans: 'both', aespa: 'both', seventeen: 'both', twice: 'both',
  straykids: 'both', lesserafim: 'both', bigbang: 'both', enhypen: 'both', illit: 'both', babymonster: 'both',
  jungkook: 'both', jennie: 'both', rose: 'both', ive: 'prefix', exo: 'both', nct: 'prefix', txt: 'both', psy: 'prefix',
});
// 보호 이름으로 시작하거나 끝나지만 그 자체로 영어 낱말인 해시태그(무오탐 예외).
export const HASHTAG_WORD_EXCEPTIONS = Object.freeze(new Set([
  'seventeenth', 'seventeenths', 'twicer', 'debts', 'doubts',
  'roses', 'rosemary', 'rosewood', 'rosebud', 'rosebuds', 'rosewater', 'rosette', 'rosettes', 'rosegold', 'rosehip', 'roseate', 'rosery', 'rosegarden', 'rosegardens',
  'arose', 'prose', 'primrose', 'tuberose', 'damaskrose',
  'exotic', 'exodus', 'exoplanet', 'exoplanets', 'exoskeleton', 'exorcist', 'exorcism', 'exorbitant', 'exosome', 'exosomes', 'exoteric', 'exothermic',
  'psych', 'psyche', 'psyched', 'psychic', 'psychics', 'psycho', 'psychology', 'psychologist', 'psychiatry', 'psychedelic', 'psychotherapy',
  'illiterate', 'illiteracy',
]));

// 수동 목록에 없는 라틴 차단어도 이 길이(구두점·공백 뺀 소문자) 이상이면 해시태그 결합을 앞뒤 모두 본다.
export const AUTO_HASHTAG_MIN_LENGTH = 4;
/** 해시태그 결합 방향: 수동 목록(HASHTAG_NAMES)이 우선이고, 없으면 4글자 이상만 앞뒤 모두(both). */
export function hashtagDirection(name) {
  if (typeof name !== 'string' || !name) return null;
  if (Object.hasOwn(HASHTAG_NAMES, name)) return HASHTAG_NAMES[name];
  return name.length >= AUTO_HASHTAG_MIN_LENGTH ? 'both' : null;
}

/** 해시태그 토큰 하나가 보호 이름과 접두·접미로 결합됐으면 그 이름을 돌려준다. */
export function hashtagHit(tag, name) {
  const dir = hashtagDirection(name);
  if (!dir || typeof tag !== 'string' || HASHTAG_WORD_EXCEPTIONS.has(tag)) return false;
  if (tag === name) return true;
  if (tag.length <= name.length) return false;
  // 숫자로 끝나는 이름(gpt4)은 바로 뒤에 숫자가 이어지면(#gpt40) 다른 이름이다. 숫자로 시작하는 이름도 앞쪽을 같은 식으로 본다.
  const prefixOk = tag.startsWith(name) && !(/\d$/.test(name) && /^\d/.test(tag.slice(name.length)));
  const suffixOk = tag.endsWith(name) && !(/^\d/.test(name) && /\d$/.test(tag.slice(0, tag.length - name.length)));
  return (dir !== 'suffix' && prefixOk) || (dir !== 'prefix' && suffixOk);
}

// ── 차단 사전 ──────────────────────────────────────────────────────────
// kind: artist | work | quote. 영문은 단어 경계 + 글자 사이 구분 기호 허용(B.T.S, N C T),
// 한글은 압축본 포함 검사(뉴 진 스, 오 징 어 게 임).
const ARTISTS = [
  'BTS', '방탄소년단', 'BLACKPINK', '블랙핑크', 'NewJeans', '뉴진스', 'aespa', '에스파', 'IVE', '아이브',
  'SEVENTEEN', '세븐틴', 'TWICE', '트와이스', 'Stray Kids', '스트레이키즈', 'LE SSERAFIM', '르세라핌',
  'IU', '아이유', 'G-DRAGON', '지드래곤', 'BIGBANG', '빅뱅', 'EXO', '엑소', 'NCT', 'TXT', 'ENHYPEN',
  'ILLIT', '아일릿', 'BABYMONSTER', '베이비몬스터', 'ROSE', '로제', 'JENNIE', '제니', 'JUNGKOOK', '정국',
  'PSY', '싸이',
];
const WORKS = [
  '오징어게임', 'Squid Game', '더글로리', 'The Glory', '도깨비', '사랑의불시착', 'Crash Landing on You',
  '눈물의여왕', 'Queen of Tears', '선재업고튀어', 'Lovely Runner', '이태원클라쓰', 'Itaewon Class',
  '기생충', 'Parasite', '폭싹속았수다', '재벌집막내아들', '이상한변호사우영우', '무빙', '킹덤',
];
// 널리 알려진 짧은 가사·명대사 대표 패턴(편별 문장은 extraTerms로 더한다).
const QUOTES = [
  '멋지다 연진아', '무궁화 꽃이 피었습니다', '우린 깐부잖아', '강남스타일', 'Gangnam Style',
  '오빤 강남스타일', '동은아', '연진아',
];

export const DEFAULT_PROTECTED_TERMS = Object.freeze([
  ...ARTISTS.map((term) => ({ term, kind: 'artist' })),
  ...WORKS.map((term) => ({ term, kind: 'work' })),
  ...QUOTES.map((term) => ({ term, kind: 'quote' })),
]);

// 영어 일반 단어와 겹쳐 대문자 표기(또는 악센트)로만 잡는 이름.
const CASE_SENSITIVE_TERMS = new Map([
  // 「ROSE」「R.O.S.E」「ROSÉ」「Rosé」는 잡고, 꽃 이름 rose·Rose garden은 두지 않는다.
  // 글자 사이 구분자는 글자, 숫자, 아포스트로피가 아닌 모든 문자(R*O*S*E). 뒤에 숫자가 붙어도(ROSE2024) 잡는다.
  ['ROSE', /(?<![A-Za-z0-9])(?:R[^\p{L}\p{N}'\u{2019}]*O[^\p{L}\p{N}'\u{2019}]*S[^\p{L}\p{N}'\u{2019}]*[E\u{C9}]|[Rr]os[\u{E9}\u{C9}])(?![A-Za-z])/u],
]);

// 기본 내장 차단어별 안전 합성어(일상어 오탐 방지). 이 예외는 그 내장 규칙에만 쓰고,
// 호출자가 extraTerms로 명시한 차단어(예: 「로제 파스타」)에는 쓰지 않는다.
// 표기 규칙: 공백 없이 적은 합성어는 사이에 공백·문장부호가 하나도 없을 때만 걷는다(「싸이, 월드」는 걷지 않는다).
// 가운데 공백 하나로 적은 합성어(「로제 파스타」)는 두 낱말 사이에 문장부호 없이 0~1개의 일반 공백만 허용한다.
export const DEFAULT_SAFE_COMPOUNDS = Object.freeze({
  '로제': Object.freeze(['로제 파스타', '로제 떡볶이', '로제 소스', '로제 크림', '로제 리조또', '로제 치킨', '로제 와인']),
  '싸이': Object.freeze(['싸이월드']),
  '정국': Object.freeze(['정국운영', '정국불안']),
  '클링': Object.freeze(['스파클링', 'sparkling']),
  // 「아이브로」는 「아이브로 입덕」처럼 그룹명 + 조사로 쓰이므로 받지 않는다(「아이브로우」만 안전).
  '아이브': Object.freeze(['아이브로우']),
  '방탄소년단': Object.freeze(['방탄조끼', '방탄유리']),
  '오징어게임': Object.freeze(['오징어볶음', '오징어튀김', '오징어무침', '오징어채', '오징어젓갈']),
});
export const SAFE_KO_COMPOUNDS = Object.freeze(Object.values(DEFAULT_SAFE_COMPOUNDS).flat());
// 걷어 낸 안전 합성어 자리에 넣는 칸막이. 압축(compact) 뒤에도 남아 앞뒤 글자가 새로 이어 붙지 않는다.
const SAFE_MASK = ' | ';

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** 안전 합성어 하나를 소문자 정규화 글(lower)에서 찾는 정규식으로 만든다. */
function safeCompoundPattern(word) {
  const w = String(word).normalize('NFKC').toLowerCase().trim();
  if (!w) return null;
  const parts = w.split(/ +/);
  return new RegExp(parts.map(escapeRe).join(' ?'), 'gu');
}
/** 문장부호·어절 경계를 지닌 lower 글에서 안전 합성어를 칸막이로 바꾼다. */
function maskSafeCompounds(lower, patterns) {
  let out = lower;
  for (const re of patterns) out = out.replace(re, SAFE_MASK);
  return out;
}

// 글자 사이에 끼워 우회하는 구분자: 글자와 숫자가 아닌 모든 문자(공백, 마침표, 콜론, 별표, 별, 이모지, 밑줄, 하이픈 등).
// 단 아포스트로피는 빼서 「I've」가 IVE로, 「it's」가 ITS로 걸리지 않게 한다.
const SEP = "[^\\p{L}\\p{N}'\\u2019]*";
// 차단어 자체에 아포스트로피가 있는 자리(O'Connor)에서만 곧은, 굽은 아포스트로피도 구분자로 받는다.
const SEP_APOS = '[^\\p{L}\\p{N}]*';
const APOSTROPHE = /['\u{2019}]/u;
const hasHangul = (s) => /[가-힣ㄱ-ㆎ]/.test(s);
// 영문 단어 경계 판정은 라틴 문자·숫자·공백·문장부호·기호만으로 된(라틴 문자 1자 이상) 용어에 쓴다(O'Connor, IT!, Wham!).
const isLatinTerm = (s) => /^[\p{Script=Latin}0-9\s\p{P}\p{S}]+$/u.test(s) && /\p{Script=Latin}/u.test(s);

// 차단어 글자로 보존하는 문자: 유니코드 모든 문자 · 숫자(\p{L} · \p{N}). 수동 접기 목록(EXTENDED_LATIN)에 없는
// 확장 라틴(Haɗiza의 ɗ, 아제르바이잔어 Ə 등)도 종류째 차단어 글자로 남는다.
const TERM_CHAR = /[\p{L}\p{N}]/u;
const LATIN_OR_DIGIT_BEFORE = String.raw`(?<![\p{Script=Latin}\p{N}])`;
const NOT_LATIN_AFTER = String.raw`(?![\p{Script=Latin}])`;
const NOT_LATIN_OR_DIGIT_AFTER = String.raw`(?![\p{Script=Latin}\p{N}])`;
function englishPattern(term) {
  let src = '';
  let gapHasApos = false;
  let count = 0;
  let last = '';
  for (const c of foldDiacritics(term).toLowerCase()) {
    if (TERM_CHAR.test(c)) {
      if (count) src += gapHasApos ? SEP_APOS : SEP;
      src += escapeRe(c);
      count++;
      last = c;
      gapHasApos = false;
    } else if (APOSTROPHE.test(c)) gapHasApos = true;
  }
  if (!count) return null;
  // 문자로 끝나는 차단어는 뒤에 숫자가 붙어도 잡는다(BTS2024, Squid Game2). 숫자로 끝나면(GPT-4) 숫자가 더 붙은 것은 다른 이름이다.
  const tail = /\p{N}/u.test(last) ? NOT_LATIN_OR_DIGIT_AFTER : NOT_LATIN_AFTER;
  return new RegExp(`${LATIN_OR_DIGIT_BEFORE}${src}${tail}`, 'iu');
}

/**
 * 차단어 하나를 판정기로 만든다. 반환: (norm) => 찾은 문자열 | null
 * opts.safe: 이 차단어에만 쓰는 안전 합성어(기본 내장 규칙만 넘긴다).
 * 영문은 토큰 경계(앞뒤가 영문·숫자가 아님)로만 잡는다. 본문의 일반 영단어 속 부분 문자열
 * (seventeenth 속 seventeen, active 속 tv)은 잡지 않고, 카멜케이스·해시태그 경계(#BTSCover, #NewJeansStyle)와
 * 글자 사이 구분 기호 우회(B.T.S, S.E.V.E.N.T.E.E.N)는 잡는다.
 */
export function compileTerm(entry, { safe = [] } = {}) {
  const term = typeof entry === 'string' ? entry : entry?.term;
  if (typeof term !== 'string' || !term.trim()) throw Object.assign(new TypeError('차단어는 비어 있지 않은 문자열이어야 합니다'), { code: 'INVALID_EXTRA_TERM' });
  const t = term.normalize('NFKC').trim();
  const cs = CASE_SENSITIVE_TERMS.get(t.toUpperCase());
  if (cs && t.toUpperCase() === t) {
    const tagName = t.toLowerCase();
    return (norm) => {
      const m = norm.raw.match(cs);
      if (m) return m[0];
      const tag = (norm.tags ?? []).find((x) => x !== tagName && hashtagHit(x, tagName));
      return tag ? `#${tag}` : null;
    };
  }
  const needle = normalizeForRights(t).compact;
  // 기호만으로 된 차단어(「...」「---」「!?」)는 압축하면 비어 모든 글에 걸리거나 아무 글에도 안 걸리므로 받지 않는다.
  if (!needle) throw Object.assign(new TypeError(`차단어 「${term}」은 기호만 있어 판정할 글자가 없습니다`), { code: 'INVALID_EXTRA_TERM' });
  if (hasHangul(t) || !isLatinTerm(foldDiacritics(t))) {
    // 한글·한자·일본어 등 비라틴 문자가 섞인 용어(流浪地球2)는 NFKC·제로폭 제거·공백/구두점 압축본으로 찾는다.
    // 안전 합성어는 문장부호·어절 경계가 남은 lower에서 먼저 걷은 뒤 압축한다(「싸이, 월드」는 걷지 않는다).
    const safePatterns = safe.map(safeCompoundPattern).filter(Boolean);
    return (norm) => {
      const hay = safePatterns.length ? maskSafeCompounds(norm.lower.replace(/\|/g, '/'), safePatterns).replace(NON_WORD_KEEP_MASK, '') : norm.compact;
      return hay.includes(needle) ? t : null;
    };
  }
  const re = englishPattern(t);
  if (!re) return (norm) => (norm.compact.includes(needle) ? t : null);
  const reAll = new RegExp(re.source, 'giu');
  // 해시태그 결합 판정 이름도 확장 라틴 문자를 그대로 둔다(haɗiza).
  const tagName = foldDiacritics(t).toLowerCase().replace(/[^\p{Script=Latin}\p{N}]/gu, '');
  // 수동 목록의 이름, 또는 4글자 이상인 라틴 차단어는 해시태그 결합(#squidgame2, #midjourneyart)을 본다.
  const tagCheck = hashtagDirection(tagName) !== null;
  return (norm) => {
    const m = norm.lower.match(re);
    if (m) return m[0].trim();
    const splitHit = splitMatch(norm, reAll);
    if (splitHit) return splitHit;
    if (tagCheck) {
      const tag = (norm.tags ?? []).find((x) => hashtagHit(x, tagName));
      if (tag) return `#${tag}`;
    }
    return null;
  };
}

/**
 * 카멜케이스로 띄운 글(norm.split)에서 찾되, 찾은 자리를 품은 원래 영숫자 토큰이 일반 영단어 예외(#ExoPlanet → exoplanet)면 넘긴다.
 * 그래서 #ExoPlanet과 #exoplanet이 똑같이 통과한다.
 */
const TOKEN_CHAR = /[\p{Script=Latin}\p{N}]/u;
function splitMatch(norm, reAll) {
  const split = norm.split ?? '';
  if (!split) return null;
  const map = norm.splitMap;
  const folded = norm.folded;
  for (const m of split.matchAll(reAll)) {
    const lead = m[0].length - m[0].trimStart().length;
    const start = m.index + lead;
    if (Array.isArray(map) && typeof folded === 'string' && map[start] !== undefined) {
      const at = map[start];
      let a = at;
      let b = at;
      while (a > 0 && TOKEN_CHAR.test(folded[a - 1])) a--;
      while (b < folded.length && TOKEN_CHAR.test(folded[b])) b++;
      const token = folded.slice(a, b).toLowerCase();
      if (HASHTAG_WORD_EXCEPTIONS.has(token)) continue;
    }
    return m[0].trim();
  }
  return null;
}

// ── SRT · WebVTT ──────────────────────────────────────────────────────
// SubRip(.srt)은 「00:00:01,000 --> 00:00:02,000」(쉼표 밀리초), WebVTT는 「WEBVTT」 머리말이나
// 「00:00:01.000 --> 00:00:02.000」(점 밀리초)를 쓴다. 두 형식의 태그 규칙이 달라 걷는 태그도 나눈다.
//
// 1) 줄바꿈 <br> · <br/> · <br class="line"> · </br>은 두 형식 모두 공백으로 바꾼다(today<br>bts → today bts).
const SRT_BR_TAG = /<\/?br(?=\s|\/?>)(?:\s+[^>]*)?\s*\/?>/gi;
// 2) 두 형식 모두 표준 HTML · SRT 서식 태그(i · b · u · s · font · ruby · rt · rp · span)만 걷는다. 태그 이름 바로 뒤에는
//    닫는 꺾쇠, 자기 닫힘, 또는 「이름=값」 꼴 속성만 올 수 있어 <B.T.S> · <B급 패러디: 오징어 게임> · <S급 무대 BTS 커버> ·
//    <V로그: 시댄스 제작기> · <V.BTS 커버> · 「a < b, … c > d」는 지우지 않는다. br · v · c는 이 목록에 넣지 않는다.
const SRT_TAG_NAME = '(?:i|b|u|s|font|ruby|rt|rp|span)';
const SRT_TAG_ATTRS = String.raw`(?:\s+[a-zA-Z_:][\w:.-]*\s*=\s*(?:"[^"<>]*"|'[^'<>]*'|[^\s"'=<>` + '`' + String.raw`]+))*`;
const SRT_FORMAT_TAG = new RegExp(String.raw`<\/?` + SRT_TAG_NAME + SRT_TAG_ATTRS + String.raw`\s*\/?>`, 'gi');
// 3) WebVTT에서만, 대소문자를 가려(소문자만) WebVTT 큐 태그를 걷는다. 화자 이름 · 클래스 이름 · 언어 표기는 화면 대사가
//    아니므로 본문에 끼워 넣지 않는다(<v 진행자>오징어</v> + <v 진행자>게임</v> → 「오징어」 「게임」 → 전체 「오징어 게임」).
//    클래스 이름은 한글 등 어떤 글자든 받는다(<c.강조>오징어</c><c.강조>게임</c> → 오징어게임). 대문자 <V.BTS 커버>는 태그가 아니다.
const VTT_CLASS_TAG = /<(?:c|i|b|u|ruby|rt)(?:\.[^\s>]+)*>|<\/(?:c|i|b|u|ruby|rt)>/g;
const VTT_ANNOTATED_TAG = /<(?:v|lang)(?:\.[^\s>]+)*(?:\s+[^>]*)?>|<\/(?:v|lang)>/g;
const VTT_TIMESTAMP_TAG = /<(?:\d+:)?\d{2}:\d{2}\.\d{3}>/g;
// 타임코드: 시간 자리는 WebVTT에서 빠질 수 있다(00:01.000 --> 00:02.000).
const TC = String.raw`(?:\d+:)?\d{2}:\d{2}([,.])\d{1,3}`;
const TIMECODE = new RegExp(String.raw`^\s*` + TC + String.raw`\s*-->\s*` + TC + '.*$');
const VTT_HEADER = /^WEBVTT(?:[ \t].*)?$/;

const splitLines = (text) => String(text ?? '').replace(/^\u{FEFF}/u, '').replace(/\r\n?/g, '\n').split('\n');

export function looksLikeSrt(text) {
  return typeof text === 'string' && splitLines(text).some((l) => TIMECODE.test(l));
}

/**
 * WebVTT인지 가른다: 첫 줄이 「WEBVTT」 머리말이거나, 타임코드가 하나 이상 있고 모두 점 밀리초(00:00:01.000)를 쓴다.
 * 쉼표 밀리초가 하나라도 섞이면 SubRip으로 본다(WebVTT 전용 태그를 걷지 않는다).
 */
export function isWebVtt(text) {
  if (typeof text !== 'string') return false;
  const lines = splitLines(text);
  if (VTT_HEADER.test(lines[0] ?? '')) return true;
  const seps = lines.map((l) => l.match(TIMECODE)).filter(Boolean).map((m) => [m[1], m[2]]).flat();
  return seps.length > 0 && seps.every((x) => x === '.');
}

/** 대사 한 줄에서 형식에 맞는 태그만 걷는다. */
function stripCueTags(line, vtt) {
  let body = line.replace(SRT_BR_TAG, ' ');
  if (vtt) body = body.replace(VTT_ANNOTATED_TAG, '').replace(VTT_CLASS_TAG, '').replace(VTT_TIMESTAMP_TAG, '');
  return body.replace(SRT_FORMAT_TAG, '').replace(/\{\\[^}]*\}/g, '').replace(/\s+/g, ' ').trim();
}

/**
 * SRT · WebVTT 원문에서 머리말 · 순번 · 타임코드 · 서식 태그를 걷고 대사만 돌려준다.
 * 한 큐(빈 줄로 나뉜 블록) 안의 여러 줄은 공백으로 합쳐 한 문자열로 돌려준다
 * (「오징어」「게임」이 두 줄로 나뉘어도 「오징어 게임」으로 검사한다).
 * 태그를 걷고 글자가 남지 않은 큐(<v 진행자></v>)는 대사로 치지 않는다.
 */
export function parseSrt(text) {
  const vtt = isWebVtt(String(text ?? ''));
  const lines = splitLines(text);
  const out = [];
  let cue = [];
  const flush = () => { if (cue.length) out.push(cue.join(' ')); cue = []; };
  let i = 0;
  // WebVTT 머리말 블록(첫 줄 WEBVTT부터 첫 빈 줄까지)은 화면 대사가 아니다.
  if (vtt && VTT_HEADER.test(lines[0] ?? '')) while (i < lines.length && lines[i].trim()) i++;
  for (; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) { flush(); continue; }
    if (TIMECODE.test(line)) { flush(); continue; }
    if (/^\s*\d+\s*$/.test(line) && i + 1 < lines.length && TIMECODE.test(lines[i + 1])) { flush(); continue; }
    const body = stripCueTags(line, vtt);
    // 보이지 않는 문자 · 제어문자만 남은 줄은 대사로 치지 않는다(U+200B만 든 자막 파일은 빈 자막이다).
    if (hasVisibleText(body)) cue.push(body);
  }
  flush();
  return out;
}

/**
 * 자막 파일 바이트를 글로 푼다. BOM으로 UTF-16LE · UTF-16BE · UTF-8을 가르고, BOM이 없으면 UTF-8로 읽는다.
 * 푼 뒤 널 문자(\u0000)가 남으면 깨진 인코딩이나 바이너리로 보고 던진다(Fail-Closed).
 */
export function decodeTextBuffer(buf) {
  if (!(buf instanceof Uint8Array)) throw new TypeError('자막 파일 바이트가 아닙니다');
  const b = Buffer.from(buf.buffer, buf.byteOffset, buf.byteLength);
  let text;
  if (b.length >= 2 && b[0] === 0xff && b[1] === 0xfe) {
    const body = b.subarray(2);
    if (body.length % 2) throw new TypeError('UTF-16LE 자막 파일의 바이트 수가 홀수입니다(깨진 파일)');
    // 짝 없는 서로게이트(FF FE 00 D8)는 대체 문자로 넘기지 않고 던진다.
    try { text = new TextDecoder('utf-16le', { fatal: true }).decode(body); } catch {
      throw new TypeError('UTF-16LE 자막 파일에 깨진 글자(짝 없는 서로게이트)가 있습니다');
    }
  } else if (b.length >= 2 && b[0] === 0xfe && b[1] === 0xff) {
    const body = Buffer.from(b.subarray(2));
    if (body.length % 2) throw new TypeError('UTF-16BE 자막 파일의 바이트 수가 홀수입니다(깨진 파일)');
    try { text = new TextDecoder('utf-16be', { fatal: true }).decode(body); } catch {
      throw new TypeError('UTF-16BE 자막 파일에 깨진 글자(짝 없는 서로게이트)가 있습니다');
    }
  } else {
    // UTF-8(BOM 있음·없음)은 엄격하게 푼다. CP949·Windows-1252 바이트가 \uFFFD로 조용히 깨진 채 통과하지 않는다.
    const body = b.length >= 3 && b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf ? b.subarray(3) : b;
    try { text = new TextDecoder('utf-8', { fatal: true }).decode(body); } catch {
      throw new TypeError('자막 파일이 올바른 UTF-8이 아닙니다(CP949·Windows-1252 등 다른 인코딩은 UTF-8로 바꿔 주세요)');
    }
  }
  if (text.includes('\u0000')) throw new TypeError('자막 파일에 널 문자가 있습니다(인코딩이 깨졌거나 글 파일이 아닙니다)');
  return text;
}

// ── 검사 대상 모으기 ─────────────────────────────────────────────────
const validText = hasVisibleText;
/** srtLines(string[]) 또는 파일별 묶음(string[][])을 원소 그대로의 묶음 목록으로 바꾼다(위치 번호를 지키려고 거르지 않는다). */
function rawGroupsOf(x) {
  if (!Array.isArray(x) || !x.length) return [];
  return x.every(Array.isArray) ? x : [x];
}
/** srtLines(string[]) 또는 파일별 묶음(string[][])을 문자열 묶음 목록으로 바꾼다. 문자열이 아닌 원소는 버린다(형식 오류는 checkSrtLines · checkSrtGroups가 막는다). */
function srtGroupsOf(x) {
  return rawGroupsOf(x).map((g) => g.filter((s) => typeof s === 'string'));
}
/**
 * srtLines와 srtGroups를 함께 받는다. 한쪽이 다른 쪽을 덮어쓰지 않고, srtLines 묶음 뒤에 srtGroups 묶음을 잇는다.
 * (srtLines: ['오징어게임']과 srtGroups: []를 함께 넘겨도 srtLines를 검사한다.)
 */
export function mergeSrtInputs(srtLines, srtGroups) {
  return [...rawGroupsOf(srtLines), ...rawGroupsOf(srtGroups)];
}
/** 자막 묶음 칸 이름: 묶음이 하나면 예전 이름(자막파일:N · 자막파일:전체), 둘 이상이면 번호(자막파일1:N). */
const srtBase = (count, gi) => (count > 1 ? `자막파일${gi + 1}` : '자막파일');
export function collectTextFields(meta, extraCaptions = []) {
  const fields = [];
  // 제로폭 문자만 있는 글(「\u200B」)은 빈 칸으로 본다(빈 입력 차단을 우회하지 못한다).
  const push = (field, v) => { if (validText(v)) fields.push({ field, text: v }); };
  push('title', meta?.title);
  push('description', meta?.description);
  if (Array.isArray(meta?.hashtags)) meta.hashtags.forEach((h, i) => push(`hashtags[${i}]`, h));
  else push('hashtags', meta?.hashtags);
  const caps = meta?.captions;
  const capList = Array.isArray(caps) ? caps : caps == null ? [] : [caps];
  // SRT 자막은 --자막과 똑같이 큐마다 한 칸, 그리고 모든 큐를 공백으로 이은 전체 한 칸을 본다.
  const capCues = [];
  capList.forEach((c, i) => {
    if (typeof c !== 'string') return;
    const base = capList.length > 1 ? `captions[${i}]` : 'captions';
    if (looksLikeSrt(c)) parseSrt(c).forEach((cue, j) => capCues.push({ field: `${base}:${j + 1}`, text: cue }));
    else capCues.push({ field: base, text: c });
  });
  for (const cue of capCues) push(cue.field, cue.text);
  // 큐가 여럿이면 이어 붙인 전체도 본다(큐 1 「오징어」 + 큐 2 「게임 패러디」로 쪼개도 잡는다).
  const capValid = capCues.map((x) => x.text).filter(validText);
  if (capValid.length > 1) push('captions:전체', capValid.join(' '));
  // 자막 파일은 파일마다 따로 묶어(srtGroups) 각 파일 안에서만 큐를 이어 붙인다. 파일 1 끝과 파일 2 첫 줄이 합쳐지는 오탐을 막는다.
  // 묶음이 하나뿐이면(문자열 배열 하나 · 자막 파일 하나) 예전처럼 「자막파일:N」 · 「자막파일:전체」로 적고,
  // 둘 이상일 때만 「자막파일1:N」 · 「자막파일2:N」으로 번호를 붙인다(단일 파일 JSON 호환).
  const groups = srtGroupsOf(extraCaptions);
  groups.forEach((g, gi) => {
    const base = srtBase(groups.length, gi);
    g.forEach((line, i) => push(`${base}:${i + 1}`, line));
    const valid = g.filter(validText);
    if (valid.length > 1) push(`${base}:전체`, valid.join(' '));
  });
  push('script', meta?.script);
  return fields;
}

const v = (layer, field, match, reason, code) => (code ? { layer, field, match, reason, code } : { layer, field, match, reason });
const isPlainObject = (o) => o !== null && typeof o === 'object' && !Array.isArray(o);

// evaluateRights가 실제로 검사하는 메타 칸만 받는다. 목록에 없는 칸(caption 오타, thumbnailText, tags 등)은
// 그 안의 글이 검사를 빠져나가므로 UNKNOWN_META_KEY로 막는다(Fail-Closed).
export const KNOWN_META_KEYS = Object.freeze(['title', 'description', 'script', 'hashtags', 'captions', 'media', 'similarityAudit', 'platforms', 'aiDisclosure']);
// 묶음 칸 안에서도 판정에 쓰는 하위 칸만 받는다(media.notes 같은 칸에 글을 숨기지 못한다).
export const KNOWN_NESTED_META_KEYS = Object.freeze({
  media: Object.freeze(['audioSource', 'videoSource', 'thirdPartyAudioSec', 'thirdPartyVideoSec', 'containsOriginalTrack', 'containsThirdPartyClip']),
  similarityAudit: Object.freeze(['melodyMaxScore', 'sceneMaxScore', 'passed', 'checkedAt', 'reviewer']),
  aiDisclosure: Object.freeze(['youtubeAlteredContent', 'tiktokAiGenerated', 'metaAiInfo', 'disclosureLabelVisible', 'c2paAttached']),
});

/** 메타의 알 수 없는 칸(최상위와 묶음 칸 안)을 UNKNOWN_META_KEY 위반으로 돌려준다. */
export function checkUnknownMetaKeys(meta) {
  const L = '작품인물명차단';
  const out = [];
  if (!isPlainObject(meta)) return out;
  const bad = (field) => out.push(v(L, field, field, '검사하지 않는 알 수 없는 메타 칸입니다(오타이거나 새 칸이면 검사 규칙부터 더합니다)', 'UNKNOWN_META_KEY'));
  for (const k of Object.keys(meta)) {
    if (!KNOWN_META_KEYS.includes(k)) { bad(k); continue; }
    const nested = Object.hasOwn(KNOWN_NESTED_META_KEYS, k) ? KNOWN_NESTED_META_KEYS[k] : null;
    if (nested && isPlainObject(meta[k])) for (const sub of Object.keys(meta[k])) if (!nested.includes(sub)) bad(`${k}.${sub}`);
  }
  return out;
}

/** 유사도 상한은 0보다 크고 DEFAULT_SIMILARITY_THRESHOLD(0.35) 이하만 받는다(더 엄격하게 낮추는 것만 허용). */
export function isValidSimilarityThreshold(t) {
  return typeof t === 'number' && Number.isFinite(t) && t > 0 && t <= DEFAULT_SIMILARITY_THRESHOLD;
}

/**
 * 글 칸의 자료형을 본다. 문자열이 아닌 값(객체·숫자 등)을 조용히 버리면 그 안의 글이 검사를 빠져나가므로
 * 2층 위반(INVALID_TEXT_FIELD)으로 막는다. 빈 칸(undefined·null)은 그대로 둔다.
 */
export function checkTextFieldTypes(meta) {
  const L = '작품인물명차단';
  const out = [];
  const typeName = (x) => (Array.isArray(x) ? 'array' : x === null ? 'null' : typeof x);
  const bad = (field, x) => out.push(v(L, field, typeName(x), '글 칸이 문자열이 아닙니다(검사를 건너뛰지 않고 막습니다)', 'INVALID_TEXT_FIELD'));
  for (const k of ['title', 'description', 'script']) {
    const x = meta?.[k];
    if (x != null && typeof x !== 'string') bad(k, x);
  }
  for (const k of ['hashtags', 'captions']) {
    const x = meta?.[k];
    if (x == null || typeof x === 'string') continue;
    if (Array.isArray(x)) x.forEach((c, i) => { if (typeof c !== 'string') bad(`${k}[${i}]`, c); });
    else bad(k, x);
  }
  return out;
}

/**
 * 글 칸과 자막 줄에 널 문자(\u0000)가 있으면 NULL_BYTE_IN_TEXT로 막는다(글이 잘려 검사를 빠져나가지 않게).
 */
export function checkNullBytes(meta, srtLines = []) {
  const L = '작품인물명차단';
  const out = [];
  const hasNul = (x) => typeof x === 'string' && x.includes('\u0000');
  const bad = (field) => out.push(v(L, field, null, '글에 널 문자(\u0000)가 있습니다', 'NULL_BYTE_IN_TEXT'));
  for (const k of ['title', 'description', 'script', 'hashtags', 'captions']) {
    const x = meta?.[k];
    if (Array.isArray(x)) x.forEach((c, i) => { if (hasNul(c)) bad(`${k}[${i}]`); });
    else if (hasNul(x)) bad(k);
  }
  const groups = rawGroupsOf(srtLines);
  groups.forEach((g, gi) => g.forEach((line, i) => { if (hasNul(line)) bad(`${srtBase(groups.length, gi)}:${i + 1}`); }));
  return out;
}

/**
 * evaluateRights에 넘긴 srtLines가 문자열 배열(string[]) 또는 파일별 문자열 배열의 배열(string[][])인지 본다.
 * 아니면 조용히 버리지 않고 INVALID_SRT_LINES로 막는다(문자열과 배열을 섞은 것도 막는다).
 */
export function checkSrtLines(srtLines) {
  if (srtLines === undefined) return [];
  const L = '작품인물명차단';
  const tn = (x) => (x === null ? 'null' : Array.isArray(x) ? 'array' : typeof x);
  if (!Array.isArray(srtLines)) return [v(L, 'srtLines', tn(srtLines), '자막 줄(srtLines)이 배열이 아닙니다', 'INVALID_SRT_LINES')];
  if (srtLines.length && srtLines.every(Array.isArray)) {
    return srtLines.flatMap((g, gi) => g.flatMap((x, i) => (typeof x === 'string' ? [] : [v(L, `srtLines[${gi}][${i}]`, tn(x), '자막 줄이 문자열이 아닙니다', 'INVALID_SRT_LINES')])));
  }
  return srtLines.flatMap((x, i) => (typeof x === 'string' ? [] : [v(L, `srtLines[${i}]`, tn(x), '자막 줄이 문자열이 아닙니다', 'INVALID_SRT_LINES')]));
}

/**
 * evaluateRights에 srtGroups를 넘겼으면(undefined가 아니면) 파일별 묶음이 실제로 대사를 지녔는지 본다(Fail-Closed).
 * 배열이 아님 · 빈 배열 · 빈 묶음([[]]) · 보이는 글자가 있는 큐가 하나도 없는 묶음은 EMPTY_SRT_GROUP,
 * 묶음이 배열이 아니거나 묶음 안에 문자열이 아닌 원소가 있으면 INVALID_SRT_LINES로 막는다.
 */
export function checkSrtGroups(srtGroups) {
  if (srtGroups === undefined) return [];
  const L = '작품인물명차단';
  const tn = (x) => (x === null ? 'null' : Array.isArray(x) ? 'array' : typeof x);
  const empty = (field, match, why) => v(L, field, match, why, 'EMPTY_SRT_GROUP');
  if (!Array.isArray(srtGroups)) return [empty('srtGroups', tn(srtGroups), '자막 파일 묶음(srtGroups)이 배열이 아닙니다')];
  if (!srtGroups.length) return [empty('srtGroups', null, '자막 파일 묶음(srtGroups)이 비었습니다(자막 파일이 없으면 srtGroups를 넘기지 않습니다)')];
  const out = [];
  srtGroups.forEach((g, gi) => {
    if (!Array.isArray(g)) { out.push(v(L, `srtGroups[${gi}]`, tn(g), '자막 파일 묶음이 배열이 아닙니다', 'INVALID_SRT_LINES')); return; }
    g.forEach((x, i) => { if (typeof x !== 'string') out.push(v(L, `srtGroups[${gi}][${i}]`, tn(x), '자막 줄이 문자열이 아닙니다', 'INVALID_SRT_LINES')); });
    if (g.length === 0) out.push(empty(`srtGroups[${gi}]`, null, '자막 파일 묶음에 큐가 하나도 없습니다'));
    else if (!g.some(validText)) out.push(empty(`srtGroups[${gi}]`, null, '자막 파일 묶음에 보이는 글자가 있는 큐가 하나도 없습니다'));
  });
  return out;
}

/** meta.captions의 SRT 글 가운데 대사 큐가 하나도 없는 것(순번 · 타임코드 · 보이지 않는 문자만)을 EMPTY_CAPTIONS_SRT로 막는다. */
export function checkEmptyCaptionSrt(meta) {
  const L = '작품인물명차단';
  const caps = meta?.captions;
  const list = Array.isArray(caps) ? caps : caps == null ? [] : [caps];
  const out = [];
  list.forEach((c, i) => {
    if (typeof c !== 'string' || !looksLikeSrt(c)) return;
    if (!parseSrt(c).some(validText)) {
      out.push(v(L, list.length > 1 || Array.isArray(caps) ? `captions[${i}]` : 'captions', null, 'SRT 자막에 대사가 하나도 없습니다(순번 · 타임코드 · 보이지 않는 문자만 있습니다)', 'EMPTY_CAPTIONS_SRT'));
    }
  });
  return out;
}

// ── 1층 ──────────────────────────────────────────────────────────────
export function checkOriginalMedia(meta) {
  const L = '원본미디어0';
  const out = [];
  const m = meta?.media;
  if (!isPlainObject(m)) return [v(L, 'media', null, 'media 객체가 없거나 형식이 틀립니다')];
  if (!ALLOWED_AUDIO_SOURCES.includes(m.audioSource)) {
    out.push(v(L, 'media.audioSource', m.audioSource ?? null, `허용되지 않은 음원 출처입니다(허용: ${ALLOWED_AUDIO_SOURCES.join(', ')})`));
  }
  if (!ALLOWED_VIDEO_SOURCES.includes(m.videoSource)) {
    out.push(v(L, 'media.videoSource', m.videoSource ?? null, `허용되지 않은 영상 출처입니다(허용: ${ALLOWED_VIDEO_SOURCES.join(', ')})`));
  }
  for (const k of ['thirdPartyAudioSec', 'thirdPartyVideoSec']) {
    if (m[k] !== 0) out.push(v(L, `media.${k}`, m[k] ?? null, '제3자 원본 길이는 숫자 0이어야 합니다'));
  }
  for (const k of ['containsOriginalTrack', 'containsThirdPartyClip']) {
    if (m[k] !== false) out.push(v(L, `media.${k}`, m[k] ?? null, '명시적 false가 아니면 원본 포함으로 봅니다'));
  }
  return out;
}

// ── 2층 ──────────────────────────────────────────────────────────────
export function buildProtectedMatchers(extraTerms = []) {
  if (!Array.isArray(extraTerms)) throw new TypeError('extraTerms는 배열이어야 합니다');
  // 호출자가 넘긴 차단어는 kind와 상관없이 _fromExtra로 표시해 내장 안전 합성어 예외를 쓰지 않는다.
  const extras = extraTerms.map((e) => (typeof e === 'string' ? { term: e, kind: 'extra' } : { kind: 'extra', ...e }))
    .map((e) => ({ ...e, _fromExtra: true }));
  // 기호만으로 된 추가 차단어(「...」「---」「!?」)는 INVALID_EXTRA_TERM으로 바로 던진다.
  for (const [i, e] of extras.entries()) {
    if (typeof e.term !== 'string' || !normalizeForRights(e.term).compact) {
      throw Object.assign(new TypeError(`추가 차단어 ${i + 1}번(${JSON.stringify(e.term)})에 판정할 글자가 없습니다`), { code: 'INVALID_EXTRA_TERM' });
    }
  }
  const safeFor = (term) => (Object.hasOwn(DEFAULT_SAFE_COMPOUNDS, term) ? DEFAULT_SAFE_COMPOUNDS[term] : []);
  return [...DEFAULT_PROTECTED_TERMS, ...extras]
    .map((e) => ({ ...e, test: compileTerm(e, { safe: e._fromExtra ? [] : safeFor(e.term) }) }));
}

export function checkProtectedTerms(fields, matchers) {
  const L = '작품인물명차단';
  const out = [];
  for (const { field, text } of fields) {
    const norm = normalizeField(field, text);
    for (const mt of matchers) {
      const hit = mt.test(norm);
      if (hit) out.push(v(L, field, hit, `보호 대상(${mt.kind}) 「${mt.term}」이 들어 있습니다`));
    }
  }
  return out;
}

// ── 3층 ──────────────────────────────────────────────────────────────
export const AI_TOOL_NAMES = Object.freeze([
  '시댄스', '드리미나', '미드저니', '런웨이', '수노', '클링', '하이루오', '일레븐랩스',
  'Seedance', 'Dreamina', 'Midjourney', 'Runway', 'Suno', 'Kling', 'Hailuo', 'ElevenLabs',
  'Claude', 'ChatGPT', 'GPT-4', 'GPT-5', 'Gemini',
  // 현재 SYNK 내부 모델 · 도구 이름. 일상 영단어(Fable · Opus · Sonnet · Carbon · Neon)는 단독으로 넣지 않고 전체 이름으로만 잡는다.
  'GPT-6', 'GPT-6.2', 'GPT-6.3', 'gpt-6.2-sol', 'gpt-6.2-astra', 'gpt-6.3-astra',
  'Claude Fable', 'Claude Opus', 'Claude Sonnet', 'Fable 5.2', 'Opus 5.5', 'Opus 5.6', 'Sonnet 5.5',
  'Gemini Carbon', 'Gemini Neon', 'HappyWan', '해피완',
]);

/**
 * 거둔말.json 형태({ 말: [{ 꼴, 까닭 }] })를 정규식 목록으로 바꾼다.
 * null · 배열 · 「말」 누락 · 행이 객체가 아님 · 꼴이 빔이면 조용히 빈 목록으로 넘기지 않고 던진다.
 */
export function compileBannedPhrases(geodun) {
  if (!isPlainObject(geodun) || !Array.isArray(geodun.말)) throw new TypeError('거둔말 목록은 { 말: [...] } 객체여야 합니다');
  return geodun.말.map((row, i) => {
    if (!isPlainObject(row) || typeof row.꼴 !== 'string' || !row.꼴) throw new TypeError(`거둔말 ${i + 1}행의 꼴이 비었거나 형식이 틀립니다`);
    return { re: new RegExp(row.꼴, 'u'), reason: row.까닭 || '거둔 말' };
  });
}

const TOOL_MATCHERS = AI_TOOL_NAMES.map((term) => ({ term, test: compileTerm(term, { safe: Object.hasOwn(DEFAULT_SAFE_COMPOUNDS, term) ? DEFAULT_SAFE_COMPOUNDS[term] : [] }) }));

export function checkBannedAndTools(fields, banned = []) {
  const L = '금칙어및도구명';
  const out = [];
  for (const { field, text } of fields) {
    const raw = stripInvisible(stripInvisible(text).normalize('NFKC'));
    for (const b of banned) {
      const m = raw.match(b.re);
      if (m) out.push(v(L, field, m[0], `거둔 말입니다: ${b.reason}`));
    }
    const norm = normalizeField(field, text);
    for (const t of TOOL_MATCHERS) {
      const hit = t.test(norm);
      if (hit) out.push(v(L, field, hit, `내부 AI 제작 도구명 「${t.term}」을 화면 글에 쓰지 않습니다`));
    }
  }
  return out;
}

// ── 4층 ──────────────────────────────────────────────────────────────
/**
 * 점검일을 엄격하게 읽는다. 달력에 없는 날(2026-11-31)은 null, 날짜만 적힌 값은 한국 날짜의 시작(00:00 KST),
 * 시간대 없는 시각은 한국 시각으로 읽는다.
 */
export function parseIsoDate(s) {
  return parseRightsDate(s, { dateOnly: 'start' });
}

export function checkSimilarity(meta, { threshold = DEFAULT_SIMILARITY_THRESHOLD, now = new Date() } = {}) {
  const L = '유사성점검';
  if (!(now instanceof Date) || !Number.isFinite(now.getTime())) return [v(L, 'now', null, '기준 시각이 올바른 Date가 아닙니다', 'INVALID_NOW')];
  if (!isValidSimilarityThreshold(threshold)) {
    return [v(L, 'threshold', threshold ?? null, `유사도 상한은 0보다 크고 ${DEFAULT_SIMILARITY_THRESHOLD} 이하여야 합니다(올려서 완화할 수 없습니다)`, 'INVALID_SIMILARITY_THRESHOLD')];
  }
  const a = meta?.similarityAudit;
  if (!isPlainObject(a)) return [v(L, 'similarityAudit', null, '유사성 점검 기록이 없습니다')];
  const out = [];
  for (const k of ['melodyMaxScore', 'sceneMaxScore']) {
    const s = a[k];
    if (typeof s !== 'number' || !Number.isFinite(s) || s < 0 || s > 1) out.push(v(L, `similarityAudit.${k}`, s ?? null, '0~1 사이 유한 숫자가 아닙니다'));
    else if (s > threshold) out.push(v(L, `similarityAudit.${k}`, s, `유사도 ${s}가 상한 ${threshold}를 넘었습니다`));
  }
  if (a.passed !== true) out.push(v(L, 'similarityAudit.passed', a.passed ?? null, '점검 통과가 명시적 true가 아닙니다'));
  const d = parseIsoDate(a.checkedAt);
  if (!d) out.push(v(L, 'similarityAudit.checkedAt', a.checkedAt ?? null, '유효한 ISO 날짜가 아닙니다'));
  else if (d.getTime() > now.getTime()) out.push(v(L, 'similarityAudit.checkedAt', a.checkedAt, '점검 시각이 기준 시각보다 미래입니다'));
  else if (now.getTime() - d.getTime() > AUDIT_MAX_AGE_DAYS * 86400000) out.push(v(L, 'similarityAudit.checkedAt', a.checkedAt, `점검이 ${AUDIT_MAX_AGE_DAYS}일을 넘겨 낡았습니다`));
  if (!hasVisibleText(a.reviewer)) out.push(v(L, 'similarityAudit.reviewer', a.reviewer ?? null, '점검 주체가 비었습니다'));
  return out;
}

// ── 5층 ──────────────────────────────────────────────────────────────
export function checkAiDisclosure(meta) {
  const L = 'AI표시';
  const out = [];
  const warnings = [];
  const p = meta?.platforms;
  if (!Array.isArray(p) || p.length === 0) {
    out.push(v(L, 'platforms', p ?? null, '대상 플랫폼이 하나 이상 있어야 합니다'));
    return { violations: out, warnings };
  }
  const bad = p.filter((x) => !ALLOWED_PLATFORMS.includes(x));
  if (bad.length) out.push(v(L, 'platforms', bad, `알 수 없는 플랫폼입니다(허용: ${ALLOWED_PLATFORMS.join(', ')})`));
  const d = meta?.aiDisclosure;
  if (!isPlainObject(d)) {
    out.push(v(L, 'aiDisclosure', null, 'AI 표시 기록이 없습니다'));
    return { violations: out, warnings };
  }
  const need = [['youtube', 'youtubeAlteredContent'], ['tiktok', 'tiktokAiGenerated'], ['meta', 'metaAiInfo']];
  for (const [plat, key] of need) {
    if (p.includes(plat) && d[key] !== true) out.push(v(L, `aiDisclosure.${key}`, d[key] ?? null, `${plat} AI 표시가 명시적 true가 아닙니다`));
  }
  if (d.disclosureLabelVisible !== true) out.push(v(L, 'aiDisclosure.disclosureLabelVisible', d.disclosureLabelVisible ?? null, '화면 AI 표시 문구가 명시적 true가 아닙니다'));
  if (d.c2paAttached === false && p.includes('tiktok')) {
    warnings.push({ layer: L, field: 'aiDisclosure.c2paAttached', reason: 'TikTok 대상인데 C2PA 출처 정보가 붙지 않았습니다(자동 라벨이 빠질 수 있음)' });
  }
  return { violations: out, warnings };
}

// ── 묶음 판정 ────────────────────────────────────────────────────────
/**
 * @param {object} meta 편 메타
 * @param {{ srtLines?: string[]|string[][], srtGroups?: string[][] (넘기면 빈 묶음 불가), extraTerms?: Array<string|{term:string,kind?:string}>, banned?: object, threshold?: number, now?: Date }} opts
 */
export function evaluateRights(meta, opts = {}) {
  const { srtLines, srtGroups, extraTerms = [], banned, threshold = DEFAULT_SIMILARITY_THRESHOLD, now = new Date() } = opts;
  // srtLines(string[] 한 묶음 · string[][] 파일별)와 srtGroups(string[][] 파일별)를 둘 다 받으면 어느 쪽도 덮어쓰지 않고 함께 검사한다.
  // 형식 검사도 따로 한다: srtLines는 INVALID_SRT_LINES, srtGroups는 넘긴 이상 빈 묶음까지 EMPTY_SRT_GROUP으로 막는다.
  const srtIssues = [...checkSrtLines(srtLines), ...checkSrtGroups(srtGroups)];
  const lines = mergeSrtInputs(srtLines, srtGroups);
  if (!isValidSimilarityThreshold(threshold)) {
    throw Object.assign(new RangeError(`유사도 상한은 0보다 크고 ${DEFAULT_SIMILARITY_THRESHOLD} 이하인 숫자여야 합니다(올려서 완화할 수 없습니다)`), { code: 'INVALID_SIMILARITY_THRESHOLD' });
  }
  const metaOk = isPlainObject(meta);
  const fields = metaOk ? collectTextFields(meta, lines) : [];
  // banned를 생략하면 3층이 조용히 빠지지 않게 MISSING_BANNED_LIST로 막는다(빈 목록이 의도면 { 말: [] }를 넘긴다).
  // 명시적으로 넘겼으면(null 포함) 반드시 유효한 { 말: [...] }이어야 한다.
  const bannedMissing = banned === undefined;
  const bannedList = bannedMissing ? [] : compileBannedPhrases(banned);
  const violations = [];
  const warnings = [];
  if (!metaOk) violations.push(v('원본미디어0', '(메타)', null, '메타가 객체가 아닙니다'));
  else {
    violations.push(...checkOriginalMedia(meta));
    violations.push(...checkUnknownMetaKeys(meta));
    violations.push(...checkTextFieldTypes(meta));
    violations.push(...srtIssues);
    violations.push(...checkNullBytes(meta, lines));
    violations.push(...checkEmptyCaptionSrt(meta));
    if (!fields.length) violations.push(v('작품인물명차단', '(글)', null, '검사할 제목·설명·자막이 하나도 없습니다'));
    violations.push(...checkProtectedTerms(fields, buildProtectedMatchers(extraTerms)));
    if (bannedMissing) violations.push(v('금칙어및도구명', 'banned', null, '거둔말 목록(banned)이 넘어오지 않았습니다(3층 검사를 건너뛰지 않고 막습니다)', 'MISSING_BANNED_LIST'));
    violations.push(...checkBannedAndTools(fields, bannedList));
    violations.push(...checkSimilarity(meta, { threshold, now }));
    const ai = checkAiDisclosure(meta);
    violations.push(...ai.violations);
    warnings.push(...ai.warnings);
  }
  const layers = LAYERS.map((l) => {
    const n = violations.filter((x) => x.layer === l.id).length;
    return { ...l, passed: metaOk && n === 0, violations: n };
  });
  const nowIso = now instanceof Date && Number.isFinite(now.getTime()) ? now.toISOString() : null;
  return { passed: violations.length === 0, layers, violations, warnings, threshold, now: nowIso, fieldsChecked: fields.map((f) => f.field) };
}
