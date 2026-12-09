// 하루 세 문제 관용구: 화면 없이 시험할 수 있는 규칙만 모은 곳.
// 오늘 낼 문제 고르기, 헷갈린 말 다시 내기, 도장 달력, 기록 저장(막혀도 풀 수 있게)을 맡는다.

export const FORMATS = ['meaning', 'blank', 'literal'];
export const STORE_KEY = 'synk.idiomDaily.v1';
/** 다시 나온 말을 맞힌 뒤 한 번 더 확인하기까지의 날 수 */
export const RECHECK_DAYS = 3;
const ANCHOR = '2026-12-01'; // 이날 은행의 첫 세 문제가 나온다
const KEEP_DAYS = 60;

const pad = (n) => String(n).padStart(2, '0');

/** 기기의 현지 날짜를 'YYYY-MM-DD'로 */
export function localDateKey(date = new Date()) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function dayNumber(key) {
  const [y, m, d] = key.split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 86400000);
}

export function addDays(key, n) {
  const t = new Date((dayNumber(key) + n) * 86400000);
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

/** 0 = 일요일 */
export const weekday = (key) => new Date(dayNumber(key) * 86400000).getUTCDay();

const mod = (a, n) => ((a % n) + n) % n;

/** 날짜만으로 정해지는 오늘의 세 문제(누구에게나 같다). 문제를 다 돌면 처음부터 다시 돈다. */
export function dailyIds(items, key) {
  const n = items.length;
  if (n < 3) throw new Error('문제가 셋보다 적어요');
  const start = mod((dayNumber(key) - dayNumber(ANCHOR)) * 3, n);
  return [0, 1, 2].map((i) => items[(start + i) % n].id);
}

export function emptyState() {
  return { v: 1, days: {}, review: [], recheck: [] };
}

function cleanState(raw) {
  const s = emptyState();
  if (!raw || typeof raw !== 'object') return s;
  if (raw.days && typeof raw.days === 'object') {
    for (const [k, d] of Object.entries(raw.days)) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(k) && d && Array.isArray(d.q) && Array.isArray(d.a)) s.days[k] = d;
    }
  }
  if (Array.isArray(raw.review)) s.review = raw.review.filter((r) => r && typeof r.id === 'string' && typeof r.from === 'string');
  if (Array.isArray(raw.recheck)) {
    s.recheck = raw.recheck.filter((r) => r && typeof r.id === 'string' && typeof r.from === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.due));
  }
  return s;
}

/**
 * 오늘의 계획(문제 셋과 꼴). 어제까지 헷갈린 말이 있으면 첫 문제를 그것으로 바꾼다.
 * 헷갈린 말이 없으면, 다시 맞힌 뒤 3일이 된 말(recheck) 하나를 첫 문제로 한 번 더 확인한다.
 */
export function planToday(items, key, state) {
  const ids = new Set(items.map((x) => x.id));
  const base = dailyIds(items, key);
  const missed = (state?.review || []).find((r) => ids.has(r.id) && r.from < key);
  const due = missed ? null : (state?.recheck || []).find((r) => ids.has(r.id) && r.from < key && r.due <= key);
  const back = missed || due;
  let order = base;
  let formats = [...FORMATS];
  let tag = null;
  if (back) {
    // 첫 문제 자리를 헷갈린 말에 내준다. 그 말이 오늘 셋 안에 이미 있으면 앞으로 당기기만 한다.
    order = base.includes(back.id) ? [back.id, ...base.filter((id) => id !== back.id)] : [back.id, base[1], base[2]];
    // 헷갈렸던 꼴과 다른 꼴로 다시 묻는다. 나머지 둘은 남은 꼴을 차례대로 받는다.
    const missedAt = FORMATS.indexOf(back.format);
    const first = FORMATS[mod(missedAt + 1, FORMATS.length)];
    formats = [first, ...FORMATS.filter((f) => f !== first)];
    tag = due ? 'recheck' : back.from === addDays(key, -1) ? 'yesterday' : 'earlier';
  }
  return order.map((id, i) => ({ id, format: formats[i], review: i === 0 ? tag : null }));
}

/** 오늘 계획이 없으면 만들어 넣은 새 상태를 돌려준다. 한번 정한 오늘 계획은 바뀌지 않는다. */
export function ensureToday(items, state, key) {
  const s = cleanState(state);
  if (!s.days[key]) s.days[key] = { q: planToday(items, key, s), a: [null, null, null] };
  return prune(s, key);
}

export function prune(state, key, keep = KEEP_DAYS) {
  const oldest = addDays(key, -keep);
  for (const k of Object.keys(state.days)) if (k < oldest) delete state.days[k];
  return state;
}

export const nextIndex = (day) => day.a.findIndex((x) => x === null);
export const isDone = (day) => !!day && day.a.length === 3 && day.a.every((x) => x !== null);
export const score = (day) => day.a.filter((x) => x === true).length;

/**
 * 답을 적는다. 틀리면 다시 볼 말에 넣고, 다시 나온 말을 맞히면 뺀다.
 * 다시 나온 말(yesterday, earlier)을 맞히면 3일 뒤 한 번 더 확인할 말(recheck)에 넣고,
 * 3일 뒤 확인(recheck)까지 맞히면 완전히 뺀다. 틀리면 다시 볼 말로 되돌려 내일 또 낸다.
 */
export function answer(state, key, index, correct) {
  const s = cleanState(state);
  const day = s.days[key];
  if (!day || day.a[index] !== null) return s;
  day.a = day.a.map((x, i) => (i === index ? !!correct : x));
  const q = day.q[index];
  s.review = s.review.filter((r) => r.id !== q.id);
  if (!correct) {
    s.review.push({ id: q.id, from: key, format: q.format });
    s.recheck = s.recheck.filter((r) => r.id !== q.id);
  } else if (q.review === 'yesterday' || q.review === 'earlier') {
    s.recheck = s.recheck.filter((r) => r.id !== q.id);
    s.recheck.push({ id: q.id, from: key, due: addDays(key, RECHECK_DAYS), format: q.format });
  } else if (q.review === 'recheck') {
    s.recheck = s.recheck.filter((r) => r.id !== q.id);
  }
  return s;
}

/** 오늘로 끝나는 7일. 끝낸 날에 도장이 있다(맞힌 수와 상관없다). */
export function weekStamps(state, key) {
  return Array.from({ length: 7 }, (_, i) => {
    const d = addDays(key, i - 6);
    return { date: d, day: Number(d.slice(8)), weekday: weekday(d), done: isDone(state.days[d]), today: d === key };
  });
}

/** 오늘(아직 안 끝냈으면 어제)로 끝나는 연속 도장 수 */
export function streak(state, key) {
  let d = isDone(state.days[key]) ? key : addDays(key, -1);
  let n = 0;
  while (isDone(state.days[d])) { n += 1; d = addDays(d, -1); }
  return n;
}

// 같은 날, 같은 문제면 누구에게나 같은 보기 차례
function hash(str) {
  let h = 2166136261;
  for (const ch of str) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function rng(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function shuffle(list, seedText) {
  const r = rng(hash(seedText));
  const out = [...list];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(r() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** 문제 꼴마다 보기. meaning: 뜻 셋, blank: 관용구 셋, literal: 뜻 둘(정답과 오답 하나) */
export function choices(item, format, key) {
  const seed = `${key}|${item.id}|${format}`;
  if (format === 'blank') {
    return shuffle([{ text: item.idiom, correct: true }, ...item.blankWrong.map((t) => ({ text: t, correct: false }))], seed);
  }
  if (format === 'literal') {
    const wrong = item.wrong[hash(seed) % item.wrong.length];
    return shuffle([{ text: item.answer, correct: true }, { text: wrong, correct: false }], seed);
  }
  return shuffle([{ text: item.answer, correct: true }, ...item.wrong.map((t) => ({ text: t, correct: false }))], seed);
}

/** 예문을 조각으로 나눈다. [ ] 자리는 key: true */
export function exampleParts(ko) {
  const m = /^(.*?)\[([^\]]+)\](.*)$/.exec(ko);
  return m ? [{ text: m[1] }, { text: m[2], key: true }, { text: m[3] }] : [{ text: ko }];
}

/** 글자 그대로 옮긴 말이 관용구와 똑같으면 따로 보일 까닭이 없다. 괄호 풀이(「바람(공기)을 넣다」)가 있으면 보인다 */
export function literalDiffers(item) {
  const strip = (s) => s.replace(/\s+/g, ' ').trim();
  return strip(item.literal) !== strip(item.idiom);
}

/**
 * 기록 저장. localStorage가 막힌 브라우저(사생활 보호 모드 등)에서는 메모리에만 두고 ok=false.
 * storage 자리에 getItem/setItem을 가진 것을 준다. 꺼내는 것조차 던지면 null을 준다.
 */
export function makeStore(getStorage, key = STORE_KEY) {
  let storage = null;
  try { storage = typeof getStorage === 'function' ? getStorage() : getStorage; } catch { storage = null; }
  let memory = null;
  let ok = !!storage;
  if (storage) {
    try {
      const probe = `${key}.probe`;
      storage.setItem(probe, '1');
      storage.removeItem(probe);
    } catch { ok = false; }
  }
  return {
    get ok() { return ok; },
    load() {
      if (ok) {
        try { return cleanState(JSON.parse(storage.getItem(key) || 'null')); } catch { /* 깨진 기록은 새로 시작 */ }
      }
      return cleanState(memory);
    },
    save(state) {
      memory = JSON.parse(JSON.stringify(state));
      if (!ok) return false;
      try { storage.setItem(key, JSON.stringify(state)); return true; } catch { ok = false; return false; }
    },
  };
}
