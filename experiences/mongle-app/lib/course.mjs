// 미리 서울 — 새 한글 주의 진도와 설정 (2026-12-15)
//
// 옛 첫 주(lib/progress.mjs)와 저장 칸을 나눠 둘이 나란히 열린다. 다른 점:
//   - 하루 하나 잠금이 없다. 지은 Day는 앞 Day를 마치는 대로 바로 열린다.
//   - 이어 온 날은 이레 가운데 이틀까지 쉬어도 이어지고, 끊겨도 0을 보이지 않는다(그때는 공부한 날 모두를 보인다).
//   - 글자를 얼마나 익혔는지는 여기 적지 않는다. 그 기록은 lib/record.mjs를 거쳐 새 엔진 하나에만 쌓인다.
//   - 진도는 이 앱을 비운 차례마다 다른 칸에 둔다(기록 약속 개정안 5-6, 아래 「비운 차례마다의 칸」).
//   - 손님 진도 칸의 문서 하나가 「책」이다(계정 잇기 설계 D5, docs/디자인/몽글앱_계정잇기_20261218/README.md). 책에는 이름(book),
//     변경 번호(rev), 「이 기기에만 두기」 표시(kept), 「옮기는 중」 칸(moving)이 있다. 로그인한 동안의 진도는 계정 이름공간의 칸에 둔다(D6).
export const STORAGE_KEY = 'synk.miri-week.v1';
export const DAY_START_HOUR = 4; // 하루는 기기 시각 새벽 4시에 넘어간다
export const REST_PER_WEEK = 2;
const DAY_MS = 86400000;
// 이 앱의 표시 이름(엔진의 체험 표시 앱, lib/record.mjs GAME_ID와 같다). 옮김 표지를 고를 때 쓴다
const APP = 'mongle-app';

const PREFS = Object.freeze({
  language: ['mn', 'en'],
  tutor: ['both', 'noya', 'yuzu'],
  reduceMotion: ['system', 'on'],
});

// from: 이미 읽을 줄 아는 사람이 건너뛴 마지막 Day(건너뛰지 않았으면 0). mine: 자기가 고른 말(내 음료 같은 것)
// book · rev · kept · moving: 손님 책의 이름, 변경 번호, 「이 기기에만 두기」, 「옮기는 중」 칸(D5)
export const fresh = () => ({ v: 1, prefs: { reduceMotion: 'system', tutor: 'both' }, days: {}, dates: [], alley: [], name: null, first: null, remind: null, said: [], shown: [], from: 0, mine: {}, book: null, rev: 0, kept: false, moving: null });

const isObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const isDate = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
const isWhole = (n) => Number.isSafeInteger(n) && n >= 0;
// 책 이름(crypto.randomUUID 꼴)과 계정 번호(SYNK 계정의 uuid). 둘 다 저장소 열쇠와 엔진 줄에 들어가므로 꼴을 좁힌다
const NAME = /^[a-zA-Z0-9-]{8,64}$/;
export const isBookName = (v) => typeof v === 'string' && NAME.test(v);
export const isAccountId = (v) => typeof v === 'string' && NAME.test(v);
const MARK_ID = /^[a-zA-Z0-9_.:-]{1,120}$/;
const SAVE_KEY = /^[a-z][a-z0-9_-]{0,39}$/;
// 고른 말 칸의 꼴: 걸음 열쇠마다 12개까지, 낱말마다 40자까지
const mineOk = ([k, v]) => SAVE_KEY.test(k) && Array.isArray(v) && v.length < 13 && v.every((x) => typeof x === 'string' && x.length < 41);

// 「옮기는 중」 칸 { id(옮김 표지 번호), account, gen, imported?(사건을 계정 저장소에 넣었다) } — 꼴이 틀리면 null
const movingOf = (m) => (isObject(m) && MARK_ID.test(m.id) && isAccountId(m.account) && isWhole(m.gen)
  ? { id: m.id, account: m.account, gen: m.gen, ...(m.imported === true ? { imported: true } : {}) } : null);
// 계정 칸의 맞추기 표 { saved(저장 번호), acked(서버가 받은 사본의 번호), got(마지막으로 받은 서버 version), vers(칸마다 바뀐 서버 version),
// dirty(받은 뒤 내가 바꾼 고르는 칸) } — D6 「저장 번호」 · 「고르는 칸」
const syncOf = (s) => ({
  saved: isWhole(s?.saved) ? s.saved : 0,
  acked: isWhole(s?.acked) ? s.acked : 0,
  got: isWhole(s?.got) ? s.got : 0,
  vers: Object.fromEntries(Object.entries(isObject(s?.vers) ? s.vers : {}).filter(([k, v]) => SERVER_FIXED.includes(k) && isWhole(v))),
  dirty: [...new Set((Array.isArray(s?.dirty) ? s.dirty : []).filter((k) => SERVER_FIXED.includes(k)))],
});

// 문서 하나를 읽는다(칸에서 읽은 값이나 서버 문서). 꼴이 틀린 칸은 버리고 기본값을 쓴다
export function parse(raw) {
  if (!isObject(raw) || raw.v !== 1) return fresh();
  const base = fresh();
  const prefs = { ...base.prefs };
  for (const [k, list] of Object.entries(PREFS)) if (list.includes(raw.prefs?.[k])) prefs[k] = raw.prefs[k];
  const days = {};
  for (const [k, v] of Object.entries(isObject(raw.days) ? raw.days : {})) {
    if (!/^\d+$/.test(k) || !isObject(v)) continue;
    days[k] = { step: Number.isInteger(v.step) && v.step > 0 ? v.step : 0, doneAt: Number.isFinite(v.doneAt) ? v.doneAt : null };
  }
  const doc = {
    v: 1, prefs, days,
    dates: [...new Set((Array.isArray(raw.dates) ? raw.dates : []).filter(isDate))].sort(),
    alley: (Array.isArray(raw.alley) ? raw.alley : []).filter((a) => isObject(a) && Number.isFinite(a.at) && Number.isInteger(a.lit)).slice(-40),
    name: isObject(raw.name) && typeof raw.name.ko === 'string' && raw.name.ko ? { ko: raw.name.ko, own: String(raw.name.own ?? '') } : null,
    first: Number.isFinite(raw.first) && raw.first > 0 ? Math.round(raw.first) : null,
    remind: isObject(raw.remind) && Number.isInteger(raw.remind.minute) ? { minute: raw.remind.minute } : null,
    said: (Array.isArray(raw.said) ? raw.said : []).filter((s) => typeof s === 'string').slice(-60),
    shown: (Array.isArray(raw.shown) ? raw.shown : []).filter((s) => typeof s === 'string'),
    from: raw.from === 7 ? 7 : 0,
    mine: Object.fromEntries(Object.entries(isObject(raw.mine) ? raw.mine : {}).filter(mineOk)),
    book: isBookName(raw.book) ? raw.book : null,
    rev: isWhole(raw.rev) ? raw.rev : 0,
    kept: raw.kept === true,
    moving: movingOf(raw.moving),
  };
  if (isObject(raw.sync)) doc.sync = syncOf(raw.sync);
  return doc;
}

// turn: 읽을 칸의 차례(아래 slotKey). 처음 여는 기기와 한 번도 비우지 않은 기기는 0이다. ns: 이름공간(null은 손님, 계정 번호는 그 계정 칸 — D6)
export function load(storage, turn = 0, ns = null) {
  let raw;
  try { raw = JSON.parse(storage.getItem(slotKey(turn, ns)) ?? 'null'); } catch { raw = null; }
  const doc = parse(raw);
  if (ns && !doc.sync) doc.sync = syncOf(null);
  return doc;
}
// 자물쇠 밖에서 바로 쓴다. 걷는 동안의 저장은 아래 persist로 한다(자물쇠 안에서 바닥을 다시 보고 칸에 있던 진도와 합친다)
export const save = (storage, state, turn = 0, ns = null) => storage.setItem(slotKey(turn, ns), JSON.stringify(state));

/* ── 고르는 칸(D5 「합치기」 · D6) ──
   설정 셋, 이름 카드, 알림 시각과 걸음마다의 고른 말이 고르는 칸이다. 칸 이름은 'prefs.language'처럼 점으로 잇는다. 이름 카드와 고른 말은 기기에만
   두는 칸이라 서버 문서의 고르는 칸(SERVER_FIXED: 설정 셋과 알림 시각)에는 없다(서버 설계 검토 C안). */
const FIXED = Object.freeze(['prefs.language', 'prefs.tutor', 'prefs.reduceMotion', 'remind', 'name']);
const SERVER_FIXED = Object.freeze(FIXED.filter((k) => k !== 'name'));
const choicesOf = (doc, fixed = FIXED) => [...fixed, ...Object.keys(doc?.mine ?? {}).map((k) => `mine.${k}`)];
const getChoice = (doc, k) => {
  if (k.startsWith('prefs.')) return doc?.prefs?.[k.slice(6)];
  if (k.startsWith('mine.')) return doc?.mine?.[k.slice(5)];
  return doc?.[k] ?? null;
};
// 바꾼 문서를 돌려준다(out은 이미 얕게 베낀 문서다)
function setChoice(out, k, v) {
  if (k.startsWith('prefs.')) {
    out.prefs = { ...out.prefs };
    if (v === undefined) delete out.prefs[k.slice(6)]; else out.prefs[k.slice(6)] = v;
  } else if (k.startsWith('mine.')) {
    out.mine = { ...out.mine };
    if (v === undefined) delete out.mine[k.slice(5)]; else out.mine[k.slice(5)] = [...v];
  } else out[k] = v ?? null;
  return out;
}
// 열쇠 차례와 상관없이 같은 값인지(설정과 고른 말은 쓰인 차례가 기기마다 다를 수 있다)
const canon = (v) => (Array.isArray(v) ? v.map(canon) : isObject(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon(v[k])])) : v);
const same = (a, b) => JSON.stringify(canon(a ?? null)) === JSON.stringify(canon(b ?? null));
const union = (...lists) => [...new Set(lists.flat())];

// 늘기만 하는 칸(Day의 걸음과 마침, 공부한 날, 골목 기록, 보인 안내, 한 말, 건너뛴 Day, 첫 간판 시간)을 합친다. 고르는 칸은 mine의 것을 둔다
function grow(stored, mine) {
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
  };
}

// 같은 칸을 두 탭이 쓸 때 늦게 쓴 탭이 앞선 진도를 덮지 않게, 칸에 있던 진도(stored)와 이 탭의 진도(mine)를 합친다.
// 늘기만 하는 칸은 합친다. 고르는 칸은 이 탭이 마지막으로 저장하거나 읽은 문서(base) 뒤로 바꾼 칸만 이 탭의 값을 쓰고, 나머지는 칸의 값을 둔다
// (D5 「합치기」, 6-GA5 · 7-GA2). base가 없으면(옛 부름) 설정 · 이름 · 알림은 이 탭의 것이고, 고른 말은 이 탭이 고른 걸음만 이 탭의 것이다.
// 한 탭만 쓰면 결과는 mine과 같다. 책 이름 · 변경 번호 · 두기 · 옮기는 중은 칸의 것이 앞선다(같은 책인지는 부른 쪽이 본다)
export function merge(stored, mine, base) {
  const out = grow(stored, mine);
  for (const k of union(choicesOf(stored), choicesOf(mine))) {
    const m = getChoice(mine, k);
    const changed = base === undefined ? (k.startsWith('mine.') ? m !== undefined : true) : !same(m, getChoice(base, k));
    setChoice(out, k, changed ? m : getChoice(stored, k));
  }
  out.book = stored.book ?? mine.book ?? null;
  out.rev = Math.max(stored.rev ?? 0, mine.rev ?? 0);
  out.kept = stored.kept === true || mine.kept === true;
  out.moving = stored.moving ?? null;
  if (stored.sync || mine.sync) out.sync = stored.sync ?? mine.sync;
  return out;
}

/* ── 책(D5) ── */
// 빈 책: Day의 걸음과 마친 시각, 공부한 날, 골목 기록, 한 말, 건너뛴 Day, 첫 간판 시간, 고른 말, 이름 카드, 알림이 모두 없다(화면 언어와 설정만
// 있는 책도 빈 책이다, 3-B1)
export const isEmpty = (s) => !Object.values(s.days).some((d) => d.step > 0 || Number.isFinite(d.doneAt)) && !s.dates.length && !s.alley.length
  && !s.said.length && !s.from && !s.first && !Object.keys(s.mine).length && !s.name && !s.remind;
// 정하지 않은 책: 이름이 있고, 두기로 정하지 않았고, 비어 있지 않다. 묻는 것은 이 책뿐이다
export const undecided = (s) => Boolean(s.book) && s.kept !== true && !s.moving && !isEmpty(s);
// 옮긴 뒤나 비운 뒤의 빈 새 책 — 새 이름과 화면 언어만 남긴다
export function newBook(doc, name) {
  const next = { ...fresh(), book: name };
  if (doc?.prefs?.language) next.prefs = { ...next.prefs, language: doc.prefs.language };
  return next;
}
// 요약의 요지(옮기기 3, 두기): 책 이름, 변경 번호, 두기, 빈 책인지, 그 책의 사건 수와 마지막 번호. 하나라도 다르면 다시 묻는다
export const gist = (doc, current) => ({ book: doc.book, rev: doc.rev, kept: doc.kept === true, empty: isEmpty(doc), count: current?.count ?? 0, last: current?.last ?? null });
export const sameGist = (a, b) => same(a, b);

// 옮기는 책(D5 옮기기 5)과 낡은 탭의 한 걸음(D5 「낡은 탭」)을 계정 칸에 합친다(D6 「옮기는 책」). 늘기만 하는 칸은 합치고, 설정과 알림 시각은 그
// 계정이 바꾼 적이 없는 칸만 채운다 — 바꾼 적은 칸의 바뀐 서버 version이 0보다 큰지와 기기의 「내가 바꿈」 표시로 가린다. 채운 칸은 「내가 바꿈」으로
// 적어 서버에 올라가게 한다. 고른 말은 서버에 올리지 않아 version으로 가리지 못하므로 계정 칸에 그 걸음의 고른 말이 없을 때만 책의 것을 채운다.
// 이름 카드는 name이 참일 때(옮기기를 누른 탭이 곧바로 이어서 넘길 때)만, 계정 칸에 이름이 없으면 채운다(7-GA6). 몇 번 해도 결과가 같다
export function moveInto(account, book, { name = false } = {}) {
  const sync = account.sync ?? syncOf(null);
  const out = grow(account, { ...book, prefs: account.prefs, remind: account.remind, name: account.name, mine: account.mine });
  const dirty = new Set(sync.dirty);
  for (const k of SERVER_FIXED) {
    if ((sync.vers[k] ?? 0) > 0 || dirty.has(k)) continue;
    const v = getChoice(book, k);
    if (v === undefined || same(v, getChoice(account, k))) continue;
    setChoice(out, k, v);
    dirty.add(k);
  }
  out.mine = { ...account.mine };
  for (const [k, v] of Object.entries(book.mine ?? {})) if (!Object.hasOwn(out.mine, k)) out.mine[k] = [...v];
  out.first = account.first ?? book.first ?? null;
  out.name = name && !account.name && book.name ? book.name : account.name ?? null;
  out.book = null; out.rev = account.rev ?? 0; out.kept = false; out.moving = null;
  out.sync = { ...sync, dirty: [...dirty] };
  return out;
}

/* ── 비운 차례마다의 칸(기록 약속 개정안 5-6) ──
   사건(엔진, IndexedDB)과 진도(localStorage)는 저장소가 달라 한 번에 지울 수 없고, localStorage는 탭 사이에 늦게 맞춰질 수 있다. 그래서 진도 칸
   하나를 탭끼리 견주어 덮어쓰지 않고, 이 앱을 비운 차례마다 다른 칸에 진도를 둔다. 차례 0은 STORAGE_KEY, 차례 n(1부터)은 `${STORAGE_KEY}@n`이다.
   탭은 자기가 읽은 칸의 차례를 들고 늘 그 칸에 저장하므로, 비우기 전 진도를 든 탭이 늦게 저장해도 지난 칸에 쓸 뿐 비운 뒤의 칸을 덮지 못한다.
   - 바닥(FLOOR_KEY): 이 앱을 비울 때 엔진보다 먼저 올리고 내리지 않는다. 보는 차례는 바닥과 엔진이 알려 준 이 앱의 차례 가운데 큰 값이다.
   - 바닥, 진도, 갚을 마침 칸은 탭 사이 자물쇠(Web Locks, LOCK_NAME)를 쥐고 쓴다. 자물쇠 안에서 바닥을 다시 읽어, 낡은 값으로 바닥을 내리거나
     비운 뒤에 지난 진도를 쓰지 않는다. Web Locks가 없는 브라우저는 비우지 않으므로 바닥이 오르지 않고, 저장은 자물쇠 없이 한다.
   - 갚을 마침(OWED_PREFIX + 판 번호): 판을 닫기 전에 진도와 함께 적어 두는 그 판의 마침 약속(개정안 5-1). { turn, variant, point }를 담는다.
   - 바닥보다 작은 차례의 칸(진도와 갚을 마침)은 다시 읽히지 않으므로 대조할 때마다 지운다.
   계정 이름공간(D6): 계정 진도는 `synk.miri-week.a.<계정 번호>.*`에 둔다. 진도 칸은 `…slot@<세대>`, 갚을 마침은 `…owed.<판 번호>`, 로그인 표시는
   `…on`, 이 기기가 아는 그 계정의 이 앱 세대(계정 쪽의 바닥)는 `…gen`이다. 손님 바닥이 계정 저장을 막지 않고 두 쪽의 갚을 마침이 섞이지 않는다. */
export const FLOOR_KEY = 'synk.miri-week.turn';
export const LOCK_NAME = 'synk.miri-week.clear';
export const OWED_PREFIX = 'synk.miri-week.owed.';
export const ACCOUNT_PREFIX = 'synk.miri-week.a.';
const isTurn = (n) => Number.isSafeInteger(n) && n >= 0;
const isPoint = (p) => isObject(p) && isTurn(p.gen) && isTurn(p.turn);
const SET_ID = /^[a-zA-Z0-9_.:-]{1,120}$/;
export const accountKey = (id, rest) => {
  if (!isAccountId(id)) throw new RangeError('계정 번호의 꼴이 아니다');
  return `${ACCOUNT_PREFIX}${id}.${rest}`;
};
export const onKey = (id) => accountKey(id, 'on');
export const genKey = (id) => accountKey(id, 'gen');
export const slotKey = (turn, ns = null) => {
  if (!isTurn(turn)) throw new RangeError(`진도 칸의 차례가 아니다: ${String(turn)}`);
  if (ns != null) return accountKey(ns, `slot@${turn}`);
  return turn > 0 ? `${STORAGE_KEY}@${turn}` : STORAGE_KEY;
};
const owedPrefix = (ns) => (ns == null ? OWED_PREFIX : accountKey(ns, 'owed.'));
const floorKey = (ns) => (ns == null ? FLOOR_KEY : genKey(ns));
// 진도 칸의 열쇠 → 차례. 그 이름공간의 진도 칸이 아니면 null
const slotTurn = (key, ns = null) => {
  if (ns == null) {
    if (key === STORAGE_KEY) return 0;
    const m = /^synk\.miri-week\.v1@([1-9]\d{0,14})$/.exec(key);
    return m && isTurn(Number(m[1])) ? Number(m[1]) : null;
  }
  const head = accountKey(ns, 'slot@');
  if (!key.startsWith(head)) return null;
  const n = key.slice(head.length);
  return /^(0|[1-9]\d{0,14})$/.test(n) && isTurn(Number(n)) ? Number(n) : null;
};
// 저장소의 열쇠 모두(localStorage는 length와 key, 메모리 대신 칸은 keys)
function keysOf(storage) {
  if (typeof storage.keys === 'function') return [...storage.keys()];
  const out = [];
  for (let i = 0; i < (storage.length ?? 0); i += 1) { const k = storage.key(i); if (k != null) out.push(k); }
  return out;
}
// 바닥: 없거나 꼴이 틀리면 0. 계정 이름공간은 이 기기가 아는 그 계정의 이 앱 세대다
export function readFloor(storage, ns = null) {
  const raw = storage.getItem(floorKey(ns));
  return raw != null && /^\d{1,15}$/.test(raw) && isTurn(Number(raw)) ? Number(raw) : 0;
}
const writeFloor = (storage, turn, ns = null) => storage.setItem(floorKey(ns), String(turn));
// 그 계정의 세대를 큰 값으로만 적는다(받기, 따라잡기, 기기 비우기 — 6-GA4) → 적은 뒤의 세대
export function raiseGen(storage, id, gen) {
  const was = readFloor(storage, id);
  if (gen > was) writeFloor(storage, gen, id);
  return Math.max(was, gen);
}
// 로그인 표시(D3 · 5-A7) — 그 계정 칸에 써도 되는지. 진도 자물쇠 안에서 적고, 지우고, 다시 본다
export const signedIn = (storage, id) => { try { const v = JSON.parse(storage.getItem(onKey(id)) ?? 'null'); return isObject(v) && isTurn(v.at); } catch { return false; } };
export const markSignedIn = (storage, id, now) => storage.setItem(onKey(id), JSON.stringify({ at: now }));
export const dropSignedIn = (storage, id) => storage.removeItem(onKey(id));
// 갚을 마침 칸을 읽는다. 꼴이 틀린 칸은 null
function owedOf(storage, key, ns = null) {
  let v;
  try { v = JSON.parse(storage.getItem(key) ?? 'null'); } catch { return null; }
  const setId = key.slice(owedPrefix(ns).length);
  return isObject(v) && SET_ID.test(setId) && isTurn(v.turn) && typeof v.variant === 'string' && SET_ID.test(v.variant) && isPoint(v.point)
    ? { setId, turn: v.turn, variant: v.variant, point: { gen: v.point.gen, turn: v.point.turn } } : null;
}
// 그 차례의 갚을 마침 모두 → [{ setId, variant, point }]
export const owedAt = (storage, turn, ns = null) => keysOf(storage).filter((k) => k.startsWith(owedPrefix(ns))).map((k) => owedOf(storage, k, ns))
  .filter((o) => o && o.turn === turn).map(({ setId, variant, point }) => ({ setId, variant, point }));
export const dropOwed = (storage, setId, ns = null) => storage.removeItem(owedPrefix(ns) + setId);
// 바닥보다 작은 차례의 진도 칸과 갚을 마침 칸(꼴이 틀린 갚을 마침 칸도)을 지운다 → 지운 수. 지우다 실패해도 다음 대조가 다시 지운다
export function sweep(storage, floor, ns = null) {
  let n = 0;
  const prefix = owedPrefix(ns);
  for (const k of keysOf(storage)) {
    const old = k.startsWith(prefix) ? (owedOf(storage, k, ns)?.turn ?? -1) < floor : (slotTurn(k, ns) ?? floor) < floor;
    if (!old) continue;
    try { storage.removeItem(k); n += 1; } catch { /* 다음 대조가 다시 지운다 */ }
  }
  return n;
}
// 그 계정 칸들의 이름 카드를 지운다(로그아웃 1, 세션이 끊길 때 — D3)
export function dropNames(storage, id) {
  for (const k of keysOf(storage)) {
    const turn = slotTurn(k, id);
    if (turn == null) continue;
    const doc = load(storage, turn, id);
    if (doc.name) save(storage, { ...doc, name: null }, turn, id);
  }
}
// 자물쇠를 쥐고 fn을 부른다. Web Locks가 없으면 그냥 부른다(그 브라우저는 비우지 않아 바닥이 오르지 않는다)
export const locked = (locks, fn) => (locks ? locks.request(LOCK_NAME, fn) : Promise.resolve().then(fn));

/* ── 자물쇠를 잡을 때마다(D5 「자물쇠를 잡을 때마다」, 6-GA3 · 6-GA4 · 7-GA1) ──
   지금 손님 책에 「옮기는 중」 칸이 있으면 엔진 꼬리(books)를 읽어, 그 책에 이 앱 옮김 표지가 있으면(또는 사건을 넣었다는 표시가 있으면) 진도
   넘기기(옮기기 5)를 마치고, 표지가 없으면 결정을 적기 전에 끊긴 것이라 그 칸을 지워 정하지 않은 책으로 되돌린다. 「옮기는 중」 칸은 표지를 쓰기
   전에 적고 넘기기를 마칠 때 새 책과 함께 지우므로, 그 칸이 없는 책에는 옮기다 만 일이 없다 — 칸이 없으면 꼬리를 읽지 않는다.
   settle: { books(): 엔진 책 읽기(readBooks의 { current, marked }, 못 읽으면 null), uuid(): 새 책 이름, name(옮기기를 누른 탭이 이어서 넘기는지) }
   → { ok: true, doc(지금 손님 책), moved?: { account, gen, book } (넘기기를 마쳤다), reverted?: true } | { ok: false, why: 'moving', doc }(엔진이 없거나
   꼬리를 못 읽어 옮기다 만 책을 가리지 못했다 — 그 책에는 쓰지 않는다) */
export async function settleIn(storage, turn, settle) {
  const doc = load(storage, turn);
  if (!doc.moving) return { ok: true, doc };
  let read = null;
  if (settle?.books) { try { read = await settle.books(); } catch { read = null; } }
  if (!read) return { ok: false, why: 'moving', doc };
  const mark = (read.marked ?? []).find((m) => m.app === APP && m.book === doc.book);
  const target = mark ? { account: mark.account, gen: mark.gen } : doc.moving.imported ? { account: doc.moving.account, gen: doc.moving.gen } : null;
  if (!target || !isAccountId(target.account) || !isWhole(target.gen)) {
    const back = { ...doc, moving: null };
    save(storage, back, turn);
    return { ok: true, doc: back, reverted: true };
  }
  // 옮기다 만 책을 다른 탭이 마저 넘길 때는 이름 카드를 버린다(7-GA6)
  const next = transfer(storage, turn, doc, target, { name: false, uuid: settle.uuid });
  return { ok: true, doc: next, moved: { ...target, book: doc.book } };
}

// 진도 넘기기(D5 옮기기 5) — 그 책을 그 계정의 기기 칸(표지의 세대 칸)에 moveInto로 합치고, 손님 칸에 빈 새 책(새 이름, 화면 언어만)을 쓴다.
// 이 기기가 아는 그 계정의 세대가 표지의 세대보다 크면 그 계정이 결정 뒤에 이 앱 기록을 비운 것이라 합치지 않는다(6-GA4). 로그인 표시는 보지 않는다
// (그 책은 이미 그 계정으로 정해졌다, D3). name: 이름 카드도 넘기는지 — 옮기기를 누른 탭이 곧바로 이어서 넘길 때만 참이다. → 새 손님 책
export function transfer(storage, turn, doc, target, { name = false, uuid }) {
  if (!(readFloor(storage, target.account) > target.gen)) {
    const acct = load(storage, target.gen, target.account);
    const merged = moveInto(acct, doc, { name });
    save(storage, { ...merged, sync: { ...merged.sync, saved: merged.sync.saved + 1 } }, target.gen, target.account);
  }
  const next = newBook(doc, uuid());
  save(storage, next, turn);
  return next;
}

// 낡은 탭의 한 걸음(D5 「낡은 탭」, 6-GA10) — 칸의 책 이름이 탭의 것과 다를 때. 탭의 책 이름에 옮김 표지가 있고 그 계정의 로그인 표시가 있으면
// 그 걸음을 그 계정의 기기 칸(표지의 세대 칸)에 합친다. 이 기기가 아는 그 계정 세대가 표지의 세대보다 크거나, 표지가 없거나(손님 비우기로 바뀐
// 책), 로그인 표시가 없으면 버린다. 이름 바꾸기는 합치지 않는다(7-GA6). → 'account'(그 계정 칸에 합쳤다) | 'dropped'
export async function staleStep(storage, mine, books) {
  let read = null;
  if (books) { try { read = await books(); } catch { read = null; } }
  const mark = (read?.marked ?? []).find((m) => m.app === APP && m.book === mine.book);
  if (!mark || !isAccountId(mark.account) || !isWhole(mark.gen)) return 'dropped';
  if (!signedIn(storage, mark.account) || readFloor(storage, mark.account) > mark.gen) return 'dropped';
  const acct = load(storage, mark.gen, mark.account);
  const merged = moveInto(acct, mine, { name: false });
  save(storage, { ...merged, sync: { ...merged.sync, saved: merged.sync.saved + 1 } }, mark.gen, mark.account);
  return 'account';
}

// 열 때 책 이름 정하기(D5 「책」, 6-GA1) — 자물쇠 안에서 옮기다 만 책을 먼저 가린 뒤, 칸에 문서가 없거나 이름 없는 문서면 새 이름을 적는다.
// Web Locks가 없으면 이름을 정하지 않는다(묻지도 옮기지도 않는다). 바닥이 turn보다 크면(그 탭은 곧 다시 선다) 쓰지 않는다.
// → { doc, why? } — why: 'moving'(옮기다 만 책을 가리지 못했다 — 그 책에 쓰지 않는다), 'unsupported', 'behind'
export function openBook({ storage, locks }, turn, settle) {
  if (!locks) return Promise.resolve({ doc: load(storage, turn), why: 'unsupported' });
  return locks.request(LOCK_NAME, async () => {
    if (readFloor(storage) > turn) return { doc: load(storage, turn), why: 'behind' };
    const s = await settleIn(storage, turn, settle);
    if (!s.ok) return { doc: s.doc, why: s.why };
    if (s.doc.book) return { doc: s.doc, ...(s.moved ? { moved: s.moved } : {}) };
    const named = { ...s.doc, book: settle.uuid() };
    save(storage, named, turn);
    return { doc: named };
  });
}

// 진도 저장(개정안 5-6 「진도 저장」). owed를 주면 그 판의 갚을 마침을 먼저 적고 진도를 잇따라 쓴다(개정안 5-1, 5-4).
// 자물쇠 안에서 바닥을 다시 읽어 turn보다 크면 쓰지 않는다(그 탭은 비운 뒤라 곧 다시 선다) → 썼으면 true, 쓰지 않았으면 false.
// 진도는 그 칸에 있던 것과 합쳐 쓴다(merge) — 같은 차례를 읽은 다른 탭이 먼저 쓴 진도를 이 탭의 낡은 진도로 덮지 않는다.
// opts(계정 잇기 설계 D5 · D6):
//   ns     계정 번호면 그 계정 칸에 쓴다. 자물쇠 안에서 로그인 표시를 다시 보고, 없으면 쓰지 않는다(D3 · 5-A7). 바닥은 그 계정의 세대다
//   base   이 탭이 마지막으로 저장하거나 읽은 문서 — 고르는 칸은 그 뒤로 바꾼 칸만 이 탭의 값을 쓴다(merge)
//   book   이 탭의 책 이름(손님). 칸의 책 이름과 다르면 낡은 탭이라 쓰지 않고, 그 걸음은 staleStep으로 그 계정 칸에 합치거나 버린다
//   settle 자물쇠를 잡을 때마다의 옮기다 만 책 가리기(settleIn). 손님 칸이면 가리지 못했을 때 쓰지 않는다
//   done(result) 자물쇠 안에서 쓴 뒤에 부른다 — { doc(칸에 쓴 문서), settled(settleIn의 결과) } 또는 쓰지 않은 까닭 { why, settled, stale? }
// 쓰기가 실패하면 약속이 거절된다(부른 쪽이 알린다)
export function persist({ storage, locks }, turn, state, owed = null, opts = {}) {
  const ns = opts.ns ?? null;
  return locked(locks, async () => {
    const tell = (r) => { try { opts.done?.(r); } catch { /* 알림이 던져도 저장 결과는 그대로다 */ } };
    if (readFloor(storage, ns) > turn) { tell({ why: 'floor' }); return false; }
    let settled = null;
    if (opts.settle) {
      settled = await settleIn(storage, readFloor(storage), opts.settle);
      if (!settled.ok && ns == null) { tell({ why: 'moving', settled }); return false; }
    }
    if (ns != null && !signedIn(storage, ns)) { tell({ why: 'signed-out', settled }); return false; }
    const stored = load(storage, turn, ns);
    if (ns == null && opts.book !== undefined && stored.book && stored.book !== opts.book) {
      const stale = await staleStep(storage, state, opts.settle?.books ?? null);
      tell({ why: 'stale', stale, settled, doc: stored });
      return false;
    }
    if (owed) storage.setItem(owedPrefix(ns) + owed.setId, JSON.stringify({ turn, variant: owed.variant, point: owed.point }));
    const merged = merge(stored, state, opts.base);
    merged.rev = (stored.rev ?? 0) + 1;
    if (ns != null) {
      const sync = stored.sync ?? syncOf(null);
      // 이 탭이 바꾼 고르는 칸은 「내가 바꿈」으로 적는다(서버에 올릴 때 그 칸의 바뀐 version을 올린다, D6)
      const dirty = new Set(sync.dirty);
      for (const k of SERVER_FIXED) if (!same(getChoice(merged, k), getChoice(stored, k))) dirty.add(k);
      merged.sync = { ...sync, saved: sync.saved + 1, dirty: [...dirty] };
    }
    save(storage, merged, turn, ns);
    tell({ doc: merged, settled });
    return true;
  });
}

// 이 기기에만 두기(D5) — 자물쇠 안에서 옮기다 만 책을 먼저 마치고, 요지(세대 빼고)가 요약 때(want)와 같을 때만 책에 kept를 적는다. 엔진에는 쓰지 않는다.
// settle: settleIn의 것(books도 요지의 사건 수와 마지막 번호를 읽는 데 쓴다)
// → { ok: true, doc } | { ok: false, why: 'changed', doc, gist(새 요지 — 이것으로 다시 묻는다) } | { ok: false, why: 'moving' | 'unsupported' | 'empty' }
export function keepBook({ storage, locks }, turn, want, settle) {
  if (!locks) return Promise.resolve({ ok: false, why: 'unsupported' });
  return locks.request(LOCK_NAME, async () => {
    const s = await settleIn(storage, turn, settle);
    if (!s.ok) return { ok: false, why: 'moving' };
    let read;
    // 책의 사건을 못 읽으면 요약과 견주지 못한 것이다. 빈 책으로 보아 통과시키지 않고 다시 묻는다(GPT 화면 GA11)
    try { read = await settle.books(); } catch { return { ok: false, why: 'changed', doc: s.doc, gist: null }; }
    const now = gist(s.doc, read?.current);
    if (!sameGist(now, want)) return { ok: false, why: 'changed', doc: s.doc, gist: now };
    if (isEmpty(s.doc)) return { ok: false, why: 'empty' };
    const kept = { ...s.doc, kept: true, rev: s.doc.rev + 1 };
    save(storage, kept, turn);
    return { ok: true, doc: kept };
  });
}

// 로그아웃 4(D3, 3-GB9) — 자물쇠 안에서 부른다. 그 계정의 지금 세대 칸의 저장 번호가 서버가 받은 번호(acked)와 같을 때만 그 칸을 지운다. 다르면(받지
// 못했거나, 그 뒤에 다른 탭의 걸음이나 옮기다 만 책이 넘어왔다) 남겨 같은 계정이 다시 로그인할 때 서버 문서와 합쳐 올린다. at을 주면 그 계정의 세대가
// 그대로일 때만 지운다(받은 사본의 세대와 다른 칸을 같은 저장 번호로 지우지 않는다, GPT 화면 GA5). → 지웠는지
export function dropIfAcked(storage, id, acked, at = null) {
  const gen = readFloor(storage, id);
  if (at != null && gen !== at) return false;
  if (!isWhole(acked) || storage.getItem(slotKey(gen, id)) == null) return false;
  if (load(storage, gen, id).sync.saved !== acked) return false;
  storage.removeItem(slotKey(gen, id));
  return true;
}

// 그 계정의 이 앱 세대를 따라잡는다(D7 「기기의 비우기」의 진도 몫, 「다른 기기」, 2-A2) — 자물쇠 안에서 부른다. 그 계정 칸 가운데 새 세대보다 작은 칸
// (이름 카드 포함)과 갚을 마침을 지우고 세대를 큰 값으로만 적는다. 계정 저장소와 손님 저장소의 사본은 부른 쪽이 엔진으로 지운다 → 적은 뒤의 세대
export function catchUp(storage, id, gen) {
  const now = raiseGen(storage, id, gen);
  sweep(storage, now, id);
  return now;
}

// 「연습 기록 비우기」(개정안 5-6 「비우기」). 진도와 설정을 비우고(화면 언어는 부른 쪽이 새 칸에 남긴다) 엔진에서 이 앱의 연습 기록만 지운다.
//   env: { storage, durable(진도가 기기에 남는 저장소인지), locks(navigator.locks나 null), idb(IndexedDB가 있는지) }
//   coach: 준비가 끝난 코치(IndexedDB가 있는데 코치가 서지 못했으면 null)
//   from: 손님이 비우기를 확인한 때 이 탭이 보던 차례. 자물쇠 안의 바닥이 이보다 크면 그사이 다른 탭이 이미 비운 것이라 다시 비우지 않는다
//     (그 탭이 비운 뒤 새로 쌓은 진도를 지우지 않는다)
//   settle: 자물쇠 안에서 먼저 마칠 옮기다 만 책(settleIn, D5 「그 밖의 규칙」) — 가리지 못하면 비우지 않는다('moving')
//   → { ok: true, turn(새 차례), engine: 'cleared'(엔진도 비웠다) | 'pending'(진도는 비웠고 연습 기록은 엔진 따라잡기가 마저 지운다) | 'none'(엔진 기록이 없는 기기) }
//   | { ok: false, why } — 아무것도 지우지 않았다. why: 'no-storage'(진도를 기기에 남기지 못하는 브라우저 — 창을 닫으면 진도가 사라진다),
//     'unsupported'(Web Locks가 없는 브라우저), 'no-engine'(엔진이 서지 않았다),
//     'no-point'(비운 자리를 못 읽었다), 'floor'(바닥 쓰기 실패), 'lock'(자물쇠를 얻지 못했다), 'moved'(다른 탭이 먼저 비웠다 — turn에 그 차례),
//     'moving'(옮기다 만 책을 가리지 못했다)
// 비우기는 바닥을 쓰는 데서 정해진다. 그 뒤 엔진 쪽이 실패해도 바닥을 되돌리지 않는다 — 되돌리기 전에 다른 탭이 오른 바닥을 보고 지난 칸을 지웠을
// 수 있어, 비우지 못했다고 알린 뒤에 진도가 사라지는 길이 생기기 때문이다.
export async function clearApp({ storage, durable, locks, idb }, coach, from = null, settle = null) {
  if (!durable) return { ok: false, why: 'no-storage' };
  if (!locks) return { ok: false, why: 'unsupported' };
  const moved = (floor) => from != null && floor > from;
  const settleFirst = async (floor) => (settle ? settleIn(storage, floor, settle) : { ok: true });
  if (!idb) {
    let done;
    try {
      done = await locks.request(LOCK_NAME, async () => {
        const floor = readFloor(storage);
        if (moved(floor)) return { moved: floor };
        if (!(await settleFirst(floor)).ok) return { moving: true };
        const next = floor + 1; writeFloor(storage, next); sweep(storage, next); return { next };
      });
    } catch { return { ok: false, why: 'floor' }; }
    if (done.moving) return { ok: false, why: 'moving' };
    return done.next ? { ok: true, turn: done.next, engine: 'none' } : { ok: false, why: 'moved', turn: done.moved };
  }
  if (!coach || coach.capabilities?.()?.appReset !== true) return { ok: false, why: 'no-engine' };
  let planned;
  try {
    planned = await locks.request(LOCK_NAME, async () => {
      const floor = readFloor(storage);
      if (moved(floor)) return { why: 'moved', turn: floor };
      if (!(await settleFirst(floor)).ok) return { why: 'moving' };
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

// 대조(개정안 5-6 「대조」). coach: 준비가 끝난 코치나 null. ns: 이름공간(계정 번호면 그 계정의 세대가 바닥이다 — D6 · D7)
//   → { view(보는 차례), engine(마지막으로 확인한 엔진의 이 앱 차례, 확인 못 했으면 null), point(그 비운 자리 { gen, turn }, 없으면 null),
//       behind(바닥이 엔진 차례보다 앞서 엔진 쪽 비우기를 마저 하는 중인지 — 설정의 비우기 자리가 「마저 지우는 중」을 보인다) }
//   기록하는 조건은 engine이 탭의 차례와 같을 때다. view가 탭의 차례와 다르면 다시 세운다.
// 바닥이 엔진 차례보다 크면 엔진 따라잡기 — reset({ scope: 'app', to: 바닥 })으로 엔진을 바닥까지 올린다(비우던 탭이 바닥을 쓴 뒤 닫혔거나 엔진 쪽이
// 실패한 비우기를 마저 한다). 엔진은 이미 그만큼 비운 to에는 아무것도 지우지 않으므로 겹쳐도 두 번 지우지 않는다.
export async function reconcile({ storage, locks }, coach, ns = null) {
  let point = null;
  if (coach) { try { point = await coach.clearPoint(); } catch { point = null; } }
  if (!isPoint(point)) point = null;
  // 바닥은 엔진의 자리를 읽은 뒤에 읽는다 — 그 읽기를 기다리는 사이 다른 탭이 비우며 올린 바닥을 놓치고 지난 차례를 기록할 차례로 돌려주지 않는다
  const floor = readFloor(storage, ns);
  if (point && point.turn >= floor) {
    // 엔진이 확인한 차례가 보는 차례다. 바닥이 그보다 작으면(진도 칸만 지워진 기기 등) 자물쇠 안에서 다시 읽어 작을 때만 올린다
    let now = floor;
    if (point.turn > floor && locks) {
      try {
        now = await locks.request(LOCK_NAME, () => { const f = readFloor(storage, ns); if (f >= point.turn) return f; writeFloor(storage, point.turn, ns); return point.turn; });
      } catch { now = floor; /* 다음 대조가 다시 올린다 */ }
    }
    // 그사이 다른 탭이 비워 바닥이 엔진 차례보다 커졌으면 그 바닥이 보는 차례이고, 엔진은 다음 대조가 따라잡게 한다(그동안 기록하지 않는다)
    if (now > point.turn) { sweep(storage, now, ns); return { view: now, engine: null, point: null, behind: true }; }
    sweep(storage, point.turn, ns);
    return { view: point.turn, engine: point.turn, point, behind: false };
  }
  if (point && locks) {
    let done = null;
    try { done = await coach.reset({ scope: 'app', to: floor }); } catch { done = null; }
    sweep(storage, floor, ns);
    const now = done?.ok === true && isPoint(done.point) ? done.point : null;
    // 따라잡았으면 엔진 차례가 바닥이다. 그사이 다른 탭이 더 비웠으면(엔진 차례가 바닥보다 크다) 다음 대조가 바닥을 올린다
    if (now && now.turn === floor) return { view: floor, engine: floor, point: now, behind: false };
    return { view: Math.max(floor, now?.turn ?? floor), engine: null, point: null, behind: !now || now.turn < floor };
  }
  // 코치가 없거나 비운 자리를 못 읽었다(또는 비우지 않는 브라우저의 낡은 엔진 차례) — 바닥이 보는 차례다. 바닥은 내려가지 않으므로 기다리지 않는다
  sweep(storage, floor, ns);
  return { view: floor, engine: null, point: null, behind: false };
}

/* ── 서버 문서(D6) ──
   서버는 (계정, 앱)마다 문서 하나를 두고 version이 같을 때만 받는다. 칸마다 바뀐 version은 기기가 문서 안(vers)에 적는다. 문서에는 Day의 걸음과
   마친 시각, 공부한 날, 골목 기록, 건너뛴 Day, 첫 간판 시간, 설정 셋과 알림 시각만 싣는다. 이름 카드, 쓴 글, 고른 말, 한 말, 보인 안내는 기기에만
   둔다 — 문서에 글이 들어갈 자리가 없어 서버에 이름이나 쓴 글이 남지 않는다(GB10 · D8, 서버 설계 검토 C안). */
// 문서를 묶는다(3-GB15). 서버 상한(64KB, UTF-8 바이트)의 절반 안에 들게 칸마다 개수를 둔다 — 공부한 날은 마지막 366일, 골목 기록은 끝의 40개.
// 마친 Day는 마친 시각만, 걷던 Day는 걸음만 싣는다(읽을 때 parse가 빈 칸을 채운다). 서버도 같은 꼴(SYNK-talk lib/atlas-trail-service.js MONGLE_DOC)만 받는다
export const BOUND = Object.freeze({ days: 400, dates: 366, alley: 40 });
export function bound(doc) {
  const days = Object.entries(doc.days).filter(([k, d]) => /^\d{1,4}$/.test(k) && (Number.isFinite(d.doneAt) || (Number.isSafeInteger(d.step) && d.step > 0)))
    .sort(([a], [b]) => Number(a) - Number(b)).slice(0, BOUND.days)
    .map(([k, d]) => [k, Number.isFinite(d.doneAt) ? { doneAt: d.doneAt } : { step: d.step }]);
  return {
    ...doc,
    days: Object.fromEntries(days),
    dates: doc.dates.slice(-BOUND.dates),
    alley: doc.alley.slice(-BOUND.alley).map(({ at, lit, day }) => ({ at, lit, ...(Number.isInteger(day) ? { day } : {}) })),
  };
}
// 올릴 문서 — 계정 칸 → 서버 문서. 받은 뒤 내가 바꾼 칸은 이번에 받을 version(got + 1)으로 적는다
export function toServer(doc) {
  const b = bound(doc);
  const sync = doc.sync ?? syncOf(null);
  const vers = {};
  const dirty = new Set(sync.dirty);
  for (const k of SERVER_FIXED) {
    const v = dirty.has(k) ? sync.got + 1 : sync.vers[k] ?? 0;
    if (v > 0) vers[k] = v;
  }
  return {
    v: 1, prefs: b.prefs, days: b.days, dates: b.dates, alley: b.alley, from: b.from, first: Number.isSafeInteger(b.first) ? b.first : null,
    remind: b.remind, vers,
  };
}
// 서버 문서 → 문서(계정 칸 꼴, 이름 없음)와 칸마다 바뀐 version. 서버 문서에 한 말, 보인 안내, 고른 말이 있어도(옛 꼴이나 손으로 넣은 문서) 버린다
export function fromServer(raw) {
  const doc = parse(raw);
  const vers = Object.fromEntries(Object.entries(isObject(raw?.vers) ? raw.vers : {}).filter(([k, v]) => SERVER_FIXED.includes(k) && isWhole(v)));
  return { doc: { ...doc, said: [], shown: [], mine: {}, name: null, book: null, rev: 0, kept: false, moving: null }, vers };
}
// 측정 동의처럼 양쪽이 다 바꿨을 때 끈 쪽이 이기는 칸(넷째 차례 ④에서 생긴다). 지금은 없다
const OFF_WINS = Object.freeze({});
// 계정 칸과 서버 문서를 합친다(D6) — 늘기만 하는 칸은 합치고, 서버의 고르는 칸(설정 셋과 알림 시각)은 내가 바꾸지 않은 칸은 서버 값을, 내가 바꾼
// 칸은 서버가 내가 받은 뒤로 바꾸지 않았으면 내 값을, 양쪽이 다 바꿨으면 서버가 먼저 받은 값을 쓴다(OFF_WINS 칸은 끈 쪽). 이름 카드, 고른 말,
// 한 말, 보인 안내는 서버에 없으니 기기의 것을 그대로 둔다.
// server: { version, doc } — doc가 null이면 서버에 문서가 없다. → 합친 계정 칸(sync.got은 server.version, 아직 올릴 칸은 dirty에 남는다)
export function mergeServer(local, server) {
  const sync = local.sync ?? syncOf(null);
  // 같은 세대에서 이미 받은 판보다 낡은 서버 문서는 합치지 않는다. 그 문서를 받는 사이 다른 탭이 더 새 판을 받아 적었으면 설정을 옛 값으로 되돌리거나
  // got을 내리게 된다. 세대가 바뀐 칸은 got이 0부터 다시 선다(GPT 화면 GA6)
  if ((server?.version ?? 0) < sync.got) return local;
  if (!server?.doc) return { ...local, sync: { ...sync, got: server?.version ?? 0, vers: {} } };
  const { doc: theirs, vers } = fromServer(server.doc);
  const out = grow(theirs, { ...local });
  const dirty = new Set(sync.dirty);
  const still = [];
  for (const k of SERVER_FIXED) {
    const mine = getChoice(local, k), their = getChoice(theirs, k);
    if (!dirty.has(k)) { setChoice(out, k, their); continue; }
    const off = OFF_WINS[k];
    const keepMine = (vers[k] ?? 0) <= sync.got || (off && same(mine, off) && !same(their, off));
    setChoice(out, k, keepMine ? mine : their);
    if (keepMine && !same(mine, their)) still.push(k);
  }
  out.name = local.name ?? null;
  out.sync = { ...sync, got: server.version, vers, dirty: still };
  return out;
}
// 서버가 사본(sent, 올리기 직전에 읽은 계정 칸)을 version으로 받았다 — 지금 계정 칸(current)에 받은 번호, 받은 version, 칸마다의 version을 적고, 올린
// 「내가 바꿈」 가운데 그 뒤로 다시 바꾸지 않은 칸만 지운다. 그사이 다른 탭이 저장한 것(저장 번호가 더 크다)은 다음 올리기가 싣는다
export function acknowledge(current, sent, version) {
  const sync = current.sync ?? syncOf(null);
  const sentSync = sent.sync ?? syncOf(null);
  const sentDirty = new Set(sentSync.dirty);
  const dirty = sync.dirty.filter((k) => !(sentDirty.has(k) && same(getChoice(current, k), getChoice(sent, k))));
  const acked = Math.max(sync.acked, sentSync.saved);
  // 늦게 온 받음이다. 그사이 다른 탭이 이 사본 뒤의 판을 받아 적었으면 got과 칸마다의 version은 그 판의 것을 둔다(GPT 화면 GA6)
  if (version < sync.got) return { ...current, sync: { ...sync, acked, dirty } };
  return { ...current, sync: { ...sync, acked, got: version, vers: toServer(sent).vers, dirty } };
}

// 서버에 올릴 것이 있는지 — 아직 올리지 않은 고르는 칸이 있거나, 합친 문서가 서버 문서와 다르다. 서버에 없는 칸(이름 카드, 고른 말, 한 말,
// 보인 안내)만 바뀌었으면 올릴 것이 없다
export function differs(local, server) {
  if ((local.sync?.dirty ?? []).length) return true;
  if (!server?.doc) return !isEmpty({ ...local, name: null, said: [], shown: [], mine: {} });
  const strip = (d) => { const { vers, ...rest } = d; return rest; };
  return !same(strip(toServer(local)), strip(toServer({ ...fromServer(server.doc).doc, sync: local.sync })));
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
// 「이 기기에만 두기」로 정한 책에는 권하지 않는다(D5 — 그 책은 어느 계정으로도 옮겨지지 않는다)
export const INVITE_DAYS = Object.freeze([1, 7, 21]);
export const inviteDue = (state, day) => INVITE_DAYS.includes(day) && state.kept !== true && !state.shown.includes(`invite:${day}`);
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
