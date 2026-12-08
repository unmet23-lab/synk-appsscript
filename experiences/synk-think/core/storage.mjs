// SYNK Think 저장소
// - 기본으로 남기는 것은 주간 성취 카운터(세션 수, 좁힌 갈림길 수) 하나뿐이다.
// - 카드 본문과 브리프는 메모리에만 둔다. 사용자가 「이 기기에 임시 저장」을 누를 때만 카드 한 장을 7일 동안 남긴다.
// - sensitive_raw 표식이 서 있으면 모든 쓰기를 하드 차단한다(카운터 포함).
// - 손상된 값은 조용히 덮어쓰지 않고 오류 코드로 알린다. 「기록 모두 지우기」만이 지운다.

import { detectSensitive, SENSITIVE_FLAG } from './privacy-guard.mjs';

export const STORAGE_PREFIX = 'synk-think:';
export const WEEKLY_KEY = 'synk-think:v1:weekly';
export const TEMP_CARD_KEY = 'synk-think:v1:temp-card';
export const TEMP_CARD_TTL_MS = 7 * 24 * 60 * 60 * 1000;

// 월요일 시작 주 열쇠(이 기기 현지 날짜)
export function weekKey(date) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = (d.getDay() + 6) % 7; // 월=0
  d.setDate(d.getDate() - day);
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${dd}`;
}

const isStr = (v) => typeof v === 'string';

// 임시 저장 카드의 닫힌 모양. 어긋나면 손상으로 본다.
export function isCardShape(card) {
  if (!card || typeof card !== 'object') return false;
  if (!isStr(card.coreJudgment) || !isStr(card.aiPromptBrief)) return false;
  if (!Array.isArray(card.chosenTradeoffs) || !card.chosenTradeoffs.every((t) => t && isStr(t.question) && isStr(t.chosen) && isStr(t.gaveUp))) return false;
  if (!Array.isArray(card.openAssumptions) || !card.openAssumptions.every(isStr)) return false;
  return true;
}

function ok(value) { return { ok: true, value }; }
function fail(code) { return { ok: false, code }; }

export function createThinkStorage({ storage = null, now = () => new Date() } = {}) {
  let sensitiveFlag = null;
  const memory = { sessions: 0, forks: 0, week: null };

  function safeGet(key) {
    if (!storage) return fail('STORAGE_UNAVAILABLE');
    try { return ok(storage.getItem(key)); } catch (_) { return fail('STORAGE_UNAVAILABLE'); }
  }
  function guardedSet(key, value) {
    if (sensitiveFlag === SENSITIVE_FLAG) return fail('SENSITIVE_RAW_BLOCKED');
    if (!storage) return fail('STORAGE_UNAVAILABLE');
    try { storage.setItem(key, value); return ok(true); } catch (_) { return fail('STORAGE_UNAVAILABLE'); }
  }

  function readWeekly() {
    const wk = weekKey(now());
    const got = safeGet(WEEKLY_KEY);
    if (!got.ok) return { ...got, week: wk, sessions: 0, forks: 0 };
    if (got.value == null) return { ok: true, week: wk, sessions: 0, forks: 0 };
    let parsed;
    try { parsed = JSON.parse(got.value); } catch (_) { return { ok: false, code: 'STORAGE_CORRUPT', week: wk, sessions: 0, forks: 0 }; }
    const shapeOk = parsed && typeof parsed === 'object' && typeof parsed.week === 'string'
      && Number.isInteger(parsed.sessions) && parsed.sessions >= 0
      && Number.isInteger(parsed.forks) && parsed.forks >= 0
      && Object.keys(parsed).every((k) => ['week', 'sessions', 'forks'].includes(k));
    if (!shapeOk) return { ok: false, code: 'STORAGE_CORRUPT', week: wk, sessions: 0, forks: 0 };
    if (parsed.week !== wk) return { ok: true, week: wk, sessions: 0, forks: 0 };
    return { ok: true, week: wk, sessions: parsed.sessions, forks: parsed.forks };
  }

  return {
    get sensitiveFlag() { return sensitiveFlag; },

    // privacy-guard 결과를 그대로 받는다. sensitive_raw면 쓰기를 막는다.
    setSensitive(flag) {
      sensitiveFlag = flag === SENSITIVE_FLAG || flag === true ? SENSITIVE_FLAG : null;
    },

    readWeekly,

    // 화면에 보일 이번 주 숫자(저장 값 + 저장하지 못한 이번 탭의 숫자)
    displayWeekly() {
      const w = readWeekly();
      const extra = memory.week === w.week ? memory : { sessions: 0, forks: 0 };
      return { sessions: w.sessions + extra.sessions, forks: w.forks + extra.forks, week: w.week };
    },

    // 카드 한 장을 마칠 때 부른다. 숫자만 남긴다.
    recordSession({ forks = 0 } = {}) {
      const f = Number.isInteger(forks) && forks > 0 ? forks : 0;
      const w = readWeekly();
      if (sensitiveFlag === SENSITIVE_FLAG || !w.ok) {
        if (memory.week !== w.week) { memory.week = w.week; memory.sessions = 0; memory.forks = 0; }
        memory.sessions += 1;
        memory.forks += f;
        return fail(sensitiveFlag === SENSITIVE_FLAG ? 'SENSITIVE_RAW_BLOCKED' : w.code);
      }
      const next = { week: w.week, sessions: w.sessions + 1, forks: w.forks + f };
      const res = guardedSet(WEEKLY_KEY, JSON.stringify(next));
      if (res.ok) return ok(next);
      // 저장에 실패해도 이번 탭 숫자는 잃지 않는다(화면 주간 기록에 더해 보인다).
      if (memory.week !== w.week) { memory.week = w.week; memory.sessions = 0; memory.forks = 0; }
      memory.sessions += 1;
      memory.forks += f;
      return res;
    },

    // 「이 기기에 임시 저장」. 카드 내용을 다시 한 번 검사해 민감하면 막는다.
    saveTemporary(card) {
      if (sensitiveFlag === SENSITIVE_FLAG) return fail('SENSITIVE_RAW_BLOCKED');
      if (detectSensitive(card).sensitive) {
        sensitiveFlag = SENSITIVE_FLAG;
        return fail('SENSITIVE_RAW_BLOCKED');
      }
      const payload = { savedAt: now().getTime(), card };
      return guardedSet(TEMP_CARD_KEY, JSON.stringify(payload));
    },

    loadTemporary() {
      const got = safeGet(TEMP_CARD_KEY);
      if (!got.ok) return got;
      if (got.value == null) return ok(null);
      let parsed;
      try { parsed = JSON.parse(got.value); } catch (_) { return fail('STORAGE_CORRUPT'); }
      if (!parsed || typeof parsed.savedAt !== 'number' || !isCardShape(parsed.card)) return fail('STORAGE_CORRUPT');
      if (now().getTime() - parsed.savedAt > TEMP_CARD_TTL_MS) {
        try { storage.removeItem(TEMP_CARD_KEY); } catch (_) { /* 무시 */ }
        return ok(null);
      }
      return ok(parsed.card);
    },

    // 「기록 모두 지우기」: 이 앱이 남긴 열쇠를 모두 지우고 메모리 숫자도 0으로. 표식과 상관없이 늘 된다.
    clearAll() {
      memory.sessions = 0;
      memory.forks = 0;
      memory.week = null;
      sensitiveFlag = null;
      if (!storage) return fail('STORAGE_UNAVAILABLE');
      try {
        const keys = [];
        for (let i = 0; i < storage.length; i += 1) {
          const k = storage.key(i);
          if (typeof k === 'string' && k.startsWith(STORAGE_PREFIX)) keys.push(k);
        }
        for (const k of keys) storage.removeItem(k);
        return ok(keys.length);
      } catch (_) {
        return fail('STORAGE_UNAVAILABLE');
      }
    },
  };
}
