/* 영문 60초 진단(/en/diagnosis/)에서 넘어온 값 받기(따로 떼어 둔 모듈, app.js가 handoff.mjs?v=1로 정적으로 읽는다).
   core는 이름 묶음(import *)으로만 읽고, 이 파일에서 새로 쓰는 이름은 core에서 꺼내지 않는다(예전 판 core가 섞여도 깨지지 않게).

   새 주소: /en/studio/fit/#handoff=SYNK-XXXX-XXXX (주소 조각이라 서버 요청, Referer로 새지 않는다)
     - SYNK-… 서버 코드: POST HANDOFF_REDEEM_URL 로 서버에서 1회 꺼낸다. 409, 410이면 채우지 않는다.
       서버에 닿지 못하면 같은 탭 기록으로 채우지 않고 network-error를 돌려준다(연결된 뒤 다시 시도, 오프라인 이중 소비 차단).
     - LOCAL-… 임시 코드: 같은 탭 기록이 코드와 맞고 기한 안이면 한 번 쓰고 바로 지운다.
   진단 화면에서 철회한 코드는 공용 기록(synk.handoff.revoked.v1)에 남고, 그 코드로 채운 값은 이 화면이 지운다.
   예전 주소(?handoff=…, ?from=diagnosis&cat=…)도 읽는다. 주소를 정리할 때는 인계 칸만 지우고 utm_* 같은 측정 칸은 그대로 둔다.
   바깥 요청은 app.js가 fetch(HANDOFF_REDEEM_URL, …)로만 보낸다(공개 사본 허용 API 규칙). 이 모듈은 넘겨받은 fetchImpl만 부른다.
   기본 서버 주소는 아래 상수 그대로 둔다(미리보기 서버가 이 글자를 로컬 주소로 바꿔 끼운다). */
import * as core from './core.mjs?v=1';

export const HANDOFF_ENDPOINT = 'https://workspace.synk.im/api/public/handoff';
/** 서버에서 코드를 1회 꺼내는 주소(공개 사본 허용 API: app.js가 이 이름을 fetch 첫 인자로 그대로 넘긴다) */
export const HANDOFF_REDEEM_URL = 'https://workspace.synk.im/api/public/handoff/redeem';
/** 진단 화면이 철회한 코드를 다른 탭에 알리는 공용 기록(localStorage). 진단 쪽 handoff-client.mjs와 같은 이름 */
export const HANDOFF_REVOKED_KEY = 'synk.handoff.revoked.v1';
export const DIAGNOSIS_HANDOFF_KEY = 'synk.handoff.v1';
export const DIAGNOSIS_URL = '/en/diagnosis/';
/** 서버 계약의 받는 화면 이름은 한국어 화면과 같다 */
export const HANDOFF_TARGET = 'studio-fit';
export const REDEEM_TIMEOUT_MS = 8000;

const SERVER_CODE_RE = /^SYNK-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/;
const LOCAL_CODE_RE = /^LOCAL-[A-F0-9]{1,12}$/;
const MAX_AGE_MS = 7 * 86400000;
const PICK_KEYS = ['cat', 'ind', 'place', 'budget', 'feel'];
/** 예전 주소의 goal(진단 병목)이 가리키는 올릴 곳 */
const GOAL_PLACE = { ad: 'short', growth: 'multi' };
/** 주소에서 지울 인계 전용 칸(측정 칸 utm_* 등은 지우지 않는다) */
export const HANDOFF_PARAMS = ['handoff', 'from', 'goal', ...PICK_KEYS];

/* 진단 값 → 이 화면 칸. 진단 쪽 data.mjs(FIT_CAT, FIT_PLACE, FIT_BUDGET, FIT_BUDGET_BY_ROLE)와 같은 표(테스트가 대조) */
export const FIT_CAT = { store: 'space', brand: 'product', solo: 'brand', org: 'brand' };
export const FIT_PLACE = { ad: 'short', growth: 'multi', workflow: 'short', skill: 'short' };
export const FIT_BUDGET = { zero: 'b29', mid: 'b29', high: 'b149', undecided: 'unknown' };
export const FIT_BUDGET_BY_ROLE = { zero: { brand: 'b99' }, high: { org: 'b250' } };

/** 서버가 돌려준 진단 값(업종, 병목, 예산)을 이 화면의 cat, place, budget으로 바꾼다 */
export function fitPickOf(payload) {
  const p = payload && typeof payload === 'object' ? payload : {};
  return {
    cat: FIT_CAT[p.role] || null,
    place: FIT_PLACE[p.bottleneck] || null,
    budget: FIT_BUDGET_BY_ROLE[p.budget]?.[p.role] || FIT_BUDGET[p.budget] || 'unknown',
  };
}

const nowMs = (clock) => {
  const v = typeof clock === 'function' ? clock() : clock;
  const t = typeof v === 'number' ? v : Date.parse(v || '');
  return Number.isFinite(t) ? t : Date.now();
};

/** 이 화면 규칙으로 맞는 칸만 남긴다(업종은 넘어왔을 때만) */
function filterPick(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const clean = typeof core.cleanPick === 'function' ? core.cleanPick(src) : {};
  const out = {};
  for (const k of PICK_KEYS) {
    if (k === 'ind' && src.ind === undefined) continue;
    if (clean[k]) out[k] = clean[k];
  }
  return out;
}

const partsOf = (str, lead) => { const t = String(str || ''); return (t.startsWith(lead) ? t.slice(1) : t).split('&').filter(Boolean); };
const keyOf = (part) => { try { return decodeURIComponent(part.split('=')[0].replace(/\+/g, ' ')); } catch { return part.split('=')[0]; } };
const valueOf = (part) => { try { return decodeURIComponent((part.split('=')[1] || '').replace(/\+/g, ' ')); } catch { return ''; } };

/** 주소 조각(#handoff=) 먼저, 없으면 예전 주소의 ?handoff= 를 읽는다. present: 인계 칸이 있었는지 */
export function readHandoffCode({ hash = '', search = '' } = {}) {
  const fromHash = partsOf(hash, '#').find((x) => keyOf(x) === 'handoff');
  const fromSearch = partsOf(search, '?').find((x) => keyOf(x) === 'handoff');
  const part = fromHash ?? fromSearch;
  if (part === undefined) return { present: false, code: '', from: '' };
  const raw = valueOf(part).trim().toUpperCase();
  const code = SERVER_CODE_RE.test(raw) || LOCAL_CODE_RE.test(raw) ? raw : '';
  return { present: true, code, from: fromHash !== undefined ? 'hash' : 'search' };
}

/**
 * 인계 칸만 지운 주소(경로 + 남은 검색 칸 + 남은 조각). utm_* 등 다른 칸은 글자 그대로 둔다.
 * 진단에서 온 주소(handoff 또는 from=diagnosis)일 때만 cat, place 같은 칸도 지운다.
 */
export function cleanHandoffUrl({ pathname = '/', search = '', hash = '' } = {}) {
  const sParts = partsOf(search, '?');
  const hParts = partsOf(hash, '#');
  const fromDiag = sParts.some((x) => keyOf(x) === 'handoff' || (keyOf(x) === 'from' && valueOf(x) === 'diagnosis'));
  const keptS = sParts.filter((x) => (fromDiag ? !HANDOFF_PARAMS.includes(keyOf(x)) : keyOf(x) !== 'handoff'));
  const keptH = hParts.filter((x) => keyOf(x) !== 'handoff');
  return `${pathname}${keptS.length ? `?${keptS.join('&')}` : ''}${keptH.length ? `#${keptH.join('&')}` : ''}`;
}

function readRecord(storage, code, now) {
  if (!code || !storage || typeof storage.getItem !== 'function') return null;
  try {
    const rec = JSON.parse(storage.getItem(DIAGNOSIS_HANDOFF_KEY) || 'null');
    if (!rec || rec.code !== code) return null;
    const at = Date.parse(rec.expiresAt || '') || (Date.parse(rec.savedAt || '') + MAX_AGE_MS);
    if (!Number.isFinite(at) || now >= at) return null;
    if (rec.fit && typeof rec.fit === 'object') return rec.fit;
    return rec.payload && typeof rec.payload === 'object' ? fitPickOf(rec.payload) : null;
  } catch { return null; }
}

/** 같은 탭 기록이 이 코드의 것이면 지운다(다 쓴 기록, 거부된 기록, 기한 지난 기록) */
function consumeRecord(storage, code) {
  if (!code || !storage) return;
  try {
    const rec = JSON.parse(storage.getItem(DIAGNOSIS_HANDOFF_KEY) || 'null');
    if (rec && rec.code === code) storage.removeItem(DIAGNOSIS_HANDOFF_KEY);
  } catch {
    try { storage.removeItem(DIAGNOSIS_HANDOFF_KEY); } catch { /* 막힌 저장소 */ }
  }
}

/**
 * 철회 공용 기록을 읽을 저장소(브라우저 공용 저장소). 이 화면은 여기서 철회된 코드 목록을 읽기만 하고 아무것도 쓰지 않는다
 * (고른 값은 늘 이 창의 sessionStorage에만 둔다). 막혀 있으면 null.
 */
export function revokedStore() {
  try { return typeof window !== 'undefined' ? window.localStorage : null; } catch { return null; }
}

/** 진단 화면에서 철회한 코드인지(공용 기록 synk.handoff.revoked.v1) */
export function isRevokedCode(storage, code) {
  if (!code || !storage || typeof storage.getItem !== 'function') return false;
  try {
    const list = JSON.parse(storage.getItem(HANDOFF_REVOKED_KEY) || '[]');
    return Array.isArray(list) && list.some((x) => x && x.code === code);
  } catch { return false; }
}

/** 고른 값이 철회된 코드에서 온 것인지(저장된 sourceHandoffCode 기준) */
export const handoffRevoked = (state, storage) => Boolean(state?.sourceHandoffCode) && isRevokedCode(storage, state.sourceHandoffCode);

/**
 * 진단에서 넘어온 값(서버에 묻지 않는 읽기). 예전 주소의 ?from=diagnosis&cat=… 값을 이 화면 규칙으로 거른다.
 * 같은 탭 기록은 읽기만 하고 지우지 않는다(서버 코드 소비는 redeemDiagnosisHandoff가 맡는다).
 */
export function parseDiagnosisHandoff(search, storage = null, now = Date.now(), hash = '') {
  const { present, code } = readHandoffCode({ hash, search });
  let params;
  try { params = new URLSearchParams(typeof search === 'string' ? search : ''); } catch { return null; }
  if (!code && params.get('from') !== 'diagnosis') return present ? { code: '', source: 'query', pick: {} } : null;
  const fromStore = readRecord(storage, code, nowMs(now));
  const raw = { ...(fromStore || {}) };
  const goalPlace = GOAL_PLACE[params.get('goal')];
  if (goalPlace && !raw.place) raw.place = goalPlace;
  for (const k of PICK_KEYS) { const v = params.get(k); if (v) raw[k] = v; }
  return { code, source: fromStore ? 'storage' : 'query', pick: filterPick(raw) };
}

/** 넘어온 값을 지금 고른 값 위에 얹는다(넘어온 칸만 바꾸고 나머지는 그대로) */
export function applyDiagnosisHandoff(pick, handoff) {
  const merged = { ...(pick || {}), ...(handoff?.pick || {}) };
  return typeof core.cleanPick === 'function' ? core.cleanPick(merged) : merged;
}

/** fetchImpl이 없으면(바깥 요청을 넘겨받지 못함) 서버에 닿지 못한 것으로 본다 */
async function postJson(fetchImpl, url, body, timeoutMs) {
  if (typeof fetchImpl !== 'function') return null;
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
  try {
    const init = {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      body: JSON.stringify(body),
      signal: ctrl?.signal,
    };
    const res = await fetchImpl(url, init);
    let json = null;
    try { json = await res.json(); } catch { json = null; }
    return { status: res.status, ok: res.ok === true, json };
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** 값을 채우지 않는 결과(빈 칸으로 두거나, 이미 고른 값은 그대로 둔다) */
export const EMPTY_STATUSES = ['consumed', 'gone', 'rejected', 'invalid', 'local-missing', 'network-error', 'rate-limited'];
/** 결과가 확정돼 주소의 #handoff= 를 지워도 되는 상태(network-error, rate-limited는 남겨 두고 연결된 뒤 다시 시도한다) */
export const SETTLED_STATUSES = ['redeemed', 'local', 'consumed', 'gone', 'rejected', 'invalid', 'local-missing'];

/**
 * 진단 인계 코드를 1회 소비한다. 인계 칸이 없으면 null.
 * fetchImpl: 바깥 요청(app.js가 fetch(HANDOFF_REDEEM_URL, …)로 넘긴다). 없으면 서버에 닿지 못한 것으로 본다.
 * revokedStorage: 철회 공용 기록을 읽을 저장소(localStorage). 철회된 코드는 서버에 묻지 않고 gone.
 * 돌려주는 값: { code, status, source: 'server' | 'storage' | 'none', pick, settled }
 *   status: redeemed(서버에서 꺼냄), consumed(409), gone(410, 철회 기록), rejected(그 밖의 4xx),
 *           rate-limited(429: 잠시 뒤 다시 시도), network-error(서버에 닿지 못함: 같은 탭 기록으로 채우지 않는다), local(임시 코드 적용), local-missing, invalid
 *   settled: 주소를 정리해도 되는지(SETTLED_STATUSES)
 */
export async function redeemDiagnosisHandoff({
  hash = '', search = '', storage = null, fetchImpl = null, endpoint = HANDOFF_ENDPOINT, clock = null,
  timeoutMs = REDEEM_TIMEOUT_MS, revokedStorage = null,
} = {}) {
  const out = await redeemOnce({ hash, search, storage, fetchImpl, endpoint, clock, timeoutMs, revokedStorage });
  return out && { ...out, settled: SETTLED_STATUSES.includes(out.status) };
}

async function redeemOnce({ hash, search, storage, fetchImpl, endpoint, clock, timeoutMs, revokedStorage }) {
  const { present, code } = readHandoffCode({ hash, search });
  if (!present) return null;
  const now = nowMs(clock);
  const empty = (status) => ({ code, status, source: 'none', pick: {} });
  if (!code) return empty('invalid');
  if (isRevokedCode(revokedStorage, code)) {
    consumeRecord(storage, code);
    return empty('gone');
  }

  if (LOCAL_CODE_RE.test(code)) {
    const fit = readRecord(storage, code, now);
    consumeRecord(storage, code);
    return fit ? { code, status: 'local', source: 'storage', pick: filterPick(fit) } : empty('local-missing');
  }

  const url = endpoint ? `${String(endpoint).replace(/\/+$/, '')}/redeem` : HANDOFF_REDEEM_URL;
  const res = await postJson(fetchImpl, url, { handoffCode: code, targetService: HANDOFF_TARGET }, timeoutMs);
  if (res && res.ok && res.json && res.json.ok === true && res.json.payload && typeof res.json.payload === 'object') {
    consumeRecord(storage, code);
    return { code, status: 'redeemed', source: 'server', pick: filterPick(fitPickOf(res.json.payload)) };
  }
  if (res && (res.status === 409 || res.status === 410)) {
    // 이미 쓴 코드, 만료, 철회: 같은 탭 기록이 있어도 절대 채우지 않는다
    consumeRecord(storage, code);
    return empty(res.status === 409 ? 'consumed' : 'gone');
  }
  // 요청이 몰림: 코드는 아직 살아 있으니 기록과 주소를 남겨 잠시 뒤 다시 시도하게 한다
  if (res && res.status === 429) return empty('rate-limited');
  if (res && res.status >= 400 && res.status < 500 && res.status !== 408) {
    consumeRecord(storage, code);
    return empty('rejected');
  }
  // 서버에 닿지 못함(네트워크, 시간 초과, 5xx, HTML 200 같은 온전하지 않은 답): 서버 코드는 서버만 1회 소비를 보장하므로
  // 같은 탭 기록으로 채우지 않고(오프라인 이중 소비 차단) 기록도 지우지 않는다. 연결된 뒤 다시 열면 서버에서 꺼낸다.
  return empty('network-error');
}
