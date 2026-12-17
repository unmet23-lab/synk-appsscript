'use strict';
// 솔리오 「내 모티프」 서버 동기화 클라이언트(설계서 2-3절 · CA1 · CA12 · CA17). main 쪽 호스트(solio-motif-desktop.cjs)만 부른다.
// - solio-feedback.cjs와 같은 통신 계약: 고정 주소, redirect error, credentials omit, 15초 제한, 응답 4 MiB 상한.
// - 토큰을 받기 앞뒤로 같은 로그인({ id, generation })인지 본다. 도중에 로그아웃 · 계정 전환이 있으면 보내지 않는다.
// - 서버 오류는 정해진 코드표로만 옮기고, 원본 오류 · 토큰 · 본문은 돌려주지도 기록하지도 않는다.

const DEFAULT_BASE_URL = 'https://workspace.synk.im/api/native/solio/motif';
const TIMEOUT_MS = 15_000;
const MAX_RESPONSE_BYTES = 4 * 1024 * 1024;
const MAX_TOKEN = 16384;
const COMPARTMENTS = Object.freeze(['personal', 'company']);

// 서버 code → 앱 code(CA17). 표에 없는 조합은 잠시 보낼 수 없음(NETWORK)이다.
const PASS_THROUGH = Object.freeze([
  'COMPANY_ACCESS_REVOKED',
  'WIPE_EPOCH_STALE',
  'SYNC_CONFLICT',
  'CONFIRM_SEQ_STALE',
  'CONFIRM_SEQ_CONFLICT',
  'E2E_SEALED_LOCAL_ONLY',
  'E2E_MODE_LOCKED',
  'E2E_PASSPHRASE_REQUIRED',
  'SYNC_REQUIRED',
  'SENSITIVE_RAW_BLOCKED_T1',
  'COMPARTMENT_FORBIDDEN',
  'PAYLOAD_TOO_LARGE',
  'TOKEN_LIMIT',
  'MOTIF_LOCKED',
  'WIPE_PENDING',
]);
const SYNC_ERROR_CODES = Object.freeze([
  'LOGIN', 'ACCOUNT_CHANGED', ...PASS_THROUGH.filter(c => !['TOKEN_LIMIT', 'MOTIF_LOCKED', 'WIPE_PENDING'].includes(c)), 'SECURE_STORAGE_UNAVAILABLE', 'NETWORK',
]);

function mapServerError(status, code) {
  if (status === 401) return 'LOGIN';
  if (status === 403 && code === 'COMPANY_ACCESS_REVOKED') return 'COMPANY_ACCESS_REVOKED';
  if (status === 403) return 'LOGIN';
  if (status === 413) return 'PAYLOAD_TOO_LARGE';
  if (typeof code === 'string' && PASS_THROUGH.includes(code)) return code;
  if (status === 400 && code === 'INVALID_INPUT') return 'VALUE';
  return 'NETWORK';
}

async function readLimited(response, maxBytes = MAX_RESPONSE_BYTES) {
  const body = response && response.body;
  if (!body) {
    if (typeof response?.text !== 'function') return '';
    const text = String(await response.text());
    if (Buffer.byteLength(text, 'utf8') > maxBytes) throw new Error('SIZE');
    return text;
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of body) {
    const b = Buffer.from(chunk);
    size += b.length;
    if (size > maxBytes) throw new Error('SIZE');
    chunks.push(b);
  }
  return Buffer.concat(chunks).toString('utf8');
}

/**
 * sameLogin(held): 지금 로그인이 held({ id, generation })와 같은지.
 * getAccessToken(): 지금 로그인의 SYNK ID access token.
 */
function createMotifSyncClient({
  getAccessToken,
  fetcher,
  sameLogin,
  baseUrl = DEFAULT_BASE_URL,
  timeoutMs = TIMEOUT_MS,
} = {}) {
  const base = String(baseUrl || DEFAULT_BASE_URL).replace(/\/+$/, '');

  // 설계 검토(Fable 5.2): 모든 엔드포인트가 응답 계약 검증기(validate)와 가드 정책을 명시적으로 선언한다.
  // - GET /sync(pull), POST /wipe(wipe), POST /mcp-token(list·revoke): 격리·파기 중에도 동작해야 하므로 전송 전 가드 없음(호출부 잠금 검증)
  // - POST /sync(push), POST /mcp-token(issue): 전송 직전 beforeSend + 동기 syncGuard로 경합 차단
  async function call(held, method, route, { query = null, body = null, beforeSend = null, syncGuard = null, validate } = {}) {
    if (typeof validate !== 'function') throw new Error(`sync client endpoint ${method} ${route} missing response validator`);
    // E2: 전송 전 실패는 모두 dispatched: false, 전송 뒤 실패는 dispatched: true로 알린다
    if (typeof fetcher !== 'function' || typeof getAccessToken !== 'function' || typeof sameLogin !== 'function') {
      return { ok: false, code: 'NETWORK', dispatched: false };
    }
    if (!held || !sameLogin(held)) return { ok: false, code: 'ACCOUNT_CHANGED', dispatched: false };
    let token;
    // D2: 토큰을 기다리는 사이 계정이 바뀌었으면 LOGIN · NETWORK보다 ACCOUNT_CHANGED가 먼저다
    try { token = await getAccessToken(); } catch (error) {
      if (!sameLogin(held)) return { ok: false, code: 'ACCOUNT_CHANGED', dispatched: false };
      return { ok: false, code: error?.retryable === true ? 'NETWORK' : 'LOGIN', dispatched: false };
    }
    if (typeof token !== 'string' || !token || token.length > MAX_TOKEN || /\s/.test(token)) {
      if (!sameLogin(held)) return { ok: false, code: 'ACCOUNT_CHANGED', dispatched: false };
      return { ok: false, code: 'LOGIN', dispatched: false };
    }
    // 토큰을 받는 사이 계정이 바뀌었으면 남의 토큰이 실릴 수 있으니 보내지 않는다
    if (!sameLogin(held)) return { ok: false, code: 'ACCOUNT_CHANGED', dispatched: false };
    // GA22 · CA9: 토큰을 기다리는 사이 파기 · 끄기 · 14세 미만 격리가 시작됐으면 보내기 직전에 막는다
    if (typeof beforeSend === 'function') {
      let gate;
      try { gate = await beforeSend(); } catch (error) { return { ok: false, code: typeof error?.code === 'string' ? error.code : 'NETWORK', dispatched: false }; }
      if (gate && gate.ok === false) return { ...gate, dispatched: false };
    }
    const url = base + route + (query ? `?${new URLSearchParams(query).toString()}` : '');
    // GD4: 직렬화 오류는 전송 전 실패다(dispatched: false)
    let bodyStr = null;
    try { bodyStr = body !== null ? JSON.stringify(body) : null; } catch { return { ok: false, code: 'VALUE', dispatched: false }; }
    if (body !== null && typeof bodyStr !== 'string') return { ok: false, code: 'VALUE', dispatched: false };
    // GD2: 여기서부터 fetcher 호출까지 await가 0회다. beforeSend가 끝난 뒤 끼어든 마이크로태스크(파기 · 끄기 · 삭제 · 계정 전환)는
    // 이 동기 확인에서 모두 보인다.
    if (!sameLogin(held)) return { ok: false, code: 'ACCOUNT_CHANGED', dispatched: false };
    if (typeof syncGuard === 'function') {
      let guard;
      try { guard = syncGuard(); } catch (error) { return { ok: false, code: typeof error?.code === 'string' ? error.code : 'NETWORK', dispatched: false }; }
      if (guard && typeof guard.then === 'function') {
        // GE4: 동기 확인만 인정한다. 돌려받은 Promise가 나중에 거부돼도 미처리 거부로 남지 않게 삼킨다
        if (typeof guard.catch === 'function') guard.catch(() => {});
        return { ok: false, code: 'NETWORK', dispatched: false };
      }
      if (guard && guard.ok === false) return { ...guard, dispatched: false };
    }
    let response;
    let text;
    // GA24: 요청이 실제로 나갔는지(dispatched) 알려 호출자가 응답 유실과 전송 전 실패를 가르게 한다
    let dispatched = false;
    try {
      dispatched = true;
      response = await fetcher(url, {
        method,
        redirect: 'error',
        credentials: 'omit',
        cache: 'no-store',
        signal: AbortSignal.timeout(timeoutMs),
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${token}`,
          ...(body !== null ? { 'Content-Type': 'application/json' } : {}),
        },
        ...(bodyStr !== null ? { body: bodyStr } : {}),
      });
      text = await readLimited(response);
    } catch {
      if (!sameLogin(held)) return { ok: false, code: 'ACCOUNT_CHANGED', dispatched };
      return { ok: false, code: 'NETWORK', dispatched };
    }
    if (!sameLogin(held)) return { ok: false, code: 'ACCOUNT_CHANGED', dispatched: true };
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = null; }
    // GD5 · 설계 검토(Fable 5.2): 성공은 배열이 아닌 JSON 객체이고 엔드포인트별 응답 계약을 통과할 때만이다
    if (response.ok && data && typeof data === 'object' && !Array.isArray(data)) {
      if (!validate(data)) return { ok: false, code: 'NETWORK', dispatched: true };
      return { ok: true, data };
    }
    const serverCode = data?.error && typeof data.error.code === 'string' ? data.error.code : '';
    const code = mapServerError(response.status, serverCode);
    const current = data?.current && typeof data.current === 'object' ? data.current : null;
    const pendingWipe = data?.pendingWipe && typeof data.pendingWipe === 'object' ? data.pendingWipe : null;
    return { ok: false, code, dispatched: true, ...(current ? { current } : {}), ...(pendingWipe ? { pendingWipe } : {}) };
  }

  function compartmentOk(compartmentId) {
    return COMPARTMENTS.includes(compartmentId);
  }

  async function pullCompartment(held, compartmentId) {
    if (!compartmentOk(compartmentId)) return { ok: false, code: 'VALUE', dispatched: false };
    // GC1: 형식 · 칸 · 상태 · 에포크 · 리비전이 모두 맞는 응답만 받아들인다(빠진 필드를 0이나 빈 칸으로 읽지 않는다)
    const res = await call(held, 'GET', '/sync', {
      query: { compartment: compartmentId },
      validate: d => d.version === 1 &&
        d.compartmentId === compartmentId &&
        ['empty', 'active', 'wiped'].includes(d.status) &&
        Number.isSafeInteger(d.wipeEpoch) && d.wipeEpoch >= 0 &&
        Number.isSafeInteger(d.revision) && d.revision >= 0 &&
        // A11 · GA16: 파기된 적이 있는 칸(wiped 또는 에포크 1 이상)은 파기 ID가 반드시 있어야 한다
        ((d.status === 'wiped' || d.wipeEpoch > 0)
          ? (typeof d.lastWipeId === 'string' && d.lastWipeId.length > 0)
          : (d.lastWipeId === null || d.lastWipeId === undefined || (typeof d.lastWipeId === 'string' && d.lastWipeId.length > 0))),
    });
    if (!res.ok) return res;
    return { ok: true, remote: res.data };
  }

  async function pushCompartment(held, body, { beforeSend = null, syncGuard = null } = {}) {
    if (!body || typeof body !== 'object' || !compartmentOk(body.compartmentId)) return { ok: false, code: 'VALUE', dispatched: false };
    // GC3: 같은 칸에 새 리비전이 매겨졌다고 확인된 응답만 저장 성공으로 본다
    const res = await call(held, 'POST', '/sync', {
      body,
      beforeSend,
      syncGuard,
      // GA18: 요청한 expectedRevision보다 실제로 올라갔고, 요청한 모드로 저장됐다고 확인된 응답만 받는다
      validate: d => d.version === 1 && d.compartmentId === body.compartmentId && Number.isSafeInteger(d.revision) && d.revision > 0 &&
        d.revision > (Number(body.expectedRevision) || 0) &&
        (!body.mode || d.mode === body.mode),
    });
    if (!res.ok) return res;
    return { ok: true, result: res.data };
  }

  async function wipeCompartment(held, body) {
    if (!body || typeof body !== 'object' || !compartmentOk(body.compartmentId) || typeof body.wipeId !== 'string' || !body.wipeId) {
      return { ok: false, code: 'VALUE', dispatched: false };
    }
    const floorEpoch = Number(body.targetWipeEpoch ?? body.wipeEpoch ?? 0) || 0;
    // GD5 · GE3 · 설계 검토(Fable 5.2): 다른 칸 · 다른 형식 · 이 파기 ID가 아닌 톰스톤 · 아직 활성인 행 · 리비전 누락은 파기 확정으로 받아들이지 않는다
    const res = await call(held, 'POST', '/wipe', {
      body,
      validate: d => {
        const sameWipe = d.status === 'wiped' && d.lastWipeId === body.wipeId;
        const superseded = d.idempotent === true && d.superseded === true;
        const epochOk = Number.isSafeInteger(d.wipeEpoch) && (superseded ? d.wipeEpoch >= 0 : d.wipeEpoch >= floorEpoch);
        const revOk = Number.isSafeInteger(d.revision) && d.revision >= 0;
        return d.version === 1 && d.compartmentId === body.compartmentId && (sameWipe || superseded) && epochOk && revOk;
      },
    });
    if (!res.ok) return res;
    return { ok: true, result: res.data, data: res.data };
  }

  async function manageRemoteMcpToken(held, body, { beforeSend = null, syncGuard = null } = {}) {
    if (!body || typeof body !== 'object' || !compartmentOk(body.compartmentId) || !['list', 'issue', 'revoke'].includes(body.action)) {
      return { ok: false, code: 'VALUE', dispatched: false };
    }
    // 설계 검토(Fable 5.2): /mcp-token도 action별 응답 계약(list=items 배열 · issue=token.tokenId · revoke=revoked 배열)을 검증한다
    const res = await call(held, 'POST', '/mcp-token', {
      body,
      beforeSend,
      syncGuard,
      validate: d => {
        if (d.version !== 1 || d.compartmentId !== body.compartmentId) return false;
        if (body.action === 'list') return Array.isArray(d.items);
        if (body.action === 'revoke') return Array.isArray(d.revoked);
        return !!(d.token && typeof d.token === 'object' && !Array.isArray(d.token) && typeof d.token.tokenId === 'string' && d.token.tokenId.length > 0);
      },
    });
    if (!res.ok) return res;
    return { ok: true, result: res.data };
  }

  return Object.freeze({ baseUrl: base, pullCompartment, pushCompartment, wipeCompartment, manageRemoteMcpToken });
}

module.exports = {
  DEFAULT_BASE_URL,
  SYNC_ERROR_CODES,
  createMotifSyncClient,
  mapServerError,
  readLimited,
};
