// 미리 서울 — 제품이 따로 갖는 진도와 선언 (2026-12-09)
//
// 장: docs/오리진/판/261207-ACADEMY-mongle-first-three-weeks.md
//     「손님 흐름」 2~6, 「데이터와 파일의 짜임」의 「제품이 따로 갖는 것」, 완료 조건 2 · 3 · 6
// 선언의 목록과 기본값: docs/디자인/몽글앱_1년설계_20261207/README.md 「설정, 기본값, 고를 수 있는 것」
//
// 화면 없이 순수 논리만 둔다. 브라우저에서도 돌도록 node: 모듈을 가져오지 않는다
// (그래서 차례 이름은 days.mjs의 ORDERS를 옮겨 적고, 시험이 둘이 같은지 지킨다).
//   - 하루의 경계는 기기 현지 시각 새벽 4시다. dayKey는 그 경계로 자른 날짜 'YYYY-MM-DD'.
//   - 저장 칸은 STORAGE_KEY 하나뿐이고 저장소는 주입받는다(getItem · setItem · removeItem).
//     한글 단계의 로컬 진도 칸과 간격표는 읽지도 쓰지도 않는다(시험이 저장소 기록으로 지킨다).
//   - 저장 값이 깨졌거나 모르는 판이면 던지지 않고 처음 온 사람 상태로 시작한다.
//   - 밀린 개수와 끊기면 0이 되는 연속 수는 어떤 값으로도 내보내지 않는다. 쉰 날 수는 안에서만 세고 버린다.

export const STORAGE_KEY = 'synk.mongle-day.v1';
export const SCHEMA = 'mongle-day-progress/1';
export const LAST_DAY = 21;
export const DAY_START_HOUR = 4;
// 마지막으로 공부한 하루 뒤로 공부 기록 없는 하루가 이만큼 이어지면 돌아온 날
export const RETURN_AFTER_EMPTY_DAYS = 3;

// days.mjs의 ORDERS와 같다(시험이 지킨다). 확인하는 날은 check, 돌아온 날은 return, 「더 하기」는 more.
export const ORDERS = Object.freeze(['morning', 'scene', 'homework', 'night']);
export const CHECK = 'check';
export const RETURN = 'return';
export const MORE = 'more';
// Day가 닫히는 데 꼭 마쳐야 하는 차례(장 흐름 2: 오늘 장면과 꼭 할 숙제)
export const REQUIRED = Object.freeze(['scene', 'homework']);

// 계정 권유: Day 1, 7, 21을 닫을 때 한 번씩(장 흐름 5, 2026-12-16 장에 맞춤). 새 판 lib/course.mjs의 INVITE_DAYS와 같다(시험이 지킨다)
export const ACCOUNT_INVITE_DAYS = Object.freeze([1, 7, 21]);
export const WEEK_CARD_DAYS = Object.freeze([7, 14, 21]);

export class ProgressError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ProgressError';
  }
}

export class ProgressStoreError extends Error {
  constructor(message, cause) {
    super(message, cause ? { cause } : undefined);
    this.name = 'ProgressStoreError';
  }
}

// ── 시각 ──────────────────────────────────────────────────────────────

const MIN = 60_000;
const DAY_MS = 86_400_000;
const KEY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function toMs(now) {
  const ms = now instanceof Date ? now.getTime() : now;
  if (typeof ms !== 'number' || !Number.isFinite(ms)) throw new ProgressError(`시각이 아니다: ${String(now)}`);
  return ms;
}

// offsetMinutes: 현지 시각 − UTC(울란바토르 +480, 서울 +540). 없으면 그 순간 기기의 값.
function offsetOf(ms, opts) {
  const off = opts?.offsetMinutes ?? -new Date(ms).getTimezoneOffset();
  if (typeof off !== 'number' || !Number.isFinite(off) || Math.abs(off) > 18 * 60)
    throw new ProgressError(`현지 시각 차이가 아니다: ${String(off)}`);
  return off;
}

const pad = (n) => String(n).padStart(2, '0');
const keyOfUtcMs = (ms) => {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
};

// 새벽 4시 경계로 자른 현지 날짜. 03:59는 전날, 04:00은 그날.
export function dayKey(now, opts = {}) {
  const ms = toMs(now);
  return keyOfUtcMs(ms + offsetOf(ms, opts) * MIN - DAY_START_HOUR * 60 * MIN);
}

export function isDayKey(key) {
  const m = typeof key === 'string' && KEY_RE.exec(key);
  if (!m) return false;
  return keyOfUtcMs(Date.UTC(+m[1], +m[2] - 1, +m[3])) === key;
}

const keyMs = (key) => {
  const [, y, m, d] = KEY_RE.exec(key);
  return Date.UTC(+y, +m - 1, +d);
};
export const addDays = (key, n) => keyOfUtcMs(keyMs(key) + n * DAY_MS);
export const daysBetween = (a, b) => Math.round((keyMs(b) - keyMs(a)) / DAY_MS);
// 0 일요일 … 6 토요일(경계로 자른 현지 날짜의 요일)
export const weekdayOf = (key) => new Date(keyMs(key)).getUTCDay();

// 이 순간이 속한 하루가 끝나는 때(다음 새벽 4시)의 ms
// 'YYYY-MM-DD' 하루가 시작한 순간(그날 새벽 4시)
export function dayStart(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d, DAY_START_HOUR).getTime();
}
export function nextDayStart(now, opts = {}) {
  const ms = toMs(now);
  const off = offsetOf(ms, opts);
  return keyMs(addDays(dayKey(ms, { offsetMinutes: off }), 1)) + DAY_START_HOUR * 60 * MIN - off * MIN;
}

// ── 선언(설정) ─────────────────────────────────────────────────────────
// 출시분에 두는 열둘. 기본값은 1년 설계 표 그대로다.
export const PREF_CHOICES = Object.freeze({
  restDays: 'weekdays',                                         // 없음 | 주 하루 | 주 이틀(요일 고르기)
  tutor: Object.freeze([null, 'noya', 'yuzu']),                // Day 1 뒤에 고른다. 언제든 바꾼다
  tutorTalk: Object.freeze(['morning_night', 'night', 'weekly']),
  reminders: Object.freeze(['up_to_twice_weekly', 'weekly', 'off']),
  reminderTime: 'time',                                         // null이면 내가 주로 하는 시각
  language: Object.freeze([null, 'mn', 'en']),                  // null이면 기기 언어
  fingerGuide: Object.freeze(['once_per_new_frame', 'off']),
  reduceMotion: Object.freeze(['system', 'on', 'off']),
  speechRecording: Object.freeze(['off', 'on']),                // 끔이면 누를 때 마이크 허락을 묻는다
  calendar: Object.freeze(['shown', 'hidden']),                 // 7일 달력과 닫은 Day 수
  shareCard: Object.freeze(['on_tap', 'none']),                 // 오늘 한 장 보내기
  prefetchTomorrow: Object.freeze(['wifi', 'always', 'never']),
  studyDayMeasure: Object.freeze(['unasked', 'no_answer', 'agreed', 'withdrawn']), // agreed일 때만 보낸다
});

export const DEFAULT_PREFS = Object.freeze({
  restDays: Object.freeze([]),
  tutor: null,
  tutorTalk: 'morning_night',
  reminders: 'up_to_twice_weekly',
  reminderTime: null,
  language: null,
  fingerGuide: 'once_per_new_frame',
  reduceMotion: 'system',
  speechRecording: 'off',
  calendar: 'shown',
  shareCard: 'on_tap',
  prefetchTomorrow: 'wifi',
  studyDayMeasure: 'unasked',
});

export const MAX_REST_DAYS = 2;

function prefProblem(name, value) {
  const spec = PREF_CHOICES[name];
  if (!spec) return `모르는 설정: ${name}`;
  if (spec === 'weekdays') {
    if (!Array.isArray(value)) return '쉬는 요일은 요일 번호(0~6)의 배열이다';
    if (value.length > MAX_REST_DAYS) return `쉬는 요일은 주에 ${MAX_REST_DAYS}일까지다`;
    if (!value.every((d) => Number.isInteger(d) && d >= 0 && d <= 6)) return '쉬는 요일은 0~6이다';
    if (new Set(value).size !== value.length) return '쉬는 요일이 겹친다';
    return null;
  }
  if (spec === 'time') {
    if (value === null) return null;
    const m = typeof value === 'string' && /^(\d{2}):(\d{2})$/.exec(value);
    return m && +m[1] < 24 && +m[2] < 60 ? null : '알림 시각은 HH:MM이다';
  }
  return spec.includes(value) ? null : `${name}에 고를 수 없는 값: ${JSON.stringify(value)}`;
}

const freshPrefs = () => ({ ...DEFAULT_PREFS, restDays: [] });

export function setPrefs(state, patch) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw new ProgressError('설정 바꿈이 객체가 아니다');
  const prefs = { ...state.prefs };
  for (const [name, value] of Object.entries(patch)) {
    const p = prefProblem(name, value);
    if (p) throw new ProgressError(p);
    prefs[name] = name === 'restDays' ? [...value].sort((a, b) => a - b) : value;
  }
  return { ...state, prefs };
}

// 쉬는 요일을 고르면 Day toDay에 닿는 날이 며칠 늦어지는지. 쉬는 요일에는 새 Day를 하지 않는다고 셈한다.
//   start: 지금 Day(fromDay)를 하는 날의 dayKey(또는 그 순간).
export function restDelayDays({ restDays = [], start, fromDay = 1, toDay = LAST_DAY, offsetMinutes } = {}) {
  const p = prefProblem('restDays', restDays);
  if (p) throw new ProgressError(p);
  if (!Number.isInteger(fromDay) || !Number.isInteger(toDay) || fromDay < 1 || toDay > LAST_DAY || fromDay > toDay)
    throw new ProgressError(`Day 범위가 맞지 않다: ${fromDay}~${toDay}`);
  const startKey = isDayKey(start) ? start : dayKey(start, { offsetMinutes });
  const rest = new Set(restDays);
  let key = startKey; let day = fromDay; let spent = 0;
  for (;;) {
    if (!rest.has(weekdayOf(key))) {
      if (day === toDay) break;
      day += 1;
    }
    key = addDays(key, 1); spent += 1;
  }
  return spent - (toDay - fromDay);
}

// ── 상태 ─────────────────────────────────────────────────────────────
// day       지금 Day 번호(아직 닫지 않은 가장 앞 Day). 21을 닫으면 22(이 장의 끝)
// opened    Day를 처음 연 학습일 [{ day, key }]
// closed    닫은 학습일 [{ day, key }] — Day 1부터 빠짐없이
// done      Day마다 마친 차례 { '<Day>': [차례…] }
// studied   공부한 날 [key…] — 그날 무엇이든(복습 · 더 하기 · 돌아온 날 포함) 마친 차례가 있는 날
// returns   돌아온 날을 마친 학습일 [key…]
// shown     한 번씩만 나오는 것을 이미 보인 표 ['invite:3', 'week:7', 'tutor:pick' …]
// halfway   쉬다가 이어할 자리 { day, order, at } | null — 장면이나 숙제의 at번째 걸음까지 마쳤다
// said      튜터가 한 말 [{ key, reason, id, rec }] — 같은 날 같은 자리에서는 같은 말을 보이고, 쓴 줄은 되풀이하지 않는다
// prefs     선언
export function freshState() {
  return { day: 1, opened: [], closed: [], done: {}, studied: [], returns: [], shown: [], halfway: null, said: [], prefs: freshPrefs() };
}

export const SAID_KEEP = 200;
// 한 번만 나오는 것의 표(손가락 안내 'hand:build', 거리 걷기 'walk:2' …)를 남긴다.
export const markShown = (state, tag) => (state.shown.includes(tag) ? state : { ...state, shown: [...state.shown, tag] });
// 장면이나 숙제의 at번째 걸음까지 마친 자리를 남긴다. 나갔다 와도 거기서 잇는다.
export function setHalfway(state, { day, order, at }) {
  if (!ordersFor(day).includes(order)) throw new ProgressError(`Day ${day}에 없는 차례: ${String(order)}`);
  if (!Number.isInteger(at) || at < 0) throw new ProgressError(`걸음 번호가 아니다: ${String(at)}`);
  return { ...state, halfway: at > 0 ? { day, order, at } : null };
}
export const halfwayAt = (state, day, order) => (state.halfway?.day === day && state.halfway.order === order ? state.halfway.at : 0);
// fits: 지금 튜터의 줄인지 가리는 조건(같은 날 튜터를 바꾸면 앞 튜터의 줄은 건너뛴다)
export const saidToday = (state, key, reason, fits = () => true) => state.said.find((s) => s.key === key && s.reason === reason && fits(s)) ?? null;
export const addSaid = (state, { key, reason, id, rec = null }) => ({ ...state, said: [...state.said, { key, reason, id, rec }].slice(-SAID_KEEP) });

export function ordersFor(day) {
  if (day === 1) return ['scene', 'homework', 'night'];   // days/01.json의 order 그대로(아침 길 없음)
  if (Number.isInteger(day) && day >= 2 && day <= 20) return [...ORDERS];
  if (day === LAST_DAY) return [CHECK];
  return [];
}
export const requiredFor = (day) => (day === LAST_DAY ? [CHECK] : Number.isInteger(day) && day >= 1 && day < LAST_DAY ? [...REQUIRED] : []);

const sortedUniqueKeys = (keys) => [...new Set(keys)].sort();
const insertKey = (keys, key) => sortedUniqueKeys([...keys, key]);
const lastStudiedBefore = (state, today) => {
  let last = null;
  for (const k of state.studied) if (k < today) last = k;
  return last;
};

function needsReturn(state, today) {
  if (state.day > LAST_DAY || state.returns.includes(today)) return false;
  const last = lastStudiedBefore(state, today);
  if (!last) return false;
  return daysBetween(last, today) - 1 >= RETURN_AFTER_EMPTY_DAYS;
}

// 지금 무엇이 열리는지. 내보내는 값에는 밀린 개수 · 쉰 날 수 · 연속 수가 없다.
//   open: 'day'    지금 Day가 열려 있다(orders · done · required)
//         'return' 새 Day 대신 돌아온 날
//         'more'   닫은 뒤 다음 새벽 4시까지는 「더 하기」만(nextOpensAt)
//         'end'    Day 21까지 닫았다(이 장의 끝, 「더 하기」만)
export function progressStatus(state, now, opts = {}) {
  const ms = toMs(now);
  const off = offsetOf(ms, opts);
  const today = dayKey(ms, { offsetMinutes: off });
  const lastClose = state.closed.at(-1);
  const base = {
    today,
    closedDays: state.closed.length,
    week: Array.from({ length: 7 }, (_, i) => {
      const key = addDays(today, i - 6);
      return { key, studied: state.studied.includes(key) };
    }),
    more: true,
    pickTutor: state.closed.length >= 1 && state.prefs.tutor === null,
  };
  if (needsReturn(state, today)) return { ...base, open: RETURN, day: state.day, orders: [RETURN] };
  if (state.day > LAST_DAY) return { ...base, open: 'end', day: null, orders: [] };
  if (lastClose && today <= lastClose.key) {
    // night: 오늘 닫은 Day의 밤 정리가 남아 있는지
    const night = ordersFor(lastClose.day).includes('night') && !(state.done[lastClose.day] ?? []).includes('night');
    return { ...base, open: MORE, day: state.day, orders: [], night, nextOpensAt: keyMs(addDays(lastClose.key, 1)) + DAY_START_HOUR * 60 * MIN - off * MIN };
  }
  const day = state.day;
  return {
    ...base, open: 'day', day,
    orders: ordersFor(day), required: requiredFor(day), done: [...(state.done[day] ?? [])],
  };
}

// 차례 하나를 마친다. 같은 차례를 두 번 마쳐도(같은 순간 두 번 눌러도) Day는 한 번만 닫힌다.
//   → { state, closedDay: 번호|null, notices: { accountInvite, weekCard, pickTutor } }
export function completeOrder(state, order, now, opts = {}) {
  const ms = toMs(now);
  const off = offsetOf(ms, opts);
  const st = progressStatus(state, ms, { offsetMinutes: off });
  const today = st.today;
  const notices = { accountInvite: false, weekCard: false, pickTutor: false };
  const studied = { ...state, studied: insertKey(state.studied, today) };
  if (order === MORE) return { state: studied, closedDay: null, notices };
  if (st.open === RETURN) {
    if (order !== RETURN) throw new ProgressError(`돌아온 날이 열려 있다. ${String(order)}은 돌아온 날 뒤에 연다`);
    return { state: { ...studied, returns: insertKey(state.returns, today) }, closedDay: null, notices };
  }
  // 같은 순간 두 번 누른 돌아온 날, 닫은 Day의 차례를 다시 한 것은 「더 하기」로 친다(두 번 닫지 않는다)
  if (order === RETURN && state.returns.includes(today)) return { state: studied, closedDay: null, notices };
  if (st.open !== 'day') {
    // 오늘 닫은 Day의 남은 차례(밤 정리)를 마치면 그 Day에 남긴다. 이미 마친 차례를 다시 한 것은 「더 하기」다
    const prev = state.closed.at(-1)?.day;
    if (prev != null && ordersFor(prev).includes(order)) {
      const done = { ...state.done, [prev]: sortedOrders(prev, [...(state.done[prev] ?? []), order]) };
      return { state: { ...studied, done }, closedDay: null, notices };
    }
    throw new ProgressError(`지금은 「더 하기」만 열려 있다(${String(order)})`);
  }
  const day = st.day;
  if (!st.orders.includes(order)) throw new ProgressError(`Day ${day}에 없는 차례: ${String(order)}`);
  const doneNow = sortedOrders(day, [...(state.done[day] ?? []), order]);
  let next = { ...studied, done: { ...state.done, [day]: doneNow } };
  if (state.halfway?.day === day && state.halfway.order === order) next.halfway = null;
  if (!state.opened.some((o) => o.day === day)) next.opened = [...state.opened, { day, key: today }];
  if (!requiredFor(day).every((o) => doneNow.includes(o))) return { state: next, closedDay: null, notices };

  next = { ...next, day: day + 1, closed: [...state.closed, { day, key: today }] };
  const shown = new Set(next.shown);
  const once = (tag, cond) => {
    if (!cond || shown.has(tag)) return false;
    shown.add(tag); return true;
  };
  notices.accountInvite = once(`invite:${day}`, ACCOUNT_INVITE_DAYS.includes(day));
  notices.weekCard = once(`week:${day}`, WEEK_CARD_DAYS.includes(day));
  notices.pickTutor = once('tutor:pick', day === 1 && next.prefs.tutor === null);
  next.shown = [...shown];
  return { state: next, closedDay: day, notices };
}

function sortedOrders(day, list) {
  const all = ordersFor(day);
  return all.filter((o) => list.includes(o));
}

// ── 저장 ─────────────────────────────────────────────────────────────
// 저장 칸 하나에 진도 · 선언 · 권함 기록(recommend.mjs)을 함께 둔다. 한 번의 setItem으로 쓰니
// 쓰다가 실패하면 앞 값이 그대로 남는다.

const isObj = (x) => x != null && typeof x === 'object' && !Array.isArray(x);

function cleanProgress(p) {
  if (!isObj(p)) return null;
  const { day, opened, closed, done, studied, returns, shown, halfway, said } = p;
  if (!Number.isInteger(day) || day < 1 || day > LAST_DAY + 1) return null;
  const pairOk = (x) => isObj(x) && Number.isInteger(x.day) && x.day >= 1 && x.day <= LAST_DAY && isDayKey(x.key);
  if (!Array.isArray(closed) || closed.length !== day - 1 || !closed.every((c, i) => pairOk(c) && c.day === i + 1)) return null;
  for (let i = 1; i < closed.length; i++) if (!(closed[i].key > closed[i - 1].key)) return null;
  if (!Array.isArray(opened) || !opened.every(pairOk) || opened.some((o) => o.day > day)) return null;
  if (!Array.isArray(studied) || !studied.every(isDayKey)) return null;
  if (!Array.isArray(returns) || !returns.every(isDayKey)) return null;
  if (!Array.isArray(shown) || !shown.every((s) => typeof s === 'string')) return null;
  if (!isObj(done)) return null;
  const doneClean = {};
  for (const [k, list] of Object.entries(done)) {
    const n = Number(k);
    if (!Number.isInteger(n) || String(n) !== k || n < 1 || n > day || !Array.isArray(list)) return null;
    if (!list.every((o) => ordersFor(n).includes(o))) return null;
    doneClean[n] = sortedOrders(n, list);
  }
  // 이어할 자리와 튜터가 한 말은 뒤에 더한 칸이라, 없거나 어긋나면 그 칸만 비운다
  const half = isObj(halfway) && halfway.day === day && ordersFor(day).includes(halfway.order) && Number.isInteger(halfway.at) && halfway.at > 0
    && !(doneClean[day] ?? []).includes(halfway.order) ? { day, order: halfway.order, at: halfway.at } : null;
  const saidClean = (Array.isArray(said) ? said : [])
    .filter((s) => isObj(s) && isDayKey(s.key) && typeof s.reason === 'string' && typeof s.id === 'string')
    .map((s) => ({ key: s.key, reason: s.reason, id: s.id, rec: typeof s.rec === 'string' ? s.rec : null })).slice(-SAID_KEEP);
  return {
    halfway: half, said: saidClean,
    day, opened: opened.map((o) => ({ day: o.day, key: o.key })), closed: closed.map((c) => ({ day: c.day, key: c.key })),
    done: doneClean, studied: sortedUniqueKeys(studied), returns: sortedUniqueKeys(returns), shown: [...new Set(shown)],
  };
}

function cleanPrefs(p) {
  const prefs = freshPrefs();
  if (!isObj(p)) return prefs;
  for (const name of Object.keys(DEFAULT_PREFS)) {
    if (!Object.hasOwn(p, name)) continue;
    if (prefProblem(name, p[name]) === null) prefs[name] = name === 'restDays' ? [...p[name]].sort((a, b) => a - b) : p[name];
  }
  return prefs;
}

export function freshRecord() {
  return { state: freshState(), recs: { seq: 0, list: [] } };
}

// 저장소에서 읽는다. 어떤 값이든 던지지 않는다(깨짐 · 빈 값 · 모르는 판 · getItem 실패 → 처음 온 사람).
export function loadRecord(storage) {
  let raw = null;
  try { raw = storage?.getItem?.(STORAGE_KEY) ?? null; } catch { return freshRecord(); }
  if (typeof raw !== 'string' || !raw) return freshRecord();
  let doc;
  try { doc = JSON.parse(raw); } catch { return freshRecord(); }
  if (!isObj(doc) || doc.schema !== SCHEMA) return freshRecord();
  const progress = cleanProgress(doc.progress);
  if (!progress) return freshRecord();
  const recs = isObj(doc.recs) && Number.isInteger(doc.recs.seq) && doc.recs.seq >= 0 && Array.isArray(doc.recs.list)
    ? { seq: doc.recs.seq, list: doc.recs.list } : { seq: 0, list: [] };
  return { state: { ...progress, prefs: cleanPrefs(doc.prefs) }, recs };
}

// 한 번의 setItem으로 쓴다. 실패하면 ProgressStoreError를 던지고 저장소의 앞 값은 그대로다.
export function saveRecord(storage, record) {
  const { prefs, ...progress } = record.state;
  const text = JSON.stringify({ schema: SCHEMA, progress, prefs, recs: record.recs });
  try { storage.setItem(STORAGE_KEY, text); } catch (e) { throw new ProgressStoreError('진도를 저장하지 못했다', e); }
  return record;
}

// 「연습 기록 비우기」: 진도 · 선언 · 권함 기록을 함께 지운다(한 칸이라 한 번에). 지운 뒤는 처음 온 사람이다.
export function clearPracticeRecords(storage) {
  try { storage.removeItem(STORAGE_KEY); } catch (e) { throw new ProgressStoreError('연습 기록을 지우지 못했다', e); }
  return freshRecord();
}
