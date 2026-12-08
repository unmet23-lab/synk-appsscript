// SYNK Calm 로컬 기록·프리셋·회복 분석 저장소.
import { sanitizeMix, sanitizeLayers, NOISE_TYPES } from './sound-engine.mjs';
import { INTENSITY_IDS } from './protocols.mjs';

export const STORAGE_KEY = 'synk.calm.v1';
export const HISTORY_LIMIT = 30;
export const PRESET_LIMIT = 5;
export const DAILY_KEEP_DAYS = 60;
export const MIN_RECORD_SEC = 30;

const MIX_KEYS = ['noiseType', 'noiseLevel', 'padLevel', 'breathWaveLevel', 'binauralEnabled', 'masterVolume', 'intensity', 'layers'];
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

export function createDefaultState() {
  return { version: 2, daily: {}, streak: { count: 0, lastDate: null }, history: [], mixes: {}, presets: [] };
}

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function pickMix(v) {
  const clean = sanitizeMix(v);
  const out = {};
  for (const k of MIX_KEYS) {
    if (k in v) out[k] = k === 'layers' ? { ...clean.layers } : clean[k];
  }
  if ('noiseType' in out && !NOISE_TYPES.includes(v.noiseType)) delete out.noiseType;
  if ('intensity' in out && !INTENSITY_IDS.includes(v.intensity)) delete out.intensity;
  return out;
}

function normalizePreset(raw, idx) {
  if (!isObj(raw)) return null;
  const name = typeof raw.name === 'string' ? raw.name.trim().slice(0, 24) : '';
  if (!name) return null;
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : `preset-${idx + 1}`,
    name,
    protocolId: typeof raw.protocolId === 'string' ? raw.protocolId : 'reset',
    layers: sanitizeLayers(raw.layers),
    intensity: INTENSITY_IDS.includes(raw.intensity) ? raw.intensity : 'balanced',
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
  if (isObj(raw.mixes)) {
    for (const [k, v] of Object.entries(raw.mixes)) {
      if (isObj(v)) state.mixes[k] = pickMix(v);
    }
  }
  if (Array.isArray(raw.presets)) {
    state.presets = raw.presets.map(normalizePreset).filter(Boolean).slice(0, PRESET_LIMIT);
  }
  return state;
}

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
  };
}

export function createCalmStorage(storageLike, { now = () => new Date() } = {}) {
  const store = storageLike && typeof storageLike.getItem === 'function' && typeof storageLike.setItem === 'function'
    ? storageLike
    : createMemoryStorage();
  const today = () => toLocalDateKey(now());

  function read() {
    let text = null;
    try { text = store.getItem(STORAGE_KEY); } catch (_) { text = null; }
    if (typeof text !== 'string' || !text) return createDefaultState();
    try {
      return normalizeState(JSON.parse(text));
    } catch (_) {
      return createDefaultState();
    }
  }

  function write(state) {
    try {
      store.setItem(STORAGE_KEY, JSON.stringify(state));
      return true;
    } catch (_) {
      return false;
    }
  }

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

      // 가장 높은 안정감을 기록한 (protocolId + dominantLayer) 조합 산출
      const comboMap = new Map();
      for (const h of rated) {
        if (!h.protocolId) continue;
        const dom = h.dominantLayer || 'brown';
        const ck = `${h.protocolId}::${dom}`;
        const cur = comboMap.get(ck) || { protocolId: h.protocolId, dominantLayer: dom, sum: 0, count: 0 };
        cur.sum += h.rating;
        cur.count += 1;
        comboMap.set(ck, cur);
      }
      let bestCombo = null;
      for (const item of comboMap.values()) {
        const avg = Math.round((item.sum / item.count) * 10) / 10;
        if (!bestCombo || avg > bestCombo.avgRating || (avg === bestCombo.avgRating && item.count > bestCombo.count)) {
          bestCombo = { protocolId: item.protocolId, dominantLayer: item.dominantLayer, avgRating: avg, count: item.count };
        }
      }

      return {
        weeklyMinutes: Math.round(weeklySeconds / 60),
        avgRating,
        ratedCount: rated.length,
        last7Days,
        bestCombo,
        recent: state.history.slice().reverse().slice(0, 8),
      };
    },

    /** 세션 결과 기록. 30초 미만은 기록하지 않는다. */
    recordSession({ protocolId, durationSec, completedSec, completed = false, endedAt, rating = null, dominantLayer = 'brown', intensity = 'balanced' } = {}) {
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
        protocolId: typeof protocolId === 'string' ? protocolId : null,
        durationSec: isNum(durationSec) ? durationSec : null,
        completedSec: Math.round(sec),
        completed: Boolean(completed),
        rating: cleanRating,
        dominantLayer: typeof dominantLayer === 'string' ? dominantLayer : 'brown',
        intensity: INTENSITY_IDS.includes(intensity) ? intensity : 'balanced',
        date: key,
        endedAt: endDate instanceof Date && !Number.isNaN(endDate.getTime()) ? endDate.toISOString() : null,
      };
      state.history.push(entry);
      if (state.history.length > HISTORY_LIMIT) state.history = state.history.slice(-HISTORY_LIMIT);
      pruneDaily(state, key);
      write(state);
      return entry;
    },

    /** 방금 끝난 마지막 세션에 1~5점 체감 안정감을 기록한다(짧은 세션이라도 완료 화면에서 점수 기록 가능). */
    updateLastSessionRating(rating, fallbackMeta = null) {
      if (!isNum(rating) || rating < 1 || rating > 5) return null;
      const clean = Math.round(rating);
      const state = read();
      if (state.history.length > 0 && (!fallbackMeta || !fallbackMeta.forceNew)) {
        const last = state.history[state.history.length - 1];
        last.rating = clean;
        write(state);
        return { ...last };
      }
      if (fallbackMeta && fallbackMeta.protocolId) {
        const endDate = now();
        const key = toLocalDateKey(endDate);
        const entry = {
          protocolId: fallbackMeta.protocolId,
          durationSec: isNum(fallbackMeta.durationSec) ? fallbackMeta.durationSec : 180,
          completedSec: isNum(fallbackMeta.completedSec) ? Math.max(1, Math.round(fallbackMeta.completedSec)) : 1,
          completed: Boolean(fallbackMeta.completed),
          rating: clean,
          dominantLayer: fallbackMeta.dominantLayer || 'brown',
          intensity: INTENSITY_IDS.includes(fallbackMeta.intensity) ? fallbackMeta.intensity : 'balanced',
          date: key,
          endedAt: endDate.toISOString(),
        };
        state.history.push(entry);
        if (state.history.length > HISTORY_LIMIT) state.history = state.history.slice(-HISTORY_LIMIT);
        write(state);
        return entry;
      }
      return null;
    },

    getPresets() {
      return read().presets.map((p) => ({ ...p, layers: { ...p.layers } }));
    },

    savePreset({ name, protocolId = 'reset', layers, intensity = 'balanced', binauralEnabled = false } = {}) {
      const cleanName = typeof name === 'string' ? name.trim().slice(0, 24) : '';
      if (!cleanName) return null;
      const state = read();
      const item = {
        id: `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        name: cleanName,
        protocolId: typeof protocolId === 'string' ? protocolId : 'reset',
        layers: sanitizeLayers(layers),
        intensity: INTENSITY_IDS.includes(intensity) ? intensity : 'balanced',
        binauralEnabled: Boolean(binauralEnabled),
        createdAt: now().toISOString(),
      };
      // 같은 이름이면 교체, 최대 5개 유지
      const filtered = state.presets.filter((p) => p.name !== cleanName);
      state.presets = [item, ...filtered].slice(0, PRESET_LIMIT);
      write(state);
      return { ...item, layers: { ...item.layers } };
    },

    deletePreset(id) {
      if (typeof id !== 'string') return false;
      const state = read();
      const before = state.presets.length;
      state.presets = state.presets.filter((p) => p.id !== id);
      if (state.presets.length !== before) {
        write(state);
        return true;
      }
      return false;
    },

    getMix(protocolId = 'default') {
      const state = read();
      const m = state.mixes[protocolId];
      return m ? { ...m, ...(m.layers ? { layers: { ...m.layers } } : {}) } : null;
    },

    saveMix(protocolId = 'default', mix = {}) {
      const state = read();
      state.mixes[protocolId] = { ...(state.mixes[protocolId] || {}), ...(isObj(mix) ? pickMix(mix) : {}) };
      write(state);
      return { ...state.mixes[protocolId] };
    },

    clearMix(protocolId = 'default') {
      const state = read();
      delete state.mixes[protocolId];
      write(state);
    },

    reset() {
      try {
        if (typeof store.removeItem === 'function') store.removeItem(STORAGE_KEY);
        else store.setItem(STORAGE_KEY, JSON.stringify(createDefaultState()));
      } catch (_) { /* 무시 */ }
    },
  };
}
