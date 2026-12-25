// SYNK Calm 로컬 기록, 저장한 소리, 회복 분석, 손님이 고른 것. 이 기기의 브라우저에만 남는다.
import { sanitizeLayers, sanitizeMix } from './sound-engine.mjs';
import { PROTOCOL_IDS, ROOM_IDS, getProtocol } from './protocols.mjs';

export const STORAGE_KEY = 'synk.calm.v1';
export const CHOICE_KEY = 'synk.calm.choice'; // 고른 소리와 장면. 소리를 고치는 사이 다른 탭이 적은 기록을 덮어쓰지 않게 따로 담는다
export const HISTORY_LIMIT = 30;
export const PRESET_LIMIT = 5;
export const DAILY_KEEP_DAYS = 60;
export const MIN_RECORD_SEC = 30;

const WEEKDAY_KO = ['일', '월', '화', '수', '목', '금', '토'];

export function toLocalDateKey(input = new Date()) {
  const d = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(d.getTime())) return toLocalDateKey(new Date());
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function shiftDateKey(key, days) {
  const [y, m, d] = key.split('-').map(Number);
  return toLocalDateKey(new Date(y, m - 1, d + days, 12));
}

function dateLabel(key) {
  const [y, m, d] = key.split('-').map(Number);
  const dt = new Date(y, m - 1, d, 12);
  return WEEKDAY_KO[dt.getDay()] || '';
}

/** 판 3. 세 방을 담으며 장면마다 깔리던 소리(mixes)가 손님이 켜는 곁 소리(mix) 하나로 바뀌었다. 옛 mixes는 뜻이 달라 읽지 않는다 */
export function createDefaultState() {
  return { version: 3, daily: {}, streak: { count: 0, lastDate: null }, history: [], mix: null, presets: [], prefs: { muted: false, guide: false, scene: {}, length: {} } };
}

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const seconds = (v) => (isNum(v) && v > 0 ? Math.round(v * 10) / 10 : null);

function normalizePrefs(raw) {
  const prefs = createDefaultState().prefs;
  if (!isObj(raw)) return prefs;
  prefs.muted = raw.muted === true;
  prefs.guide = raw.guide === true;
  for (const [room, scene] of Object.entries(isObj(raw.scene) ? raw.scene : {})) if (ROOM_IDS.includes(room) && PROTOCOL_IDS.includes(scene)) prefs.scene[room] = scene;
  for (const [scene, sec] of Object.entries(isObj(raw.length) ? raw.length : {})) if (getProtocol(scene)?.durationsSec.includes(sec)) prefs.length[scene] = sec;
  return prefs;
}

/** 판 3 앞의 저장한 소리에는 숨을 알려 주는 소리의 크기가 옛 뜻으로 담겨 있다. 그대로 쓰면 방의 소리가 꺼지므로 곁 소리만 옮긴다 */
function normalizePreset(raw, idx, old) {
  if (!isObj(raw)) return null;
  const name = typeof raw.name === 'string' ? raw.name.trim().slice(0, 24) : '';
  if (!name) return null;
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : `preset-${idx + 1}`,
    name,
    protocolId: typeof raw.protocolId === 'string' ? raw.protocolId : 'reset',
    layers: sanitizeLayers(old ? { ...raw.layers, breathWave: 1 } : raw.layers),
    binauralEnabled: Boolean(raw.binauralEnabled),
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : null,
  };
}

export function normalizeState(raw) {
  const state = createDefaultState();
  if (!isObj(raw)) return state;
  if (isObj(raw.daily)) {
    for (const [k, v] of Object.entries(raw.daily)) {
      if (DATE_RE.test(k) && isObj(v)) {
        state.daily[k] = {
          seconds: isNum(v.seconds) && v.seconds > 0 ? v.seconds : 0,
          sessions: isNum(v.sessions) && v.sessions > 0 ? Math.floor(v.sessions) : 0,
        };
      }
    }
  }
  if (isObj(raw.streak)) {
    state.streak.count = isNum(raw.streak.count) && raw.streak.count > 0 ? Math.floor(raw.streak.count) : 0;
    state.streak.lastDate = typeof raw.streak.lastDate === 'string' && DATE_RE.test(raw.streak.lastDate) ? raw.streak.lastDate : null;
  }
  if (Array.isArray(raw.history)) {
    state.history = raw.history.filter(isObj).slice(-HISTORY_LIMIT);
  }
  if (isObj(raw.mix)) state.mix = sanitizeMix(raw.mix);
  state.prefs = normalizePrefs(raw.prefs);
  if (Array.isArray(raw.presets)) {
    state.presets = raw.presets.map((p, i) => normalizePreset(p, i, raw.version !== 3)).filter(Boolean).slice(0, PRESET_LIMIT);
  }
  return state;
}

const freshId = (kind) => `${kind}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
  };
}

export function createCalmStorage(storageLike, { now = () => new Date() } = {}) {
  const lasts = typeof storageLike?.getItem === 'function' && typeof storageLike.setItem === 'function'; // 막혀 있으면 이 화면을 열어 둔 동안만 기억한다
  const store = lasts ? storageLike : createMemoryStorage();
  const today = () => toLocalDateKey(now());

  let blind = false; // 방금 저장소를 읽지 못했다. 빈 줄 알고 덮어쓰면 남아 있던 것이 지워진다
  let apart = false; // 고른 것이 따로 담겨 있다
  function load(key) {
    let text;
    try { text = store.getItem(key); } catch (_) { blind = true; return undefined; }
    try { return text ? JSON.parse(text) : null; } catch (_) { return null; }
  }
  /** 고른 것을 아직 따로 담지 않은 기기에서는 기록에 함께 있던 것을 쓴다. 읽지 못했을 때는 옛것을 대신 내놓지 않는다 */
  function read() {
    blind = false;
    const state = normalizeState(load(STORAGE_KEY));
    const choice = load(CHOICE_KEY);
    apart = choice !== null;
    if (!apart) return state;
    const { mix, prefs, presets } = normalizeState({ ...choice, version: 3 });
    return { ...state, mix, prefs, presets };
  }

  function save(key, value) {
    if (blind) return false;
    try {
      store.setItem(key, JSON.stringify(value));
      return true;
    } catch (_) {
      return false;
    }
  }
  const choose = ({ mix, prefs, presets }) => save(CHOICE_KEY, { mix, prefs, presets });
  /** 기록에는 기록만 남긴다. 함께 있던 것은 먼저 따로 옮긴다. 그대로 두면 지운 소리가 거기 남는다 */
  const write = (state) => {
    const { version, daily, streak, history } = state;
    return save(STORAGE_KEY, apart || choose(state) ? { version, daily, streak, history } : state);
  };

  function pruneDaily(state, todayKey) {
    const cutoff = shiftDateKey(todayKey, -DAILY_KEEP_DAYS);
    for (const k of Object.keys(state.daily)) if (k < cutoff) delete state.daily[k];
  }

  function streakFor(state, todayKey) {
    const { count, lastDate } = state.streak;
    if (!lastDate) return 0;
    if (lastDate === todayKey || lastDate === shiftDateKey(todayKey, -1)) return count;
    return 0;
  }

  return {
    key: STORAGE_KEY,
    read,

    getToday() {
      const state = read();
      const key = today();
      const d = state.daily[key] || { seconds: 0, sessions: 0 };
      return { date: key, seconds: d.seconds, minutes: Math.round(d.seconds / 60), sessions: d.sessions };
    },

    getStreak() {
      return streakFor(read(), today());
    },

    getHistory() {
      return read().history.slice();
    },

    getSummary() {
      const state = read();
      const key = today();
      const d = state.daily[key] || { seconds: 0, sessions: 0 };
      return {
        date: key,
        todayMinutes: Math.round(d.seconds / 60),
        todaySessions: d.sessions,
        streakDays: streakFor(state, key),
        history: state.history.slice(),
      };
    },

    getAnalytics() {
      const state = read();
      const key = today();
      const last7Days = [];
      let weeklySeconds = 0;
      for (let i = 6; i >= 0; i--) {
        const dk = shiftDateKey(key, -i);
        const sec = state.daily[dk]?.seconds || 0;
        weeklySeconds += sec;
        last7Days.push({
          dateKey: dk,
          label: i === 0 ? '오늘' : dateLabel(dk),
          minutes: Math.round(sec / 60),
          seconds: sec,
        });
      }

      const rated = state.history.filter((h) => isNum(h.rating) && h.rating >= 1 && h.rating <= 5);
      const avgRating = rated.length
        ? Math.round((rated.reduce((acc, h) => acc + h.rating, 0) / rated.length) * 10) / 10
        : null;

      // 답의 평균이 가장 높은 장면과 방. 방이 없던 때의 기록은 장면만으로 센다
      const combos = new Map();
      for (const h of rated) {
        if (!getProtocol(h.protocolId)) continue;
        const room = ROOM_IDS.includes(h.room) ? h.room : null;
        const key = `${h.protocolId}/${room}`;
        const cur = combos.get(key) || { protocolId: h.protocolId, room, sum: 0, count: 0 };
        cur.sum += h.rating;
        cur.count += 1;
        combos.set(key, cur);
      }
      const [best] = [...combos.values()].sort((a, b) => b.sum / b.count - a.sum / a.count || b.count - a.count);
      const bestCombo = best ? { protocolId: best.protocolId, room: best.room, count: best.count, avgRating: Math.round((best.sum / best.count) * 10) / 10 } : null;

      return {
        weeklyMinutes: Math.round(weeklySeconds / 60),
        avgRating,
        ratedCount: rated.length,
        last7Days,
        bestCombo,
        recent: state.history.slice().reverse().slice(0, 8),
      };
    },

    /** 세션 결과 기록. 30초 미만은 기록하지 않는다. 저장하지 못했으면 null */
    recordSession({ protocolId, room = null, durationSec, completedSec, completed = false, endedAt, rating = null, first = null, last = null, dominantLayer = null } = {}) {
      const sec = isNum(completedSec) ? Math.max(0, completedSec) : 0;
      if (sec < MIN_RECORD_SEC) return null;
      const state = read();
      const endDate = endedAt !== undefined ? new Date(endedAt) : now();
      const key = toLocalDateKey(endDate);
      const d = state.daily[key] || { seconds: 0, sessions: 0 };
      d.seconds += sec;
      d.sessions += 1;
      state.daily[key] = d;

      const { lastDate } = state.streak;
      if (lastDate !== key) {
        state.streak.count = lastDate === shiftDateKey(key, -1) ? state.streak.count + 1 : 1;
        state.streak.lastDate = key;
      } else if (state.streak.count < 1) state.streak.count = 1;

      const cleanRating = isNum(rating) && rating >= 1 && rating <= 5 ? Math.round(rating) : null;
      const entry = {
        id: freshId('s'),
        protocolId: typeof protocolId === 'string' ? protocolId : null,
        room: ROOM_IDS.includes(room) ? room : null,
        durationSec: isNum(durationSec) ? durationSec : null,
        completedSec: Math.round(sec),
        completed: Boolean(completed),
        rating: cleanRating,
        first: seconds(first), // 처음 숨과 마지막 숨의 길이(초)
        last: seconds(last),
        dominantLayer: typeof dominantLayer === 'string' ? dominantLayer : null,
        date: key,
        endedAt: endDate instanceof Date && !Number.isNaN(endDate.getTime()) ? endDate.toISOString() : null,
      };
      state.history.push(entry);
      if (state.history.length > HISTORY_LIMIT) state.history = state.history.slice(-HISTORY_LIMIT);
      pruneDaily(state, key);
      return write(state) ? entry : null;
    },

    /** 끝 화면의 답(1~5)을 그 숨의 기록에 붙인다. 그사이 다른 탭에서 쉰 숨이 뒤에 쌓였을 수 있어 마지막 줄이 아니라 이름표로 찾는다 */
    rateSession(id, rating) {
      if (!id || !isNum(rating) || rating < 1 || rating > 5) return null;
      const state = read();
      const entry = state.history.find((h) => h.id === id);
      if (!entry) return null;
      entry.rating = Math.round(rating);
      return write(state) ? { ...entry } : null;
    },

    getPresets() {
      return read().presets.map((p) => ({ ...p, layers: { ...p.layers } }));
    },

    /** 저장하지 못했으면 null */
    savePreset({ name, protocolId = 'reset', layers, binauralEnabled = false } = {}) {
      const cleanName = typeof name === 'string' ? name.trim().slice(0, 24) : '';
      if (!cleanName || !lasts) return null;
      const state = read();
      const item = {
        id: freshId('p'),
        name: cleanName,
        protocolId: typeof protocolId === 'string' ? protocolId : 'reset',
        layers: sanitizeLayers(layers),
        binauralEnabled: Boolean(binauralEnabled),
        createdAt: now().toISOString(),
      };
      // 같은 이름이면 교체, 최대 5개 유지
      const filtered = state.presets.filter((p) => p.name !== cleanName);
      state.presets = [item, ...filtered].slice(0, PRESET_LIMIT);
      return choose(state) ? { ...item, layers: { ...item.layers } } : null;
    },

    deletePreset(id) {
      if (typeof id !== 'string') return false;
      const state = read();
      const before = state.presets.length;
      state.presets = state.presets.filter((p) => p.id !== id);
      return state.presets.length !== before && choose(state);
    },

    /** 곁에 까는 소리. 장면이나 방이 바뀌어도 하나다 */
    getMix() {
      return read().mix;
    },

    /** 저장하지 못했으면 null */
    saveMix(mix) {
      const state = read();
      state.mix = sanitizeMix(mix, state.mix || undefined);
      return choose(state) ? state.mix : null;
    },

    getPrefs() {
      return read().prefs;
    },

    /** 손님이 고른 것을 기억한다. scene은 방마다 고른 장면, length는 장면마다 고른 길이(초)다 */
    savePrefs(partial = {}) {
      const state = read();
      const { prefs } = state;
      state.prefs = normalizePrefs({ ...prefs, ...partial, scene: { ...prefs.scene, ...partial.scene }, length: { ...prefs.length, ...partial.length } });
      choose(state);
      return state.prefs;
    },

    reset() {
      for (const key of [STORAGE_KEY, CHOICE_KEY]) {
        try {
          if (typeof store.removeItem === 'function') store.removeItem(key); else store.setItem(key, '');
        } catch (_) { /* 무시 */ }
      }
    },
  };
}
