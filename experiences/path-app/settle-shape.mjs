// PATH 정착 동행 1조각 「내 날짜」의 꼴과 셈. 순수 자료만 둔다: 창 · DOM · 저장소를 쓰지 않는다.
// 날짜는 학생이 넣은 값이고 여기서는 세기만 한다. 체류 · 취업 규칙을 판정하지 않는다.
// 설계: docs/디자인/PATH_정착동행_20261130/설계.md

export const SETTLE_KEY = 'synk-path-settle-v1';
export const SETTLE_VERSION = 1;
export const GUEST_OWNER = 'guest';
export const DATE_KEYS = Object.freeze(['topikEnd', 'stayEnd']);
export const ROW_KEYS = Object.freeze(['topikEnd', 'stayEnd', 'work']);
export const MAX_TASKS = 20;
export const MAX_TASK_TEXT = 60;
/** 허가서의 주당 시간(시간). */
export const MAX_CAP = 168;
/** 이번 주 일한 시간(30분 단위 수). 한 주는 336개다. */
export const MAX_HALVES = 336;
/** 받는 날짜 범위: 오늘에서 이만큼 앞, 이만큼 뒤(날). 잘못 넣은 해(1026 · 2206)를 막는 울타리다. */
export const PAST_DAYS = 365 * 5;
export const FUTURE_DAYS = 365 * 10;
/** 표시 기준(규칙이 아니다): 이 날 수 안으로 다가온 날은 색을 바꿔 보인다. */
export const URGENT_DAYS = 30;
/** 막대의 눈금(날). 막대는 이 날 수 앞에서 비어 있다가 그 날에 꽉 찬다(시간제 막대와 같은 방향: 찰수록 가깝다). */
export const BAR_DAYS = 365;

const DAY_MS = 86400000;
const TASK_ID_RE = /^t[1-9][0-9]{0,5}$/;
const OWNER_RE = /^[A-Za-z0-9][A-Za-z0-9_.:@-]{0,127}$/;
// 다른 화면이 넣은 할 일의 표시. 이 표시가 있는 할 일만 그 화면이 날짜를 고칠 수 있다.
export const ARRIVAL_ORIGIN = 'arrival-90d';
const ITEM_ID_RE = /^[a-z0-9][a-z0-9-]{0,39}$/;
const markOf = (t) => (t?.origin === ARRIVAL_ORIGIN && typeof t.itemId === 'string' && ITEM_ID_RE.test(t.itemId) ? { origin: t.origin, itemId: t.itemId } : {});
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const intIn = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;

// 2026-02-30처럼 없는 날은 Date가 다음 달로 넘기므로, 되돌린 글이 같은지까지 본다.
export const isDay = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v + 'T00:00:00Z')) && new Date(v + 'T00:00:00Z').toISOString().slice(0, 10) === v;
export const ownerOf = (v) => (typeof v === 'string' && OWNER_RE.test(v) ? v : null);

/** 서울 달력의 오늘(YYYY-MM-DD). 한국에 있는 학생의 날짜라서 기기 시간대를 쓰지 않는다. */
export function seoulDay(now = new Date()) {
  const t = now instanceof Date ? now.getTime() : new Date(now).getTime();
  return new Date((Number.isFinite(t) ? t : Date.now()) + 9 * 3600000).toISOString().slice(0, 10);
}
const dayNum = (d) => Math.round(Date.parse(d + 'T00:00:00Z') / DAY_MS);
export const addDays = (d, n) => new Date((dayNum(d) + n) * DAY_MS).toISOString().slice(0, 10);
/** today부터 day까지 남은 날. 지났으면 음수다. */
export const daysLeft = (day, today) => dayNum(day) - dayNum(today);
/** 그 날이 든 주의 월요일. */
export function weekStart(day) {
  const dow = new Date(day + 'T00:00:00Z').getUTCDay();
  return addDays(day, -((dow + 6) % 7));
}
export const inRange = (day, today) => isDay(day) && isDay(today) && daysLeft(day, today) >= -PAST_DAYS && daysLeft(day, today) <= FUTURE_DAYS;

/** 할 일 글: 줄바꿈 · 제어 문자를 빈칸으로, 이어진 빈칸은 하나로, 앞뒤를 떼고 60자까지(글자를 가운데서 자르지 않는다). */
export function cleanText(s) {
  // eslint-disable-next-line no-control-regex
  const flat = String(s ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, ' ').replace(/\s+/g, ' ').trim();
  return [...flat].slice(0, MAX_TASK_TEXT).join('').trim();
}

export function createSettle() {
  return { v: SETTLE_VERSION, topikEnd: null, stayEnd: null, work: { cap: null, week: null, halves: 0 }, tasks: [] };
}

function cleanTask(t) {
  if (!isObj(t) || typeof t.id !== 'string' || !TASK_ID_RE.test(t.id) || typeof t.text !== 'string') return null;
  const text = cleanText(t.text);
  if (!text) return null;
  return { id: t.id, text, day: isDay(t.day) ? t.day : null, done: isDay(t.done) ? t.done : null, ...markOf(t) };
}

/** 저장값을 고쳐 읽는다. 틀린 칸은 비우고, 꼴이 아예 다르면 빈 값을 낸다. 던지지 않는다. */
export function normalizeSettle(raw) {
  const out = createSettle();
  if (!isObj(raw) || raw.v !== SETTLE_VERSION) return out;
  for (const k of DATE_KEYS) if (isDay(raw[k])) out[k] = raw[k];
  if (isObj(raw.work)) {
    if (intIn(raw.work.cap, 1, MAX_CAP)) out.work.cap = raw.work.cap;
    // 주는 월요일로만 적는다. 다른 요일이면 누구 주인지 알 수 없으니 일한 시간을 버린다.
    if (isDay(raw.work.week) && weekStart(raw.work.week) === raw.work.week && intIn(raw.work.halves, 0, MAX_HALVES)) {
      out.work.week = raw.work.week; out.work.halves = raw.work.halves;
    }
  }
  if (Array.isArray(raw.tasks)) for (const t of raw.tasks) {
    const c = cleanTask(t);
    if (c && !out.tasks.some((x) => x.id === c.id) && out.tasks.length < MAX_TASKS) out.tasks.push(c);
  }
  return out;
}

/** 넣은 것이 하나도 없는지. 지난 주의 일한 시간은 없는 것으로 본다. */
export function isEmptySettle(settle, today) {
  const s = normalizeSettle(settle), w = workNow(s, today);
  return s.topikEnd === null && s.stayEnd === null && w.cap === null && w.halves === 0 && s.tasks.length === 0;
}

/** 날짜 한 칸을 바꾼다. null은 「지움」이다. 없는 날이거나 범위 밖이면 던진다. */
export function setDate(settle, key, value, today) {
  if (!DATE_KEYS.includes(key)) throw new RangeError('key');
  if (!(value === null || inRange(value, today))) throw new RangeError('day');
  const s = normalizeSettle(settle);
  s[key] = value;
  return s;
}

/** 이번 주의 시간제 값. 저장된 주가 이번 주가 아니면 일한 시간은 0이다. */
export function workNow(settle, today) {
  const s = normalizeSettle(settle), week = weekStart(today);
  return { cap: s.work.cap, week, halves: s.work.week === week ? s.work.halves : 0 };
}
/** 허가서의 주당 시간을 넣는다. null은 「지움」이다. */
export function setCap(settle, cap) {
  if (!(cap === null || intIn(cap, 1, MAX_CAP))) throw new RangeError('cap');
  const s = normalizeSettle(settle);
  s.work.cap = cap;
  return s;
}
/** 이번 주 일한 시간에 30분 단위로 더하거나 뺀다. 0 아래 · 한 주 위로는 가지 않는다. */
export function addWork(settle, deltaHalves, today) {
  if (!Number.isInteger(deltaHalves)) throw new RangeError('delta');
  const s = normalizeSettle(settle), cur = workNow(s, today);
  s.work.week = cur.week;
  s.work.halves = Math.min(MAX_HALVES, Math.max(0, cur.halves + deltaHalves));
  return s;
}
/** 시간제 값을 모두 지운다. */
export function clearWork(settle) {
  const s = normalizeSettle(settle);
  s.work = { cap: null, week: null, halves: 0 };
  return s;
}

/** 할 일을 넣는다. 스무 개면 넣지 않는다(full). 글이 비면 던진다. */
export function addTask(settle, entry, today) {
  const s = normalizeSettle(settle), text = cleanText(entry?.text);
  const day = entry?.day === null || entry?.day === undefined || entry?.day === '' ? null : entry.day;
  if (!text) throw new RangeError('text');
  if (!(day === null || inRange(day, today))) throw new RangeError('day');
  if (s.tasks.length >= MAX_TASKS) return { settle: s, added: false, full: true, id: null };
  const next = s.tasks.reduce((m, t) => Math.max(m, Number(t.id.slice(1))), 0) + 1;
  const id = 't' + next;
  if (!TASK_ID_RE.test(id)) return { settle: s, added: false, full: true, id: null };
  s.tasks.push({ id, text, day, done: null, ...markOf(entry) });
  return { settle: s, added: true, full: false, id };
}
/** 끝냄 표시를 바꾼다. 끝낸 날은 서울 날짜로 적는다. */
export function toggleTask(settle, id, today) {
  const s = normalizeSettle(settle);
  s.tasks = s.tasks.map((t) => (t.id === id ? { ...t, done: t.done ? null : today } : t));
  return s;
}
export function removeTask(settle, id) {
  const s = normalizeSettle(settle);
  s.tasks = s.tasks.filter((t) => t.id !== id);
  return s;
}
/** 지난 주에 끝낸 일을 목록에서 뺀다. 안 끝낸 일은 날짜가 지나도 남긴다. */
export function tidySettle(settle, today) {
  const s = normalizeSettle(settle), week = weekStart(today);
  s.tasks = s.tasks.filter((t) => !(t.done && t.done < week));
  return s;
}

/** 남은 날의 글: D-41, D-DAY, D+3. */
export const ddayText = (left) => (left > 0 ? `D-${left}` : left === 0 ? 'D-DAY' : `D+${-left}`);
/** 표시 기준: 지남(past) · 30일 안(soon) · 그 밖(plain). 앱의 표시일 뿐 규칙이 아니다. 「괜찮다」는 뜻의 색과 말은 쓰지 않는다. */
export const toneOf = (left) => (left < 0 ? 'past' : left <= URGENT_DAYS ? 'soon' : 'plain');
/** 30분 단위 수를 시간 글로: 25 → '12.5', 24 → '12'. */
export const hoursText = (halves) => (halves % 2 ? `${(halves - 1) / 2}.5` : String(halves / 2));

/** 줄 셋의 보기 값. */
export function settleRows(settle, today) {
  const s = normalizeSettle(settle), w = workNow(s, today);
  const dateRow = (key) => {
    const day = s[key];
    if (!day) return { key, kind: 'date', set: false, day: null, left: null, tone: null, bar: 0 };
    const left = daysLeft(day, today);
    return { key, kind: 'date', set: true, day, left, tone: toneOf(left), bar: BAR_DAYS - Math.min(BAR_DAYS, Math.max(0, left)) };
  };
  const set = w.cap !== null || w.halves > 0;
  const over = w.cap !== null && w.halves > w.cap * 2;
  return [dateRow('topikEnd'), dateRow('stayEnd'),
    { key: 'work', kind: 'work', set, cap: w.cap, halves: w.halves, over, tone: !set ? null : over ? 'over' : 'plain', bar: w.cap === null ? 0 : Math.min(w.cap * 2, w.halves) }];
}
/** 큰 숫자로 처음 보일 줄: 가장 가까운(지난 날이 먼저) 날짜 줄, 날짜가 없고 시간제만 있으면 그 줄, 아무것도 없으면 null. */
export function nearestKey(settle, today) {
  const rows = settleRows(settle, today), dates = rows.filter((r) => r.kind === 'date' && r.set).sort((a, b) => a.left - b.left);
  if (dates.length) return dates[0].key;
  return rows[2].set ? 'work' : null;
}

/** 할 일을 보일 순서로: 날짜가 지났는데 안 끝낸 일 → 날짜 있는 일(가까운 순) → 날짜 없는 일. */
export function taskList(settle, today) {
  const s = normalizeSettle(settle), week = weekStart(today), weekEnd = addDays(week, 6);
  const group = (t) => (t.day && t.day < today && !t.done ? 0 : t.day ? 1 : 2);
  return s.tasks.map((t, i) => ({ ...t, overdue: group(t) === 0, isToday: t.day === today, thisWeek: !!t.day && t.day >= week && t.day <= weekEnd, g: group(t), i }))
    .sort((a, b) => a.g - b.g || (a.day && b.day ? (a.day < b.day ? -1 : a.day > b.day ? 1 : 0) : 0) || a.i - b.i)
    .map(({ g, i, ...t }) => t);
}

/* ── 달력 파일(.ics) ── */

const icsEscape = (s) => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
/** RFC 5545의 줄 접기: 한 줄 75바이트 안. 글자 가운데를 자르지 않는다. */
function fold(line) {
  const enc = new TextEncoder(), out = [];
  let cur = '', bytes = 0;
  for (const ch of line) {
    const b = enc.encode(ch).length, limit = out.length ? 74 : 75;
    if (bytes + b > limit) { out.push(cur); cur = ''; bytes = 0; }
    cur += ch; bytes += b;
  }
  out.push(cur);
  return out.join('\r\n ');
}
export const ICS_TITLE = Object.freeze({
  topikEnd: { ko: 'TOPIK 성적 유효기간 마지막 날(내가 넣은 날)', en: 'TOPIK score validity: last day (date I entered)' },
  stayEnd: { ko: '체류 기간 만료일(내가 넣은 날)', en: 'Period of stay: expiry (date I entered)' }
});
export const ICS_AHEAD_DAYS = 30;
/**
 * 날짜 줄 하나의 달력 파일 글. 그 날에 종일 일정 하나를 둔다.
 * 달력마다 알림을 받아 주는 방식이 달라서(가져올 때 알림을 버리는 달력이 있다) 알림에 기대지 않는다:
 * 30일 전 날에도 종일 일정을 하나 더 둔다(그 날이 이미 지났으면 뺀다). 알림(VALARM)은 받아 주는 달력에서만 되는 덤이다.
 * url은 확인한 날을 관리하는 content.mjs의 공식 안내 주소를 넘겨받는다. 이 파일에 주소를 따로 적지 않는다(없으면 주소 없이 쓴다).
 */
export function settleIcs(key, day, lang, stamp = new Date(), url = null) {
  if (!DATE_KEYS.includes(key) || !isDay(day)) throw new RangeError('ics');
  const en = lang === 'en', compact = (d) => d.replace(/-/g, '');
  const at = stamp instanceof Date ? stamp : new Date(stamp);
  const dt = at.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const title = ICS_TITLE[key][en ? 'en' : 'ko'];
  const link = typeof url === 'string' && /^https:\/\/[^\s]+$/.test(url) ? url : null;
  const desc = link ? (en ? 'A date I entered in PATH. Check the official deadline and conditions here' : 'PATH에 내가 넣은 날짜예요. 공식 기한과 조건은 여기서 확인하세요') + ': ' + link
    : (en ? 'A date I entered in PATH. Check the official deadline and conditions in the official guidance.' : 'PATH에 내가 넣은 날짜예요. 공식 기한과 조건은 공식 안내에서 확인하세요.');
  const event = (uid, d, summary, alarm) => ['BEGIN:VEVENT', `UID:${uid}@path.synk.im`, `DTSTAMP:${dt}`, `DTSTART;VALUE=DATE:${compact(d)}`, `DTEND;VALUE=DATE:${compact(addDays(d, 1))}`,
    `SUMMARY:${icsEscape(summary)}`, `DESCRIPTION:${icsEscape(desc)}`, 'TRANSP:TRANSPARENT',
    // 종일 일정의 시작(0시)에서 15시간 앞 = 전날 09시.
    ...(alarm ? ['BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsEscape(summary)}`, 'TRIGGER:-PT15H', 'END:VALARM'] : []), 'END:VEVENT'];
  const ahead = addDays(day, -ICS_AHEAD_DAYS);
  const aheadTitle = en ? `${ICS_AHEAD_DAYS} days before: ${title}` : `${ICS_AHEAD_DAYS}일 전: ${title}`;
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//SYNK//PATH settle//' + (en ? 'EN' : 'KO'), 'CALSCALE:GREGORIAN',
    ...(ahead > seoulDay(at) ? event(`settle-${key}-${compact(day)}-ahead`, ahead, aheadTitle, true) : []),
    ...event(`settle-${key}-${compact(day)}`, day, title, true),
    'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n';
}

/* ── 탭 저장 ── */

/**
 * 「내 날짜」의 탭 저장소. 「내 조건」(study-profile.mjs)과 같은 규칙이다: 저장값에 주인(손님 또는 계정 ID)을 함께 적는다.
 * 저장소가 없거나 쓰기가 막힌 브라우저에서도 화면은 메모리로 돈다. persisted()가 false면 화면이 알린다.
 */
export function createSettleStore(storage) {
  let settle = createSettle(), persisted = true, owner = GUEST_OWNER;
  try {
    const raw = storage.getItem(SETTLE_KEY);
    if (raw) {
      const saved = JSON.parse(raw);
      settle = normalizeSettle(saved);
      // 주인 표시가 깨졌으면 누구 것인지 알 수 없으니 버린다.
      const o = isObj(saved) ? ownerOf(saved.owner) : null;
      if (o) owner = o; else settle = createSettle();
    }
  } catch { persisted = false; }
  const hasData = () => JSON.stringify(settle) !== JSON.stringify(createSettle());
  const write = () => {
    try {
      const raw = JSON.stringify({ ...settle, owner });
      storage.setItem(SETTLE_KEY, raw);
      persisted = storage.getItem(SETTLE_KEY) === raw;
    } catch { persisted = false; }
    return persisted;
  };
  return {
    get: () => normalizeSettle(settle),
    persisted: () => persisted,
    owner: () => owner,
    hasData,
    set(next) { settle = normalizeSettle(next); write(); return settle; },
    /** 주인을 바꾼다(손님이 넣은 값을 로그인한 계정이 이어받을 때). 넣은 것이 없으면 저장소를 건드리지 않는다. */
    setOwner(next) { const o = ownerOf(next); if (!o || o === owner) return; owner = o; if (hasData()) write(); },
    clear() {
      settle = createSettle(); owner = GUEST_OWNER;
      try { storage.removeItem(SETTLE_KEY); persisted = storage.getItem(SETTLE_KEY) === null; } catch { persisted = false; }
      return persisted;
    }
  };
}
