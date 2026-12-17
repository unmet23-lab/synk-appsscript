// 미리 서울 — 새 한글 주의 진도와 설정 (2026-12-15)
//
// 옛 첫 주(lib/progress.mjs)와 저장 칸을 나눠 둘이 나란히 열린다. 다른 점:
//   - 하루 하나 잠금이 없다. 지은 Day는 앞 Day를 마치는 대로 바로 열린다.
//   - 이어 온 날은 이레 가운데 이틀까지 쉬어도 이어지고, 끊겨도 0을 보이지 않는다(그때는 공부한 날 모두를 보인다).
//   - 글자를 얼마나 익혔는지는 여기 적지 않는다. 그 기록은 lib/record.mjs를 거쳐 새 엔진 하나에만 쌓인다.
//   - 진도는 이 앱을 비운 차례마다 다른 칸에 둔다(기록 약속 개정안 5-6, 아래 「비운 차례마다의 칸」).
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
export const fresh = () => ({ v: 1, prefs: { reduceMotion: 'system', tutor: 'both' }, days: {}, dates: [], alley: [], name: null, first: null, remind: null, said: [], shown: [], from: 0, mine: {} });

const isObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const isDate = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

// turn: 읽을 칸의 차례(아래 slotKey). 처음 여는 기기와 한 번도 비우지 않은 기기는 0이다
export function load(storage, turn = 0) {
  let raw;
  try { raw = JSON.parse(storage.getItem(slotKey(turn)) ?? 'null'); } catch { raw = null; }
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
    mine: Object.fromEntries(Object.entries(isObject(raw.mine) ? raw.mine : {}).filter(([, v]) => Array.isArray(v) && v.length < 13 && v.every((x) => typeof x === 'string' && x.length < 41))),
  };
}
// 자물쇠 밖에서 바로 쓴다. 걷는 동안의 저장은 아래 persist로 한다(자물쇠 안에서 바닥을 다시 보고 칸에 있던 진도와 합친다)
export const save = (storage, state, turn = 0) => storage.setItem(slotKey(turn), JSON.stringify(state));

// 같은 칸을 두 탭이 쓸 때 늦게 쓴 탭이 앞선 진도를 덮지 않게, 칸에 있던 진도(stored)와 이 탭의 진도(mine)를 합친다.
// 늘기만 하는 칸(Day의 걸음과 마침, 공부한 날, 골목 기록, 보인 안내, 한 말, 건너뛴 Day, 첫 간판 시간)은 합치고, 손님이 고르는 칸
// (설정, 이름, 알림)은 이 탭의 것을 쓴다. 고른 말은 걸음마다 따로라 이 탭이 고르지 않은 걸음의 것은 남긴다. 한 탭만 쓰면 결과는 mine과 같다
export function merge(stored, mine) {
  const days = { ...mine.days };
  for (const [k, v] of Object.entries(stored.days)) {
    const m = days[k];
    if (!m) { days[k] = v; continue; }
    const done = [v.doneAt, m.doneAt].filter(Number.isFinite);
    days[k] = done.length ? { step: 0, doneAt: Math.min(...done) } : { step: Math.max(v.step, m.step), doneAt: null };
  }
  const alleyKey = (a) => `${a.at}|${a.lit}|${a.day}`;
  const alley = new Map([...stored.alley, ...mine.alley].map((a) => [alleyKey(a), a]));
  const said = new Set(mine.said);
  return {
    ...mine, days,
    dates: [...new Set([...stored.dates, ...mine.dates])].sort(),
    alley: [...alley.values()].sort((a, b) => a.at - b.at).slice(-40),
    said: [...stored.said.filter((s) => !said.has(s)), ...mine.said].slice(-60),
    shown: [...new Set([...stored.shown, ...mine.shown])],
    from: Math.max(stored.from, mine.from),
    first: mine.first ?? stored.first,
    mine: { ...stored.mine, ...mine.mine },
  };
}

/* ── 비운 차례마다의 칸(기록 약속 개정안 5-6) ──
   사건(엔진, IndexedDB)과 진도(localStorage)는 저장소가 달라 한 번에 지울 수 없고, localStorage는 탭 사이에 늦게 맞춰질 수 있다. 그래서 진도 칸
   하나를 탭끼리 견주어 덮어쓰지 않고, 이 앱을 비운 차례마다 다른 칸에 진도를 둔다. 차례 0은 STORAGE_KEY, 차례 n(1부터)은 `${STORAGE_KEY}@n`이다.
   탭은 자기가 읽은 칸의 차례를 들고 늘 그 칸에 저장하므로, 비우기 전 진도를 든 탭이 늦게 저장해도 지난 칸에 쓸 뿐 비운 뒤의 칸을 덮지 못한다.
   - 바닥(FLOOR_KEY): 이 앱을 비울 때 엔진보다 먼저 올리고 내리지 않는다. 보는 차례는 바닥과 엔진이 알려 준 이 앱의 차례 가운데 큰 값이다.
   - 바닥, 진도, 갚을 마침 칸은 탭 사이 자물쇠(Web Locks, LOCK_NAME)를 쥐고 쓴다. 자물쇠 안에서 바닥을 다시 읽어, 낡은 값으로 바닥을 내리거나
     비운 뒤에 지난 진도를 쓰지 않는다. Web Locks가 없는 브라우저는 비우지 않으므로 바닥이 오르지 않고, 저장은 자물쇠 없이 한다.
   - 갚을 마침(OWED_PREFIX + 판 번호): 판을 닫기 전에 진도와 함께 적어 두는 그 판의 마침 약속(개정안 5-1). { turn, variant, point }를 담는다.
   - 바닥보다 작은 차례의 칸(진도와 갚을 마침)은 다시 읽히지 않으므로 대조할 때마다 지운다. */
export const FLOOR_KEY = 'synk.miri-week.turn';
export const LOCK_NAME = 'synk.miri-week.clear';
export const OWED_PREFIX = 'synk.miri-week.owed.';
const isTurn = (n) => Number.isSafeInteger(n) && n >= 0;
const isPoint = (p) => isObject(p) && isTurn(p.gen) && isTurn(p.turn);
const SET_ID = /^[a-zA-Z0-9_.:-]{1,120}$/;
export const slotKey = (turn) => {
  if (!isTurn(turn)) throw new RangeError(`진도 칸의 차례가 아니다: ${String(turn)}`);
  return turn > 0 ? `${STORAGE_KEY}@${turn}` : STORAGE_KEY;
};
// 진도 칸의 열쇠 → 차례. 진도 칸이 아니면 null
const slotTurn = (key) => {
  if (key === STORAGE_KEY) return 0;
  const m = /^synk\.miri-week\.v1@([1-9]\d{0,14})$/.exec(key);
  return m && isTurn(Number(m[1])) ? Number(m[1]) : null;
};
// 저장소의 열쇠 모두(localStorage는 length와 key, 메모리 대신 칸은 keys)
function keysOf(storage) {
  if (typeof storage.keys === 'function') return [...storage.keys()];
  const out = [];
  for (let i = 0; i < (storage.length ?? 0); i += 1) { const k = storage.key(i); if (k != null) out.push(k); }
  return out;
}
// 바닥: 없거나 꼴이 틀리면 0
export function readFloor(storage) {
  const raw = storage.getItem(FLOOR_KEY);
  return raw != null && /^\d{1,15}$/.test(raw) && isTurn(Number(raw)) ? Number(raw) : 0;
}
const writeFloor = (storage, turn) => storage.setItem(FLOOR_KEY, String(turn));
// 갚을 마침 칸을 읽는다. 꼴이 틀린 칸은 null
function owedOf(storage, key) {
  let v;
  try { v = JSON.parse(storage.getItem(key) ?? 'null'); } catch { return null; }
  const setId = key.slice(OWED_PREFIX.length);
  return isObject(v) && SET_ID.test(setId) && isTurn(v.turn) && typeof v.variant === 'string' && SET_ID.test(v.variant) && isPoint(v.point)
    ? { setId, turn: v.turn, variant: v.variant, point: { gen: v.point.gen, turn: v.point.turn } } : null;
}
// 그 차례의 갚을 마침 모두 → [{ setId, variant, point }]
export const owedAt = (storage, turn) => keysOf(storage).filter((k) => k.startsWith(OWED_PREFIX)).map((k) => owedOf(storage, k))
  .filter((o) => o && o.turn === turn).map(({ setId, variant, point }) => ({ setId, variant, point }));
export const dropOwed = (storage, setId) => storage.removeItem(OWED_PREFIX + setId);
// 바닥보다 작은 차례의 진도 칸과 갚을 마침 칸(꼴이 틀린 갚을 마침 칸도)을 지운다 → 지운 수. 지우다 실패해도 다음 대조가 다시 지운다
export function sweep(storage, floor) {
  let n = 0;
  for (const k of keysOf(storage)) {
    const old = k.startsWith(OWED_PREFIX) ? (owedOf(storage, k)?.turn ?? -1) < floor : (slotTurn(k) ?? floor) < floor;
    if (!old) continue;
    try { storage.removeItem(k); n += 1; } catch { /* 다음 대조가 다시 지운다 */ }
  }
  return n;
}
// 자물쇠를 쥐고 fn을 부른다. Web Locks가 없으면 그냥 부른다(그 브라우저는 비우지 않아 바닥이 오르지 않는다)
const locked = (locks, fn) => (locks ? locks.request(LOCK_NAME, fn) : Promise.resolve().then(fn));

// 진도 저장(개정안 5-6 「진도 저장」). owed를 주면 그 판의 갚을 마침을 먼저 적고 진도를 잇따라 쓴다(개정안 5-1, 5-4).
// 자물쇠 안에서 바닥을 다시 읽어 turn보다 크면 쓰지 않는다(그 탭은 비운 뒤라 곧 다시 선다) → 썼으면 true, 쓰지 않았으면 false.
// 진도는 그 칸에 있던 것과 합쳐 쓴다(merge) — 같은 차례를 읽은 다른 탭이 먼저 쓴 진도를 이 탭의 낡은 진도로 덮지 않는다.
// 쓰기가 실패하면 약속이 거절된다(부른 쪽이 알린다)
export function persist({ storage, locks }, turn, state, owed = null) {
  return locked(locks, () => {
    if (readFloor(storage) > turn) return false;
    if (owed) storage.setItem(OWED_PREFIX + owed.setId, JSON.stringify({ turn, variant: owed.variant, point: owed.point }));
    save(storage, merge(load(storage, turn), state), turn);
    return true;
  });
}

// 「연습 기록 비우기」(개정안 5-6 「비우기」). 진도와 설정을 비우고(화면 언어는 부른 쪽이 새 칸에 남긴다) 엔진에서 이 앱의 연습 기록만 지운다.
//   env: { storage, durable(진도가 기기에 남는 저장소인지), locks(navigator.locks나 null), idb(IndexedDB가 있는지) }
//   coach: 준비가 끝난 코치(IndexedDB가 있는데 코치가 서지 못했으면 null)
//   from: 손님이 비우기를 확인한 때 이 탭이 보던 차례. 자물쇠 안의 바닥이 이보다 크면 그사이 다른 탭이 이미 비운 것이라 다시 비우지 않는다
//     (그 탭이 비운 뒤 새로 쌓은 진도를 지우지 않는다)
//   → { ok: true, turn(새 차례), engine: 'cleared'(엔진도 비웠다) | 'pending'(진도는 비웠고 연습 기록은 엔진 따라잡기가 마저 지운다) | 'none'(엔진 기록이 없는 기기) }
//   | { ok: false, why } — 아무것도 지우지 않았다. why: 'no-storage'(진도를 기기에 남기지 못하는 브라우저 — 창을 닫으면 진도가 사라진다),
//     'unsupported'(Web Locks가 없는 브라우저), 'no-engine'(엔진이 서지 않았다),
//     'no-point'(비운 자리를 못 읽었다), 'floor'(바닥 쓰기 실패), 'lock'(자물쇠를 얻지 못했다), 'moved'(다른 탭이 먼저 비웠다 — turn에 그 차례)
// 비우기는 바닥을 쓰는 데서 정해진다. 그 뒤 엔진 쪽이 실패해도 바닥을 되돌리지 않는다 — 되돌리기 전에 다른 탭이 오른 바닥을 보고 지난 칸을 지웠을
// 수 있어, 비우지 못했다고 알린 뒤에 진도가 사라지는 길이 생기기 때문이다.
export async function clearApp({ storage, durable, locks, idb }, coach, from = null) {
  if (!durable) return { ok: false, why: 'no-storage' };
  if (!locks) return { ok: false, why: 'unsupported' };
  const moved = (floor) => from != null && floor > from;
  if (!idb) {
    let done;
    try {
      done = await locks.request(LOCK_NAME, () => {
        const floor = readFloor(storage);
        if (moved(floor)) return { moved: floor };
        const next = floor + 1; writeFloor(storage, next); sweep(storage, next); return { next };
      });
    } catch { return { ok: false, why: 'floor' }; }
    return done.next ? { ok: true, turn: done.next, engine: 'none' } : { ok: false, why: 'moved', turn: done.moved };
  }
  if (!coach || coach.capabilities?.()?.appReset !== true) return { ok: false, why: 'no-engine' };
  let planned;
  try {
    planned = await locks.request(LOCK_NAME, async () => {
      const floor = readFloor(storage);
      if (moved(floor)) return { why: 'moved', turn: floor };
      let point = null;
      try { point = await coach.clearPoint(); } catch { point = null; }
      if (!isPoint(point)) return { why: 'no-point' };
      const next = Math.max(floor, point.turn) + 1;
      try { writeFloor(storage, next); } catch { return { why: 'floor' }; }
      sweep(storage, next);
      return { next };
    });
  } catch { return { ok: false, why: 'lock' }; }
  if (!planned.next) return planned.why === 'moved' ? { ok: false, why: 'moved', turn: planned.turn } : { ok: false, why: planned.why };
  // 엔진은 차례를 쥐는 기다림과 막이 세 번으로 끝이 정해져 있어 따로 한도를 걸지 않는다. 자물쇠는 놓은 채 기다린다(다른 탭의 저장을 막지 않는다)
  let done = null;
  try { done = await coach.reset({ scope: 'app', to: planned.next }); } catch { done = null; }
  return { ok: true, turn: planned.next, engine: done?.ok === true ? 'cleared' : 'pending' };
}

// 대조(개정안 5-6 「대조」). coach: 준비가 끝난 코치나 null.
//   → { view(보는 차례), engine(마지막으로 확인한 엔진의 이 앱 차례, 확인 못 했으면 null), point(그 비운 자리 { gen, turn }, 없으면 null),
//       behind(바닥이 엔진 차례보다 앞서 엔진 쪽 비우기를 마저 하는 중인지 — 설정의 비우기 자리가 「마저 지우는 중」을 보인다) }
//   기록하는 조건은 engine이 탭의 차례와 같을 때다. view가 탭의 차례와 다르면 다시 세운다.
// 바닥이 엔진 차례보다 크면 엔진 따라잡기 — reset({ scope: 'app', to: 바닥 })으로 엔진을 바닥까지 올린다(비우던 탭이 바닥을 쓴 뒤 닫혔거나 엔진 쪽이
// 실패한 비우기를 마저 한다). 엔진은 이미 그만큼 비운 to에는 아무것도 지우지 않으므로 겹쳐도 두 번 지우지 않는다.
export async function reconcile({ storage, locks }, coach) {
  let point = null;
  if (coach) { try { point = await coach.clearPoint(); } catch { point = null; } }
  if (!isPoint(point)) point = null;
  // 바닥은 엔진의 자리를 읽은 뒤에 읽는다 — 그 읽기를 기다리는 사이 다른 탭이 비우며 올린 바닥을 놓치고 지난 차례를 기록할 차례로 돌려주지 않는다
  const floor = readFloor(storage);
  if (point && point.turn >= floor) {
    // 엔진이 확인한 차례가 보는 차례다. 바닥이 그보다 작으면(진도 칸만 지워진 기기 등) 자물쇠 안에서 다시 읽어 작을 때만 올린다
    let now = floor;
    if (point.turn > floor && locks) {
      try {
        now = await locks.request(LOCK_NAME, () => { const f = readFloor(storage); if (f >= point.turn) return f; writeFloor(storage, point.turn); return point.turn; });
      } catch { now = floor; /* 다음 대조가 다시 올린다 */ }
    }
    // 그사이 다른 탭이 비워 바닥이 엔진 차례보다 커졌으면 그 바닥이 보는 차례이고, 엔진은 다음 대조가 따라잡게 한다(그동안 기록하지 않는다)
    if (now > point.turn) { sweep(storage, now); return { view: now, engine: null, point: null, behind: true }; }
    sweep(storage, point.turn);
    return { view: point.turn, engine: point.turn, point, behind: false };
  }
  if (point && locks) {
    let done = null;
    try { done = await coach.reset({ scope: 'app', to: floor }); } catch { done = null; }
    sweep(storage, floor);
    const now = done?.ok === true && isPoint(done.point) ? done.point : null;
    // 따라잡았으면 엔진 차례가 바닥이다. 그사이 다른 탭이 더 비웠으면(엔진 차례가 바닥보다 크다) 다음 대조가 바닥을 올린다
    if (now && now.turn === floor) return { view: floor, engine: floor, point: now, behind: false };
    return { view: Math.max(floor, now?.turn ?? floor), engine: null, point: null, behind: !now || now.turn < floor };
  }
  // 코치가 없거나 비운 자리를 못 읽었다(또는 비우지 않는 브라우저의 낡은 엔진 차례) — 바닥이 보는 차례다. 바닥은 내려가지 않으므로 기다리지 않는다
  sweep(storage, floor);
  return { view: floor, engine: null, point: null, behind: false };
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
