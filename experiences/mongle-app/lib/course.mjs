// 미리 서울 — 새 한글 주의 진도와 설정 (2026-12-15)
//
// 옛 첫 주(lib/progress.mjs)와 저장 칸을 나눠 둘이 나란히 열린다. 다른 점:
//   - 하루 하나 잠금이 없다. 지은 Day는 앞 Day를 마치는 대로 바로 열린다.
//   - 이어 온 날은 이레 가운데 이틀까지 쉬어도 이어지고, 끊겨도 0을 보이지 않는다(그때는 공부한 날 모두를 보인다).
//   - 글자를 얼마나 익혔는지는 여기 적지 않는다. 그 기록은 lib/record.mjs를 거쳐 새 엔진 하나에만 쌓인다.
export const STORAGE_KEY = 'synk.miri-week.v1';
export const DAY_START_HOUR = 4; // 하루는 기기 시각 새벽 4시에 넘어간다
export const REST_PER_WEEK = 2;
const DAY_MS = 86400000;

const PREFS = Object.freeze({
  language: ['mn', 'en'],
  tutor: ['both', 'noya', 'yuzu'],
  reduceMotion: ['system', 'on'],
});

// from: 이미 읽을 줄 아는 사람이 건너뛴 마지막 Day(건너뛰지 않았으면 0). mine: 자기가 고른 말(내 음료 같은 것)
// engine: 이 기기에서 학습 엔진이 한 번이라도 섰는지. 선 적이 없으면 엔진에 쌓인 기억도 없다(「연습 기록 비우기」가 본다)
export const fresh = () => ({ v: 1, prefs: { reduceMotion: 'system', tutor: 'both' }, days: {}, dates: [], alley: [], name: null, first: null, remind: null, said: [], shown: [], from: 0, mine: {}, engine: false });

const isObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const isDate = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

export function load(storage) {
  let raw;
  try { raw = JSON.parse(storage.getItem(STORAGE_KEY) ?? 'null'); } catch { raw = null; }
  if (!isObject(raw) || raw.v !== 1) return fresh();
  const base = fresh();
  const prefs = { ...base.prefs };
  for (const [k, list] of Object.entries(PREFS)) if (list.includes(raw.prefs?.[k])) prefs[k] = raw.prefs[k];
  const days = {};
  for (const [k, v] of Object.entries(isObject(raw.days) ? raw.days : {})) {
    if (!/^\d+$/.test(k) || !isObject(v)) continue;
    days[k] = { step: Number.isInteger(v.step) && v.step > 0 ? v.step : 0, doneAt: Number.isFinite(v.doneAt) ? v.doneAt : null };
  }
  return {
    v: 1, prefs, days,
    dates: [...new Set((Array.isArray(raw.dates) ? raw.dates : []).filter(isDate))].sort(),
    alley: (Array.isArray(raw.alley) ? raw.alley : []).filter((a) => isObject(a) && Number.isFinite(a.at) && Number.isInteger(a.lit)).slice(-40),
    name: isObject(raw.name) && typeof raw.name.ko === 'string' && raw.name.ko ? { ko: raw.name.ko, own: String(raw.name.own ?? '') } : null,
    first: Number.isFinite(raw.first) && raw.first > 0 ? Math.round(raw.first) : null,
    remind: isObject(raw.remind) && Number.isInteger(raw.remind.minute) ? { minute: raw.remind.minute } : null,
    said: (Array.isArray(raw.said) ? raw.said : []).filter((s) => typeof s === 'string').slice(-60),
    shown: (Array.isArray(raw.shown) ? raw.shown : []).filter((s) => typeof s === 'string'),
    from: raw.from === 7 ? 7 : 0,
    engine: raw.engine === true,
    mine: Object.fromEntries(Object.entries(isObject(raw.mine) ? raw.mine : {}).filter(([, v]) => Array.isArray(v) && v.length < 13 && v.every((x) => typeof x === 'string' && x.length < 41))),
  };
}
export const save = (storage, state) => storage.setItem(STORAGE_KEY, JSON.stringify(state));
// 「연습 기록 비우기」: 엔진이 이 기기의 기록을 비웠다고 답할 때만 진도와 설정도 비운다. 화면 언어는 남긴다.
//   엔진이 못 비웠으면(ok가 아니거나 던짐) 아무것도 바꾸지 않는다. 진도만 비우면 엔진의 지난 기억이 새 Day 1에 이어진다.
//   지금 엔진이 없을 때: 이 기기에서 엔진이 한 번도 선 적이 없으면 엔진 기억도 없으니 진도와 설정만 비운다(why 'never-engine').
//   선 적이 있으면 아무것도 바꾸지 않는다(why 'no-engine'). 연결된 채 다시 열면 엔진이 서서 비울 수 있다
export const markEngine = (state) => (state.engine ? state : { ...state, engine: true });
export async function wipe(state, coach, language = state?.prefs?.language ?? null) {
  const blank = () => { const next = fresh(); return language ? setPref(next, 'language', language) : next; };
  if (!coach) return state?.engine === true ? { ok: false, state, why: 'no-engine' } : { ok: true, state: blank(), why: 'never-engine' };
  let done;
  try { done = await coach.reset(); } catch (error) { return { ok: false, state, why: 'threw', error }; }
  if (done?.ok !== true) return { ok: false, state, why: done?.code ?? 'not-ok' };
  // 엔진은 비운 기록으로 이 기기에 그대로 있다
  return { ok: true, state: markEngine(blank()) };
}
export const setPref = (state, key, value) => {
  if (!PREFS[key]?.includes(value)) throw new RangeError(`없는 설정: ${key}=${value}`);
  return { ...state, prefs: { ...state.prefs, [key]: value } };
};

export function dateOf(ms) {
  const d = new Date(ms - DAY_START_HOUR * 3600000);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
const back = (date, n) => {
  const [y, m, d] = date.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d) - n * DAY_MS);
  return t.toISOString().slice(0, 10);
};

// 오늘 무엇이든 한 번 배웠다
export const touch = (state, now) => {
  const key = dateOf(now);
  return state.dates.includes(key) ? state : { ...state, dates: [...state.dates, key].sort() };
};

export const isDone = (state, day) => Number.isFinite(state.days[day]?.doneAt);
export const doneCount = (state) => { let n = state.from ?? 0; while (isDone(state, n + 1)) n += 1; return n; };
// 한글을 읽어 보인 사람에게 그다음 Day를 연다. 건너뛴 날들도 언제든 걸을 수 있다
export const openAfter = (state, day) => ({ ...state, from: day });
export const keepMine = (state, key, value) => ({ ...state, mine: { ...state.mine, [key]: [...value] } });
// 지금 걸을 Day. 지은 Day를 모두 마쳤으면 null
export function currentDay(state, built) {
  const n = doneCount(state) + 1;
  return n <= built ? n : null;
}
export const stepOf = (state, day) => (isDone(state, day) ? 0 : state.days[day]?.step ?? 0);
export function reach(state, day, step, now) {
  const s = touch(state, now);
  if (isDone(s, day)) return s;
  const was = s.days[day] ?? { step: 0, doneAt: null };
  return { ...s, days: { ...s.days, [day]: { ...was, step: Math.max(was.step, step) } } };
}
export function finish(state, day, now) {
  const s = touch(state, now);
  if (isDone(s, day)) return s;
  return { ...s, days: { ...s.days, [day]: { step: 0, doneAt: now } } };
}

// 이어 온 공부. 이레 어느 구간에서도 쉰 날이 이틀을 넘지 않으면 이어진 것으로 센다. 아직 하지 않은 오늘은 쉰 날로 세지 않는다
//   → { run: 이어 온 동안 공부한 날, total: 공부한 날 모두, week: 오늘까지 이레의 참거짓, today: 오늘 했는지 }
export function rhythm(state, now) {
  const today = dateOf(now);
  const on = new Set(state.dates.filter((d) => d <= today));
  const total = on.size;
  const week = Array.from({ length: 7 }, (_, i) => on.has(back(today, 6 - i)));
  const first = state.dates[0] ?? today;
  let run = 0;
  const flags = []; // 오늘부터 거꾸로, 쉬면 1
  for (let i = on.has(today) ? 0 : 1; ; i += 1) {
    const d = back(today, i);
    if (d < first) break;
    flags.push(on.has(d) ? 0 : 1);
    if (flags.slice(-7).reduce((a, b) => a + b, 0) > REST_PER_WEEK) break;
    if (on.has(d)) run += 1;
  }
  return { run, total, week, today: on.has(today) };
}

// 골목 읽기: 켠 간판 수를 적고, 바로 앞 기록과 견준다
export function addAlley(state, { lit, day }, now) {
  const prev = state.alley.at(-1) ?? null;
  return { state: { ...touch(state, now), alley: [...state.alley, { at: now, lit, day }].slice(-40) }, prev: prev?.lit ?? null };
}

// 계정을 만들면 기록이 지켜진다는 권유: Day 1, 7, 21을 처음 닫을 때 한 번씩, 그 사이에는 권하지 않는다(장 흐름 5).
// 권유 화면은 계정 잇기와 함께 선다. 그 전에는 아무도 부르지 않으니 표시도 남지 않는다
export const INVITE_DAYS = Object.freeze([1, 7, 21]);
export const inviteDue = (state, day) => INVITE_DAYS.includes(day) && !state.shown.includes(`invite:${day}`);
export const markShown = (state, tag) => (state.shown.includes(tag) ? state : { ...state, shown: [...state.shown, tag] });
export const markSaid = (state, id) => ({ ...state, said: [...state.said, id].slice(-60) });
export const setName = (state, ko, own) => ({ ...state, name: ko ? { ko, own } : null });
// 첫 간판을 읽는 데 걸린 초. 한 번만 적고, 자리를 비웠던 긴 시간은 적지 않는다
export const setFirst = (state, secs) => (state.first || !(secs > 0 && secs < 600) ? state : { ...state, first: Math.round(secs) });
export const setRemind = (state, minute) => ({ ...state, remind: minute == null ? null : { minute } });

// 달력에 넣을 매일 알림 한 줄(휴대폰 달력이 울린다)
export function reminderFile({ minute, title, now, url }) {
  const p = (n) => String(n).padStart(2, '0');
  const d = new Date(now);
  const start = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, Math.floor(minute / 60), minute % 60);
  const stamp = (t) => `${t.getFullYear()}${p(t.getMonth() + 1)}${p(t.getDate())}T${p(t.getHours())}${p(t.getMinutes())}00`;
  const utc = new Date(now).toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const safe = String(title).replace(/([\;,])/g, '\\$1').replace(/\n/g, '\\n');
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//SYNK//Miri Seoul//EN', 'BEGIN:VEVENT', `UID:miri-seoul-${now}@synk.im`, `DTSTAMP:${utc}`,
    `DTSTART:${stamp(start)}`, 'DURATION:PT15M', 'RRULE:FREQ=DAILY', `SUMMARY:${safe}`, ...(url ? [`URL:${url}`] : []),
    'BEGIN:VALARM', 'TRIGGER:PT0M', 'ACTION:DISPLAY', `DESCRIPTION:${safe}`, 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR', ''].join('\r\n');
}
