/* 일회용 이어받기 코드 받기, 철회. 서버(POST /api/public/handoff)가 답하지 않으면 화면을 깨지 않고
   이 브라우저에 임시 기록을 남겨 다시 고를 일이 없게 한다(local-fallback).
   기본 서버 주소는 아래 상수 그대로 둔다(미리보기 서버가 이 글자를 로컬 주소로 바꿔 끼운다).
   한국어와 영문 화면이 함께 쓰는 정본이다. 언어마다 다른 글, 주소, 흐름 값은 data.mjs에만 두고,
   고친 뒤 node experiences/boss-diagnosis/sync-en.mjs로 영문 폴더에 옮긴다. */
import { HANDOFF_SESSION_KEY, FLOW } from './data.mjs?v=5';

export const HANDOFF_ENDPOINT = 'https://workspace.synk.im/api/public/handoff';
/** 철회 주소. 공개 사본 검사(허용API)가 이 글자 그대로의 const만 바깥 fetch 주소로 인정한다 */
export const HANDOFF_WITHDRAW_URL = 'https://workspace.synk.im/api/public/handoff/withdraw';
export const HANDOFF_TIMEOUT_MS = 8000;
export const HANDOFF_DAYS = 7;
const CODE_RE = /^SYNK-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/;
const HEX64 = /^[a-f0-9]{64}$/i;
/**
 * 서버에 기록이 남지 않았다는 뜻의 철회 응답(없음, 만료, 철회됨).
 * 403(철회 확인 값 불일치)은 넣지 않는다: 서버 기록은 그대로 살아 있을 수 있으므로 failed로 정직하게 알린다.
 */
const GONE_STATUSES = [404, 410];
/** 다른 탭(/studio/fit/, /en/studio/fit/)에 「이 코드는 철회됐다」를 알리는 공용 기록(localStorage). 코드만 담고 답변은 담지 않는다 */
export const HANDOFF_REVOKED_KEY = 'synk.handoff.revoked.v1';
const REVOKED_LIMIT = 50;
const REVOKED_KEEP_MS = 8 * 86400000;

const nowIso = (clock) => {
  const v = typeof clock === 'function' ? clock() : null;
  const t = typeof v === 'number' ? v : Date.parse(v || '');
  return Number.isFinite(t) ? new Date(t).toISOString() : new Date().toISOString();
};
const plusDays = (iso, days) => new Date(Date.parse(iso) + days * 86400000).toISOString();
const trimEnd = (url) => String(url || HANDOFF_ENDPOINT).replace(/\/+$/, '');

function safeSet(storage, key, value) {
  if (!storage) return false;
  try { storage.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
}

/**
 * 시간 제한이 있는 요청. fetchImpl을 주지 않으면 보내지 않고 null을 돌려준다(이 모듈은 전역 요청 함수를 직접 쓰지 않는다.
 * 화면은 허용된 주소 상수로 직접 부르는 함수를 넘긴다). 실패는 예외 대신 null(바깥 신호로 멈췄으면 { aborted: true }).
 * JSON이 아닌 답(HTML 200 쪽 등)은 json: null.
 */
async function post(fetchImpl, url, body, timeoutMs, signal = null) {
  if (typeof fetchImpl !== 'function') return null;
  if (signal?.aborted) return { aborted: true };
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
  const onAbort = () => ctrl?.abort();
  signal?.addEventListener?.('abort', onAbort);
  try {
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      body: JSON.stringify(body),
      signal: ctrl?.signal,
    });
    let json = null;
    try { json = await res.json(); } catch { json = null; }
    if (signal?.aborted) return { aborted: true };
    return { status: res.status, ok: res.ok === true, json };
  } catch {
    return signal?.aborted ? { aborted: true } : null;
  } finally {
    if (timer) clearTimeout(timer);
    signal?.removeEventListener?.('abort', onAbort);
  }
}

const msOf = (clock) => Date.parse(nowIso(clock));

/** 코드, 철회 토큰 모양만 본다(복구 철회용: 상태와 상관없이 철회 요청을 보낼 수 있는지) */
const hasCodeAndToken = (res) => Boolean(res && res.ok && res.json && res.json.ok === true
  && CODE_RE.test(res.json.handoffCode || '') && HEX64.test(res.json.withdrawToken || ''));

/**
 * 서버가 준 코드 답이 「지금 쓸 수 있는 새 코드」인지: 200대 + JSON + ok + 코드 형식 + 철회 토큰 64자,
 * 그리고 status가 있으면 반드시 'active'이고 expiresAt이 지금보다 뒤여야 한다
 * (같은 요청 번호로 다시 물었을 때 돌아오는 withdrawn, expired, consumed 기록을 새 코드로 오인하지 않는다).
 */
export function validIssue(res, now = Date.now()) {
  if (!hasCodeAndToken(res)) return false;
  const { status, expiresAt } = res.json;
  const exp = Date.parse(expiresAt || '');
  if (status !== undefined && status !== null) return status === 'active' && Number.isFinite(exp) && exp > now;
  if (expiresAt !== undefined && expiresAt !== null) return Number.isFinite(exp) && exp > now;
  return true;
}

/** 같은 탭 이어받기 기록이 이 코드들 가운데 하나의 것일 때만 지운다(지금 쓰는 다른 코드, LOCAL 기록은 건드리지 않는다) */
export function clearSessionIfMatchCode(storage, codes) {
  if (!storage) return true;
  const list = (Array.isArray(codes) ? codes : [codes]).filter(Boolean);
  if (!list.length) return true;
  try {
    const cur = JSON.parse(storage.getItem(HANDOFF_SESSION_KEY) || 'null');
    if (!cur || !list.includes(cur.code)) return true;
    storage.removeItem(HANDOFF_SESSION_KEY);
    return true;
  } catch {
    return false;
  }
}

/** 철회된 코드 목록(만료 정리, 최근 50건) */
export function readRevoked(storage, now = Date.now()) {
  try {
    const list = JSON.parse(storage?.getItem(HANDOFF_REVOKED_KEY) || '[]');
    if (!Array.isArray(list)) return [];
    return list.filter((x) => x && typeof x.code === 'string' && Number.isFinite(Date.parse(x.at || '')) && now - Date.parse(x.at) < REVOKED_KEEP_MS)
      .slice(-REVOKED_LIMIT);
  } catch { return []; }
}

/** 철회된 코드를 공용 기록에 남긴다(다른 탭의 storage 이벤트로 /studio/fit/과 /en/studio/fit/이 인계 값을 지운다). 적었으면 true */
export function markRevoked(storage, codes, clock = null) {
  if (!storage) return false;
  const list = (Array.isArray(codes) ? codes : [codes]).filter((c) => typeof c === 'string' && c);
  if (!list.length) return false;
  const at = nowIso(clock);
  const kept = readRevoked(storage, Date.parse(at)).filter((x) => !list.includes(x.code));
  return safeSet(storage, HANDOFF_REVOKED_KEY, [...kept, ...list.map((code) => ({ code, at }))].slice(-REVOKED_LIMIT));
}

/**
 * 같은 탭 이어받기 기록을 쓴다. 이미 같은 코드 기록이 있으면 그대로 둔다.
 * 철회를 시도했거나(cleared) 이미 다음 화면으로 넘어간 코드(used)는 다시 쓰지 않는다.
 * 돌려주는 값: { sessionSaved }: 실제로 같은 탭 기록이 남아 있는지(sessionStorage가 막혔으면 false)
 */
export function writeSessionRecord(storage, hnd, hp) {
  if (!hnd || hnd.cleared || hnd.used || !hp) return { sessionSaved: false };
  const code = hnd.mode === 'server' ? hnd.handoffCode : hnd.localToken;
  if (!code || !storage) return { sessionSaved: false };
  try {
    const cur = JSON.parse(storage.getItem(HANDOFF_SESSION_KEY) || 'null');
    if (cur && cur.code === code) return { sessionSaved: true };
    storage.setItem(HANDOFF_SESSION_KEY, JSON.stringify({
      code, snapshotHash: hp.snapshotHash, savedAt: hnd.savedAt, expiresAt: hnd.expiresAt, fit: hp.fitPick,
      ...(hnd.mode === 'local-fallback' ? { payload: hp.payload } : {}),
    }));
    const back = JSON.parse(storage.getItem(HANDOFF_SESSION_KEY) || 'null');
    return { sessionSaved: Boolean(back && back.code === code) };
  } catch {
    return { sessionSaved: false };
  }
}

/** 임시 기록 열쇠: 스냅숏 해시 앞자리(같은 고른 값이면 같은 열쇠) */
export const localTokenOf = (snapshotHash) => `LOCAL-${String(snapshotHash || '').slice(0, 12).toUpperCase() || '0'}`;

/** 서버로 보내는 몸통(같은 요청 번호로 다시 보낼 때도 같은 모양) */
export function handoffRequestBody({ payload, allowedFields, snapshotHash, sourceService, targetService, purpose, consentVersion, idempotencyKey }) {
  return { sourceService, targetService, purpose, allowedFields, payload, snapshotHash, consentAccepted: true, consentVersion, idempotencyKey };
}

/**
 * 이어받기 코드 요청.
 * 성공: { mode: 'server', savedAt, handoffCode, withdrawToken, expiresAt, consentId }
 * 네트워크 오류, 시간 초과, 5xx, 오프라인, 알 수 없는 답: { mode: 'local-fallback', localToken, savedAt, expiresAt, payload, reason, pendingRecovery? }
 *   pendingRecovery: 서버에 실제로 만들어졌을지 모르는 경우(답만 잃음)에 같은 요청 번호로 다시 물어 철회하기 위한 값.
 * 바깥 signal로 멈추면: { mode: 'aborted', pendingRecovery }
 */
export async function requestHandoff({
  endpoint = HANDOFF_ENDPOINT, payload, allowedFields, snapshotHash, sourceService, targetService, purpose, consentVersion,
  idempotencyKey, fetchImpl = null, storage = null, clock = null, timeoutMs = HANDOFF_TIMEOUT_MS, online = true, extra = null,
  signal = null,
} = {}) {
  const requestBody = handoffRequestBody({ payload, allowedFields, snapshotHash, sourceService, targetService, purpose, consentVersion, idempotencyKey });
  let reason = 'offline';
  let sent = false;
  if (online !== false) {
    const res = await post(fetchImpl, trimEnd(endpoint), requestBody, timeoutMs, signal);
    sent = typeof fetchImpl === 'function';
    if (res?.aborted) return { mode: 'aborted', pendingRecovery: { idempotencyKey, requestBody } };
    if (!res) reason = 'network';
    else if (validIssue(res, msOf(clock))) {
      const savedAt = nowIso(clock);
      const out = {
        mode: 'server',
        savedAt,
        handoffCode: res.json.handoffCode,
        withdrawToken: res.json.withdrawToken,
        expiresAt: String(res.json.expiresAt || plusDays(savedAt, HANDOFF_DAYS)),
        consentId: String(res.json.consentId || ''),
      };
      out.sessionSaved = safeSet(storage, HANDOFF_SESSION_KEY, { code: out.handoffCode, snapshotHash, savedAt, expiresAt: out.expiresAt, ...(extra || {}) });
      return out;
    } else if (hasCodeAndToken(res)) {
      // 같은 요청 번호에 이미 끝난(철회, 만료, 사용) 기록이 돌아옴: 새 코드가 아니다. 화면이 새 요청 번호로 다시 받는다
      reason = 'stale';
    } else reason = res.status >= 500 ? 'server-error' : res.status >= 400 ? 'rejected' : 'bad-response';
  }
  const savedAt = nowIso(clock);
  const expiresAt = plusDays(savedAt, HANDOFF_DAYS);
  const localToken = localTokenOf(snapshotHash);
  const sessionSaved = safeSet(storage, HANDOFF_SESSION_KEY, { code: localToken, snapshotHash, savedAt, expiresAt, payload, ...(extra || {}) });
  const out = { mode: 'local-fallback', localToken, savedAt, expiresAt, payload, reason, sessionSaved };
  // 4xx 거절, 끝난 기록(stale)과 보내지도 않은 경우(오프라인)만 서버에 살아 있는 것이 없다고 본다
  if (sent && reason !== 'rejected' && reason !== 'stale') out.pendingRecovery = { idempotencyKey, requestBody };
  return out;
}

async function withdrawByToken(fetchImpl, base, handoffCode, withdrawToken, timeoutMs) {
  const res = await post(fetchImpl, `${base}/withdraw`, { handoffCode, withdrawToken }, timeoutMs);
  if (res && res.ok && res.json && res.json.ok === true && res.json.withdrawn === true) return 'withdrawn';
  if (res && GONE_STATUSES.includes(res.status)) return 'already_gone';
  return 'failed';
}

/**
 * 동의 철회: 이 브라우저 임시 기록 삭제 + 서버 기록 철회.
 *  - 코드 + 철회 토큰이 있으면 바로 POST /withdraw.
 *  - 없고 pendingRecovery가 있으면 같은 요청 번호로 한 번 더 물어(멱등) 코드, 토큰을 되찾은 뒤 바로 철회한다.
 *  - SYNK 서버 코드인데 철회 토큰이 비었거나 모양이 틀리고 되찾을 값도 없으면 철회 요청을 보낼 수 없으므로 failed.
 * 같은 탭 기록(HANDOFF_SESSION_KEY)은 철회 대상 코드(handoffCode, localToken, 되찾은 코드)와 정확히 같을 때만 지운다.
 * 돌려주는 값: { localCleared, server: 'withdrawn' | 'already_gone' | 'skipped' | 'failed', recovered?, handoffCode?, reason? }
 *   withdrawn: 서버가 ok, withdrawn: true로 답함 / already_gone: 404, 410(서버에 남은 기록 없음)
 *   skipped: 서버에 보낸 적 없음(임시 기록만) / failed: 서버에 닿지 못했거나 403, 답이 온전하지 않음, 토큰 없음(다시 시도)
 */
export async function withdrawHandoff({
  endpoint = HANDOFF_ENDPOINT, handoffCode, withdrawToken, localToken = '', pendingRecovery = null, fetchImpl = null, storage = null,
  timeoutMs = HANDOFF_TIMEOUT_MS,
} = {}) {
  let localCleared = clearSessionIfMatchCode(storage, [handoffCode, localToken]);
  const base = trimEnd(endpoint);
  const serverCode = CODE_RE.test(handoffCode || '');
  if (serverCode && HEX64.test(withdrawToken || '')) {
    return { localCleared, server: await withdrawByToken(fetchImpl, base, handoffCode, withdrawToken, timeoutMs) };
  }
  if (pendingRecovery && pendingRecovery.requestBody && pendingRecovery.idempotencyKey) {
    const body = { ...pendingRecovery.requestBody, idempotencyKey: pendingRecovery.idempotencyKey };
    const res = await post(fetchImpl, base, body, timeoutMs);
    if (!res || res.status >= 500 || res.status === 429) return { localCleared, server: 'failed', recovered: false };
    if (hasCodeAndToken(res)) {
      // 되찾은 코드가 이미 끝난 상태여도 철회 요청은 보낸다(서버가 멱등으로 답한다)
      const server = await withdrawByToken(fetchImpl, base, res.json.handoffCode, res.json.withdrawToken, timeoutMs);
      localCleared = clearSessionIfMatchCode(storage, res.json.handoffCode) && localCleared;
      return { localCleared, server, recovered: true, handoffCode: res.json.handoffCode };
    }
    // 서버가 이 요청으로 만든 기록이 없다고 보는 답. anyRejectIsGone이면 모든 4xx, 아니면 404, 410과 내용 거절(400, 422)만이다
    // (403, 408, 409 같은 그 밖의 4xx는 기록이 살아 있을 수 있어 failed)
    const gone = FLOW.anyRejectIsGone ? res.status >= 400 && res.status < 500 : [...GONE_STATUSES, 400, 422].includes(res.status);
    if (gone) return { localCleared, server: 'already_gone', recovered: false };
    return { localCleared, server: 'failed', recovered: false };
  }
  // 서버 코드인데 철회 토큰이 없음: 서버 기록이 살아 있을 수 있으므로 성공으로 보이지 않는다
  if (serverCode) return { localCleared, server: 'failed', reason: 'missing-token' };
  return { localCleared, server: 'skipped' };
}
