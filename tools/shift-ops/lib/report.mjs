// 수업 직후 3문항 후기 + D+14 현업 적용도를 정직하게 모은다. 없는 수치는 만들지 않는다.
import { lectureById, nameOf, isYmd, AFTERCARE_POLICY, LINKS, isSchoolContext, AUDIENCE_IDS } from './catalog.mjs';
import { esc, htmlDocument, sampleBanner } from './html-pdf.mjs';
import {
  maskPii, filterSession, matchColumns, maskPersonalNames, NAME_MASK, norm, isGenericNameWord,
  COURSE_ALIASES, SESSION_ALIASES, describeMatched, sampleText, renderExcludedSamplesMd,
} from './intake.mjs';

export { maskPersonalNames };
export const NO_FOLLOWUP_TEXT = '아직 2주 뒤 응답이 수집되지 않았습니다';
export const NO_TIME_SAMPLE_TEXT = '2주 뒤 응답은 모였으나 전·후 시간(분)을 적은 표본이 아직 없습니다.';
export const PII_CHECK_TEXT = '자유 입력 본문에 사람 이름·고객사명·내부 기밀이 남아 있지 않은지 게시·공유 전 한 번 더 확인하세요.';

/* ── 칸 이름 맞추기 ──────────────────────────────────────────────── */

// 구글 폼이 만드는 실제 제목(「처음 걱정 (수업 전에 무엇이 걱정됐나요?)」 등)도 알아듣도록 정규화한 머리로 맞춘다.
// 앞에 있는 칸이 먼저 머리를 가져가고, 한 칸 안에서는 별칭 순서(정확히 같은 머리 먼저)가 열 순서보다 앞선다.
// 표기 이름은 일반 「이름」 칸을 절대 쓰지 않는다.
// 공개 동의 칸은 구체적인 별칭(공개 동의 · 공개 여부)으로 먼저 찾고(「공개 동의 (공개 이름은 선택 사항)」도 동의 칸),
// 그다음 표기 이름 칸을 찾는다. 두 글자 「공개」만 맞는 칸은 마지막에, 표기 이름 꼴(표기 이름 · 공개 이름)이 아닐 때만 동의 칸으로 본다.
const CONSENT_ALIASES = ['consent', '공개동의', '공개여부'];
const CONSENT_LOOSE = '공개';
const DISPLAY_NAME_ALIASES = ['displayname', '표기이름', '공개표기이름', '공개이름'];
const REVIEW_FIELDS = [
  ['consent', CONSENT_ALIASES],
  ['displayName', DISPLAY_NAME_ALIASES],
  ['org', ['org', '기관이름', '기관명', '기관', '회사명']],
  ['date', ['date', '강의일', '수업일']],
  ['course', COURSE_ALIASES],
  ['session', SESSION_ALIASES],
  ['beforeWorry', ['beforeworry', '처음걱정', '걱정']],
  ['outputMade', ['outputmade', '직접만든결과물', '결과물']],
  ['helpfulAction', ['helpfulaction', '가장도움이된진행', '도움']],
  ['role', ['role', '직무', '역할']],
];
const FOLLOWUP_FIELDS = [
  ['org', ['org', '기관이름', '기관명', '기관', '회사명']],
  ['date', ['date', '강의일', '수업일']],
  ['course', COURSE_ALIASES],
  ['session', SESSION_ALIASES],
  ['beforeMinutes', ['beforeminutes', '전분', '이전분', 'before']],
  ['afterMinutes', ['afterminutes', '후분', '이후분', 'after']],
  ['weeklyUses', ['weeklyuses', '주당횟수', '주횟수']],
  ['stillUsing', ['stillusing', '지금도쓰나요', '지금도사용', '계속사용']],
  ['blocker', ['blocker', '막힌점']],
  ['taskName', ['taskname', '맡긴업무', '업무']],
];
// 출력에는 절대 싣지 않고, 자유 입력 속 같은 이름을 가리는 데만 쓰는 칸.
const NAME_FIELDS = [['personName', ['이름', '성명', '성함', '작성자', '응답자', 'name']]];

// 짧은 별칭(두 글자)은 머리의 맨 앞에서만, 긴 별칭은 머리 어디에 있어도 맞춘다.
const hit = (k, a) => k === a || k.startsWith(a) || (a.length >= 3 && k.includes(a));

/** 표기 이름 꼴의 머리(표기 이름 · 공개 이름 · display name)인지. 이런 칸은 공개 동의 칸 후보가 아니다. */
const isDisplayNameKey = (key) => { const k = norm(key); return DISPLAY_NAME_ALIASES.some((a) => k.includes(a)); };
/** 공개 동의 칸 후보: 구체적인 동의 별칭이 맞거나, 「공개」만 맞으면서 표기 이름 꼴이 아닌 칸. */
const isConsentKey = (key) => {
  const k = norm(key);
  return CONSENT_ALIASES.some((a) => hit(k, a)) || (hit(k, CONSENT_LOOSE) && !isDisplayNameKey(key));
};

/** 후기 머리 맞추기: 구체적인 동의 별칭 → 표기 이름 → 나머지 칸, 마지막에 「공개」만 맞는 동의 칸(표기 이름 꼴 제외). */
function matchReviewColumns(keys) {
  const m = matchColumns(keys, REVIEW_FIELDS, hit);
  if (m.has('consent')) return m;
  const taken = new Set(m.values());
  const free = keys.filter((key) => !taken.has(key) && isConsentKey(key));
  const loose = free.find((key) => norm(key) === CONSENT_LOOSE) ?? free[0];
  return loose ? new Map([['consent', loose], ...m]) : m;
}

const matchFor = (keys, fields) => (fields === REVIEW_FIELDS ? matchReviewColumns(keys) : matchColumns(keys, fields, hit));
const detectCols = (rows, fields) => {
  const present = new Set();
  for (const r of rows || []) for (const f of matchFor(Object.keys(r || {}), fields).keys()) present.add(f);
  return present;
};
const matchedOf = (rows, fields) => {
  const keys = [];
  for (const r of rows || []) for (const k of Object.keys(r || {})) if (!keys.includes(k)) keys.push(k);
  return Object.fromEntries(matchFor(keys, fields));
};

/** 응답 한 줄을 표준 칸으로 옮긴다. 빈 값은 빈 문자열로 둔다. */
export function mapRow(row, fields) {
  const out = {};
  const matched = matchFor(Object.keys(row || {}), fields);
  for (const [field] of fields) out[field] = matched.has(field) ? row[matched.get(field)] : '';
  // 공개 동의 칸이 여러 개면(「공개 동의 (선택)」과 「공개」) 다른 칸이 가져가지 않은 나머지 동의 칸 값도 모은다.
  // 표기 이름 꼴의 칸(「공개 이름」)은 사람 이름이 든 칸이라 동의 값으로 읽지 않고, 자유 입력 속 이름 가리기에만 쓴다.
  if (fields === REVIEW_FIELDS) {
    const taken = new Set(matched.values());
    const free = Object.keys(row || {}).filter((key) => !taken.has(key));
    out.consentExtra = free.filter(isConsentKey).map((key) => String(row[key] ?? '').trim()).filter(Boolean);
    out.extraDisplayNames = free.filter(isDisplayNameKey).map((key) => String(row[key] ?? '').trim()).filter(Boolean);
  }
  return out;
}

const text = (v, max = 400) => maskPii(String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max)).text;

/** 같은 응답 행에서 이미 아는 사람 이름(이름 · 성명 · 작성자 … 칸, 표기 이름). 출력에는 쓰지 않는다. */
function namesInRow(row, extra = []) {
  const names = [...extra];
  for (const [key, v] of Object.entries(row || {})) {
    const k = String(key).toLowerCase().replace(/[\s_\-·()[\]?:.,]/g, '');
    if (NAME_FIELDS[0][1].some((a) => k === a || (a.length >= 2 && k.startsWith(a) && !/표기|공개/.test(k)))) names.push(String(v ?? '').trim());
  }
  // 「익명」 · 「비공개」 같은 일반 낱말은 이름 칸에 적혀 있어도 가릴 이름으로 보지 않는다.
  return names.map((n) => String(n ?? '').trim()).filter((n) => n.length >= 2 && !isGenericNameWord(n));
}

// 공개 동의는 정해 둔 말과 통째로 같을 때만 공개로 본다. 낱말이 들어 있는지로 짐작하지 않는다
// (「익명 공개 원하지 않음」에 「익명 공개」가 들어 있어도 공개가 아니다).
const consentKey = (v) => String(v ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
const CONSENT_ANONYMOUS = new Set(['anonymous', '익명', '익명 공개', '익명공개', '익명 공개 동의', '익명공개동의', '익명 공개 (실명 제외)', '익명공개(실명제외)',
  '익명 (실명 제외)', '익명(실명제외)', '익명 공개 (실명 불가)', '익명 공개(실명 불가)', '익명 공개 (이름 제외)', '익명 (이름 제외)'].map(consentKey));
// 사람 이름 공개에 명시적으로 동의한 말만 이름 공개다. 「기관명 공개」 · 「브랜드명 공개」는 사람 이름 동의가 아니다.
const CONSENT_NAMED = new Set(['named', '실명', '실명 공개', '실명공개', '실명 공개 동의', '실명공개동의', '이름 공개', '이름공개', '이름 공개 동의', '이름공개동의',
  '이름 표기', '실명 표기'].map(consentKey));
const CONSENT_PRIVATE = new Set(['private', '비공개', '비공개(내부 참고용)', '공개 안 함', '공개안함', '공개 불가', '공개불가', '공개 거부', '동의 안 함', '동의안함',
  '아니요', '아니오', 'no', '실명 공개 불가', '이름 공개 거절', '익명 공개 불가', '익명으로도 공개 거부', '실명은 공개하지 않습니다'].map(consentKey));
const CONSENT_RANK = { private: 0, anonymous: 1, named: 2 };

/**
 * 공개 동의 값을 판정한다. 빈 값과 정해 둔 비공개 말은 비공개, 정해 둔 익명 · 이름 공개 말만 공개.
 * 그 밖의 모든 값은 비공개로 두고 unrecognized를 켠다(운영자 확인 파일에 원문이 남는다).
 * @returns {{consent:'private'|'anonymous'|'named', unrecognized:boolean}}
 */
export function normalizeConsentDetailed(v) {
  const s = consentKey(v);
  if (!s) return { consent: 'private', unrecognized: false };
  if (CONSENT_ANONYMOUS.has(s)) return { consent: 'anonymous', unrecognized: false };
  if (CONSENT_NAMED.has(s)) return { consent: 'named', unrecognized: false };
  if (CONSENT_PRIVATE.has(s)) return { consent: 'private', unrecognized: false };
  return { consent: 'private', unrecognized: true };
}

/** 'private' | 'anonymous' | 'named'. 알 수 없거나 비어 있으면 'private'. */
export const normalizeConsent = (v) => normalizeConsentDetailed(v).consent;

/** 동의 칸이 여러 개일 때: 값이 서로 다르면 가장 보수적인 값(비공개 < 익명 < 이름 공개)을 고르고 충돌을 알린다. */
function resolveConsent(primary, extras = []) {
  const values = [primary, ...extras];
  const judged = values.map((v, i) => ({ raw: String(v ?? '').trim(), ...normalizeConsentDetailed(v), primary: i === 0 }))
    .filter((x) => x.primary || x.raw);
  const kinds = new Set(judged.map((x) => x.consent));
  const consent = judged.reduce((m, x) => (CONSENT_RANK[x.consent] < CONSENT_RANK[m] ? x.consent : m), judged[0].consent);
  return {
    consent,
    conflict: extras.length > 0 && kinds.size > 1,
    unrecognized: judged.filter((x) => x.unrecognized).map((x) => x.raw),
    raws: judged.map((x) => x.raw).filter(Boolean),
  };
}

// 익명 공개와 고객사 보고서에는 자유 입력 직무를 그대로 싣지 않는다(이름이 섞일 수 있다). 정해 둔 직군 이름으로만 바꾼다.
const ROLE_CATEGORIES = [
  [/물류|운영|(?<![a-z])cs(?![a-z])|고객\s?(지원|상담|응대)/i, '운영·물류·CS 실무자'],
  [/총무|인사|경영|기획/, '경영·기획·인사·총무 실무자'],
  [/마케팅|홍보|영업/, '영업·마케팅·홍보 실무자'],
  [/재무|회계|법무/, '재무·회계·법무 실무자'],
  [/개발|(?<![a-z])it(?![a-z])|연구/i, '연구·개발·IT 실무자'],
  [/교사|교육/, '교사·교육 담당'],
  [/대표|임원|소상공인/, '대표·임원'],
];
export const ANONYMOUS_ROLE_FALLBACK = '수강생';

/** 자유 입력 직무를 표준 직군으로만 바꾼다. 알아듣지 못하면 「수강생」. */
export function sanitizeAnonymousRole(raw) {
  const s = String(raw ?? '').trim();
  if (!s) return ANONYMOUS_ROLE_FALLBACK;
  for (const [re, label] of ROLE_CATEGORIES) if (re.test(s)) return label;
  return ANONYMOUS_ROLE_FALLBACK;
}

const FREE_REVIEW_KEYS = ['beforeWorry', 'outputMade', 'helpfulAction'];

/** 후기 한 줄을 고르고, 자유 입력을 가린 판(공개용)과 고객사 보고서용 판을 함께 만든다. 이름 목록은 밖으로 내보내지 않는다. */
function normalizeReviewFull(r = {}, { extraNames = [] } = {}) {
  const f = mapRow(r, REVIEW_FIELDS);
  const judged = resolveConsent(f.consent, f.consentExtra);
  let { consent } = judged;
  let displayName = consent === 'named' ? text(f.displayName, 40) : '';
  // 이름 공개에 동의했어도 표기할 이름이 비면 안전하게 비공개로 내린다.
  if (consent === 'named' && !displayName) consent = 'private';
  if (consent !== 'named') displayName = '';
  const names = namesInRow(r, [text(f.displayName, 40), ...(f.extraDisplayNames || []).map((n) => text(n, 40)), ...extraNames]);
  const raw = Object.fromEntries(FREE_REVIEW_KEYS.map((k) => [k, text(f[k])]));
  // 이름 공개가 아니면 자유 입력 속 사람 이름도 가린다. 고객사 보고서용은 이름 공개 후기라도 언제나 가린다.
  const shown = consent === 'named' ? raw : Object.fromEntries(FREE_REVIEW_KEYS.map((k) => [k, maskPersonalNames(raw[k], { extraNames: names })]));
  const forClient = Object.fromEntries(FREE_REVIEW_KEYS.map((k) => [k, maskPersonalNames(raw[k], { extraNames: names })]));
  const rawRole = text(f.role, 40);
  const review = {
    ...shown,
    consent, displayName,
    // 이름 공개를 고른 분만 적은 직무를 그대로 쓰고, 나머지는 표준 직군으로만 둔다.
    role: consent === 'named' ? rawRole : (rawRole ? sanitizeAnonymousRole(rawRole) : ''),
    org: String(f.org ?? '').trim(),
    date: f.date,
    course: String(f.course ?? '').trim(),
    session: String(f.session ?? '').trim(),
  };
  const masked = FREE_REVIEW_KEYS.some((k) => forClient[k] !== raw[k] && forClient[k].includes(NAME_MASK));
  return { review, forClient, masked, consentConflict: judged.conflict, consentUnrecognized: judged.unrecognized, consentRaws: judged.raws };
}

export function normalizeReview(r = {}) {
  return normalizeReviewFull(r).review;
}

const toNum = (v) => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : NaN;
  const s = String(v ?? '').replace(/[,\s분회]/g, '');
  return s === '' ? NaN : Number(s);
};
function toBool(v) {
  if (typeof v === 'boolean') return v;
  const s = String(v ?? '').trim().toLowerCase();
  if (!s) return null;
  if (/^(false|no|n|0|x)$|아니|안\s?써|안\s?씀|그만|중단|멈춤/.test(s)) return false;
  if (/^(true|yes|y|1|o)$|^예|^네|계속|쓰고\s?있|씀|사용\s?중/.test(s)) return true;
  return null;
}

export function normalizeFollowup(r = {}, { extraNames = [] } = {}) {
  const f = mapRow(r, FOLLOWUP_FIELDS);
  const before = toNum(f.beforeMinutes);
  const after = toNum(f.afterMinutes);
  const usesRaw = toNum(f.weeklyUses);
  const valid = Number.isFinite(before) && before > 0 && Number.isFinite(after) && after >= 0;
  const names = namesInRow(r, extraNames);
  return {
    taskName: maskPersonalNames(text(f.taskName, 80), { extraNames: names }),
    beforeMinutes: Number.isFinite(before) && before > 0 ? before : null,
    afterMinutes: Number.isFinite(after) && after >= 0 ? after : null,
    // 비어 있으면 1회로 가정하지 않는다.
    weeklyUses: Number.isFinite(usesRaw) && usesRaw >= 0 ? usesRaw : null,
    stillUsing: toBool(f.stillUsing),
    blocker: maskPersonalNames(text(f.blocker), { extraNames: names }),
    timeSample: valid,
    org: String(f.org ?? '').trim(),
    date: f.date,
    course: String(f.course ?? '').trim(),
    session: String(f.session ?? '').trim(),
  };
}

function median(nums) {
  if (!nums.length) return null;
  const a = [...nums].sort((x, y) => x - y);
  const m = Math.floor(a.length / 2);
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
}
const round1 = (n) => (n == null ? null : Math.round(n * 10) / 10);

export const publicLabel = (r) => (r.consent === 'named'
  ? `${r.displayName}${r.role ? ` · ${r.role}` : ''}`
  : `${sanitizeAnonymousRole(r.role)} (익명)`);

const stripSession = ({ org, date, course, session, ...rest }) => rest;

export function buildImpactReport({ org = '', lectureId, date = '', session = '', contact = '', audience = null, attendees = null, reviews = [], followups = [], isSample = false } = {}) {
  const lecture = lectureById(lectureId);
  if (date && !isYmd(date)) throw new Error(`date는 YYYY-MM-DD 형식이어야 합니다: ${date}`);
  if (audience && !AUDIENCE_IDS.includes(audience)) throw new Error(`audience는 ${AUDIENCE_IDS.join('|')} 중 하나여야 합니다: ${audience}`);
  if (!Array.isArray(reviews) || !Array.isArray(followups)) throw new Error('reviews와 followups는 배열이어야 합니다.');
  const att = Number.isInteger(Number(attendees)) && Number(attendees) > 0 && attendees !== '' && attendees != null ? Number(attendees) : null;
  const extraNames = [contact].filter((n) => String(n ?? '').trim().length >= 2);
  const want = { org, date, lectureId: lecture.id, lectureName: nameOf(lecture), lectureTitle: lecture.title, session };
  const getters = (rows, fields) => {
    const cols = detectCols(rows, fields);
    return { hasOrgCol: cols.has('org'), hasDateCol: cols.has('date'), hasCourseCol: cols.has('course'), hasSessionCol: cols.has('session') };
  };
  const rvFull = reviews.map((r) => normalizeReviewFull(r, { extraNames }));
  const rvSession = filterSession(rvFull, want, { ...getters(reviews, REVIEW_FIELDS), getOrg: (x) => x.review.org, getDate: (x) => x.review.date, getCourse: (x) => x.review.course, getSession: (x) => x.review.session });
  const fuRaw = followups.map((r) => ({ raw: r, norm: normalizeFollowup(r, { extraNames }) }));
  const fuSession = filterSession(fuRaw, want, { ...getters(followups, FOLLOWUP_FIELDS), getOrg: (x) => x.norm.org, getDate: (x) => x.norm.date, getCourse: (x) => x.norm.course, getSession: (x) => x.norm.session });
  const rvKept = rvSession.rows;
  const rv = rvKept.map((x) => stripSession(x.review));
  const fu = fuSession.rows.map((x) => stripSession(x.norm));
  const samples = fu.filter((f) => f.timeSample);
  const saved = samples.map((f) => f.beforeMinutes - f.afterMinutes);
  // 주당 합산은 주당 횟수를 적었고 지금도 쓴다고 답한 기록만 더한다(미확인은 넣지 않는다).
  const weekly = samples.filter((f) => f.weeklyUses != null && f.stillUsing === true);
  const known = fu.filter((f) => f.stillUsing !== null);
  const blockers = new Map();
  for (const f of fu) {
    if (!f.blocker) continue;
    const k = f.blocker.toLowerCase();
    const prev = blockers.get(k);
    if (prev) prev.count++; else blockers.set(k, { text: f.blocker, count: 1 });
  }
  const isPublic = (r) => r.consent === 'anonymous' || (r.consent === 'named' && r.displayName);
  const publicPairs = rvKept.filter((x) => isPublic(x.review));
  const publicReviews = publicPairs.map((x) => { const r = stripSession(x.review); return { ...r, label: publicLabel(r) }; });
  let timeNote;
  if (!fu.length) timeNote = NO_FOLLOWUP_TEXT;
  else if (!samples.length) timeNote = NO_TIME_SAMPLE_TEXT;
  else timeNote = `시간 기록 ${samples.length}건 기준입니다(응답자 스스로 잰 값).`;

  const overAttendee = att ? { reviews: rv.length > att, followups: fu.length > att } : { reviews: false, followups: false };
  const warnings = [
    ...rvSession.warnings.map((w) => `후기: ${w}`),
    ...fuSession.warnings.map((w) => `적용도: ${w}`),
  ];
  if (overAttendee.reviews) warnings.push(`후기 응답 ${rv.length}건이 참석 인원 ${att}명보다 많습니다. 중복 제출이나 다른 회차 응답이 섞였는지 확인하세요.`);
  if (overAttendee.followups) warnings.push(`2주 뒤 응답 ${fu.length}건이 참석 인원 ${att}명보다 많습니다. 중복 제출이나 다른 회차 응답이 섞였는지 확인하세요.`);
  // 공개 동의: 알아듣지 못한 값과 여러 동의 칸의 충돌은 비공개 쪽으로 처리하고 원문을 알린다.
  const unrecognized = new Map();
  for (const x of rvKept) for (const v of x.consentUnrecognized) unrecognized.set(v, (unrecognized.get(v) || 0) + 1);
  if (unrecognized.size) warnings.push(`후기: 알아듣지 못한 공개 동의 값을 비공개로 처리했습니다: ${sampleText([...unrecognized].map(([text, count]) => ({ text, count })))}.`);
  const conflicts = rvKept.filter((x) => x.consentConflict);
  if (conflicts.length) warnings.push(`후기: 공개 동의 칸이 여러 개인데 값이 서로 다른 응답 ${conflicts.length}건은 가장 보수적인 값으로 처리했습니다: ${conflicts.slice(0, 5).map((x) => `${x.consentRaws.join(' / ')} → ${x.review.consent}`).join(', ')}.`);
  const maskedReviews = rvKept.filter((x) => x.masked).length;
  const maskedFollowups = fuSession.rows.filter((x) => [x.norm.taskName, x.norm.blocker].some((t) => t.includes(NAME_MASK))).length;
  const piiWarnings = [];
  if (maskedReviews || maskedFollowups) piiWarnings.push(`자유 입력에서 응답에 적힌 이름을 「${NAME_MASK}」으로 가렸습니다(후기 ${maskedReviews}건, 적용도 ${maskedFollowups}건). ${PII_CHECK_TEXT}`);

  return {
    isSample, org, date, session: session || '', audience: audience || null, lectureId: lecture.id, lectureName: nameOf(lecture), school: isSchoolContext(lecture, audience),
    attendees: att,
    filteredOutCount: rvSession.filteredOutCount + fuSession.filteredOutCount,
    filteredOut: { reviews: rvSession.filteredOutCount, followups: fuSession.filteredOutCount },
    filterBreakdown: { reviews: rvSession.breakdown, followups: fuSession.breakdown },
    excludedSamples: { reviews: rvSession.excludedSamples, followups: fuSession.excludedSamples },
    matchedHeaders: { reviews: matchedOf(reviews, REVIEW_FIELDS), followups: matchedOf(followups, FOLLOWUP_FIELDS) },
    warnings,
    piiWarnings,
    overAttendee,
    reviewCount: rv.length,
    followupCount: fu.length,
    // 응답률은 자르지 않은 실제 비율이다. 참석 인원을 넘으면 overAttendee와 warnings로 알리고 화면에는 건수로 적는다.
    responseRate: att ? rv.length / att : null,
    followupResponseRate: att ? fu.length / att : null,
    responseRateRaw: att ? rv.length / att : null,
    followupResponseRateRaw: att ? fu.length / att : null,
    stillUsingRate: fu.length > 0 && known.length > 0 ? known.filter((f) => f.stillUsing).length / known.length : null,
    timeSamples: samples.length,
    weeklySamples: weekly.length,
    medianSavedMinutes: samples.length ? round1(median(saved)) : null,
    avgSavedMinutes: samples.length ? round1(saved.reduce((a, b) => a + b, 0) / samples.length) : null,
    estimatedWeeklyMinutesSaved: weekly.length ? round1(weekly.reduce((a, f) => a + (f.beforeMinutes - f.afterMinutes) * f.weeklyUses, 0)) : null,
    increasedCount: saved.filter((n) => n < 0).length,
    timeNote,
    topBlockers: [...blockers.values()].sort((a, b) => b.count - a.count).slice(0, 5),
    blockers: [...blockers.values()].sort((a, b) => b.count - a.count),
    consentCounts: { private: rv.filter((r) => r.consent === 'private').length, anonymous: rv.filter((r) => r.consent === 'anonymous').length, named: rv.filter((r) => r.consent === 'named').length },
    // 고객사 보고서에는 공개 동의한 후기만, 이름을 빼고 표준 직군으로만 싣는다. 자유 입력 속 이름도 언제나 가린다.
    quotes: publicPairs.map((x) => ({ role: sanitizeAnonymousRole(x.review.role), outputMade: x.forClient.outputMade, helpfulAction: x.forClient.helpfulAction, beforeWorry: x.forClient.beforeWorry })),
    // 비공개 후기는 강사만 본다고 안내했으므로 고객사 보고서에는 결과물 이름도 옮기지 않는다.
    outputs: publicPairs.map((x) => x.forClient.outputMade).filter(Boolean),
    tasks: fu.map((f) => f.taskName).filter(Boolean),
    publicReviews,
  };
}

const pct = (r) => (r == null ? '—' : `${Math.round(r * 1000) / 10}%`);
// 응답이 참석 인원보다 많으면 100%로 자르지 않고 건수만 사실대로 적는다(확인 지시는 운영자 확인 파일에만 둔다).
const overText = (n, att) => `응답 ${n}/${att}건 (참석 인원 초과)`;
const rateText = (n, att, rate) => {
  if (!att) return `응답률 ${pct(rate)}`;
  if (n > att) return overText(n, att);
  return `응답률 ${pct(rate)} · 참석 ${att}명`;
};
const mins = (n) => (n == null ? '—' : `${n}분`);

// D+14 보고서는 A4 한 장에 담는다.
const REPORT_CSS = `
.compact { font-size: 9.2pt; line-height: 1.42; }
.compact h1 { font-size: 16pt; margin: 0 0 1mm; }
.compact .lead { font-size: 10pt; margin-bottom: 2mm; }
.compact h2 { font-size: 11pt; margin: 3mm 0 1.4mm; }
.compact h3 { font-size: 9.8pt; margin: 1.6mm 0 0.8mm; }
.compact p { margin: 0 0 1.2mm; }
.compact ul, .compact ol { margin: 0 0 1.2mm; }
.compact li { margin: 0 0 0.4mm; }
.compact table { margin: 0 0 1.6mm; }
.compact th, .compact td { padding: 0.9mm 1.8mm; }
.compact .box { padding: 1.6mm 2.6mm; margin: 0 0 1.6mm; }
.compact .box p { margin: 0 0 0.6mm; }
.compact .grid2 { gap: 2mm; }
.compact .stat { font-size: 13pt; }
.compact .brand { margin-bottom: 2.5mm; padding-bottom: 1.4mm; }
.compact .sample-banner { padding: 1mm; margin: 0 0 2mm; }
.compact .muted { font-size: 8.4pt; }
.compact footer.note { margin-top: 2mm; padding-top: 1.2mm; font-size: 8pt; }
.compact .quotes { display: grid; grid-template-columns: 1fr 1fr; gap: 0 2mm; }
.compact .cols2 { columns: 2; column-gap: 6mm; }
.compact .cols2 li { break-inside: avoid; }
`;

// 한 장을 넘지 않도록 보고서에서는 긴 글을 줄여 보인다(원문은 공개 후기 묶음과 JSON에 그대로 있다).
const cut = (v, n) => { const t = String(v ?? ''); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };

export function renderImpactReportHtml(rep) {
  const li = (a, n = 34) => a.map((x) => `<li>${esc(cut(x, n))}</li>`).join('');
  const timeRows = rep.timeSamples
    ? `<tr><th>시간 기록 표본</th><td class="num">${rep.timeSamples}건</td><th>한 번 할 때 줄어든 시간(중앙값)</th><td class="num">${esc(mins(rep.medianSavedMinutes))}</td></tr>
<tr><th>한 번 할 때 줄어든 시간(평균)</th><td class="num">${esc(mins(rep.avgSavedMinutes))}</td><th>응답자 합산 주당 변화(추정)</th><td class="num">${esc(mins(rep.estimatedWeeklyMinutesSaved))}</td></tr>
${rep.increasedCount ? `<tr><th>오히려 늘어난 기록</th><td class="num">${rep.increasedCount}건</td><th>주당 합산에 쓴 기록</th><td class="num">${rep.weeklySamples}건</td></tr>` : `<tr><th>주당 합산에 쓴 기록</th><td class="num" colspan="3">${rep.weeklySamples}건 (주당 횟수를 적고 지금도 쓰는 응답만)</td></tr>`}`
    : `<tr><td colspan="4"><b>${esc(rep.timeNote)}</b></td></tr>`;
  const body = `<section class="page compact">
${sampleBanner(rep.isSample)}<div class="brand"><b>SYNK SHIFT</b><span>D+14 현업 적용도 보고서</span></div>
<h1>${esc(cut(rep.org || '(기관 미기재)', 40))}</h1>
<p class="lead">${esc(rep.lectureName)} · 강의일 ${esc(rep.date || '미기재')}${rep.session ? ` · 회차 ${esc(rep.session)}` : ''}</p>
<div class="grid2">
<div class="box"><div class="muted">수업 직후 후기</div><div class="stat">${rep.reviewCount}건</div><div class="muted">${esc(rateText(rep.reviewCount, rep.attendees, rep.responseRate))}</div></div>
<div class="box"><div class="muted">2주 뒤 적용도 응답</div><div class="stat">${rep.followupCount}건</div><div class="muted">지금도 쓰는 비율 ${esc(pct(rep.stillUsingRate))}${rep.overAttendee?.followups ? ` · ${esc(overText(rep.followupCount, rep.attendees))}` : ''}</div></div>
</div>
<h2>현업 적용도 실측</h2>
<table>${timeRows}</table>
<p class="muted">${esc(rep.timeNote)} 수치는 응답한 분의 기록만 모은 것이며 전체 참석자로 넓혀 계산하지 않았습니다.</p>
${rep.tasks.length ? `<h3>AI에 맡겨 본 업무</h3><ul class="cols2">${li(rep.tasks.slice(0, 8))}</ul>` : ''}
<h2>수업에서 만든 결과물과 후기</h2>
${rep.outputs.length ? `<ul class="cols2">${li(rep.outputs.slice(0, 8))}</ul>` : '<p>공개에 동의한 결과물 응답이 아직 없습니다.</p>'}
${rep.quotes.length ? `<div class="quotes">${rep.quotes.slice(0, 4).map((q) => `<div class="box avoid"><p>${esc(cut(q.helpfulAction || q.outputMade, 64))}</p><p class="muted">${esc(q.role)} · 공개 동의 후기(이름 제외)</p></div>`).join('')}</div>` : ''}
<p class="muted">공개 동의: 비공개 ${rep.consentCounts.private} · 익명 ${rep.consentCounts.anonymous} · 이름 공개 ${rep.consentCounts.named}. 비공개 후기는 이 보고서에 옮기지 않았습니다.</p>
<h2>막힌 점과 30일 후속 지원</h2>
${rep.topBlockers.length ? `<ol>${rep.topBlockers.map((b) => `<li>${esc(cut(b.text, 60))}${b.count > 1 ? ` (${b.count}건)` : ''}</li>`).join('')}</ol>` : '<p>적힌 막힌 점이 없습니다.</p>'}
<ul><li>${esc(rep.school ? AFTERCARE_POLICY.qnaSchool : AFTERCARE_POLICY.qna)}</li><li>위의 막힌 점은 후속 질의응답에서 먼저 다룹니다.</li><li>시간 기록은 ${esc(LINKS.oneTask)}에서 이어서 남길 수 있습니다.</li></ul>
<footer class="note">SYNK SHIFT · 이 보고서는 응답 수합 기준이며, 응답하지 않은 분의 결과를 추정해 넣지 않았습니다.</footer>
</section>`;
  return htmlDocument({ title: `${rep.isSample ? '[가상 예시] ' : ''}${rep.org} D+14 현업 적용도 보고서`, body, extraCss: REPORT_CSS });
}

/** 마크다운용: HTML 태그만 막고 마크다운 특수문자만 \로 비운다. 따옴표와 &는 그대로 둔다. */
export const mdText = (s) => String(s ?? '').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/([\\`*_[\]#|])/g, '\\$1');

/**
 * 공개에 동의한 후기만 묶는다. private은 절대 들어가지 않는다.
 * 집계 경고(rep.warnings)에는 제외된 다른 기관 이름, 비공개 응답의 동의 원문 같은 운영자 전용 내용이 있어
 * 이 파일에는 절대 싣지 않는다(운영자 확인 파일과 콘솔에만 나온다).
 */
export function renderPublicReviewPackMd(rep) {
  const md = mdText;
  const L = [];
  if (rep.isSample) L.push('> **가상 예시** · 실제 수강생의 후기가 아닙니다.', '');
  L.push(`# 공개 가능 후기 묶음: ${md(rep.org || '(기관 미기재)')}`, '', `- 과정: ${md(rep.lectureName)}`, `- 강의일: ${md(rep.date || '미기재')}`, ...(rep.session ? [`- 회차: ${md(rep.session)}`] : []), `- 공개 동의 후기: ${rep.publicReviews.length}건 (전체 ${rep.reviewCount}건 중)`, '');
  if (!rep.publicReviews.length) L.push('공개에 동의한 후기가 아직 없습니다.', '');
  rep.publicReviews.forEach((r, i) => {
    L.push(`## ${i + 1}. ${md(r.label)}`, '');
    if (r.beforeWorry) L.push(`- 처음 걱정: ${md(r.beforeWorry)}`);
    if (r.outputMade) L.push(`- 직접 만든 결과물: ${md(r.outputMade)}`);
    if (r.helpfulAction) L.push(`- 가장 도움이 된 진행: ${md(r.helpfulAction)}`);
    L.push('');
  });
  L.push('---', '', '쓰기 전 확인: 광고나 SNS에 쓸 때는 공정위 추천·보증 심사지침에 따라 강의 제공자가 올린 후기임을 밝히고, 받은 문장을 고치거나 부풀리지 않습니다.', '',
    `쓰기 전 확인: ${PII_CHECK_TEXT}`, '');
  return L.join('\n');
}

export const REPORT_CHECK_TEXT = '발송 전 위 자유 입력에 다른 사람 이름·고객사명·사내 기밀이 남아 있지 않은지 한 번 더 확인하세요.';

/**
 * 운영자만 보는 확인 파일(D14보고서_*.확인.md). 고객사 보고서에는 싣지 않는 것:
 * 칸 매칭 결과, 집계 경고 전부(제외된 원문 포함), 고객사 보고서에 실리는 자유 입력 원문 전체.
 */
export function renderReportCheckMd(rep) {
  const md = mdText;
  const L = [];
  if (rep.isSample) L.push('> **가상 예시** · 실제 기관과 수강생의 자료가 아닙니다.', '');
  L.push(`# D+14 보고서 발송 전 확인: ${md(rep.org || '(기관 미기재)')}`, '',
    `- 과정: ${md(rep.lectureName)}`, `- 강의일: ${md(rep.date || '미기재')}`, ...(rep.session ? [`- 회차: ${md(rep.session)}`] : []),
    `- 집계: 후기 ${rep.reviewCount}건, 2주 뒤 응답 ${rep.followupCount}건${rep.attendees ? `, 참석 ${rep.attendees}명` : ''}`,
    `- 집계에서 뺀 응답: 후기 ${rep.filteredOut?.reviews ?? 0}건, 2주 뒤 응답 ${rep.filteredOut?.followups ?? 0}건`, '');
  L.push('## 1. 칸 매칭', '', `- 후기 칸 매칭: ${md(describeMatched(rep.matchedHeaders?.reviews))}`, `- 적용도 칸 매칭: ${md(describeMatched(rep.matchedHeaders?.followups))}`, '');
  const warns = [...(rep.warnings || []), ...(rep.piiWarnings || [])];
  L.push('## 2. 집계 경고', '', ...(warns.length ? warns.map((w) => `- ${md(w)}`) : ['- 경고가 없습니다.']), '');
  // 경고 문장은 다섯 개까지만 줄여 보이므로, 제외된 원문은 여기에 빠짐없이 적는다.
  const excluded = [
    ...renderExcludedSamplesMd(rep.excludedSamples?.reviews, { prefix: '후기', md }),
    ...renderExcludedSamplesMd(rep.excludedSamples?.followups, { prefix: '적용도', md }),
  ];
  if (excluded.length) L.push('### 집계에서 뺀 원문 전체', '', ...excluded, '');
  L.push('## 3. 고객사 보고서에 실리는 자유 입력 원문', '');
  const block = (title, items) => { L.push(`### ${title}`, '', ...(items.length ? items.map((t) => `- ${md(t)}`) : ['- (없음)']), ''); };
  block('공개 동의 후기 인용', rep.quotes.flatMap((q) => [q.beforeWorry && `처음 걱정: ${q.beforeWorry}`, q.helpfulAction && `가장 도움이 된 진행: ${q.helpfulAction}`].filter(Boolean)));
  block('수업에서 만든 결과물(공개 동의)', rep.outputs);
  block('AI에 맡겨 본 업무', rep.tasks);
  block('막힌 점', (rep.blockers || rep.topBlockers || []).map((b) => `${b.text}${b.count > 1 ? ` (${b.count}건)` : ''}`));
  L.push('---', '', REPORT_CHECK_TEXT, '');
  return L.join('\n');
}
