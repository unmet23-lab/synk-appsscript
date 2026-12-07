import fs from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { createAttemptLimiter, createClientAddress } from './request-security.mjs';
import { isEntryFault, PORTAL_ENTRY_IDENTITY } from './entry-destinations.mjs';
import { BookFault, ORDER_STATUS } from './book-store.mjs';

// 도서 자체결제 HTTP 길(book-store.mjs).
// - 공개 · 고객: /api/store/* (홈페이지와 솔리오 앱이 같이 쓴다. CORS는 synk.im · 서버 자신 · 로컬만)
// - 솔리오 앱: /api/native/solio/library* (솔리오 피드백과 같은 PC 앱 Bearer 확인)
// - 관리자: /api/admin/book-orders* (회사 관리자 세션 + 같은 출처 + CSRF)
// 모든 응답은 Cache-Control: no-store. 이메일 · 코드 · 토큰을 로그에 남기지 않는다.
export const BOOK_STORE_PATHS = Object.freeze({ books: '/api/store/books', orders: '/api/store/orders', downloads: '/api/store/downloads', webhook: '/api/store/webhooks/portone', polarWebhook: '/api/store/webhooks/polar', library: '/api/native/solio/library', admin: '/api/admin/book-orders' });
const ALLOWED_ORIGINS = ['https://synk.im', 'https://www.synk.im'];
const LOCAL_ORIGIN = /^http:\/\/(?:127\.0\.0\.1|localhost)(?::\d{1,5})?$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ORDER_PATH = /^\/api\/store\/orders\/(SYNK-\d{6}-[A-Z0-9]{6})(?:\/(confirm))?$/;
const DOWNLOAD_PATH = /^\/api\/store\/downloads\/(pdf|kit)$/;
const ADMIN_PATH = /^\/api\/admin\/book-orders\/(SYNK-\d{6}-[A-Z0-9]{6})\/(mark-paid|refund)$/;
const fault = (status, code, message = code, retryable = false) => new BookFault(status, code, message, retryable);
// 판본 언어별 내려받기 파일(환경 변수 이름, 받는 파일 이름). 다른 언어 파일로 대신 내보내지 않는다
const DOWNLOAD_FILES = Object.freeze({
  ko: Object.freeze({ pdf: ['SYNK_BOOK_PDF_PATH', 'SYNK_AI_Vibe_Coding_Manual_v1.3.pdf'], kit: ['SYNK_BOOK_KIT_PATH', 'SYNK_AI_Workspace_Kit_v1.3.zip'] }),
  en: Object.freeze({ pdf: ['SYNK_BOOK_PDF_PATH_EN', 'SYNK_Practical_AI_Vibe_Coding_Manual_v1.3_EN.pdf'], kit: ['SYNK_BOOK_KIT_PATH_EN', 'AI_Workspace_Kit_v1.3_EN.zip'] }),
  mn: Object.freeze({ pdf: ['SYNK_BOOK_PDF_PATH_MN', 'SYNK_Practical_AI_Vibe_Coding_Manual_v1.3_MN.pdf'], kit: ['SYNK_BOOK_KIT_PATH_MN', 'AI_Workspace_Kit_v1.3_MN.zip'] }),
});
export function bookDownloadFile(lang, kind) {
  // toString · __proto__ 같은 상속 키로 엉뚱한 값이 나가지 않게 두 단계 모두 자기 칸인지 본다
  const entry = typeof lang === 'string' && typeof kind === 'string' && Object.hasOwn(DOWNLOAD_FILES, lang) && Object.hasOwn(DOWNLOAD_FILES[lang], kind) ? DOWNLOAD_FILES[lang][kind] : null;
  return entry ? { envName: entry[0], fileName: entry[1] } : null;
}

export function isBookStorePath(path) {
  return path === BOOK_STORE_PATHS.books || path === BOOK_STORE_PATHS.orders || path.startsWith(BOOK_STORE_PATHS.orders + '/') || path.startsWith(BOOK_STORE_PATHS.downloads + '/') || path === BOOK_STORE_PATHS.webhook
    || path === BOOK_STORE_PATHS.polarWebhook || path === BOOK_STORE_PATHS.library || path === BOOK_STORE_PATHS.library + '/claim' || path === BOOK_STORE_PATHS.admin || path.startsWith(BOOK_STORE_PATHS.admin + '/');
}

/* identity: createNativeBearerIdentity가 만든 함수(req, clientId?) → synkUserId
   staffSession: req → { user, body:{csrfToken} } | null (회사 직원 세션) */
export function createBookStoreRoutes({ books, identity, staffSession = () => null, origin, send, audit = () => {}, stopping = () => false, now = () => Date.now(),
  clientAddress = createClientAddress(), limits = {} } = {}) {
  const perMinute = limits.perMinute ?? 120, ordersPerMinute = limits.ordersPerMinute ?? 20, claimsPerMinute = limits.claimsPerMinute ?? 10;
  const general = createAttemptLimiter({ limit: perMinute, windowMs: 60_000, maxEntries: 5000, now });
  const ordering = createAttemptLimiter({ limit: ordersPerMinute, windowMs: 60_000, maxEntries: 5000, now });
  const claiming = createAttemptLimiter({ limit: claimsPerMinute, windowMs: 60_000, maxEntries: 5000, now });
  const allowedOrigin = value => typeof value === 'string' && (ALLOWED_ORIGINS.includes(value) || value === origin || LOCAL_ORIGIN.test(value));
  const stamp = () => new Date(now()).toISOString();
  const available = () => { if (stopping()) throw fault(503, 'TEMPORARY_UNAVAILABLE', '서버가 다시 시작되고 있어요. 잠시 후 다시 시도해 주세요.', true); };
  const reserve = (limiter, key) => { try { limiter.reserve(key); } catch (error) { if (error.status === 429) throw fault(429, 'RATE_LIMITED', '요청이 많아요. 잠시 후 다시 시도해 주세요.', true); throw error; } };

  async function raw(req, maxBytes) {
    const chunks = []; let bytes = 0;
    for await (const part of req.iterator({ destroyOnReturn: false })) { bytes += part.length; if (bytes > maxBytes) { req.resume(); throw fault(413, 'BODY_TOO_LARGE', '입력이 너무 커요.'); } chunks.push(part); }
    return Buffer.concat(chunks);
  }
  async function json(req, maxBytes = 8192) {
    if (String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase() !== 'application/json') throw fault(400, 'INVALID_INPUT', 'JSON 입력이 필요해요.');
    const buffer = await raw(req, maxBytes);
    let value; try { value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(buffer)); } catch { throw fault(400, 'INVALID_INPUT', '입력 형식을 확인해 주세요.'); }
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw fault(400, 'INVALID_INPUT', '입력 형식을 확인해 주세요.');
    return value;
  }
  const noQuery = url => { if (url.search) throw fault(400, 'INVALID_INPUT', '주소를 확인해 주세요.'); };

  // allowWebFallback: 공개 주문 접수(/api/store/orders)만 켠다. 솔리오 서재(/api/native/solio/library*)는 PC 앱 토큰만 받는다
  async function account(req, { optional = false, allowWebFallback = false } = {}) {
    if (optional && !req.headers.authorization) return null;
    try { return await identity(req); } catch (error) {
      // 홈페이지(synk.im)는 플랫폼 웹 로그인 토큰을 쓴다. 허용한 길에서, 그 출처에서만 웹 클라이언트로 한 번 더 본다
      if (allowWebFallback && isEntryFault(error) && error.code === 'CLIENT_FORBIDDEN' && ALLOWED_ORIGINS.includes(req.headers.origin)) {
        try { return await identity(req, PORTAL_ENTRY_IDENTITY.clientId); } catch (second) { if (isEntryFault(second)) throw fault(second.status, second.code, second.code, second.retryable); throw fault(503, 'TEMPORARY_UNAVAILABLE', '로그인을 확인하지 못했어요.', true); }
      }
      if (isEntryFault(error)) throw fault(error.status, error.code, error.code, error.retryable);
      throw fault(503, 'TEMPORARY_UNAVAILABLE', '로그인을 확인하지 못했어요.', true);
    }
  }
  function requireUuid(value) { if (!UUID.test(value || '')) throw fault(503, 'TEMPORARY_UNAVAILABLE', '로그인을 확인하지 못했어요.', true); return value.toLowerCase(); }

  function admin(req, { write }) {
    const auth = staffSession(req);
    if (!auth?.user) throw fault(401, 'LOGIN_REQUIRED', '회사 프로그램에 로그인해 주세요.');
    if (write && (req.headers.origin !== origin || typeof req.headers['x-csrf-token'] !== 'string' || req.headers['x-csrf-token'] !== auth.body?.csrfToken)) throw fault(403, 'CSRF_REJECTED', '회사 프로그램 화면에서 요청해 주세요.');
    if (auth.user.role !== 'admin') throw fault(403, 'ADMIN_REQUIRED', '관리자만 도서 주문을 다룰 수 있어요.');
    return auth;
  }

  async function handle(req, res, url, path, method) {
    if (path === BOOK_STORE_PATHS.books) {
      if (method !== 'GET' && method !== 'HEAD') throw fault(405, 'METHOD_NOT_ALLOWED');
      return [200, books.catalogView()];
    }
    if (path === BOOK_STORE_PATHS.orders) {
      if (method !== 'POST') throw fault(405, 'METHOD_NOT_ALLOWED');
      noQuery(url);
      reserve(ordering, clientAddress(req));
      const accountId = await account(req, { optional: true, allowWebFallback: true });
      const input = await json(req);
      available();
      const result = books.createOrder(input, { accountId: accountId ? requireUuid(accountId) : null, now: stamp() });
      return [result.duplicate ? 200 : 201, { version: 1, ...result }];
    }
    const orderMatch = path.match(ORDER_PATH);
    if (orderMatch) {
      const [, orderId, action] = orderMatch;
      if (!action) {
        if (method !== 'GET') throw fault(405, 'METHOD_NOT_ALLOWED');
        for (const key of url.searchParams.keys()) if (key !== 'token' || url.searchParams.getAll(key).length !== 1) throw fault(400, 'INVALID_INPUT', '주소를 확인해 주세요.');
        const token = req.headers['x-receipt-token'] || url.searchParams.get('token');
        return [200, { version: 1, order: books.readOrder(orderId, token, { now: stamp() }) }];
      }
      if (method !== 'POST') throw fault(405, 'METHOD_NOT_ALLOWED');
      noQuery(url);
      const input = await json(req);
      for (const key of Object.keys(input)) if (!['receiptToken', 'paymentId', 'paymentKey', 'amount'].includes(key)) throw fault(400, 'INVALID_INPUT', '결제 확인 내용을 확인해 주세요.');
      const token = req.headers['x-receipt-token'] || input.receiptToken;
      available();
      const result = await books.confirmOrder(orderId, token, { paymentId: input.paymentId, paymentKey: input.paymentKey, amount: input.amount }, { now: stamp() });
      return [200, { version: 1, ...result }];
    }
    const downloadMatch = path.match(DOWNLOAD_PATH);
    if (downloadMatch) {
      if (method !== 'GET') throw fault(405, 'METHOD_NOT_ALLOWED');
      const [, kind] = downloadMatch;
      for (const key of url.searchParams.keys()) if (key !== 'token' || url.searchParams.getAll(key).length !== 1) throw fault(400, 'INVALID_INPUT', '주소를 확인해 주세요.');
      const token = url.searchParams.get('token') || '';
      const verified = books.verifyDownloadToken(token, { now: stamp() });
      if (!verified || verified.kind !== kind) throw fault(403, 'INVALID_DOWNLOAD_TOKEN', '내려받기 링크가 만료되었거나 올바르지 않아요.');
      const lang = verified.lang || 'ko', target = bookDownloadFile(lang, kind);
      const notReady = [200, { version: 1, ok: true, orderId: verified.orderId, kind, lang, ready: false, message: '정식 파일 배포 연결 준비 중입니다.' }];
      const filePath = target ? process.env[target.envName] : undefined;
      // 파일이 없으면 내려받은 것이 아니다. downloadedAt(환불 제한)을 남기지 않는다
      if (!filePath) return notReady;
      // 파일을 실제로 연 뒤에만 기록하고 헤더를 쓴다. 열기 실패는 200 전에 오류로 끝난다
      const stream = fs.createReadStream(filePath);
      try { await new Promise((resolve, reject) => { stream.once('open', resolve); stream.once('error', reject); }); } catch (error) {
        stream.destroy();
        if (error?.code === 'ENOENT' || error?.code === 'ENOTDIR') return notReady;
        throw fault(503, 'DOWNLOAD_UNAVAILABLE', '파일을 열지 못했어요. 잠시 후 다시 시도해 주세요.', true);
      }
      try { books.recordUsage(verified.orderId, 'download', stamp()); } catch (error) { stream.destroy(); throw error; }
      const name = target.fileName;
      res.writeHead(200, { 'Content-Type': kind === 'pdf' ? 'application/pdf' : 'application/zip', 'Content-Disposition': `attachment; filename="${name}"`, 'Cache-Control': 'no-store' });
      // pipeline은 고객이 받는 중에 끊으면 파일 스트림을 닫고 바로 끝난다(파일 디스크립터가 남지 않는다)
      try { await pipeline(stream, res); } catch { stream.destroy(); if (!res.destroyed) res.destroy(); }
      return null;
    }
    if (path === BOOK_STORE_PATHS.webhook) {
      if (method !== 'POST') throw fault(405, 'METHOD_NOT_ALLOWED');
      noQuery(url);
      const body = await raw(req, 65536);
      available();
      return [200, await books.handlePortoneWebhook(body, req.headers, { now: stamp() })];
    }
    if (path === BOOK_STORE_PATHS.polarWebhook) {
      if (method !== 'POST') throw fault(405, 'METHOD_NOT_ALLOWED');
      noQuery(url);
      const body = await raw(req, 65536);
      available();
      return [200, await books.handlePolarWebhook(body, req.headers, { now: stamp() })];
    }
    if (path === BOOK_STORE_PATHS.library || path === BOOK_STORE_PATHS.library + '/claim') {
      const claim = path.endsWith('/claim');
      if (method !== (claim ? 'POST' : 'GET')) throw fault(405, 'METHOD_NOT_ALLOWED');
      noQuery(url);
      // 로그인부터 본다. 로그인하지 않은 부르기는 본문을 읽지 않고 401로 끝난다
      const accountId = requireUuid(await account(req));
      available();
      if (!claim) return [200, books.library(accountId, { now: stamp() })];
      reserve(claiming, 'account:' + accountId);
      const input = await json(req, 2048);
      if (Object.keys(input).some(key => key !== 'orderId' && key !== 'accessCode')) throw fault(400, 'INVALID_INPUT', '주문 번호와 열람 코드만 보내 주세요.');
      available();
      const result = books.claimOrderForAccount(accountId, input, stamp());
      return [200, { version: 1, ...result }];
    }
    if (path === BOOK_STORE_PATHS.admin) {
      if (method !== 'GET') throw fault(405, 'METHOD_NOT_ALLOWED');
      admin(req, { write: false });
      const status = url.searchParams.get('status');
      for (const key of url.searchParams.keys()) if (key !== 'status') throw fault(400, 'INVALID_INPUT');
      if (status !== null && !Object.values(ORDER_STATUS).includes(status)) throw fault(400, 'INVALID_INPUT');
      return [200, books.adminList({ now: stamp(), status: status || undefined })];
    }
    const adminMatch = path.match(ADMIN_PATH);
    if (adminMatch) {
      if (method !== 'POST') throw fault(405, 'METHOD_NOT_ALLOWED');
      noQuery(url);
      const [, orderId, action] = adminMatch;
      const before = admin(req, { write: true });
      const input = await json(req, 4096);
      // 본문을 기다리는 사이 세션이 바뀌었는지 다시 본다
      const latest = admin(req, { write: true });
      if (latest.user.id !== before.user.id) throw fault(401, 'LOGIN_REQUIRED', '로그인 상태를 다시 확인해 주세요.');
      available();
      if (action === 'mark-paid') {
        for (const key of Object.keys(input)) if (!['paidAmount', 'pgPaymentId'].includes(key)) throw fault(400, 'INVALID_INPUT');
        const result = books.settleOrderPaid(orderId, { pgProvider: 'manual', pgPaymentId: input.pgPaymentId ?? null, paidAmount: input.paidAmount, now: stamp(), actor: 'admin:' + latest.user.id });
        if (!result.duplicate) audit(latest.user, 'book-order-marked-paid', orderId);
        return [200, { version: 1, ...result }];
      }
      for (const key of Object.keys(input)) if (!['force', 'reason', 'skipPgCancel'].includes(key)) throw fault(400, 'INVALID_INPUT');
      if (input.force !== undefined && typeof input.force !== 'boolean') throw fault(400, 'INVALID_INPUT');
      if (input.skipPgCancel !== undefined && typeof input.skipPgCancel !== 'boolean') throw fault(400, 'INVALID_INPUT');
      // 포트원 · 토스 결제는 결제사 취소가 성공해야 환불된다. skipPgCancel은 관리자가 결제사 화면에서 이미 취소했을 때만
      const result = await books.refundOrder(orderId, { force: input.force === true, reason: input.reason ?? '', skipPgCancel: input.skipPgCancel === true, now: stamp() });
      if (!result.duplicate) audit(latest.user, result.forced ? 'book-order-refunded-forced' : 'book-order-refunded', orderId);
      return [200, { version: 1, ...result }];
    }
    throw fault(404, 'NOT_FOUND', '요청한 주소를 찾을 수 없어요.');
  }

  return async function bookStoreRoutes(req, res, url) {
    const path = url.pathname;
    if (!isBookStorePath(path)) return false;
    const method = req.method, adminPath = path === BOOK_STORE_PATHS.admin || path.startsWith(BOOK_STORE_PATHS.admin + '/');
    res.setHeader('Cache-Control', 'no-store');
    if (!adminPath) {
      const requestOrigin = req.headers.origin;
      if (allowedOrigin(requestOrigin)) {
        res.setHeader('Access-Control-Allow-Origin', requestOrigin);
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Receipt-Token, X-CSRF-Token');
        res.setHeader('Access-Control-Max-Age', '600');
      }
      res.setHeader('Vary', 'Origin');
      if (method === 'OPTIONS') { send(res, allowedOrigin(requestOrigin) ? 204 : 403, allowedOrigin(requestOrigin) ? null : { error: { code: 'ORIGIN_REJECTED', retryable: false } }); return true; }
    }
    try {
      available();
      reserve(general, clientAddress(req));
      const handled = await handle(req, res, url, path, method);
      if (handled) send(res, handled[0], handled[1]);
    } catch (error) {
      const safe = error instanceof BookFault ? error : fault(503, 'TEMPORARY_UNAVAILABLE', '잠시 후 다시 시도해 주세요.', true);
      if (safe.status === 429) res.setHeader('Retry-After', '60');
      if (!res.headersSent && !res.writableEnded) send(res, safe.status, { error: { code: safe.code, message: safe.message, retryable: safe.retryable, ...(Array.isArray(error.reasons) ? { reasons: error.reasons } : {}) } });
    }
    return true;
  };
}
