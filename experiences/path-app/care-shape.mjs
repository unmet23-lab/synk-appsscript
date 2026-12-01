// PATH 정착 동행 3조각 「주간 안부」의 꼴. 중앙 synk-classroom의 응답을 거르고, 보낼 몸을 만들고, 오류를 화면의 갈래로 나눈다.
// 화면 · 저장소 · 네트워크를 건드리지 않는 순수 함수만 둔다. 약속은 v1.4(SYNK-talk docs/SYNK_CLASSROOM.md 「밀착 관리 — 주간 안부」),
// 설계는 docs/디자인/PATH_정착동행_20261130/안부_설계.md다.

/** 앱이 아는 동의 글 판. 공개 뒤 글이 바뀌면 판 이름을 올린다. 중앙의 textVersions에 이 판이 없으면 입구를 내지 않는다. */
export const CARE_TEXT_VERSION = 'care-v1';
/** 세 칸의 값. 저장 값은 화면 언어와 상관없이 이 셋이다. */
export const CARE_VALUES = Object.freeze(['good', 'mid', 'hard']);
/** 세 줄. mind(몸과 마음)는 그 동의가 있을 때만 보낸다. */
export const CARE_ROWS = Object.freeze(['study', 'money', 'mind']);
export const HISTORY_MAX = 8;
export const CLASS_ID = /^[A-Za-z0-9_-]{1,64}$/;
const REVISION = /^[0-9a-f]{32}$/;
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isDay = (s) => {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number), t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
};
const isMonday = (s) => isDay(s) && new Date(`${s}T00:00:00Z`).getUTCDay() === 1;
const value = (v) => (CARE_VALUES.includes(v) ? v : null);
const cleanName = (s) => (typeof s === 'string' ? s.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) : '');

/** GET /api/classes에서 내가 학생인 반만 고른다. 깨진 줄은 버린다. */
export function readClasses(data) {
  if (!isObj(data) || data.ok !== true || !Array.isArray(data.classes)) return null;
  const seen = new Set(), out = [];
  for (const row of data.classes) {
    if (!isObj(row) || row.role !== 'learner' || typeof row.id !== 'string' || !CLASS_ID.test(row.id) || seen.has(row.id)) continue;
    seen.add(row.id); out.push({ id: row.id, name: cleanName(row.name) });
    if (out.length >= 20) break;
  }
  return out;
}

function readConsent(v) {
  if (!isObj(v) || typeof v.version !== 'string' || !v.version || v.version.length > 40) return null;
  return { version: v.version, under18: v.under18 === true };
}

/**
 * GET · POST /api/learner/care의 응답을 앱이 쓰는 꼴로 거른다. 꼭 있어야 할 칸(week · consentRevision · textVersions)이 틀리면 null이다.
 * 모르는 칸은 버리고, 값이 틀린 칸은 null로 본다. 지난 답은 이번 주를 빼고 최근 먼저 8개까지다.
 */
export function readCare(data, classId) {
  if (!isObj(data) || data.ok !== true || typeof classId !== 'string' || !CLASS_ID.test(classId)) return null;
  if (!isMonday(data.week) || typeof data.consentRevision !== 'string' || !REVISION.test(data.consentRevision) || !Array.isArray(data.textVersions)) return null;
  const textVersions = data.textVersions.filter((x) => typeof x === 'string' && x.length <= 40).slice(0, 10);
  const consent = isObj(data.consent) ? data.consent : {};
  const checkin = readConsent(consent.checkin);
  const mind = checkin ? readConsent(consent.mind) : null;
  let answer = null;
  const a = data.answer;
  if (isObj(a) && a.week === data.week && value(a.study) && value(a.money) && Number.isSafeInteger(a.revision) && a.revision >= 1) {
    answer = { week: a.week, study: a.study, money: a.money, mind: mind ? value(a.mind) : null, revision: a.revision };
  }
  const history = (Array.isArray(data.history) ? data.history : [])
    .filter((h) => isObj(h) && isMonday(h.week) && h.week < data.week && value(h.study) && value(h.money))
    .map((h) => ({ week: h.week, study: h.study, money: h.money, mind: value(h.mind) }))
    .sort((x, y) => (x.week < y.week ? 1 : x.week > y.week ? -1 : 0))
    .filter((h, i, list) => i === 0 || list[i - 1].week !== h.week)
    .slice(0, HISTORY_MAX);
  return { classId, week: data.week, textVersions, consentRevision: data.consentRevision, consent: { checkin, mind }, answer, history };
}

/** 이 앱이 아는 글 판을 중앙이 받는가. 받지 않으면 입구를 내지 않는다. */
export const knowsText = (care) => !!care && care.textVersions.includes(CARE_TEXT_VERSION);
/** 지금 동의가 이 앱의 글 판인가. 다른 판(옛 판)이면 다시 동의받는다. */
export const consentCurrent = (c) => !!c && c.version === CARE_TEXT_VERSION;

/** 나이 갈래. 14세 미만은 받지 않는다(다른 PATH 동의와 같다). 14~17세는 보호자 확인이 있어야 한다. */
export const AGES = Object.freeze(['adult', 'teen', 'under14']);

/**
 * 동의 몸. scopes는 checkin · mind 가운데(mind는 checkin과 함께이거나 그 뒤에만). 14세 미만이거나 14~17세인데 보호자 확인이 없으면 던진다.
 * 한 번 18세 미만으로 동의한 계정(위에서 읽은 under18)은 다음 동의에도 보호자 확인을 보낸다.
 */
export function consentBody({ scopes, age, guardian = false, care }) {
  if (!care || !Array.isArray(scopes) || !scopes.length) throw new RangeError('scopes');
  const set = [...new Set(scopes)];
  if (set.some((s) => s !== 'checkin' && s !== 'mind')) throw new RangeError('scopes');
  if (set.includes('mind') && !set.includes('checkin') && !consentCurrent(care.consent.checkin)) throw new RangeError('scopes');
  if (!AGES.includes(age) || age === 'under14') throw new RangeError('age');
  const wasMinor = !!(care.consent.checkin?.under18 || care.consent.mind?.under18);
  const under18 = age === 'teen';
  if ((under18 || wasMinor) && guardian !== true) throw new RangeError('guardian');
  return { action: 'consent', scopes: set.sort((x, y) => CARE_ROWS.indexOf(x) - CARE_ROWS.indexOf(y)), textVersion: CARE_TEXT_VERSION, under18, guardianAck: under18 || wasMinor ? true : guardian === true, consentRevision: care.consentRevision };
}

/** 거두기 몸. checkin을 거두면 mind도 함께 거둔다(중앙이 한다). */
export function withdrawBody({ scopes, care }) {
  if (!care || !Array.isArray(scopes) || !scopes.length || scopes.some((s) => s !== 'checkin' && s !== 'mind')) throw new RangeError('scopes');
  return { action: 'withdraw', scopes: [...new Set(scopes)], consentRevision: care.consentRevision };
}

/**
 * 안부 몸. 주는 읽은 값을 그대로 보낸다(앱이 세지 않는다). 몸과 마음은 그 동의가 있을 때만 보내고, 없으면 null이다.
 * 수업 · 생활비는 둘 다 골라야 한다. 몸과 마음은 동의했어도 비워 보낼 수 있다.
 */
export function checkinBody({ pick, care, lang }) {
  if (!care || !consentCurrent(care.consent.checkin)) throw new RangeError('consent');
  if (!isObj(pick) || !value(pick.study) || !value(pick.money)) throw new RangeError('pick');
  const mind = consentCurrent(care.consent.mind) ? value(pick.mind) : null;
  return { action: 'checkin', week: care.week, study: pick.study, money: pick.money, mind, lang: lang === 'en' ? 'en' : 'ko', consentRevision: care.consentRevision, baseRevision: care.answer ? care.answer.revision : 0 };
}

/**
 * 응답을 못 받은 안부가 실제로 저장됐는지: 다시 읽은 이번 주 답의 칸이 보낸 것과 같고, 판이 읽은 판보다 하나 높을 때만 그렇게 본다.
 */
export function checkinLanded(body, fresh) {
  const a = fresh?.answer;
  return !!(a && body && a.week === body.week && a.study === body.study && a.money === body.money && (a.mind ?? null) === (body.mind ?? null) && a.revision === body.baseRevision + 1);
}

/** 응답을 못 받은 동의 · 거두기가 실제로 됐는지: 다시 읽은 동의가 바라던 모양인가. */
export function consentLanded(body, fresh) {
  if (!body || !fresh) return false;
  const c = fresh.consent;
  if (body.action === 'consent') return body.scopes.every((s) => consentCurrent(c[s]));
  if (body.action === 'withdraw') return body.scopes.every((s) => c[s] === null) && (!body.scopes.includes('checkin') || c.mind === null);
  return false;
}

/**
 * 오류를 화면의 갈래로 나눈다.
 * hide: 입구를 숨긴다(스위치 꺼짐 · 공유 꺼짐 · 수업 거절 · 다른 계정). 탭 수명 동안 다시 부르지 않는다.
 * stale: 다른 기기에서 바뀌었다 — 다시 읽는다. consent: 동의가 없다 — 동의 화면으로. guardian: 보호자 확인이 있어야 한다.
 * week: 주가 바뀌었다 — 다시 읽고 고른 칸을 지운다. invalid: 앱이 틀린 몸을 보냈다. retry: 연결 · 서버 사정 — 다시 시도할 수 있다.
 */
export function careErrorKind(error) {
  const code = typeof error?.code === 'string' ? error.code : '', status = Number(error?.status) || 0;
  if (['CARE_UNAVAILABLE', 'CARE_NOT_SHARED', 'CLASSROOM_AUTH', 'PRODUCT_FORBIDDEN', 'OAUTH_CLIENT_UNREGISTERED', 'AUTH_REQUIRED', 'AUTH_SESSION_MISSING', 'SESSION_REVOKED', 'ACCOUNT_CHANGED', 'CLASSROOM_UNSUPPORTED', 'PATH_SESSION_DISPOSED'].includes(code)) return 'hide';
  if (code === 'CONSENT_STALE' || code === 'CHECKIN_STALE') return 'stale';
  if (code === 'CONSENT_REQUIRED') return 'consent';
  if (code === 'GUARDIAN_REQUIRED') return 'guardian';
  if (code === 'WEEK_CLOSED') return 'week';
  if (code === 'INVALID_CARE' || code === 'INVALID_REQUEST') return 'invalid';
  if (status === 401 || status === 403 || status === 404) return 'hide';
  return 'retry';
}
