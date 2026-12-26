/* 짠 하루와 다녀온 곳, 고르던 자리를 이 기기에 적어 둔다. 어디로도 보내지 않는다 */
import { PLACE } from './places.mjs';
import { now as seoul } from './calendar.mjs';

export const KEY = 'synk.seoul-day.v1';
export const BROKEN = 'synk.seoul-day.broken';
const MOST = 20, DRAFT_LIFE = 6 * 3600e3;
const ROLES = ['see', 'lunch', 'dinner', 'meal', 'cafe'];
export const DATE = /^\d{4}-\d{2}-\d{2}$/;

export const isObject = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const isNumber = Number.isFinite;

/* 저장 칸 하나. 늘 지금 적혀 있는 것 위에 그 변경만 얹어, 두 탭이 번갈아 적어도 서로의 것을 지우지 않는다.
   적지 못한 고침(late)은 쥐고 있다가 자리가 나면 함께 적는다. tidy는 읽은 것을 { value, hurt }로 다듬고, 모르는 꼴이면 null을 준다.
   버릴 것이 있으면 원문을 spare에 남긴다 */
export function shelf({ store, key, spare, empty, tidy }) {
  const late = new Map();
  let value = empty(), seen = null, held = !!store, hurt = null;

  /* 깨진 원문(hurt)을 옮긴다. 먼저 옮겨 둔 것이 있으면 하루가 더 많이 든, 곧 더 긴 쪽을 남긴다 */
  const rescue = () => {
    if (hurt === null) return;
    const old = store.getItem(spare);
    if (old === null || old.length < hurt.length) store.setItem(spare, hurt);
    hurt = null;
  };
  const parse = raw => {
    if (raw === null) return empty();
    let got = null;
    try { got = tidy(JSON.parse(raw)); } catch { /* 글이 깨진 것도 모르는 꼴로 다룬다 */ }
    if (spare && (!got || got.hurt)) {
      hurt = raw;
      try { rescue(); } catch { /* 옮길 자리가 없어도 앱은 열려야 한다. 원래 칸을 덮기 전에 다시 옮긴다 */ }
    }
    return got ? got.value : empty();
  };
  const read = () => {
    try {
      const raw = store.getItem(key);
      if (raw !== seen) {
        seen = raw;
        value = parse(raw);
        for (const edit of late.values()) edit(value);
      }
    } catch { held = false; }
    return value;
  };
  /* 사파리는 저장 칸을 한 번이라도 읽은 탭에만 다른 탭의 소식을 보낸다 */
  read();

  return {
    read,
    /* 적힌 것이 아직 없는지 */
    get fresh() { return seen === null; },
    get held() { return held; },
    /* 적지 못했을 때, name이 같은 고침은 나중 것만 쥐고 있는다 */
    change(edit, name = edit) {
      const next = structuredClone(read());
      edit(next);
      /* 적히는 꼴 그대로를 손에 쥔다. 저장이 되든 안 되든 다시 읽을 때와 똑같이 움직인다 */
      const raw = JSON.stringify(next);
      value = JSON.parse(raw);
      try {
        rescue();
        store.setItem(key, raw);
        seen = raw;
        held = true;
        late.clear();
      } catch {
        held = false;
        late.delete(name);
        late.set(name, edit);
      }
    },
  };
}

function tidyStop(s) {
  if (!isObject(s) || typeof s.id !== 'string' || !isNumber(s.arrive) || !isNumber(s.leave)) return null;
  const { id, arrive, leave } = s;
  const stop = { id, role: ROLES.includes(s.role) ? s.role : 'see', arrive, leave, stay: isNumber(s.stay) ? s.stay : leave - arrive };
  return s.mine ? { ...stop, mine: true } : stop;
}

/* 다녀온 곳, 보여 드린 곳, 피하시는 것은 하루에 담지 않는다. 다시 열 때는 지금 것이 맞다 */
function tidyAnswer(raw) {
  if (!isObject(raw) || !DATE.test(raw.date) || !isNumber(raw.from) || !isNumber(raw.to)) return null;
  const t = { ...raw };
  for (const k of ['been', 'seen', 'avoid', 'hide']) delete t[k];
  for (const k of ['area', 'do', 'food', 'sub']) if (!isObject(t[k])) t[k] = {};
  for (const k of ['must', 'skip']) if (!Array.isArray(t[k])) t[k] = [];
  t.mood = isNumber(t.mood) ? t.mood : null;
  return t;
}

/* done은 다녀오신 곳, missed는 지나쳤지만 가지 않으셨다고 짚으신 곳이다 */
const ids = list => Array.isArray(list) ? list.filter(id => typeof id === 'string') : [];
function tidyDay(d) {
  if (!isObject(d) || typeof d.id !== 'string' || !Array.isArray(d.stops)) return null;
  const t = tidyAnswer(d.t), stops = d.stops.map(tidyStop).filter(Boolean);
  if (!t || !stops.length) return null;
  return {
    id: d.id, made: isNumber(d.made) ? d.made : 0, seen: isNumber(d.seen) ? d.seen : 0, t, stops,
    title: typeof d.title === 'string' ? d.title : '', state: d.state === 'gone' ? 'gone' : 'made',
    done: ids(d.done), missed: ids(d.missed), from: d.from === 'link' ? 'link' : 'mine',
  };
}

const tidyDraft = d => isObject(d) && isNumber(d.at) && isObject(d.what) ? d : null;
const tidyPrefs = p => ({ sound: p?.sound !== false, map: p?.map === 'naver' ? 'naver' : 'kakao' });
const empty = () => ({ v: 1, days: [], been: {}, draft: null, prefs: tidyPrefs() });

function tidy(raw) {
  if (!isObject(raw) || raw.v !== 1 || !Array.isArray(raw.days)) return null;
  const days = raw.days.map(tidyDay).filter(Boolean);
  const been = Object.fromEntries(Object.entries(isObject(raw.been) ? raw.been : {}).filter(([, date]) => DATE.test(date)));
  return { value: { v: 1, days, been, draft: tidyDraft(raw.draft), prefs: tidyPrefs(raw.prefs) }, hurt: days.length < raw.days.length };
}

/* 넘치면 지나간 하루부터, 지나간 것이 없으면 가장 오래 안 보신 것을 버린다. 방금 적거나 되돌린 하루(id)는 남긴다.
   앞선 시계로 적힌 때는 지금으로 낮춘다. 그대로 두면 새로 저장하신 하루보다 늘 앞에 선다 */
function trim(days, id, at) {
  const { date } = seoul(at), list = days.map(d => ({ ...d, seen: Math.min(d.seen, at) })).sort((a, b) => b.seen - a.seen);
  while (list.length > MOST) {
    const past = list.findLastIndex(d => d.id !== id && d.t.date < date);
    list.splice(past < 0 ? list.findLastIndex(d => d.id !== id) : past, 1);
  }
  return list;
}

/* 자료에서 사라진 곳이 든 하루도 버리지 않고 그 자리만 표시한다 */
const show = d => ({ ...structuredClone(d), stops: d.stops.map(s => PLACE[s.id] ? { ...s } : { ...s, lost: true }) });
const minuteOf = (date, minute) => Date.parse(`${date}T00:00Z`) / 60e3 + minute;
/* 제목과 날짜, 가는 곳과 시각이 꼭 같으면 같은 하루다 */
const shape = d => JSON.stringify([d.from, d.title, d.t.date, d.stops.map(s => [s.id, s.arrive, s.leave])]);
const mint = at => `${at.toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
/* 다른 탭의 고르던 자리만 바뀐 것이면 이 화면에는 달라질 것이 없다 */
const face = raw => {
  try {
    const { days, been, prefs } = JSON.parse(raw);
    return JSON.stringify([days, been, prefs]);
  } catch { return raw; }
};
const hear = fn => globalThis.addEventListener?.('storage', e => { if (e.key === KEY || e.key === null) fn(e.oldValue, e.newValue); });

/* 고르던 자리는 모든 탭이 함께 쓰는 칸(store)과 이 탭만의 칸(tab)에 다 적는다. 이 탭은 제 것을, 새로 연 탭은 함께 쓰는 칸의 것을 이어 간다.
   한 칸뿐이면 다른 탭에서 링크를 여는 순간 짜던 하루가 지워진다 */
export function open({ store, tab, now = Date.now, listen = hear } = {}) {
  const box = shelf({ store, key: KEY, spare: BROKEN, empty, tidy });
  const own = shelf({ store: tab, key: KEY, empty: () => ({ draft: null }), tidy: raw => ({ value: { draft: tidyDraft(raw?.draft) } }) });
  const alive = d => d && Math.abs(now() - d.at) < DRAFT_LIFE ? structuredClone(d.what) : null;
  /* 자리가 모자라면 고르던 자리를 비우고 한 번 더 적는다. 저장하신 하루가 먼저다 */
  const change = (edit, name) => {
    box.change(edit, name);
    if (!box.held) box.change(b => { b.draft = null; }, 'draft');
  };
  const keep = {
    /* 다른 탭에서 하루나 다녀온 곳을 고치면 부른다 */
    onchange: null,
    /* 거짓이면 이 창을 닫을 때 사라진다 */
    get held() { return box.held; },

    /* 최신 것부터 */
    get days() { return box.read().days.map(show); },
    day(id) {
      const d = box.read().days.find(x => x.id === id);
      return d ? show(d) : null;
    },
    /* id가 있으면 그 하루를 덮고, 없으면 새 하루로 적는다. 적은 하루를 돌려주고, 담을 곳이 하나도 없으면 null이다.
       꼭 같은 하루가 이미 있으면 하나 더 적지 않고 그것을 돌려준다 */
    save(day) {
      const at = now(), fresh = tidyDay({ ...day, id: day.id || mint(at) });
      if (!fresh) return null;
      const { days } = box.read(), was = days.find(d => d.id === fresh.id);
      const twin = !day.id && fresh.state === 'made' && days.find(d => shape(d) === shape(fresh));
      const next = twin ? { ...twin, seen: at } : { ...fresh, made: was?.made ?? at, seen: at, from: day.from ? fresh.from : was?.from ?? 'mine' };
      change(b => { b.days = trim([next, ...b.days.filter(d => d.id !== next.id)], next.id, now()); });
      return show(next);
    },
    drop(id) {
      const was = box.read().days.find(d => d.id === id);
      change(b => { b.days = b.days.filter(d => d.id !== id); });
      return () => {
        if (was) change(b => { b.days = trim([...b.days.filter(d => d.id !== id), was], id, now()); });
      };
    },
    /* 아직 끝나지 않은 하루 가운데 가장 가까운 것. 같은 날이면 나선 하루가 먼저고, 그다음은 나중에 본 것이다 */
    next(at = seoul(now())) {
      const here = minuteOf(at.date, at.minute);
      const list = box.read().days.filter(d => d.stops.some(s => PLACE[s.id]) && minuteOf(d.t.date, d.stops.at(-1).leave) > here);
      list.sort((a, b) => a.t.date.localeCompare(b.t.date) || (b.state === 'gone') - (a.state === 'gone') || b.seen - a.seen);
      return list.length ? show(list[0]) : null;
    },

    get been() { return { ...box.read().been }; },
    visit(id, date = seoul(now()).date) { change(b => { b.been[id] = date; }); },
    unvisit(id) { change(b => { delete b.been[id]; }); },

    get draft() { return alive(own.read().draft) ?? alive(box.read().draft); },
    set draft(what) {
      const draft = what ? { at: now(), what } : null, put = b => { b.draft = draft; };
      own.change(put, 'draft');
      change(put, 'draft');
    },

    get prefs() { return { ...box.read().prefs }; },
    set prefs(next) { change(b => { b.prefs = tidyPrefs({ ...b.prefs, ...next }); }); },
  };
  listen((was, is) => { if (is === null || face(was) !== face(is)) keep.onchange?.(); });
  return keep;
}
