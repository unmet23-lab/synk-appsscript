'use strict';

const {codexWindows} = require('./subscription-common.cjs');

const SERVICES = new Map([['claude', 'claude'], ['openai', 'gpt'], ['gemini', 'gemini']]);
const MAX_OBSERVATION_AGE_MS = 60_000;
const AUTH_CODES = new Set(['authentication_error', 'invalid_token', 'token_expired', 'unauthenticated']);
const RFC3339 = /^(\d{4}-\d{2}-\d{2})T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/i;

function timestamp(value) {
  return Number.isSafeInteger(value) && value >= 0 && value <= 8.64e15 ? value : null;
}

function status(kind, observedAt = null, resetAt = null) {
  return {kind, observedAt, resetAt};
}

function parseResetTimestamp(text) {
  if (typeof text !== 'string') return null;
  const match = RFC3339.exec(text);
  if (!match || match[0] !== text) return null;
  // Date.parse는 없는 2월 30일을 3월로 넘긴다. 오프셋을 적용하기 전 달력 날짜를 확인한다.
  const calendarDate = new Date(match[1] + 'T00:00:00Z');
  if (!Number.isFinite(calendarDate.getTime()) || calendarDate.toISOString().slice(0, 10) !== match[1]) return null;
  return timestamp(Date.parse(text));
}

// /usage의 원본에서 같은 응답에 딸린 Gemini 묶음만 대조한다. 계정판 숫자는 소수 첫째 자리까지 반올림한다.
function geminiWindows(groups, live) {
  if (!Array.isArray(groups)) return null;
  const candidates = groups.filter(group => /^gemini(?: models?)?$/i.test(group?.name));
  if (candidates.length !== 1 || !Array.isArray(candidates[0].buckets)) return null;
  const windows = [];
  for (const [slot, name] of [['session', '5h'], ['weekly', 'weekly']]) {
    const matches = candidates[0].buckets.filter(bucket => bucket?.window === name);
    const display = live[slot];
    if (!matches.length && display == null) continue;
    if (matches.length !== 1 || !display) return null;
    const {remaining_fraction: left, reset_time: isoTime} = matches[0];
    if (!Number.isFinite(left) || left < 0 || left > 1) return null;
    const percent = Math.round((1 - left) * 1000) / 10;
    if (display.usedPercent !== percent) return null;
    // 빈 창에서는 기존 reader도 움직이는 재설정 시각을 버린다.
    const parsedReset = isoTime == null ? null : parseResetTimestamp(isoTime);
    if (isoTime != null && parsedReset === null) return null;
    const resetAt = left === 1 ? null : parsedReset;
    if (resetAt !== (display.resetsAt ?? null)) return null;
    windows.push({slot, exhausted: left === 0, resetAt});
  }
  return windows;
}

function subscriptionWindows(live) {
  const windows = [];
  for (const slot of ['session', 'weekly']) {
    const window = live[slot];
    if (window == null) continue;
    const {usedPercent, resetsAt} = window;
    if (!Number.isFinite(usedPercent) || usedPercent < 0 || usedPercent > 100) return null;
    const resetAt = timestamp(resetsAt);
    if (resetsAt != null && resetAt === null) return null;
    windows.push({slot, exhausted: usedPercent === 100, resetAt});
  }
  return windows;
}

function matchesCodexSnapshot(raw, live) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return false;
  const originals = [raw.primary, raw.secondary].filter(window => window != null);
  const slots = new Set();
  for (const window of originals) {
    const {usedPercent, windowDurationMins, resetsAt} = window;
    if (!Number.isFinite(usedPercent) || usedPercent < 0 || usedPercent > 100
        || !Number.isSafeInteger(windowDurationMins) || windowDurationMins <= 0) return false;
    if (resetsAt != null) {
      const reset = typeof resetsAt === 'number'
        ? timestamp(resetsAt < 1e12 ? resetsAt * 1000 : resetsAt)
        : parseResetTimestamp(resetsAt);
      if (reset === null) return false;
    }
    const slot = windowDurationMins >= 6 * 1440 ? 'weekly' : 'session';
    if (slots.has(slot)) return false;
    slots.add(slot);
  }
  // Codex의 primary/secondary 순서는 고정되지 않고, 빈 창의 이동 시각은 기존 판독기가 비운다.
  const parsed = codexWindows(raw, live.readAt);
  for (const slot of ['weekly', 'session']) {
    const expected = parsed[slot];
    const display = live[slot];
    if (!expected && display == null) continue;
    if (!expected || !display || expected.usedPercent !== display.usedPercent
        || expected.resetsAt !== (display.resetsAt ?? null)
        || (display.windowMins != null && expected.windowMins !== display.windowMins)) return false;
  }
  return (raw.rateLimitReachedType ?? null) === (live.reached ?? null);
}

// 신뢰된 주 프로세스가 같은 회원과 구독 계정의 실제 조회 결과를 전달한다.
// 기존 구독 행의 service를 사용하며 raw adapter.read() 결과에는 호출자가 그 값을 붙인다.
function normalizeSubscriptionStatus({provider, observation, now = Date.now(), requiredWindows = [], includeWindows = false} = {}) {
  if (!SERVICES.has(provider) || observation?.service !== SERVICES.get(provider) || timestamp(now) === null) {
    return status('unknown');
  }
  const {state, stateAt, source, loginUntil, live, error} = observation;
  if (source !== undefined && source !== 'auto') return status('unknown');
  const stateTime = timestamp(stateAt);
  // applyRead는 로그인 실패나 조회 오류 때 직전 live를 그대로 둔다. 오류를 먼저 처리한다.
  const httpStatuses = [observation.httpStatus, observation.status, observation.statusCode, error?.status, error?.statusCode];
  if (state === 'needs-login' || state === 'elsewhere' || httpStatuses.some(code => code === 401 || code === 403)
      || AUTH_CODES.has(error?.code) || AUTH_CODES.has(observation.code)
      || (timestamp(loginUntil) !== null && loginUntil <= now)) {
    return status('auth', stateTime);
  }
  if (observation.transportOk === false || error != null || observation.code != null || state === 'error' || httpStatuses.some(code => code != null && code !== 200)) {
    return status('transient', stateTime);
  }
  if (observation.transportOk !== true || state !== 'ok' || (loginUntil != null && timestamp(loginUntil) === null)) return status('unknown');
  const observedAt = timestamp(live?.readAt);
  if (observedAt === null || observedAt > now || now - observedAt > MAX_OBSERVATION_AGE_MS) {
    return status('unknown', observedAt);
  }

  const windows = provider === 'gemini'
    ? geminiWindows(observation.geminiGroups, live)
    : subscriptionWindows(live);
  if (!windows?.length) return status('unknown', observedAt);
  const hasCodexSnapshot = provider === 'openai' && Object.hasOwn(observation, 'codexSnapshot');
  if (hasCodexSnapshot && !matchesCodexSnapshot(observation.codexSnapshot, live)) return status('unknown', observedAt);
  // 지난 창을 다음 주기의 증거로 쓰지 않는다. 다음 조회에서 새 창을 확인한다.
  if (windows.some(w => (w.resetAt !== null && w.resetAt <= now) || (w.exhausted && w.resetAt === null))) {
    return status('unknown', observedAt);
  }
  const exhausted = windows.filter(window => window.exhausted);
  if (exhausted.length) {
    const result = status('exhausted', observedAt, Math.max(...exhausted.map(w => w.resetAt)));
    if (includeWindows === true) result.exhaustedWindows = exhausted.map(window => window.slot);
    return result;
  }
  // 이전에 소진된 창이 이번 응답에서 아예 빠진 것은 그 창의 정상 확인이 아니다.
  if (!Array.isArray(requiredWindows) || !requiredWindows.every(slot => windows.some(window => window.slot === slot))) {
    return status('unknown', observedAt);
  }
  if (provider === 'openai' && live.reached) return status('unknown', observedAt);
  // 기존 codexWindows는 null과 빈 문자열도 Number()로 0으로 읽는다.
  if (provider === 'openai' && !hasCodexSnapshot && requiredWindows.some(slot => live[slot].usedPercent === 0)) {
    return status('unknown', observedAt);
  }
  return status('healthy', observedAt);
}

module.exports = {normalizeSubscriptionStatus};
