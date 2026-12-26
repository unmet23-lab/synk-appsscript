import fs from 'node:fs';
import { createAttemptLimiter, createClientAddress } from './request-security.mjs';
import { isEntryFault, PORTAL_ENTRY_IDENTITY } from './entry-destinations.mjs';
import { BookFault, ORDER_STATUS } from './book-store.mjs';

// 도서 자체결제 HTTP 길(book-store.mjs).
// - 공개 · 고객: /api/store/* (홈페이지와 솔리오 앱이 같이 쓴다. CORS는 synk.im · 서버 자신 · 로컬만)
// - 솔리오 앱: /api/native/solio/library* (솔리오 피드백과 같은 PC 앱 Bearer 확인)
// - 관리자: /api/admin/book-orders* (회사 관리자 세션 + 같은 출처 + CSRF)
// 모든 응답은 Cache-Control: no-store. 이메일 · 코드 · 토큰을 로그에 남기지 않는다.
export const BOOK_STORE_PATHS = Object.freeze({ books: '/api/store/books', orders: '/api/store/orders', downloads: '/api/store/downloads', webhook: '/api/store/webhooks/portone', library: '/api/native/solio/library', admin: '/api/admin/book-orders' });
const ALLOWED_ORIGINS = ['https://synk.im', 'https://www.synk.im'];
const LOCAL_ORIGIN = /^http:\/\/(?:127\.0\.0\.1|localhost)(?::\d{1,5})?$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ORDER_PATH = /^\/api\/store\/orders\/(SYNK-\d{6}-[A-Z0-9]{6})(?:\/(confirm))?$/;
const DOWNLOAD_PATH = /^\/api\/store\/downloads\/(pdf|kit)$/;
const ADMIN_PATH = /^\/api\/admin\/book-orders\/(SYNK-\d{6}-[A-Z0-9]{6})\/(mark-paid|refund|reconcile)$/;
const READER_CODES_PATH = '/api/admin/book-orders/reader-codes';
const READER_PATH = '/api/store/reader';
const READER_FILE_PATH = /^\/api\/store\/reader\/files\/(pdf|kit)$/;
const RELEASES_PATH = '/api/admin/book-orders/releases';
const UPLOAD_DRAIN_MS = 5000;

/** 거절한 올리기의 남은 본문을 잠깐 받아 넘긴다. 본문이 남은 채 닫으면 보낸 쪽은 거절 답 대신 연결 끊김을 본다. */
function drainUpload(req) {
  if (req.readableEnded || req.destroyed) return undefined;
  return new Promise(done => {
    const cut = setTimeout(done, UPLOAD_DRAIN_MS);
    cut.unref?.();
    for (const event of ['end', 'close', 'error']) req.once(event, () => { clearTimeout(cut); done(); });
    req.resume();
  });
}
const RELEASE_PATH = /^\/api\/admin\/book-orders\/releases\/([^/]+)\/([^/]+)\/(pdf|kit|publish|withdraw)$/;
const READER_REVOKE_PATH = /^\/api\/admin\/book-orders\/reader-codes\/(rc_[0-9a-f]{24})\/revoke$/;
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

/* 고객 연결이 이미 끊겼는지 */
const clientGone = (req, res) => Boolean(req.aborted || req.destroyed || res.destroyed || res.writableEnded || res.socket?.destroyed);

/* 파일 스트림을 응답으로 보낸다. 끝까지(1바이트 이상) 보낸 것이 확인된 뒤, 응답을 닫기 직전에만 completed()를 부른다.
   중간에 끊기면 파일 스트림을 닫고 completed()를 부르지 않는다(downloadedAt · 환불 제한을 남기지 않는다) */
function sendFile(req, res, stream, size, completed) {
  return new Promise(resolve => {
    let aborted = false, finished = false, bytesSent = 0, settled = false;
    const done = () => { if (!settled) { settled = true; resolve(); } };
    const abort = () => {
      if (!aborted && !finished) { aborted = true; stream.destroy(); if (!res.destroyed && !res.writableFinished) res.destroy(); }
      done();
    };
    // 앞서 쓴 바이트가 소켓으로 넘어간(쓰기 콜백) 뒤에 판정하고, 응답을 닫기 직전에 기록한다
    const finish = () => {
      if (finished || aborted) return;
      finished = true;
      if (!req.aborted && !req.destroyed && !res.destroyed && !res.socket?.destroyed && bytesSent > 0) completed();
      stream.destroy();
      if (!res.destroyed) res.end(); else done();
    };
    req.once('aborted', abort);
    res.once('close', () => { if (!res.writableFinished) abort(); else done(); });
    res.once('finish', done);
    res.on('drain', () => { if (!aborted && !finished) stream.resume(); });
    stream.on('error', () => { if (!finished) abort(); });
    stream.on('data', chunk => {
      if (finished) return;
      if (aborted || req.aborted || res.destroyed || res.socket?.destroyed) { abort(); return; }
      // 파일이 그사이 커졌으면 Content-Length만큼만 보낸다
      if (bytesSent + chunk.length > size) chunk = chunk.subarray(0, size - bytesSent);
      bytesSent += chunk.length;
      const last = bytesSent >= size;
      let more;
      try { more = res.write(chunk, last ? () => finish() : undefined); } catch { abort(); return; }
      if (!more && !last) stream.pause();
    });
    // 파일이 그사이 줄었거나 비어 있으면 끝(end)에서 판정한다(크기가 모자라면 응답을 깨서 고객이 불완전한 파일을 받았음을 알게 한다)
    stream.on('end', () => {
      if (finished || aborted) { done(); return; }
      if (bytesSent < size) { abort(); return; }
      res.write('', () => finish());
    });
  });
}

export function isBookStorePath(path) {
  return path === BOOK_STORE_PATHS.books || path === BOOK_STORE_PATHS.orders || path.startsWith(BOOK_STORE_PATHS.orders + '/') || path.startsWith(BOOK_STORE_PATHS.downloads + '/') || path === BOOK_STORE_PATHS.webhook
    || path === READER_PATH + '/open' || path === READER_PATH + '/download' || READER_FILE_PATH.test(path)
    || path === BOOK_STORE_PATHS.library || path === BOOK_STORE_PATHS.library + '/claim' || path === BOOK_STORE_PATHS.library + '/claim-reader' || path === BOOK_STORE_PATHS.library + '/updates' || path === BOOK_STORE_PATHS.admin || path.startsWith(BOOK_STORE_PATHS.admin + '/');
}

/* identity: createNativeBearerIdentity가 만든 함수(req, clientId?) → synkUserId
   staffSession: req → { user, body:{csrfToken} } | null (회사 직원 세션) */
export function createBookStoreRoutes({ books, identity, staffSession = () => null, origin, send, audit = () => {}, stopping = () => false, now = () => Date.now(),
  clientAddress = createClientAddress(), limits = {} } = {}) {
  const perMinute = limits.perMinute ?? 120, ordersPerMinute = limits.ordersPerMinute ?? 20, claimsPerMinute = limits.claimsPerMinute ?? 10;
  const general = createAttemptLimiter({ limit: perMinute, windowMs: 60_000, maxEntries: 5000, now });
  const ordering = createAttemptLimiter({ limit: ordersPerMinute, windowMs: 60_000, maxEntries: 5000, now });
  const claiming = createAttemptLimiter({ limit: claimsPerMinute, windowMs: 60_000, maxEntries: 5000, now });
  const reading = createAttemptLimiter({ limit: limits.readerPerMinute ?? 60, windowMs: 60_000, maxEntries: 5000, now });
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

  function checkAdmin(req, before) {
    const latest = admin(req, { write: true });
    if (latest.user.id !== before.user.id || latest.hash !== before.hash) throw fault(401, 'LOGIN_REQUIRED', '로그인 상태를 다시 확인해 주세요.');
    available();
    return latest;
  }

  async function readerFile(req, res, url, kind) {
    if (!['GET', 'HEAD'].includes(req.method)) throw fault(405, 'METHOD_NOT_ALLOWED');
    if (url.searchParams.size !== 1 || !url.searchParams.has('token')) throw fault(403, 'INVALID_DOWNLOAD_TOKEN');
    const file = books.verifyReaderDownload(url.searchParams.get('token'), kind, { now: stamp() });
    if (clientGone(req, res)) return null;
    // 검증한 파일을 열고 나서만 성공 헤더를 쓴다. HEAD는 같은 헤더만 보낸다.
    let fd;
    try {
      fd = fs.openSync(file.path, 'r');
      if (fs.fstatSync(fd).size !== file.size) throw fault(404, 'RELEASE_NOT_READY');
      res.writeHead(200, { 'Content-Type': kind === 'pdf' ? 'application/pdf' : 'application/zip',
        'Content-Disposition': 'attachment; filename="' + file.fileName + '"', 'Content-Length': file.size });
      if (req.method === 'HEAD') res.end();
      else {
        const stream = fs.createReadStream(file.path, { fd });
        fd = undefined;
        await sendFile(req, res, stream, file.size, () => {});
      }
    } catch (error) {
      if (error.code === 'ENOENT' || error.code === 'ENOTDIR') throw fault(404, 'RELEASE_NOT_READY');
      throw error;
    } finally { if (fd !== undefined) fs.closeSync(fd); }
    return null;
  }

  async function handle(req, res, url, path, method) {
    if (path === READER_PATH + '/open' || path === READER_PATH + '/download') {
      if (method !== 'POST') throw fault(405, 'METHOD_NOT_ALLOWED');
      noQuery(url);
      const input = await json(req, 2048), opening = path.endsWith('/open');
      available();
      reserve(opening && Object.hasOwn(input, 'code') ? claiming : reading, clientAddress(req));
      if (opening) return [200, books.openReader(input, { now: stamp() })];
      if (Object.keys(input).length !== 2 || !Object.hasOwn(input, 'session') || !Object.hasOwn(input, 'kind')) throw fault(400, 'INVALID_INPUT');
      return [200, books.readerDownload(input, { now: stamp(), origin })];
    }
    const readerMatch = path.match(READER_FILE_PATH);
    if (readerMatch) return readerFile(req, res, url, readerMatch[1]);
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
      // 고객이 이미 끊었으면 아무것도 하지 않는다(downloadedAt을 남기지 않는다)
      if (clientGone(req, res)) return null;
      // 재시작 · 응답 유실 뒤 디스크에 남은 환불 잠금은 결제사 상태와 한 번 대조한다(취소 안 됐으면 풀리고, 취소됐으면 REFUNDED로 막힌다)
      const inspected = books.inspectDownloadToken(token, { now: stamp() });
      if (inspected?.staleRefund && inspected.kind === kind) { try { await books.reconcileOrder(inspected.orderId, { now: stamp() }); } catch { /* 대조 실패면 잠금이 그대로 남아 아래에서 막힌다 */ } }
      const verified = books.verifyDownloadToken(token, { now: stamp() });
      if (!verified || verified.kind !== kind) throw fault(403, 'INVALID_DOWNLOAD_TOKEN', '내려받기 링크가 만료되었거나 올바르지 않아요.');
      const lang = verified.lang || 'ko', target = bookDownloadFile(lang, kind);
      const notReady = [200, { version: 1, ok: true, orderId: verified.orderId, kind, lang, ready: false, message: '정식 파일 배포 연결 준비 중입니다.' }];
      const filePath = target ? process.env[target.envName] : undefined;
      // 파일이 없으면 내려받은 것이 아니다. downloadedAt(환불 제한)을 남기지 않는다
      if (!filePath) return notReady;
      // 파일을 실제로 연 뒤에만 헤더를 쓴다. 열기 실패는 200 전에 오류로 끝난다
      const stream = fs.createReadStream(filePath);
      try { await new Promise((resolve, reject) => { stream.once('open', resolve); stream.once('error', reject); }); } catch (error) {
        stream.destroy();
        if (error?.code === 'ENOENT' || error?.code === 'ENOTDIR') return notReady;
        throw fault(503, 'DOWNLOAD_UNAVAILABLE', '파일을 열지 못했어요. 잠시 후 다시 시도해 주세요.', true);
      }
      if (clientGone(req, res)) { stream.destroy(); return null; }
      let size;
      try { size = (await new Promise((resolve, reject) => fs.fstat(stream.fd, (error, stats) => error ? reject(error) : resolve(stats)))).size; } catch {
        stream.destroy();
        throw fault(503, 'DOWNLOAD_UNAVAILABLE', '파일을 열지 못했어요. 잠시 후 다시 시도해 주세요.', true);
      }
      if (clientGone(req, res)) { stream.destroy(); return null; }
      // 전송하는 동안 환불을 막고(환불 진행 중이면 여기서 409), 원장에 전송 시도(downloadPendingAt)를 남긴다
      let dl;
      try { dl = books.beginDownload(verified.orderId, stamp()); } catch (error) { stream.destroy(); throw error; }
      try {
        res.writeHead(200, { 'Content-Type': kind === 'pdf' ? 'application/pdf' : 'application/zip', 'Content-Disposition': `attachment; filename="${target.fileName}"`, 'Cache-Control': 'no-store', 'Content-Length': size });
        // 끝까지 보냈을 때만 완료로 기록한다. 기록이 실패해도(SQLITE_BUSY) 완료 사실은 보관돼 일반 환불이 막힌다
        await sendFile(req, res, stream, size, () => dl.complete(stamp()));
      } finally { dl.release(); }
      return null;
    }
    if (path === BOOK_STORE_PATHS.webhook) {
      if (method !== 'POST') throw fault(405, 'METHOD_NOT_ALLOWED');
      noQuery(url);
      const body = await raw(req, 65536);
      available();
      return [200, await books.handlePortoneWebhook(body, req.headers, { now: stamp() })];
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
    if (path === BOOK_STORE_PATHS.library + '/claim-reader') {
      // 외부 판매처 독자 코드(부록 2 공용 · 1회용 초대코드 · 주문 번호 없는 자체결제 코드). PC 앱 토큰만 받는다
      if (method !== 'POST') throw fault(405, 'METHOD_NOT_ALLOWED');
      noQuery(url);
      const accountId = requireUuid(await account(req));
      available();
      reserve(claiming, 'account:' + accountId);
      const input = await json(req, 2048);
      if (Object.keys(input).some(key => !['accessCode', 'channel', 'bookId'].includes(key))) throw fault(400, 'INVALID_INPUT', '독자 코드와 판매처만 보내 주세요.');
      const latestAccountId = requireUuid(await account(req));
      if (latestAccountId !== accountId) throw fault(401, 'AUTH_REQUIRED', '로그인 상태를 다시 확인해 주세요.');
      available();
      const result = books.claimReaderCodeForAccount(accountId, input, stamp());
      return [200, { version: 1, ...result }];
    }
    if (path === BOOK_STORE_PATHS.library + '/updates') {
      if (method !== 'GET') throw fault(405, 'METHOD_NOT_ALLOWED');
      let bookId;
      if (url.search) {
        const entries = [...url.searchParams.entries()];
        if (entries.length !== 1 || entries[0][0] !== 'bookId' || !entries[0][1]) throw fault(400, 'INVALID_INPUT', '주소를 확인해 주세요.');
        bookId = entries[0][1];
      }
      const accountId = requireUuid(await account(req));
      available();
      return [200, books.readUpdatesForAccount(accountId, { now: stamp(), ...(bookId ? { bookId } : {}) })];
    }
    if (path === RELEASES_PATH) {
      if (method !== 'GET') throw fault(405, 'METHOD_NOT_ALLOWED');
      noQuery(url);
      const { user } = admin(req, { write: false });
      const releases = books.releases.list();
      audit(user, 'book-releases-listed', 'bookReleases');
      return [200, { version: 1, releases }];
    }
    const releaseMatch = path.match(RELEASE_PATH);
    if (releaseMatch) {
      const [, lang, version, action] = releaseMatch;
      const upload = action === 'pdf' || action === 'kit';
      if (method !== (upload ? 'PUT' : 'POST')) throw fault(405, 'METHOD_NOT_ALLOWED');
      noQuery(url);
      const before = admin(req, { write: true });
      const authorize = () => checkAdmin(req, before);
      if (upload) {
        const release = await books.releases.upload(lang, version, action, req, { authorize,
          onCommit: id => audit(before.user, 'book-release-uploaded', id + ':' + action) });
        return [200, { version: 1, release }];
      }
      const input = await json(req, 16384);
      const { user } = authorize();
      if (action === 'withdraw' && Object.keys(input).length) throw fault(400, 'INVALID_INPUT');
      const result = action === 'publish'
        ? books.releases.publish(lang, version, input, { now: stamp(), onCommit: id => audit(user, 'book-release-published', id) })
        : books.releases.withdraw(lang, version, { now: stamp(), onCommit: id => audit(user, 'book-release-withdrawn', id) });
      return [200, { version: 1, ...result }];
    }
    if (path === READER_CODES_PATH) {
      if (method === 'GET') {
        noQuery(url);
        admin(req, { write: false });
        return [200, { version: 1, codes: books.listReaderCodes({ now: stamp() }) }];
      }
      if (method !== 'POST') throw fault(405, 'METHOD_NOT_ALLOWED');
      noQuery(url);
      const before = admin(req, { write: true });
      const input = await json(req, 4096);
      const latest = checkAdmin(req, before);
      for (const key of Object.keys(input)) if (!['bookId', 'channel', 'weeks', 'perkDays', 'note', 'order'].includes(key)) throw fault(400, 'INVALID_INPUT');
      // 감사 기록은 코드 발급과 같은 트랜잭션 안에서 써서 부분 반영 · 중복 발급을 막는다(코드 원문은 남기지 않는다)
      const result = books.issueReaderCode(input, { now: stamp(), actor: 'admin:' + latest.user.id, onCommit: issued => audit(latest.user, issued.duplicate ? 'book-reader-code-shown-again' : 'book-reader-code-issued', issued.codeId) });
      return [result.duplicate ? 200 : 201, { version: 1, ...result }];
    }
    const revokeMatch = path.match(READER_REVOKE_PATH);
    if (revokeMatch || path === READER_CODES_PATH + '/revoke-by-order') {
      if (method !== 'POST') throw fault(405, 'METHOD_NOT_ALLOWED');
      noQuery(url);
      const before = admin(req, { write: true });
      const input = await json(req, 1024);
      const latest = checkAdmin(req, before);
      if (Object.keys(input).length !== (revokeMatch ? 0 : 2)) throw fault(400, 'INVALID_INPUT');
      const options = { now: stamp(), actor: 'admin:' + latest.user.id, onCommit: revoked => audit(latest.user, 'book-reader-code-revoked', revoked.codeId) };
      const result = revokeMatch ? books.revokeReaderCode(revokeMatch[1], options) : books.revokeReaderCodeByOrder(input, options);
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
      const latest = checkAdmin(req, before);
      if (action === 'mark-paid') {
        for (const key of Object.keys(input)) if (!['paidAmount', 'pgPaymentId'].includes(key)) throw fault(400, 'INVALID_INPUT');
        const result = books.settleOrderPaid(orderId, { pgProvider: 'manual', pgPaymentId: input.pgPaymentId ?? null, paidAmount: input.paidAmount, now: stamp(), actor: 'admin:' + latest.user.id });
        if (!result.duplicate) audit(latest.user, 'book-order-marked-paid', orderId);
        return [200, { version: 1, ...result }];
      }
      if (action === 'reconcile') {
        // 남은 환불 잠금을 결제사 상태와 수동 대조한다
        if (Object.keys(input).length) throw fault(400, 'INVALID_INPUT');
        const result = await books.reconcileOrder(orderId, { now: stamp() });
        if (result.reconciled) audit(latest.user, 'book-order-reconciled', orderId);
        return [200, { version: 1, ...result }];
      }
      for (const key of Object.keys(input)) if (!['force', 'reason', 'skipPgCancel'].includes(key)) throw fault(400, 'INVALID_INPUT');
      if (input.force !== undefined && typeof input.force !== 'boolean') throw fault(400, 'INVALID_INPUT');
      if (input.skipPgCancel !== undefined && typeof input.skipPgCancel !== 'boolean') throw fault(400, 'INVALID_INPUT');
      // 포트원 · 토스 결제는 결제사 취소가 확인돼야 환불된다. skipPgCancel은 관리자가 결제사 화면에서 이미 취소했을 때만
      const result = await books.refundOrder(orderId, { force: input.force === true, reason: input.reason ?? '', skipPgCancel: input.skipPgCancel === true, now: stamp(), actor: 'admin:' + latest.user.id });
      // 결제사가 취소를 접수만 했으면(비동기) 202: 주문은 PAID 그대로, 내려받기만 잠긴다
      // 이미 접수된 취소를 다시 확인한 것(duplicate)은 감사 기록을 다시 남기지 않는다
      if (result.pending) { if (!result.duplicate) audit(latest.user, 'book-order-refund-requested', orderId); }
      else if (!result.duplicate) audit(latest.user, result.forced ? 'book-order-refunded-forced' : 'book-order-refunded', orderId);
      return [result.pending ? 202 : 200, { version: 1, ...result }];
    }
    throw fault(404, 'NOT_FOUND', '요청한 주소를 찾을 수 없어요.');
  }

  return async function bookStoreRoutes(req, res, url) {
    const path = url.pathname;
    if (!isBookStorePath(path)) return false;
    const method = req.method, adminPath = path === BOOK_STORE_PATHS.admin || path.startsWith(BOOK_STORE_PATHS.admin + '/');
    const readerFilePath = READER_FILE_PATH.test(path);
    res.setHeader('Cache-Control', 'no-store');
    if (readerFilePath) {
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Referrer-Policy', 'no-referrer');
    }
    if (!adminPath) {
      const requestOrigin = req.headers.origin;
      if (allowedOrigin(requestOrigin)) {
        res.setHeader('Access-Control-Allow-Origin', requestOrigin);
        res.setHeader('Access-Control-Allow-Methods', readerFilePath ? 'GET, HEAD, OPTIONS' : 'GET, POST, OPTIONS');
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
      if (method === 'PUT' && path.startsWith(RELEASES_PATH + '/')) {
        await drainUpload(req);
        if (!res.headersSent) res.setHeader('Connection', 'close');
      }
      const safe = error instanceof BookFault ? error : fault(503, 'TEMPORARY_UNAVAILABLE', '잠시 후 다시 시도해 주세요.', true);
      if (safe.status === 429) res.setHeader('Retry-After', '60');
      if (readerFilePath && !res.headersSent && !res.writableEnded) {
        const message = '파일을 받으려면 웹북을 다시 열어 주세요. https://synk.im/ai/manual/\nPlease reopen the webbook to download the file. https://synk.im/ai/manual/';
        res.writeHead(safe.status, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end(method === 'HEAD' ? undefined : message);
        return true;
      }
      if (!res.headersSent && !res.writableEnded) send(res, safe.status, { error: { code: safe.code, message: safe.message, retryable: safe.retryable, ...(Array.isArray(error.reasons) ? { reasons: error.reasons } : {}) } });
    }
    return true;
  };
}
