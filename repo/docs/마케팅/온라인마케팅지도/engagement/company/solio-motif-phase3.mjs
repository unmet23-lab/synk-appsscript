import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { createAttemptLimiter, createClientAddress } from './request-security.mjs';
import { isEntryFault } from './entry-destinations.mjs';
import { MOTIF_CORE } from './solio-motif-phase3-core-mirror.mjs';
import {
  SOLIO_MOTIF_PHASE3_LIMITS, UUID, Phase3Fault, fault, invalid, isObject, createPhase3State,
} from './solio-motif-phase3-state.mjs';
import { createPhase3Usage } from './solio-motif-phase3-usage.mjs';
import { createPhase3Llm } from './solio-motif-phase3-llm.mjs';
import { createPhase3Turn } from './solio-motif-phase3-turn.mjs';
import { createPhase3Actions } from './solio-motif-phase3-actions.mjs';

export { SOLIO_MOTIF_PHASE3_LIMITS };
export { postCheckLlmOutput, serverLlmBlockReasons } from './solio-motif-phase3-llm.mjs';

// SYNK 모티프 3단계 회사 서버 백엔드(docs/오리진/SYNK_모티프_3단계_확장설계.md 1절 · 3절 · 4절 · 5절, 구획 C1).
// - 웹 1길(/api/customer/motif/*, 고객 SYNK ID 세션 쿠키 Path=/api/customer)과 솔리오 네이티브(/api/native/solio/motif/phase3/*, Bearer · 쿠키 없음).
// - Dockerfile이 복사하는 같은 폴더의 .mjs 파일과 Node 내장 모듈만 쓴다.
// - 저장은 기존 documents 표뿐이다. 모티프 원장(solioMotifSync) · 삭제 저널 · 증인 파일은 직접 건드리지 않고 solio-motif-sync.mjs의 phase3Bridge만 부른다.
//   월 예산과 재시도 기록은 usage 모듈에서 관리하고 교육 문서는 phase3Bridge를 거쳐 읽고 쓴다.
// - 판정, 게이트, 클램핑, Strata 대역과 예산 티어는 solio-motif-phase3-core-mirror.mjs의 MOTIF_CORE가 계산한다.
//   packages/motif/test/motif-phase3-parity.test.mjs가 사본 구간이 정본과 바이트 단위로 같은지와 실제 동작이 같은지 함께 대조한다.
// - 외부 LLM은 엄격 허용 목록(fail-closed)을 모두 통과하고 월 예산을 원자 선차감한 턴에만 부르고, 실패 · 시간 초과는 환불 뒤 결정론적 응답으로 돌아간다.
// - 글 · 계정 · 열쇠를 로그에 남기지 않는다.

export const WEB_PREFIX = '/api/customer/motif';
export const NATIVE_PREFIX = '/api/native/solio/motif/phase3';
export const SOLIO_MOTIF_PHASE3_PATHS = Object.freeze({
  web: Object.freeze({
    session: `${WEB_PREFIX}/session`,
    authStart: `${WEB_PREFIX}/auth/start`,
    authLogout: `${WEB_PREFIX}/auth/logout`,
    state: `${WEB_PREFIX}/state`,
    turn: `${WEB_PREFIX}/turn`,
    action: `${WEB_PREFIX}/action`,
    catalyst: `${WEB_PREFIX}/catalyst`,
    wipe: `${WEB_PREFIX}/wipe`,
  }),
  native: Object.freeze({
    state: `${NATIVE_PREFIX}/state`,
    turn: `${NATIVE_PREFIX}/turn`,
    action: `${NATIVE_PREFIX}/action`,
    catalyst: `${NATIVE_PREFIX}/catalyst`,
    wipe: `${NATIVE_PREFIX}/wipe`,
  }),
});
const WEB_PATHS = new Set(Object.values(SOLIO_MOTIF_PHASE3_PATHS.web));
const NATIVE_PATHS = new Set(Object.values(SOLIO_MOTIF_PHASE3_PATHS.native));
export const isSolioMotifPhase3Path = path => WEB_PATHS.has(path) || NATIVE_PATHS.has(path);

// 동치 시험 대조 대상: 서버가 실제로 판정에 쓰는 정본 사본 전체(catalyst · edu-adapter · voice-vessel · ledger 포함)
export const PHASE3_PARITY_EXPORTS = MOTIF_CORE;

const SUBJECT_KEYS = Object.freeze(['subjectId', 'subject_id', 'subject', 'synkUserId', 'synk_user_id']);

export function createSolioMotifPhase3({
  motif,
  customerIdentity,
  nativeIdentity,
  store,
  origin = 'https://workspace.synk.im',
  send,
  now = () => Date.now(),
  clientAddress = createClientAddress(),
  stopping = () => false,
  env = process.env,
  aiConfig = null,
  aiFetch = null,
  wipeGraceMs = SOLIO_MOTIF_PHASE3_LIMITS.wipeGraceMs,
  limits = SOLIO_MOTIF_PHASE3_LIMITS,
} = {}) {
  const bridge = motif?.phase3Bridge;
  if (!bridge || typeof bridge.appendEvents !== 'function' || !store || typeof send !== 'function') throw new TypeError('motif.phase3Bridge, store, send가 필요합니다.');
  if (!customerIdentity || typeof customerIdentity.authenticate !== 'function' || typeof nativeIdentity !== 'function') throw new TypeError('customerIdentity, nativeIdentity가 필요합니다.');
  const L = { ...SOLIO_MOTIF_PHASE3_LIMITS, ...(isObject(limits) ? limits : {}) };
  const grace = Number.isSafeInteger(wipeGraceMs) && wipeGraceMs >= 0 ? wipeGraceMs : L.wipeGraceMs;
  const tier = bridge.serverTrialTier || 'T1';
  const ipAttempts = createAttemptLimiter({ limit: L.ipPerMinute, windowMs: 60_000, maxEntries: 4000, now });
  const accountAttempts = createAttemptLimiter({ limit: L.accountPerMinute, windowMs: 60_000, maxEntries: 4000, now });
  const iso = () => new Date(now()).toISOString();
  const reserve = (limiter, key) => {
    try {
      limiter.reserve(key);
    } catch (error) {
      if (error?.status === 429) throw fault(429, 'RATE_LIMITED', { retryable: true });
      throw error;
    }
  };
  const keyed = (...parts) => createHmac('sha256', store.key).update(parts.join('\0')).digest('hex');
  const newId = tag => `p3-${String(tag || 'ev').replace(/[^a-z0-9_]/gi, '').slice(0, 24)}-${randomUUID()}`;

  // ── 요청 읽기 ──
  const mediaType = req => String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
  function readRaw(req, maxBytes) {
    return new Promise((resolve, reject) => {
      const declared = Number(req.headers['content-length']);
      if (Number.isFinite(declared) && declared > maxBytes) {
        req.resume();
        reject(fault(413, 'PAYLOAD_TOO_LARGE'));
        return;
      }
      const chunks = [];
      let bytes = 0;
      let done = false;
      req.on('data', part => {
        if (done) return;
        bytes += part.length;
        if (bytes > maxBytes) {
          done = true;
          req.resume();
          reject(fault(413, 'PAYLOAD_TOO_LARGE'));
          return;
        }
        chunks.push(part);
      });
      req.on('end', () => {
        if (done) return;
        done = true;
        try { resolve(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks))); } catch { reject(invalid()); }
      });
      req.on('error', () => { if (!done) { done = true; reject(invalid()); } });
    });
  }
  async function readJson(req, maxBytes) {
    if (mediaType(req) !== 'application/json') throw invalid();
    const raw = await readRaw(req, maxBytes);
    let input;
    try { input = JSON.parse(raw); } catch { throw invalid(); }
    if (!isObject(input)) throw invalid();
    // 주체는 로그인 세션 · Bearer만 정한다(본문 지정 거부)
    if (SUBJECT_KEYS.some(k => Object.hasOwn(input, k))) throw invalid();
    return input;
  }

  // ── 인증(웹: 고객 세션 + CSRF + Origin, 네이티브: Bearer) ──
  function identityFault(error) {
    if (error instanceof Phase3Fault) return error;
    const status = Number.isInteger(error?.status) ? error.status : 503;
    if (status === 401) return fault(401, 'AUTH_REQUIRED');
    if (status === 429) return fault(429, 'RATE_LIMITED', { retryable: true });
    if (status === 403) return fault(403, error?.code === 'CUSTOMER_CSRF' ? 'CSRF_REJECTED' : (error?.code === 'CUSTOMER_ORIGIN' ? 'ORIGIN_REJECTED' : String(error?.code || 'FORBIDDEN').replace(/^CUSTOMER_/, '')));
    if (status >= 400 && status < 500) return fault(status, String(error?.code || 'INVALID_INPUT').replace(/^CUSTOMER_/, ''));
    return fault(503, 'TEMPORARY_UNAVAILABLE', { retryable: true });
  }
  async function webAuth(req) {
    let auth;
    try { auth = await customerIdentity.authenticate(req); } catch (error) { throw identityFault(error); }
    if (!auth || !customerIdentity.isCurrent(auth)) throw fault(401, 'AUTH_REQUIRED');
    const subject = String(auth.user?.synkUserId || '');
    if (!UUID.test(subject)) throw fault(401, 'AUTH_REQUIRED');
    return { web: true, auth, subject: subject.toLowerCase() };
  }
  async function nativeAuth(req) {
    let subject;
    try { subject = await nativeIdentity(req); } catch (error) {
      if (isEntryFault(error)) throw identityFault(error);
      throw identityFault(error);
    }
    if (!UUID.test(subject || '')) throw fault(503, 'TEMPORARY_UNAVAILABLE', { retryable: true });
    return { web: false, subject: subject.toLowerCase() };
  }
  const authenticate = (req, web) => (web ? webAuth(req) : nativeAuth(req));
  const requireOrigin = req => { if (req.headers.origin !== origin) throw fault(403, 'ORIGIN_REJECTED'); };
  function requireCsrf(req, who) {
    try { customerIdentity.requireCsrf(req, who.auth); } catch (error) { throw identityFault(error); }
  }
  function requireGetCsrf(req, who) {
    if (req.headers.origin !== undefined && req.headers.origin !== origin) throw fault(403, 'ORIGIN_REJECTED');
    if (!who.auth || !customerIdentity.isCurrent(who.auth)) throw fault(401, 'AUTH_REQUIRED');
    const sent = req.headers['x-csrf-token'];
    const expected = who.auth.csrfToken;
    if (typeof sent !== 'string' || !sent || typeof expected !== 'string' || !expected) throw fault(403, 'CSRF_REJECTED');
    const a = Buffer.from(sent, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    if (a.length !== b.length || !timingSafeEqual(a, b)) throw fault(403, 'CSRF_REJECTED');
  }
  // 본문 읽기 뒤 · 외부 LLM 호출 뒤 재인증(A5 · GC1 · D5 · CD5): 최신 세션 latest 기준으로 계정 · 유효성 · CSRF를 모두 검증한다
  async function reauth(req, who, method) {
    if (who.web) {
      let latest;
      try { latest = await customerIdentity.authenticate(req); } catch (error) { throw identityFault(error); }
      const latestId = String(latest?.user?.synkUserId || '');
      if (!latest || !UUID.test(latestId) || latestId.toLowerCase() !== who.subject || !customerIdentity.isCurrent(latest)) {
        throw fault(401, 'AUTH_REQUIRED');
      }
      if (method === 'POST') {
        try { customerIdentity.requireCsrf(req, latest); } catch (error) { throw identityFault(error); }
      }
    } else {
      const again = await nativeAuth(req);
      if (again.subject !== who.subject) throw fault(401, 'AUTH_REQUIRED');
    }
    bridge.available();
  }

  // 같은 서버의 모든 경로에서 예산, 재시도 기록과 파기 상태를 공유한다.
  const usage = createPhase3Usage({ store, now, iso, keyed, L });
  const { readBudget, reserveBudget, refundBudget, clearTurnIdempotency } = usage;
  const state = createPhase3State({
    bridge, tier, now, iso, newId, L, readBudget, clearTurnIdempotency,
  });
  const { getState } = state;
  const llm = createPhase3Llm({ env, aiConfig, aiFetch, L });

  const turn = createPhase3Turn({
    bridge, tier, now, iso, newId, keyed, reauth, state, usage, llm,
  });
  const { action, catalyst, wipeRoute } = createPhase3Actions({
    bridge, tier, now, iso, newId, L, grace, state, usage,
  });

  // ── 응답 ──
  function writeFault(res, error, route = '-') {
    if (res.headersSent || res.writableEnded) return;
    let safe = error instanceof Phase3Fault ? error : null;
    if (!safe && Number.isInteger(error?.status) && error.status >= 400 && error.status < 600 && typeof error?.code === 'string' && /^[A-Z0-9_]+$/.test(error.code)) {
      // phase3Bridge(solio-motif-sync.mjs) 오류는 상태 · 부호 · 명시적 retryable: false를 그대로 옮긴다(srv6 CE1)
      safe = fault(error.status, error.code, {
        retryable: error.retryable === true || (error.code === 'STATE_CHANGED_RETRY' && error.retryable !== false),
      });
      const extra = {};
      if (Number.isFinite(error.remainingMs)) extra.remaining_ms = Math.max(0, error.remainingMs);
      if (isObject(error.pendingWipe)) extra.pending_wipe = {
        wipe_id: error.pendingWipe.wipeId,
        requested_at: error.pendingWipe.requestedAt,
        grace_until: error.pendingWipe.graceUntil,
        cascade_company: error.pendingWipe.cascadeCompany === true,
      };
      if (Object.keys(extra).length) safe.extra = extra;
    }
    if (!safe) {
      // srv3 CD4: 사용자 글 · 계정 없이 경로와 오류 부호만 남겨 장애 추적을 돕는다
      console.error('SOLIO_MOTIF_PHASE3_FAILED', route || '-', error?.code || error?.name || 'Error');
      safe = fault(503, 'TEMPORARY_UNAVAILABLE', { retryable: true });
    }
    if (safe.status === 429) res.setHeader('Retry-After', '60');
    send(res, safe.status, { ok: false, error: { code: safe.code, retryable: safe.retryable }, ...(safe.extra || {}) });
  }

  async function handler(req, res, url) {
    const path = url.pathname;
    if (!isSolioMotifPhase3Path(path)) return false;
    const web = WEB_PATHS.has(path);
    const route = path.slice((web ? WEB_PREFIX : NATIVE_PREFIX).length);
    // 기억 · 세션 · 열쇠가 오가는 응답은 캐시하지 않는다
    if (!res.headersSent) { res.setHeader('Cache-Control', 'no-store'); res.setHeader('Pragma', 'no-cache'); }
    try {
      if (stopping()) throw fault(503, 'TEMPORARY_UNAVAILABLE', { retryable: true });
      reserve(ipAttempts, clientAddress(req));
      const method = req.method;
      if (web && route === '/session') {
        if (method !== 'GET') throw fault(405, 'METHOD_NOT_ALLOWED');
        if (url.search) throw invalid();
        let auth = null;
        try { auth = await customerIdentity.authenticate(req); } catch (error) { if (identityFault(error).status !== 401) throw identityFault(error); }
        const current = Boolean(auth && customerIdentity.isCurrent(auth));
        const rawId = current ? String(auth.user?.synkUserId || '') : '';
        const valid = current && UUID.test(rawId);
        const userId = valid ? rawId.toLowerCase() : null;
        send(res, 200, { authenticated: valid, user: valid ? { id: userId, name: typeof auth.user?.name === 'string' ? auth.user.name : null } : null,
          csrfToken: valid ? auth.csrfToken : null, loginAvailable: customerIdentity.status().enabled === true });
        return true;
      }
      if (web && (route === '/auth/start' || route === '/auth/logout')) {
        if (method !== 'POST') throw fault(405, 'METHOD_NOT_ALLOWED');
        if (url.search) throw invalid();
        requireOrigin(req);
        const body = await readJson(req, L.smallBodyBytes);
        if (Object.keys(body).length) throw invalid();
        try {
          if (route === '/auth/start') send(res, 200, customerIdentity.start(req, res, { returnTo: '/motif/' }));
          else send(res, 200, await customerIdentity.logout(req, res));
        } catch (error) { throw identityFault(error); }
        return true;
      }
      const isGet = route === '/state';
      if (isGet ? method !== 'GET' : method !== 'POST') throw fault(405, 'METHOD_NOT_ALLOWED');
      if (!isGet && url.search) throw invalid();
      if (!isGet && mediaType(req) !== 'application/json') throw invalid();
      if (!isGet && web) requireOrigin(req);
      const who = await authenticate(req, web);
      reserve(accountAttempts, who.subject);
      if (web) {
        // srv8 GE8: 웹 GET /state도 세션에 묶인 CSRF 토큰을 항상 요구한다(누락 · 불일치는 403)
        if (!isGet) requireCsrf(req, who);
        else requireGetCsrf(req, who);
      }
      bridge.available();
      if (isGet) { send(res, 200, getState(who, url)); return true; }
      const input = await readJson(req, L.bodyBytes);
      // GC1 · A5: 느린 본문을 받는 사이 세션이 폐기 · 교체됐으면 실행하지 않는다
      await reauth(req, who, 'POST');
      let result;
      if (route === '/turn') result = await turn(req, who, input);
      else if (route === '/action') result = await action(req, who, input);
      else if (route === '/catalyst') result = await catalyst(req, who, input);
      else if (route === '/wipe') result = await wipeRoute(req, who, input);
      else throw fault(404, 'NOT_FOUND');
      send(res, 200, result);
      return true;
    } catch (error) {
      writeFault(res, error, route);
      return true;
    }
  }
  handler.serverTrialTier = tier;
  handler.reserveBudget = reserveBudget;
  handler.refundBudget = refundBudget;
  handler.readBudget = readBudget;
  return handler;
}
