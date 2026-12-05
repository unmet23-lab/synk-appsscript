// 사전 환경 점검 응답(Google Forms CSV/JSON)을 모아 위험 신호와 맞춤 실습 과제를 정리한다.
import { ALL_LECTURES, lectureById, detailFor, nameOf, parsePeople, isYmd, isSchoolContext, deviceNeedFor, AUDIENCE_IDS } from './catalog.mjs';
import { esc, htmlDocument, sampleBanner } from './html-pdf.mjs';

/* ── 개인정보 가리기 ──────────────────────────────────────────────── */

// 주민등록번호 · 외국인등록번호: 하이픈이나 공백이 없어도(하이픈 앞뒤에 빈칸이 있어도), 뒷자리 첫 숫자가 1~8이면 가린다.
// 전화번호: 휴대전화(010 등), 지역번호(02, 031 …), 인터넷·안심·무료(070, 080, 050X), 대표번호(1588 등). 「010 - 1234 - 5678」도 잡는다.
const SEP = '(?:\\s*-\\s*|[.\\s])?';
const PII_PATTERNS = [
  ['주민등록번호', /(?<!\d)\d{6}(?:\s*-\s*|\s)?[1-8]\d{6}(?!\d)/g, '[주민번호 가림]'],
  ['전화번호', new RegExp([
    `(?<!\\d)(?:\\+82${SEP})?0?1[016789]${SEP}\\d{3,4}${SEP}\\d{4}(?!\\d)`,
    `(?<!\\d)(?:070|080|050\\d)${SEP}\\d{3,4}${SEP}\\d{4}(?!\\d)`,
    `(?<!\\d)0[2-6]\\d?${SEP}\\d{3,4}${SEP}\\d{4}(?!\\d)`,
    `(?<!\\d)1[568]\\d{2}${SEP}\\d{4}(?!\\d)`,
  ].join('|'), 'g'), '[전화번호 가림]'],
  ['이메일', /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[이메일 가림]'],
];

/** 글에서 주민번호 · 전화번호 · 이메일 꼴을 가린다. */
export function maskPii(text) {
  let out = String(text ?? '');
  const kinds = [];
  for (const [kind, re, mask] of PII_PATTERNS) {
    re.lastIndex = 0;
    if (re.test(out)) { kinds.push(kind); re.lastIndex = 0; out = out.replace(re, mask); }
  }
  return { text: out, kinds };
}

/* ── 자유 입력 속 사람 이름 가리기 ───────────────────────────────── */

// 사람 이름을 낱말 모양으로 짐작하지 않는다(「서비스를」, 「전문가가」 같은 보통 낱말을 이름으로 잘못 가리던 문제).
// 응답 행의 이름 칸, 표기 이름, --contact처럼 이미 아는 이름만 가린다. 나머지는 운영자 확인 파일에서 사람이 본다.
export const NAME_MASK = '[이름 가림]';
const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// 두 글자 한글 이름 뒤에 올 수 있는 조사와 호칭(긴 것부터).
const NAME_TAIL = '(?:에게|한테|님|씨|께|이|가|은|는|을|를|의|과|와)';
// 이름 바로 뒤(빈칸 허용)에 오면 앞말과 상관없이 사람 이름으로 보는 호칭 · 직함(긴 것부터).
const NAME_TITLE = '(?:선생님|담당자|매니저|대리|과장|차장|부장|팀장|실장|대표|강사|교사|님|씨)';
const TITLE_AFTER = new RegExp(`^\\s*${NAME_TITLE}`);
const HANGUL = /[가-힣]/;

// 표기 이름 · 이름 칸에 적혀 있어도 사람 이름이 아닌 동의 · 상태 낱말. 가릴 이름 목록에 넣지 않는다.
const GENERIC_NAME_WORDS = new Set(['익명', '비공개', '공개', '없음', '수강생', '해당없음', '실명', '무기명', '이름없음', '미기재', '모름', '없어요', '없습니다']);
/** 「익명」 · 「비공개」 · 「해당 없음」처럼 이름 칸에 적혀도 사람 이름이 아닌 낱말인지. */
export const isGenericNameWord = (n) => GENERIC_NAME_WORDS.has(String(n ?? '').replace(/\s+/g, ''));

/**
 * 두 글자 한글 이름: 앞이 한글이 아니고 뒤가 조사 · 호칭이거나, 앞말 없이 따로 쓴 경우만 가린다(「고객 지원팀」, 「고객 지원」은 그대로).
 * 이름 바로 뒤(빈칸 허용)에 호칭 · 직함이 오면(「교육 담당 김봄 선생님」, 「강사 김봄님」) 앞말이 한글이어도 가린다.
 */
function maskTwoSyllable(out, name) {
  const re = new RegExp(`(?<![가-힣])${escRe(name)}(?=(${NAME_TAIL})(?![가-힣])|\\s*${NAME_TITLE}|(?![가-힣]))`, 'g');
  return out.replace(re, (m, tail, offset, whole) => {
    if (tail || TITLE_AFTER.test(whole.slice(offset + m.length))) return NAME_MASK;
    // 따로 쓴 두 글자: 바로 앞 낱말이 한글이면(「고객 지원」) 합성어로 보고 그대로 둔다.
    const before = whole.slice(0, offset).replace(/\s+$/, '');
    return before && HANGUL.test(before.slice(-1)) ? m : NAME_MASK;
  });
}

/**
 * 자유 입력에서 개인정보 꼴(maskPii)과 이미 아는 사람 이름을 「[이름 가림]」으로 바꾼다.
 * extraNames: 같은 응답의 이름 칸, 표기 이름, 담당자 이름(두 글자 이상). 이름을 짐작해 가리지 않는다.
 */
export function maskPersonalNames(str, { extraNames = [] } = {}) {
  let out = maskPii(str).text;
  const names = [...new Set(extraNames.map((n) => String(n ?? '').trim()).filter((n) => n.length >= 2 && !isGenericNameWord(n)))].sort((a, b) => b.length - a.length);
  for (const n of names) {
    out = /^[가-힣]{2}$/.test(n) ? maskTwoSyllable(out, n) : out.replace(new RegExp(escRe(n), 'g'), NAME_MASK);
  }
  return out;
}

/* ── 칸 이름 맞추기 ──────────────────────────────────────────────── */

// 앞에 있는 칸이 먼저 머리를 가져간다(「학교 계정」이 「계정」보다 먼저). 한 칸 안에서는 별칭 순서가 우선이다.
// 과정(어떤 수업)과 회차(같은 날 여러 반)는 서로 다른 칸이다.
export const COURSE_ALIASES = Object.freeze(['course', 'lectureid', 'lecture', '과정명', '강의명', '과정']);
export const SESSION_ALIASES = Object.freeze(['session', '회차', '일정id', '분반']);
const FIELD_ALIASES = [
  ['org', ['org', '기관이름', '기관명', '기관', '회사명']],
  ['date', ['date', '강의일', '수업일']],
  ['course', COURSE_ALIASES],
  ['session', SESSION_ALIASES],
  ['under14', ['under14', '만14세', '14세', '연령', '나이']],
  ['schoolAccount', ['schoolaccount', '학교관리계정', '학교계정']],
  ['restrictions', ['restrictions', '보안제한', '차단도구', '보안', '차단', '제한']],
  ['painPoint', ['painpoint', '반복업무', '가장귀찮은업무', '귀찮은', '반복']],
  ['goal', ['goal', '기대']],
  ['wifi', ['wifi', '와이파이', '네트워크', '현장환경', '인터넷']],
  ['level', ['level', '수준', 'ai경험', '경험']],
  ['account', ['account', 'ai계정', '계정']],
  ['device', ['device', '기기']],
];
export const norm = (s) => String(s ?? '').toLowerCase().replace(/[\s_\-·()[\]?:.,]/g, '');
const includesHit = (k, a) => k.includes(a);
// 「과정명」 · 「강의명」 · 「과정」은 원래 머리가 그 낱말뿐이거나 괄호 안내만 붙을 때만 과정 칸이다
// (「과정에서 기대하는 것」 · 「과정명에 대한 의견」은 과정 칸이 아니다).
const COURSE_HEAD = /^(?:과정명|강의명|과정)(?:\s*[(（]|$)/;
const STRICT_COURSE_ALIASES = new Set(['과정명', '강의명', '과정']);
const aliasAllowed = (a, key) => !STRICT_COURSE_ALIASES.has(a) || COURSE_HEAD.test(String(key).trim());

/**
 * 머리 목록을 표준 칸에 맞춘다. 칸 순서대로, 한 칸 안에서는 별칭 순서대로 정확히 같은 머리를 먼저 찾고
 * 없으면 부분 일치를 찾는다(CSV 열 순서와 상관없이 「공개 동의」가 「공개」보다 먼저 잡힌다).
 * @returns {Map<string,string>} 표준 칸 → 원래 머리(matchedHeaders)
 */
export function matchColumns(keys, fields, hitFn = includesHit) {
  const taken = new Set();
  const out = new Map();
  const normed = keys.map((key) => [key, norm(key)]);
  for (const [field, aliases] of fields) {
    let found = null;
    for (const a of aliases) {
      found = normed.find(([key, k]) => !taken.has(key) && k === a && aliasAllowed(a, key));
      if (found) break;
    }
    if (!found) {
      for (const a of aliases) {
        found = normed.find(([key, k]) => !taken.has(key) && hitFn(k, a) && aliasAllowed(a, key));
        if (found) break;
      }
    }
    if (found) { out.set(field, found[0]); taken.add(found[0]); }
  }
  return out;
}

/** 여러 응답 행 가운데 표준 칸 머리가 실제로 있었던 칸들. */
export function detectColumns(rows, fields = FIELD_ALIASES, hitFn = includesHit) {
  const present = new Set();
  for (const r of rows || []) for (const f of matchColumns(Object.keys(r || {}), fields, hitFn).keys()) present.add(f);
  return present;
}

/** 모든 응답 행의 머리를 모아 어떤 원래 머리가 어떤 표준 칸에 맞았는지 돌려준다(운영자 확인용). */
export function matchedHeadersOf(rows, fields = FIELD_ALIASES, hitFn = includesHit) {
  const keys = [];
  for (const r of rows || []) for (const k of Object.keys(r || {})) if (!keys.includes(k)) keys.push(k);
  return Object.fromEntries(matchColumns(keys, fields, hitFn));
}

/** 「org ← 기관 이름, date ← 강의일」처럼 한 줄로. 맞은 칸이 없으면 「(맞은 칸 없음)」. */
export const describeMatched = (m) => {
  const e = Object.entries(m || {});
  return e.length ? e.map(([f, h]) => `${f} ← ${h}`).join(', ') : '(맞은 칸 없음)';
};

/* ── 기관 · 과정 · 강의일로 한 회차만 고르기 ─────────────────────── */

const LEGAL_MARKS = [
  ['corp', /\(주\)|（주）|㈜|주식회사/g],
  ['foundation', /\(재\)|（재）|재단법인/g],
  ['llc', /\(유\)|（유）|유한회사/g],
  ['assoc', /\(사\)|（사）|사단법인/g],
  ['partner', /\(합\)|（합）|합자회사/g],
];

/** 기관 이름을 법인 종류(위치와 상관없이 뗀 법인 표기)와 나머지(소문자, 공백 제거)로 나눈다. */
export function parseOrg(s) {
  // 「( 주 ) 가상교육」처럼 괄호 안에 빈칸이 있는 법인 표기도 「(주)」로 모은다.
  let rest = String(s ?? '').replace(/\(\s*([주재유사합])\s*\)/g, '($1)').replace(/（\s*([주재유사합])\s*）/g, '($1)');
  let legal = null;
  for (const [kind, re] of LEGAL_MARKS) {
    re.lastIndex = 0;
    if (re.test(rest)) { legal = legal || kind; re.lastIndex = 0; rest = rest.replace(re, ''); }
  }
  return { legal, base: rest.toLowerCase().replace(/\s+/g, '') };
}

/** 기관 이름 비교용: 대소문자, 공백, 법인 표기를 뗀 이름. */
export const normOrg = (s) => parseOrg(s).base;

/** 같은 기관인지: 나머지 이름이 같고, 둘 다 법인 표기가 있으면 종류도 같아야 한다(「주식회사」와 「(재)」는 다른 기관). */
export function orgsMatch(a, b) {
  const pa = parseOrg(a);
  const pb = parseOrg(b);
  return pa.base !== '' && pa.base === pb.base && (!pa.legal || !pb.legal || pa.legal === pb.legal);
}

const DATE_END = '(?:일|\\.)?(?=\\s|$|[(（])';
const FULL_DATE = new RegExp(`^(\\d{4})\\s*[-./년]\\s*(\\d{1,2})\\s*[-./월]\\s*(\\d{1,2})\\s*${DATE_END}`);
// 구글 시트를 미국식 날짜로 내보낸 「2/17/2027」.
const US_DATE = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?=\s|$)/;

/**
 * 「2027-02-17」, 「2027-02-17(수)」, 「2027. 2. 17.」, 「2027/2/17」, 「2027년 2월 17일 (수)」, 「2/17/2027」을 YYYY-MM-DD로.
 * 연도가 없는 「2월 17일」 · 「02-17」은 연도를 짐작하지 않고 ''로 둔다. 실제 날짜가 아니어도 ''.
 */
export function toYmd(v) {
  if (v instanceof Date && !Number.isNaN(v.getTime())) return new Date(v.getTime() + 9 * 3600 * 1000).toISOString().slice(0, 10);
  const s = String(v ?? '').trim();
  let y; let mo; let d;
  const m = s.match(FULL_DATE);
  const us = m ? null : s.match(US_DATE);
  if (m) [, y, mo, d] = m;
  else if (us) [, mo, d, y] = us;
  else return '';
  const ymd = `${y}-${mo.padStart(2, '0')}-${d.padStart(2, '0')}`;
  return isYmd(ymd) ? ymd : '';
}

const normCourse = (s) => String(s ?? '').toLowerCase().replace(/[\s「」『』"'()[\]·.,:_\-]/g, '');

/**
 * 응답의 과정 칸 값(원문)이 이번 과정(id, 「1번 …」 이름, 제목)을 가리키는지.
 * 빈칸을 지우기 전에 첫 낱말도 id와 견준다(「talk PM」은 talk 과정의 PM 회차).
 */
export function courseMatchesLecture(raw, { lectureId = '', lectureName = '', lectureTitle = '' }) {
  const v = normCourse(raw);
  if (!v) return false;
  const id = normCourse(lectureId);
  const names = [lectureName, lectureTitle].map(normCourse).filter((x) => x.length >= 2);
  const first = normCourse(String(raw ?? '').trim().split(/[\s·,/|]+/)[0]);
  if (id && (v === id || first === id || new RegExp(`^${escRe(id)}(?![a-z])`).test(v))) return true;
  const num = String(lectureName).match(/^(\d+)번/);
  if (num && (v === `${num[1]}번` || new RegExp(`^${num[1]}번(?!\\d)`).test(v))) return true;
  return names.some((n) => v === n || v.includes(n) || (v.length >= 4 && n.includes(v)));
}

const OTHER_LECTURES = (lectureId) => ALL_LECTURES.filter((l) => l.id !== lectureId).map((l) => ({ lectureId: l.id, lectureName: nameOf(l), lectureTitle: l.title }));

const sessionTokens = (s) => String(s ?? '').toLowerCase().split(/[\s·,/()[\]「」『』_\-.:|]+/).filter(Boolean);
/** 회차 값이 원하는 회차와 같은지: 통째로 같거나, 구분자로 나눈 낱말 하나가 같다(「1」은 「10」에 걸리지 않는다). 「오후」와 「오후반」은 같게 본다. */
export function sessionTokenMatch(raw, want) {
  const w = String(want ?? '').toLowerCase().replace(/\s+/g, '');
  if (!w) return false;
  const whole = String(raw ?? '').toLowerCase().replace(/\s+/g, '');
  const same = (t) => t === w || t === `${w}반` || w === `${t}반`;
  return same(whole) || sessionTokens(raw).some(same);
}

/** 원문 빈도 모음(제외된 기관 · 날짜 …). */
const sampleBag = () => new Map();
const addSample = (bag, raw) => { const t = String(raw ?? '').trim() || '(빈칸)'; bag.set(t, (bag.get(t) || 0) + 1); };
const bagList = (bag) => [...bag.entries()].sort((a, b) => b[1] - a[1]).map(([text, count]) => ({ text, count }));
/** 「한빛(1건), (재)가상교육(2건)」처럼 최대 다섯 개(콘솔 · 경고 한 줄용). */
export const sampleText = (list, max = 5) => list.slice(0, max).map((x) => `${x.text}(${x.count}건)`).join(', ') + (list.length > max ? ` 외 ${list.length - max}가지` : '');

const SAMPLE_LABELS = [
  ['orgs', '제외된 기관'], ['courses', '다른 과정'], ['unknownCourses', '알 수 없는 과정'], ['sessions', '다른 회차'],
  ['dates', '다른 강의일'], ['unparseableDates', '알아볼 수 없는 강의일'],
];
/** 운영자 확인 파일용: filterSession의 excludedSamples를 자르지 않고 전부 마크다운 목록으로. 뺀 것이 없으면 빈 배열. */
export function renderExcludedSamplesMd(samples, { prefix = '', md = (x) => x } = {}) {
  const L = [];
  for (const [key, label] of SAMPLE_LABELS) {
    const list = samples?.[key] || [];
    if (!list.length) continue;
    L.push(`- ${prefix ? `${md(prefix)} ` : ''}${label}(${list.length}가지): ${list.map((x) => `${md(x.text)}(${x.count}건)`).join(', ')}`);
  }
  return L;
}
const rawDate = (v) => (v instanceof Date ? (Number.isNaN(v.getTime()) ? '잘못된 날짜' : v.toISOString()) : String(v ?? '').trim());

/**
 * 여러 기관 · 과정 · 회차 · 강의일이 한 시트에 섞여 있을 때 이번 회차 행만 고른다.
 * 1) 기관: 법인 종류까지 맞춰 같은 기관만. 기관이 빈 행은 빼고 알린다.
 * 2) 다른 날짜가 섞였는지는 과정을 거르기 전에(기관만 거른 행 전체에서) 먼저 본다.
 * 3) 과정: 이번 과정과 맞으면 둔다. 다른 카탈로그 과정이면 빼고, 그런 행이 있을 때만 과정이 빈 행도 뺀다.
 *    카탈로그 어디에도 맞지 않는 자유 문구(「AI 교육」)는 원문과 함께 알리고 뺀다.
 * 4) 회차(--session): 회차 칸 값이 낱말 단위로 같아야 한다. 회차 칸이 비면 과정 칸에 「talk 오후」처럼 함께 적힌 경우만 둔다.
 * 5) 강의일: 다른 날과 알아볼 수 없는 날은 빼고 원문을 알린다. 빈 강의일은 다른 날짜가 없을 때만 같은 회차로 센다.
 * 기관 칸이나 강의일 칸이 아예 없는 단독 자료는 그대로 둔다.
 */
export function filterSession(rows, { org = '', date = '', lectureId = '', lectureName = '', lectureTitle = '', session = '' } = {},
  { getOrg, getDate, getCourse = () => '', getSession = () => '', hasOrgCol = false, hasDateCol = false, hasCourseCol = false, hasSessionCol = false } = {}) {
  const warnings = [];
  // 예전 CSV: 과정 칸 없이 회차 칸에 과정 id(「talk」 · 「report」)를 적었으면, --session이 없을 때 회차 칸을 과정 칸으로도 쓴다.
  if (!hasCourseCol && hasSessionCol && !String(session ?? '').trim() && lectureId) {
    const all = [{ lectureId, lectureName, lectureTitle }, ...OTHER_LECTURES(lectureId)];
    if (rows.some((r) => { const v = String(getSession(r) ?? '').trim(); return v && all.some((l) => courseMatchesLecture(v, l)); })) {
      getCourse = getSession;
      hasCourseCol = true;
      warnings.push('과정 칸이 없어 회차 칸의 과정 id(예: talk, report)로 과정을 나눴습니다.');
    }
  }
  const breakdown = { excludedOrg: 0, blankOrg: 0, excludedCourse: 0, unknownCourse: 0, blankCourse: 0, excludedSession: 0, blankSession: 0, excludedDate: 0, unparseableDate: 0, undatedExcluded: 0, undatedIncluded: 0 };
  const bags = { orgs: sampleBag(), courses: sampleBag(), unknownCourses: sampleBag(), sessions: sampleBag(), dates: sampleBag(), unparseableDates: sampleBag() };
  let kept = rows;

  // 1) 기관
  const anyOrg = rows.some((r) => normOrg(getOrg(r)) !== '');
  const byOrg = !!normOrg(org) && (hasOrgCol || anyOrg);
  if (byOrg) {
    kept = kept.filter((r) => {
      const raw = getOrg(r);
      if (orgsMatch(raw, org)) return true;
      if (normOrg(raw)) { breakdown.excludedOrg++; addSample(bags.orgs, raw); } else breakdown.blankOrg++;
      return false;
    });
    if (breakdown.blankOrg && !anyOrg) warnings.push(`기관 칸은 있는데 모든 응답의 기관 이름이 비어 있어 ${breakdown.blankOrg}건을 집계하지 않았습니다. 응답의 기관 칸을 채우거나, 이 기관만의 자료라면 기관 칸을 지우고 다시 실행하세요.`);
    else if (breakdown.blankOrg) warnings.push(`기관 이름이 빈 응답 ${breakdown.blankOrg}건을 제외했습니다.`);
    if (breakdown.excludedOrg) warnings.push(`제외된 기관: ${sampleText(bagList(bags.orgs))}. 같은 기관인데 다르게 적혔다면 응답의 기관 이름을 고치고 다시 실행하세요.`);
    // --org에 법인 표기가 없으면 「가상교육 주식회사」와 「(재)가상교육」이 함께 맞을 수 있다. 법인 종류가 둘 이상이면 알린다.
    if (!parseOrg(org).legal) {
      const kinds = new Set(kept.map((r) => parseOrg(getOrg(r)).legal).filter(Boolean));
      if (kinds.size >= 2) warnings.push('같은 이름에 서로 다른 법인격(주식회사·재단법인 등) 응답이 함께 집계됐습니다. --org에 법인 표기를 넣어 구분해 주세요.');
    }
  }

  // 2) 다른 날짜 회차가 섞였는지(과정을 거르기 전). 알아볼 수 없는 강의일(「2월 18일」)도 다른 회차일 수 있다.
  const otherDates = new Set();
  let unknownDates = 0;
  if (date) {
    for (const r of kept) {
      const v = getDate(r);
      const y = toYmd(v);
      if (y && y !== date) otherDates.add(y);
      else if (!y && rawDate(v) !== '') unknownDates++;
    }
  }

  // 3) 과정
  const lecture = { lectureId, lectureName, lectureTitle };
  const others = OTHER_LECTURES(lectureId);
  const courseOf = (r) => String(getCourse(r) ?? '').trim();
  const isOther = (v) => others.some((o) => courseMatchesLecture(v, o));
  const anyCourse = kept.some((r) => courseOf(r) !== '');
  const byCourse = (hasCourseCol || anyCourse) && !!lectureId;
  if (byCourse) {
    const sameDayOrUnknown = (r) => { const y = toYmd(getDate(r)); return !date || !y || y === date; };
    const mixedCourses = kept.some((r) => { const v = courseOf(r); return v && !courseMatchesLecture(v, lecture) && isOther(v) && sameDayOrUnknown(r); });
    kept = kept.filter((r) => {
      const v = courseOf(r);
      if (v) {
        if (courseMatchesLecture(v, lecture)) return true;
        if (isOther(v)) { breakdown.excludedCourse++; addSample(bags.courses, getCourse(r)); } else { breakdown.unknownCourse++; addSample(bags.unknownCourses, getCourse(r)); }
        return false;
      }
      if (mixedCourses) { breakdown.blankCourse++; return false; }
      return true;
    });
    if (breakdown.excludedCourse) warnings.push(`다른 과정 응답 ${breakdown.excludedCourse}건을 제외했습니다: ${sampleText(bagList(bags.courses))}.`);
    if (breakdown.unknownCourse) warnings.push(`과정 칸이 어느 과정인지 알 수 없는 응답 ${breakdown.unknownCourse}건을 제외했습니다: ${sampleText(bagList(bags.unknownCourses))}. 이번 수업 응답이 맞다면 과정 칸을 과정 id(예: ${lectureId})로 고치고 다시 실행하세요.`);
    if (breakdown.blankCourse) warnings.push(`과정 칸이 빈 응답 ${breakdown.blankCourse}건은 같은 기관의 다른 과정 응답이 함께 있어 어느 수업인지 알 수 없어 제외했습니다.`);
  }

  // 4) 회차
  const wantSession = String(session ?? '').trim();
  let bySession = false;
  if (wantSession) {
    const anySessionInfo = hasSessionCol || hasCourseCol || kept.some((r) => String(getSession(r) ?? '').trim() || String(getCourse(r) ?? '').trim());
    if (!anySessionInfo) {
      warnings.push('응답에 회차 칸과 과정 칸이 없어 --session으로 회차를 나누지 못했습니다. 파일 이름에만 회차가 붙습니다.');
    } else {
      bySession = true;
      kept = kept.filter((r) => {
        const s = String(getSession(r) ?? '').trim();
        if (s) {
          if (sessionTokenMatch(s, wantSession)) return true;
          breakdown.excludedSession++; addSample(bags.sessions, s); return false;
        }
        const c = String(getCourse(r) ?? '').trim();
        if (c && courseMatchesLecture(c, lecture) && sessionTokenMatch(c, wantSession)) return true;
        breakdown.blankSession++;
        return false;
      });
      if (breakdown.excludedSession) warnings.push(`다른 회차 응답 ${breakdown.excludedSession}건을 제외했습니다: ${sampleText(bagList(bags.sessions))}.`);
      if (breakdown.blankSession) warnings.push(`회차를 알 수 없는 응답 ${breakdown.blankSession}건을 제외했습니다(회차 칸이 비었고 과정 칸에도 「${wantSession}」이 없음).${hasSessionCol ? '' : ' 응답에 회차 칸이 없습니다.'}`);
    }
  }

  // 5) 강의일
  const byDate = !!date && (hasDateCol || kept.some((r) => rawDate(getDate(r)) !== ''));
  if (byDate) {
    kept = kept.filter((r) => {
      const v = getDate(r);
      const y = toYmd(v);
      const raw = rawDate(v);
      if (y) { if (y === date) return true; breakdown.excludedDate++; addSample(bags.dates, raw); return false; }
      if (raw) { breakdown.unparseableDate++; addSample(bags.unparseableDates, raw); return false; }
      if (otherDates.size || unknownDates) { breakdown.undatedExcluded++; return false; }
      breakdown.undatedIncluded++;
      return true;
    });
    if (breakdown.excludedDate) warnings.push(`다른 강의일 응답 ${breakdown.excludedDate}건을 제외했습니다: ${sampleText(bagList(bags.dates))}.`);
    if (breakdown.unparseableDate) warnings.push(`알아볼 수 없는 강의일: ${sampleText(bagList(bags.unparseableDates))}. 연도까지 적은 날짜(예: ${date})로 고치고 다시 실행하세요.`);
    if (breakdown.undatedIncluded) warnings.push(`강의일이 비어 있는 같은 기관 응답 ${breakdown.undatedIncluded}건을 포함했습니다(다른 날짜 회차가 없어 같은 회차로 집계).`);
    if (breakdown.undatedExcluded) {
      warnings.push(otherDates.size
        ? `강의일이 비어 있는 같은 기관 응답 ${breakdown.undatedExcluded}건은 다른 날짜 회차가 함께 있어 제외했습니다.`
        : `강의일이 비어 있는 같은 기관 응답 ${breakdown.undatedExcluded}건은 알아볼 수 없는 강의일 응답이 함께 있어 다른 날짜 회차가 섞였을 수 있으므로 제외했습니다.`);
    }
  }

  const excludedSamples = Object.fromEntries(Object.entries(bags).map(([k, b]) => [k, bagList(b)]));
  return { rows: kept, filteredOutCount: rows.length - kept.length, byOrg, byDate, byCourse, bySession, breakdown, warnings, excludedSamples };
}

/** 응답 한 줄의 머리를 표준 칸에 맞춘다. 맞지 않는 칸(타임스탬프, 이름, 메일 주소)은 버린다. */
export function mapFields(row) {
  const out = {};
  for (const [field, key] of matchColumns(Object.keys(row || {}), FIELD_ALIASES)) out[field] = row[key] instanceof Date ? row[key] : String(row[key] ?? '').trim();
  return out;
}

/* ── 값 분류 ─────────────────────────────────────────────────────── */

export function classifyDevice(v) {
  const s = String(v ?? '').trim();
  if (!s) return 'unknown';
  if (/없|미지참|못\s?가져|none/i.test(s)) return 'none';
  if (/노트북|랩탑|laptop|맥북|pc|컴퓨터|데스크톱/i.test(s)) return 'laptop';
  if (/태블릿|아이패드|tablet|ipad/i.test(s)) return 'tablet';
  if (/휴대폰|핸드폰|스마트폰|폰|phone|모바일|mobile/i.test(s)) return 'phone';
  return 'unknown';
}

export function classifyYesNo(v) {
  const s = String(v ?? '').trim();
  if (!s) return 'unknown';
  if (/없|미보유|아니|안\s?만|^no$|^n$|false|^x$|미확인|모름|모르/i.test(s)) return 'no';
  if (/있|보유|^yes$|^y$|true|^o$|^예|^네|준비|확인/i.test(s)) return 'yes';
  return 'unknown';
}

export function classifyLevel(v) {
  const s = String(v ?? '').trim();
  if (!s) return 'unknown';
  if (/처음|입문|초보|beginner|안\s?써|써\s?본\s?적\s?없|거의/i.test(s)) return '입문';
  if (/활용|업무에|매일|자주|능숙|advanced|고급|숙련/i.test(s)) return '활용';
  if (/중급|가끔|몇\s?번|intermediate|보통|조금/i.test(s)) return '중급';
  return 'unknown';
}

export function isUnder14(v) {
  const s = String(v ?? '').trim();
  if (!s) return false;
  if (/미만/.test(s) && !/아니/.test(s)) return true;
  const age = s.match(/만?\s?(\d{1,2})\s?세/);
  if (age) return Number(age[1]) < 14;
  if (/^\d{1,2}$/.test(s)) return Number(s) < 14;
  return /^(예|네|yes|y|true)$/i.test(s);
}

const BLOCK_WORDS = ['차단', '방화벽', '금지', '불가', '폐쇄망', '사내망', '막힘', '막혀', '막혔', '안 돼', '안돼', '접속 안'];
// 한 칸을 문장 · 절로 나눈다(「ChatGPT는 차단됩니다. 다른 도구는 제한 없음」은 두 절).
const CLAUSE_SPLIT = /[.。!?\n,;/]+|\s+(?:하지만|그러나|그런데|다만|대신|나머지는|그\s*외(?:에는|는|에)?)\s+/;
const PLAIN_NEGATIVE = /^(?:없음|없어요|없습니다|없다|없네요|해당\s*없(?:음|어요|습니다|다)?|해당\s*사항\s*없(?:음|어요|습니다)?|특별히\s*없(?:음|어요|습니다|다)?|딱히\s*없(?:음|어요|습니다|다)?|별도로?\s*없(?:음|어요|습니다|다)?|따로\s*없(?:음|어요|습니다|다)?|아직\s*없(?:음|어요|습니다|다)?|없는\s*것\s*같(?:아요|습니다|다)?|없을\s*것\s*같(?:아요|습니다|다)?|아니요|아니오|아뇨|아닙니다|아니|모름|모르겠(?:어요|습니다|음|다)?|잘\s*모르(?:겠(?:어요|습니다|음|다)?|ㅁ)?|아직\s*모르(?:겠(?:어요|습니다|음|다)?)?|미확인|무|none|no|n\/a|na|-|x)$/i;
// 절 전체가 「차단된 것 없음」, 「사내망 문제 없습니다」처럼 차단 · 제한을 부정하는 경우. 양끝을 고정해 절의 일부만 맞는 일이 없다.
const NEGATED_BLOCK = /^(?:(?:다른|나머지|그\s*외|별도|특별한?|따로|사내|사내망|회사|회사망|와이파이|네트워크|인터넷|모든?)\s*)*(?:도구|사이트|ai|서비스|것|곳|부분|환경)?(?:은|는|이|가|도|에서)?\s*(?:차단|막힌|막힘|제한|금지|문제|이상|제약)(?:된|되는|은|는|이|가|도)?\s*(?:것|곳|사이트|도구|부분)?(?:은|는|이|가|도)?\s*(?:없(?:음|어요|습니다|다|네요|을\s*것\s*같(?:아요|습니다|다)|는\s*것\s*같(?:아요|습니다|다))?|않(?:음|아요|습니다|다)|아닙니다|아니요|무)$/i;
// 절 전체가 「모두 접속 가능합니다」처럼 열려 있다는 말뿐인 경우(「사용 가능한 건 사내 Copilot뿐」은 아니다).
const OPEN_ACCESS = /^(?:(?:모두|다|전부|사내망|와이파이|네트워크|인터넷)\s*)*(?:접속\s*가능|사용\s*가능|이용\s*가능|열려\s*있(?:음|어요|습니다|다)?|잘\s*됨|잘\s*됩니다|잘\s*돼요|원활(?:함|해요|합니다)?|양호(?:함|해요|합니다)?)(?:합니다|해요|함|입니다|임)?$/;
// 절 전체가 「제한 없이 사용 가능합니다」 · 「문제없이 잘 됩니다」처럼 제한 없이 쓴다는 말뿐인 경우.
const USE_OK = '(?:(?:사용|이용|접속)\\s*(?:가능(?:합니다|해요|함|하다|입니다|임)?|할\\s*수\\s*있(?:어요|습니다|음|다)?|하고\\s*있(?:어요|습니다|음|다)?|중(?:입니다|이에요)?|합니다|해요)|잘\\s*(?:됨|됩니다|돼요|되고\\s*있(?:어요|습니다|음|다)?|씁니다|쓰고\\s*있(?:어요|습니다|음|다)?)|쓰고\\s*있(?:어요|습니다|음|다)?|씁니다|가능(?:합니다|해요|함)?|원활(?:함|해요|합니다)?)';
const NO_LIMIT_USE = new RegExp(`^(?:(?:모두|다|전부|사내|사내망|회사|와이파이|네트워크|인터넷|ai|도구)\\s*)*(?:은|는|에서)?\\s*(?:제한|차단|막힘|문제|이상)\\s*(?:이|은|는|도)?\\s*없이\\s*(?:(?:모두|다|전부)\\s*)?${USE_OK}$`, 'i');
// 절 전체가 「제한 없는 것으로 알고 있습니다」 · 「차단은 없는 것 같아요」처럼 없다고 짐작하는 말뿐인 경우.
const NO_LIMIT_BELIEF = /^(?:(?:사내|사내망|회사|와이파이|네트워크|인터넷|별도|특별한?|따로)\s*)*(?:제한|차단|막힘|막힌\s*것|문제|이상|제약)\s*(?:은|는|이|가|도)?\s*없는\s*(?:것으로\s*알고\s*있(?:어요|습니다|음|다)?|것\s*같(?:아요|습니다|다|음)?)$/i;
const trimClause = (s) => String(s ?? '').replace(/^[\s.。!?~…'"()]+|[\s.。!?~…'"()]+$/g, '').trim();

/** 차단이 없다 · 모른다 · 아니다만 말하는 절인지(빈 절도 여기에 든다). */
export function isNonBlockClause(clause) {
  const c = trimClause(clause);
  if (!c) return true;
  return PLAIN_NEGATIVE.test(c) || NEGATED_BLOCK.test(c) || OPEN_ACCESS.test(c) || NO_LIMIT_USE.test(c) || NO_LIMIT_BELIEF.test(c);
}
// 칸 전체를 먼저 부정 답으로 떨어뜨리지 않는다(「제한 없음, ChatGPT는 차단됩니다」). 언제나 절로 나눈 뒤 절마다 본다.
// 「n/a」는 빗금으로 나누지 않는다.
const clausesOf = (v) => String(v ?? '').replace(/(^|[^a-z])n\/a(?![a-z])/gi, '$1na').split(CLAUSE_SPLIT).map(trimClause).filter(Boolean);

/** 응답이 「없음」 · 「모름」 같은 부정 답인지(칸 전체 기준). */
export const isNegativeAnswer = (v) => isNonBlockClause(v);

/**
 * 보안 제한 칸: 절로 나눠 부정 · 모름이 아닌 실질 절이 하나라도 있으면 차단으로 본다.
 * 현장 환경 칸: 부정이 아닌 절에 차단 낱말이 있을 때만.
 */
export function isSecurityBlock({ restrictions = '', wifi = '' } = {}) {
  if (clausesOf(restrictions).some((c) => !isNonBlockClause(c))) return true;
  return clausesOf(wifi).some((c) => !isNonBlockClause(c) && BLOCK_WORDS.some((k) => c.includes(k)));
}
const pct = (n, total) => (total ? n / total : 0);

function tally(items) {
  const map = new Map();
  for (const raw of items) {
    const t = raw.replace(/\s+/g, ' ').replace(/[.。!?,~]+$/, '').trim();
    if (!t) continue;
    const key = t.toLowerCase();
    const hit = map.get(key);
    if (hit) hit.count++; else map.set(key, { text: t, count: 1 });
  }
  return [...map.values()].sort((a, b) => b.count - a.count || a.text.localeCompare(b.text, 'ko'));
}

export function analyzeIntake({ lectureId, org = '', responses = [], date = '', session = '', people = null, audience = null, isSample = false } = {}) {
  const lecture = lectureById(lectureId);
  if (!Array.isArray(responses)) throw new Error('responses는 배열이어야 합니다.');
  if (date && !isYmd(date)) throw new Error(`date는 YYYY-MM-DD 형식이어야 합니다: ${date}`);
  if (audience && !AUDIENCE_IDS.includes(audience)) throw new Error(`audience는 ${AUDIENCE_IDS.join('|')} 중 하나여야 합니다: ${audience}`);
  const school = isSchoolContext(lecture, audience);
  const mapped = responses.map((r) => mapFields(r));
  const cols = detectColumns(responses);
  const picked = filterSession(mapped, { org, date, lectureId: lecture.id, lectureName: nameOf(lecture), lectureTitle: lecture.title, session }, {
    getOrg: (f) => f.org, getDate: (f) => f.date, getCourse: (f) => f.course, getSession: (f) => f.session,
    hasOrgCol: cols.has('org'), hasDateCol: cols.has('date'), hasCourseCol: cols.has('course'), hasSessionCol: cols.has('session'),
  });
  const matchedHeaders = matchedHeadersOf(responses);
  const headcount = parsePeople(people) ?? (picked.rows.length || null);
  const detail = detailFor(lecture, { headcount });
  const piiWarnings = [];
  const rows = picked.rows.map((f, i) => {
    const clean = {};
    for (const key of ['restrictions', 'painPoint', 'goal', 'wifi']) {
      const m = maskPii(f[key]);
      clean[key] = m.text;
      if (m.kinds.length) piiWarnings.push({ row: i + 1, field: key, kinds: m.kinds, message: `${i + 1}번째 응답의 ${key} 칸에서 ${m.kinds.join('·')} 꼴을 찾아 가렸습니다.` });
    }
    return {
      device: classifyDevice(f.device), account: classifyYesNo(f.account), level: classifyLevel(f.level),
      under14: isUnder14(f.under14), schoolAccount: f.schoolAccount == null ? null : classifyYesNo(f.schoolAccount),
      ...clean,
    };
  });
  const total = rows.length;
  const count = (key, val) => rows.filter((r) => r[key] === val).length;
  const devices = { laptop: count('device', 'laptop'), tablet: count('device', 'tablet'), phone: count('device', 'phone'), none: count('device', 'none'), unknown: count('device', 'unknown') };
  const account = { yes: count('account', 'yes'), no: count('account', 'no'), unknown: count('account', 'unknown') };
  account.readyRate = total ? account.yes / total : null;
  const levels = { 입문: count('level', '입문'), 중급: count('level', '중급'), 활용: count('level', '활용'), unknown: count('level', 'unknown') };

  const riskFlags = [];
  const flag = (code, title, action) => riskFlags.push({ code, title, action });

  const blockHits = rows.filter((r) => isSecurityBlock(r)).length;
  if (blockHits) {
    flag('security_block', `사내 보안이나 차단 제한을 적은 응답 ${blockHits}건`,
      '교육 담당자께 허용된 AI 도구와 접속 가능 여부를 먼저 확인하고, 막히면 강사 화면 시연과 미리 받아 둔 연습 자료로 진행할 준비를 합니다.');
  }
  // 기기 요건은 catalog의 DEVICE_NEEDS를 따른다(준비물 글귀를 뒤지지 않는다). 학교 수업은 학교가 기기를 준비한다.
  const need = deviceNeedFor(lecture);
  const phoneOk = need === 'laptop_or_phone';
  const short = devices.none + (phoneOk ? 0 : devices.phone + devices.tablet);
  if (need !== 'school' && !detail.isDemo && total && pct(short, total) >= 0.3) {
    flag('device_shortage', `${phoneOk ? '기기' : '노트북'} 없이 오는 응답 ${short}/${total}명(${Math.round(pct(short, total) * 100)}%)`,
      '휴대폰으로 따라 할 수 있는 단계를 표시하고, 짝꿍 실습과 강사 화면 시연을 같이 준비합니다. 주최 측에 여분 노트북이 있는지도 묻습니다.');
  }
  if (lecture.freeAccount && !detail.isDemo && total && pct(account.no, total) >= 0.3) {
    flag('account_missing', `AI 계정이 없는 응답 ${account.no}/${total}명(${Math.round(pct(account.no, total) * 100)}%)`,
      'D-1 안내 메일에 무료 계정 만드는 법을 넣고, 수업 첫 10분에 계정 만들기를 돕거나 해당 단계는 강사 시연으로 바꿉니다.');
  }
  if (headcount && lecture.capacity && headcount > lecture.capacity) {
    flag('over_capacity', `예상 인원 ${headcount}명이 권장 정원 ${lecture.capacityText}을 넘음`,
      lecture.scalable ? '실습을 강사 시연으로 바꾸고, 수강생은 다시 쓸 요청문 한 장을 가져가게 합니다.'
        : `${Math.ceil(headcount / lecture.capacity)}반으로 나누거나 인원을 줄이는 안을 교육 담당자와 협의합니다.`);
  }
  const minors = rows.filter((r) => r.under14).length;
  // 학교 수업이면 학교 계정 칸이 아예 없어도(null) 확인되지 않은 것으로 센다.
  const schoolUnchecked = school ? rows.filter((r) => r.schoolAccount !== 'yes').length : 0;
  if (minors || schoolUnchecked) {
    flag('minor_or_school_account', `만 14세 미만 ${minors}명, 학교 계정 미확인 ${schoolUnchecked}명`,
      '학생 개인 계정으로 AI를 쓰게 하지 않습니다. 강사 화면 시연과 종이 활동지로 바꾸고, 담당 교사와 보호자 안내를 확인합니다.');
  }
  if (total && pct(levels.입문, total) >= 0.25 && pct(levels.활용, total) >= 0.25) {
    flag('level_gap', `수준 차이가 큼(입문 ${levels.입문}명 · 활용 ${levels.활용}명)`,
      '모두가 끝낼 기본 과제와 빨리 끝낸 사람을 위한 도전 과제를 두 갈래로 준비합니다.');
  }

  const painPoints = tally(rows.map((r) => r.painPoint));
  const goals = tally(rows.map((r) => r.goal));
  const envNotes = tally(rows.map((r) => [r.wifi, r.restrictions].filter(Boolean).join(' / ')));
  const top = painPoints.slice(0, 3).map((p) => p.text);
  const practicePlan = {
    base: top.length ? top.map((t) => `기본 과제: 「${t}」를 가상 자료로 AI에 맡겨 한 번 끝내고 두 번 고치기`) : ['기본 과제: 강사가 준비한 가상 자료로 수업 단계를 그대로 따라 하기'],
    challenge: levels.활용 ? ['도전 과제: 같은 일을 다른 AI에도 맡겨 답을 견주고, 다시 쓸 요청문을 다듬기'] : [],
  };

  // 바깥 AI에 붙여 넣을 글이라 실제 기관 이름과 수강생이 적은 업무 원문은 넣지 않는다. 사람이 일반화해 채운다.
  const aiPromptPack = [
    `너는 기업 교육용 가상 연습 자료를 만드는 조교야. 아래 조건으로 「${lecture.title}」 실습에 쓸 가상 자료 3종을 만들어 줘.`,
    '- 조직 유형: [업종만 일반화해 입력, 예: 제조·물류 중소기업 — 실제 회사명 금지]',
    '- 반복 업무 유형: [이 점검표의 「가장 귀찮은 반복 업무」 요약에서 고객사명·금액·계약 내용을 뺀 일반 업무명 1~3개만 직접 입력]',
    `- 수준 분포: 입문 ${levels.입문}명, 중급 ${levels.중급}명, 활용 ${levels.활용}명`,
    '- 만들 것: ① 업무 원자료(메모나 표) 한 장 ② 그 자료로 만들 결과물의 양식 ③ 틀린 곳 셋을 일부러 넣은 검토용 초안',
    '- 지킬 것: 실제 사람 이름, 전화번호, 이메일, 주민번호, 실제 회사 이름과 계약·재무 숫자를 넣지 마. 모든 이름과 숫자는 지어낸 것임을 맨 위에 「가상 예시」라고 적어 줘.',
    '- 이 프롬프트에 실제 고객 정보나 사내 비밀을 덧붙이지 말 것(강사용 메모).',
  ].join('\n');

  return {
    isSample, org, date, session: session || '', audience: audience || null, school, lectureId: lecture.id, lectureName: nameOf(lecture), headcount, isDemo: detail.isDemo,
    inputCount: responses.length, filteredOutCount: picked.filteredOutCount, filteredBy: { org: picked.byOrg, date: picked.byDate, course: picked.byCourse },
    filterBreakdown: picked.breakdown, sessionWarnings: picked.warnings, excludedSamples: picked.excludedSamples, matchedHeaders,
    total, devices, account, levels, painPoints, goals, envNotes, riskFlags, piiWarnings, practicePlan, aiPromptPack,
  };
}

const pc = (n, t) => (t ? `${Math.round((n / t) * 100)}%` : '—');

export function renderIntakeChecklistMd(s) {
  const L = [];
  if (s.isSample) L.push('> **가상 예시** · 실제 기관과 수강생의 자료가 아닙니다.', '');
  L.push(`# 사전 환경 점검 정리: ${s.org || '(기관 미기재)'}`, '', `- 과정: ${s.lectureName}`, `- 강의일: ${s.date || '미정'}`, `- 응답 수: ${s.total}명${s.headcount && s.headcount !== s.total ? ` (예상 인원 ${s.headcount}명)` : ''}`);
  if (s.session) L.push(`- 회차: ${s.session}`);
  if (s.matchedHeaders) L.push(`- 칸 매칭: ${describeMatched(s.matchedHeaders)}`);
  if (s.filteredOutCount) L.push(`- 다른 기관이나 다른 강의일 응답 ${s.filteredOutCount}건은 집계에서 뺐습니다.`);
  for (const w of s.sessionWarnings || []) L.push(`- 집계 메모: ${w}`);
  const excluded = renderExcludedSamplesMd(s.excludedSamples);
  if (excluded.length) L.push('', '## 집계에서 뺀 원문 전체', '', ...excluded);
  L.push('');
  L.push('## 기기와 계정', '', `- 노트북 ${s.devices.laptop} · 태블릿 ${s.devices.tablet} · 휴대폰 ${s.devices.phone} · 없음 ${s.devices.none} · 모름 ${s.devices.unknown}`,
    `- AI 계정 준비: ${s.account.yes}/${s.total}명 (${pc(s.account.yes, s.total)})`,
    `- 수준: 입문 ${s.levels.입문} · 중급 ${s.levels.중급} · 활용 ${s.levels.활용} · 모름 ${s.levels.unknown}`, '');
  L.push('## 위험 신호와 대비', '');
  if (s.riskFlags.length) for (const f of s.riskFlags) L.push(`- [ ] **${f.title}**: ${f.action}`);
  else L.push('- 눈에 띄는 위험 신호가 없습니다.');
  L.push('', '## 가장 귀찮은 반복 업무', '');
  if (s.painPoints.length) s.painPoints.slice(0, 10).forEach((p, i) => L.push(`${i + 1}. ${p.text}${p.count > 1 ? ` (${p.count}명)` : ''}`));
  else L.push('- 응답이 없습니다.');
  L.push('', '## 맞춤 실습 과제', '', ...s.practicePlan.base.map((t) => `- ${t}`), ...s.practicePlan.challenge.map((t) => `- ${t}`));
  if (s.envNotes.length) L.push('', '## 현장 환경 메모', '', ...s.envNotes.map((n) => `- ${n.text}`));
  if (s.piiWarnings.length) L.push('', '## 개인정보 경고', '', ...s.piiWarnings.map((w) => `- ${w.message}`));
  L.push('', '## 가상 연습 자료 만들기 프롬프트', '', '```text', s.aiPromptPack, '```', '');
  return L.join('\n');
}

export function renderIntakeChecklistHtml(s) {
  const li = (a) => a.map((x) => `<li>${esc(x)}</li>`).join('');
  const body = `<section class="page">
${sampleBanner(s.isSample)}<div class="brand"><b>SYNK SHIFT</b><span>사전 환경 점검 정리</span></div>
<h1>${esc(s.org || '(기관 미기재)')}</h1>
<p class="lead">${esc(s.lectureName)} · 강의일 ${esc(s.date || '미정')}${s.session ? ` · 회차 ${esc(s.session)}` : ''} · 응답 ${s.total}명</p>
${s.filteredOutCount ? `<p class="muted">다른 기관이나 다른 강의일 응답 ${s.filteredOutCount}건은 집계에서 뺐습니다.</p>` : ''}
${(s.sessionWarnings || []).length ? `<div class="box warn"><b>집계 메모</b><ul>${li(s.sessionWarnings)}</ul></div>` : ''}
<table>
<tr><th>기기</th><td>노트북 ${s.devices.laptop} · 태블릿 ${s.devices.tablet} · 휴대폰 ${s.devices.phone} · 없음 ${s.devices.none} · 모름 ${s.devices.unknown}</td></tr>
<tr><th>AI 계정 준비</th><td>${s.account.yes}/${s.total}명 (${pc(s.account.yes, s.total)})</td></tr>
<tr><th>수준</th><td>입문 ${s.levels.입문} · 중급 ${s.levels.중급} · 활용 ${s.levels.활용} · 모름 ${s.levels.unknown}</td></tr>
</table>
<h2>위험 신호와 대비</h2>
${s.riskFlags.length ? s.riskFlags.map((f) => `<div class="box warn"><b>${esc(f.title)}</b><p>${esc(f.action)}</p></div>`).join('') : '<p>눈에 띄는 위험 신호가 없습니다.</p>'}
<h2>가장 귀찮은 반복 업무</h2>
<ol>${s.painPoints.slice(0, 10).map((p) => `<li>${esc(p.text)}${p.count > 1 ? ` (${p.count}명)` : ''}</li>`).join('') || '<li>응답이 없습니다.</li>'}</ol>
<h2>맞춤 실습 과제</h2><ul>${li([...s.practicePlan.base, ...s.practicePlan.challenge])}</ul>
${s.piiWarnings.length ? `<h2>개인정보 경고</h2><ul>${li(s.piiWarnings.map((w) => w.message))}</ul>` : ''}
<h2>가상 연습 자료 만들기 프롬프트</h2><pre class="box" style="white-space:pre-wrap;font-family:inherit">${esc(s.aiPromptPack)}</pre>
</section>`;
  return htmlDocument({ title: `${s.isSample ? '[가상 예시] ' : ''}${s.org} 사전 환경 점검`, body });
}
