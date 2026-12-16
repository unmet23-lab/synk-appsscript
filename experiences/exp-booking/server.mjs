// EXPERIENCE 가견적 계산기와 팝업 사전 알림 로컬 서버 (사전 검증판 · 온라인 결제 및 외부 발송 미연동).
// 실행: node experiences/exp-booking/server.mjs [--port 4175] [--host 127.0.0.1] [--operator-token <키>]
//   운영자 전용 티켓 API(발급 · 체크인 · 환불 · 집계)는 X-Operator-Token 헤더가 있어야 한다. 키를 주지 않으면 기동 때 새로 만들어 콘솔에 알린다.
// 외부 패키지와 외부 네트워크 요청 없이 Node 내장 모듈만 쓴다.

import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { mkdirSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID, createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import {
  QuoteError, calculateTeamTalkQuote, calculateOrbitPopupQuote, calculateRestTripQuote, validateWaitlistInput,
  TEAM_TALK_KEYS, ORBIT_KEYS, REST_TRIP_KEYS,
} from './src/quote-engine.mjs';
import {
  calculateRefund, evaluateLaborCap, getPrelaunchGateStatus, assertPaymentAdapterAllowed, PAYMENT_MODE,
} from './src/prelaunch-calc.mjs';
import { openTicketStore, DEFAULT_TICKET_DATA_FILE } from './src/ticket-store.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..', '..');
const PUBLIC_DIR = path.join(HERE, 'public');
const FONT_DIR = path.join(REPO, 'experiences', 'synk-park', 'assets', 'fonts');
const KIT_DIR = path.join(REPO, 'docs', '오리진', 'EXPERIENCE', '키트');
export const DEFAULT_DATA_FILE = path.join(HERE, '.data', 'booking-store.sqlite');
export { DEFAULT_TICKET_DATA_FILE };
export const DEFAULT_PORT = 4175;
export const DEFAULT_HOST = '127.0.0.1';

export const BODY_LIMIT_BYTES = 16 * 1024;
const DRAIN_TIMEOUT_MS = 300;
const CLOSE_SAFETY_MS = 1000;
export const WAITLIST_RETENTION_MS = 10 * 24 * 60 * 60 * 1000;
export const WAITLIST_NOTICE = '사전 검증판에서는 이메일을 서버에 저장하지 않고 인원별 희망 수요만 익명 집계합니다(10일 뒤 자동 삭제). 정식 알림 접수는 이메일 본인 확인 기능을 연 뒤 새로 받습니다.';

export const KIT_ROUTES = Object.freeze({
  '/kit/proposal': path.join(KIT_DIR, '기업_반나절_소개서.html'),
  '/kit/print-pack': path.join(KIT_DIR, '현장_인쇄팩.html'),
  '/kit/ops-manual': path.join(KIT_DIR, '실견적_현장매뉴얼.html'),
  '/kit/rest-trip': path.join(KIT_DIR, '기억의소풍_기관키트.html'),
  '/kit/orbit04-venue': path.join(KIT_DIR, '궤도04_공간제휴_소개서.html'),
  '/kit/brochure': path.join(KIT_DIR, 'EXPERIENCE_3상품_통합브로슈어.html'),
});
// 소개서 HTML이 상대 경로(../../../../experiences/synk-park/assets/fonts/)로 부르는 글꼴을 서버에서도 받게 한다.
const FONT_PREFIXES = ['/shared-fonts/', '/experiences/synk-park/assets/fonts/'];
const PUBLIC_FILES = new Set(['index.html', 'styles.css', 'app.mjs']);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2',
};

function securityHeaders({ inlineStyle = false } = {}) {
  return {
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Content-Security-Policy': [
      "default-src 'self'",
      "script-src 'self'",
      inlineStyle ? "style-src 'self' 'unsafe-inline'" : "style-src 'self'",
      "font-src 'self'",
      "img-src 'self' data:",
      "connect-src 'self'",
      "object-src 'none'",
      "base-uri 'none'",
      "form-action 'none'",
      "frame-ancestors 'self'",
    ].join('; '),
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
  };
}

class HttpError extends Error {
  constructor(status, code, message, { closeConnection = false } = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.closeConnection = closeConnection;
  }
}

function closeSocketAfterFlush(req) {
  const socket = req?.socket;
  if (!socket) return;
  if (!req.complete) req.resume();
  socket.resume();
  socket.end();
  setTimeout(() => { if (!socket.destroyed) socket.destroy(); }, CLOSE_SAFETY_MS).unref();
}

function sendJson(res, status, body, { closeConnection = false, req = null } = {}) {
  const text = JSON.stringify(body);
  const headers = {
    ...securityHeaders(),
    'Content-Type': MIME['.json'],
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(text),
  };
  if (closeConnection) {
    headers.Connection = 'close';
    res.shouldKeepAlive = false;
  }
  res.writeHead(status, headers);
  if (closeConnection) res.end(text, () => closeSocketAfterFlush(req));
  else res.end(text);
}

function sendError(res, error, req) {
  const options = { closeConnection: Boolean(error?.closeConnection), req };
  if (error instanceof QuoteError || error instanceof HttpError) {
    sendJson(res, error.status, { ok: false, error: error.code, message: error.message }, options);
    return;
  }
  sendJson(res, 500, { ok: false, error: 'internal', message: '서버에서 처리하지 못했습니다.' }, options);
}

/**
 * JSON 본문을 16KiB까지만 읽는다. 넘는 순간(선언 길이로든 실제 바이트로든) 남은 본문을 버리기 시작하고,
 * 300ms 안에 끝나지 않아도(전송이 중간에 멈춰도) 바로 413 + Connection: close로 끊는다.
 */
function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const declared = Number(req.headers['content-length']);
    let size = 0;
    let settled = false;
    let draining = false;
    const chunks = [];
    const tooLargeError = () => new HttpError(413, 'body_too_large', '요청 본문이 16KiB를 넘었습니다.', { closeConnection: true });
    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      fn(value);
    };
    const startDrain = () => {
      if (draining) return;
      draining = true;
      chunks.length = 0;
      req.removeAllListeners('data');
      req.on('data', () => {});
      req.resume();
      const fail = () => { clearTimeout(timer); finish(reject, tooLargeError()); };
      const timer = setTimeout(fail, DRAIN_TIMEOUT_MS);
      timer.unref();
      req.once('end', fail);
      req.once('close', fail);
    };
    req.on('error', (error) => finish(reject, error));
    req.on('end', () => {
      if (draining) return;
      const text = Buffer.concat(chunks).toString('utf8').trim();
      if (!text) { finish(resolve, {}); return; }
      try {
        finish(resolve, JSON.parse(text));
      } catch {
        finish(reject, new HttpError(400, 'invalid_json', 'JSON 형식이 아닙니다.'));
      }
    });
    if (Number.isFinite(declared) && declared > BODY_LIMIT_BYTES) { startDrain(); return; }
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > BODY_LIMIT_BYTES) { startDrain(); return; }
      chunks.push(chunk);
    });
  });
}

function hasTraversal(rawPath) {
  let decoded = rawPath;
  for (let i = 0; i < 2; i += 1) {
    try { decoded = decodeURIComponent(decoded); } catch { return true; }
  }
  if (decoded.includes('\0')) return true;
  return decoded.split(/[\\/]+/).some((seg) => seg === '..' || seg === '.');
}

function safeJoin(root, relative) {
  const target = path.resolve(root, '.' + path.sep + relative);
  if (target !== root && !target.startsWith(root + path.sep)) return null;
  return target;
}

const notFound = () => new HttpError(404, 'not_found', '찾는 파일이 없습니다.');

async function serveFile(res, filePath, method, { inlineStyle = false } = {}) {
  let info;
  try { info = await stat(filePath); } catch { throw notFound(); }
  if (!info.isFile()) throw notFound();
  const ext = path.extname(filePath).toLowerCase();
  const type = MIME[ext];
  if (!type) throw notFound();
  const body = await readFile(filePath);
  res.writeHead(200, {
    ...securityHeaders({ inlineStyle }),
    'Content-Type': type,
    'Content-Length': body.length,
    'Cache-Control': ext === '.woff2' ? 'public, max-age=86400' : 'no-cache',
  });
  res.end(method === 'HEAD' ? undefined : body);
}

// ───────────── 사전 알림 저장소 ─────────────

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const isBusy = (error) => error?.errcode === 5 || error?.errcode === 6 || /SQLITE_BUSY|SQLITE_LOCKED|database is locked/i.test(String(error?.message));
const hashToken = (token) => createHash('sha256').update(token).digest('hex');

/** busy_timeout = 0으로 이벤트 루프를 막지 않고, BUSY면 비동기로 물러났다가 다시 시도한다. */
export async function withBusyRetry(fn, { attempts = 8, baseDelayMs = 15 } = {}) {
  for (let i = 0; ; i += 1) {
    try {
      return fn();
    } catch (error) {
      if (!isBusy(error) || i >= attempts - 1) {
        if (isBusy(error)) throw new HttpError(503, 'store_busy', '잠시 뒤 다시 시도해 주세요.');
        throw error;
      }
      await sleep(baseDelayMs * (i + 1));
    }
  }
}

const SCHEMA_VERSION = 1;
const REQUIRED_COLUMNS = ['id', 'team_size', 'cancel_token_hash', 'created_at_ms', 'expires_at_ms'];
const CREATE_TABLE_SQL = `CREATE TABLE waitlist_demand (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    team_size INTEGER NOT NULL CHECK (team_size IN (2, 3, 4)),
    cancel_token_hash TEXT NOT NULL UNIQUE,
    created_at_ms INTEGER NOT NULL,
    expires_at_ms INTEGER NOT NULL
  );`;

function incompatibleSchema(detail) {
  const error = new Error(`사전 알림 저장소의 스키마가 이 서버와 맞지 않아 열지 않았습니다(원본은 그대로 둡니다): ${detail}`);
  error.code = 'incompatible_schema';
  return error;
}

function inTransaction(db, mode, fn) {
  db.exec(mode);
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    if (db.isTransaction) db.exec('ROLLBACK');
    throw error;
  }
}

function readSchema(db) {
  return {
    ver: Number(db.prepare('PRAGMA user_version').get().user_version),
    tables: db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND substr(name, 1, 7) != 'sqlite_'").all().map((row) => row.name),
  };
}

/** 실행 중 다른 연결이 미래 버전으로 올렸다면 그 행을 지우거나 바꾸지 않도록 트랜잭션 안에서 다시 본다. */
function assertVersion1(db) {
  const ver = Number(db.prepare('PRAGMA user_version').get().user_version);
  if (ver !== SCHEMA_VERSION) throw incompatibleSchema(`실행 중 user_version이 ${ver}로 바뀌었습니다`);
}

function assertSchemaV1(db, tables) {
  if (!tables.includes('waitlist_demand')) throw incompatibleSchema('user_version 1인데 waitlist_demand 표가 없습니다');
  const columns = new Set(db.prepare('PRAGMA table_info(waitlist_demand)').all().map((row) => row.name));
  const missing = REQUIRED_COLUMNS.filter((name) => !columns.has(name));
  if (missing.length) throw incompatibleSchema(`waitlist_demand에 필수 칸이 없습니다: ${missing.join(', ')}`);
}

/**
 * user_version을 무조건 덮어쓰지 않는다. 빈 새 DB(버전 0 · 사용자 표 0개)만 만들고,
 * 버전 1은 표와 필수 칸을 확인하며, 그 밖(미래 버전, 모르는 표가 있는 버전 0)은 손대지 않고 거부한다.
 */
function prepareSchema(db) {
  db.exec('PRAGMA busy_timeout = 0;');
  const first = inTransaction(db, 'BEGIN', () => readSchema(db));
  if (first.ver === 0 && first.tables.length === 0) {
    db.exec('PRAGMA journal_mode = WAL;');
    inTransaction(db, 'BEGIN IMMEDIATE', () => {
      const again = readSchema(db);
      if (again.ver === 0 && again.tables.length === 0) {
        db.exec(CREATE_TABLE_SQL);
        db.exec(`PRAGMA user_version = ${SCHEMA_VERSION};`);
      } else if (again.ver === SCHEMA_VERSION) {
        assertSchemaV1(db, again.tables); // 그사이 다른 프로세스가 같은 스키마를 만들었다.
      } else {
        throw incompatibleSchema(`user_version ${again.ver}, 표 ${again.tables.join(', ') || '없음'}`);
      }
    });
  } else if (first.ver === SCHEMA_VERSION) {
    inTransaction(db, 'BEGIN', () => {
      const again = readSchema(db);
      if (again.ver !== SCHEMA_VERSION) throw incompatibleSchema(`user_version ${again.ver}, 표 ${again.tables.join(', ') || '없음'}`);
      assertSchemaV1(db, again.tables);
    });
    db.exec('PRAGMA journal_mode = WAL;');
  } else {
    throw incompatibleSchema(`user_version ${first.ver}, 표 ${first.tables.join(', ') || '없음'}`);
  }
  db.exec('PRAGMA synchronous = NORMAL;');
  db.exec('PRAGMA secure_delete = ON;');
}

/**
 * 사전 검증판 수요 집계. 이메일 칸 자체가 없고 원문은 검증 직후 버린다.
 * 남기는 것은 인원(2~4), 철회 번호의 해시, 접수 시각과 10일 뒤 만료 시각뿐이다.
 */
export function openWaitlistStore(dataFile, { now = Date.now } = {}) {
  let location = ':memory:';
  if (dataFile !== null) {
    location = dataFile ?? DEFAULT_DATA_FILE;
    mkdirSync(path.dirname(location), { recursive: true });
  }
  const db = new DatabaseSync(location);
  try {
    prepareSchema(db);
  } catch (error) {
    if (db.isOpen) db.close();
    throw error;
  }
  const purge = db.prepare('DELETE FROM waitlist_demand WHERE expires_at_ms <= ?');
  const insert = db.prepare('INSERT INTO waitlist_demand (team_size, cancel_token_hash, created_at_ms, expires_at_ms) VALUES (?, ?, ?, ?)');
  const remove = db.prepare('DELETE FROM waitlist_demand WHERE cancel_token_hash = ?');
  const total = db.prepare('SELECT COUNT(*) AS n FROM waitlist_demand');
  const grouped = db.prepare('SELECT team_size AS teamSize, COUNT(*) AS n FROM waitlist_demand GROUP BY team_size');

  /** 모든 읽기 · 쓰기를 버전 1 확인과 한 트랜잭션으로 묶는다. 버전이 다르면 아무 행도 건드리지 않고 거부한다. */
  const guarded = (mode, fn) => inTransaction(db, mode, () => {
    assertVersion1(db);
    return fn();
  });

  // 기동 직후 10일 지난 행을 바로 지운다. 한 시간 안에 끄는 로컬 사용에서도 만료 행이 남지 않는다.
  try {
    const nowMs = now();
    guarded('BEGIN IMMEDIATE', () => purge.run(nowMs));
  } catch (error) {
    // 스키마가 바뀐 DB는 열어 두지 않고 바로 거부한다. 일시적 잠금(SQLITE_BUSY 등)만 기록하고 계속 연다.
    if (error?.code === 'incompatible_schema') {
      try { db.close(); } catch { /* 이미 닫힘 */ }
      throw error;
    }
    console.error(`[exp-booking] 기동 시 만료 행 정리 실패: ${error?.message ?? error}`);
  }

  return {
    location,
    db,
    /** 주기 정리 타이머와 요약 · 접수 · 철회가 함께 쓰는 만료 행 삭제. 닫힌 뒤에는 아무것도 하지 않는다. */
    async purgeExpired() {
      if (!db.isOpen) return 0;
      const nowMs = now();
      return Number((await withBusyRetry(() => guarded('BEGIN IMMEDIATE', () => purge.run(nowMs)))).changes);
    },
    async add({ teamSize }) {
      const nowMs = now();
      const expiresAtMs = nowMs + WAITLIST_RETENTION_MS;
      const cancelToken = randomUUID();
      await withBusyRetry(() => guarded('BEGIN IMMEDIATE', () => {
        purge.run(nowMs);
        insert.run(teamSize, hashToken(cancelToken), nowMs, expiresAtMs);
      }));
      return { cancelToken, expiresAtMs };
    },
    /** 만료 행 정리와 철회 번호 DELETE를 한 트랜잭션으로 묶는다. 만료된 번호는 먼저 지워져 404가 된다. */
    async remove(token) {
      const tokenHash = hashToken(token);
      const result = await withBusyRetry(() => guarded('BEGIN IMMEDIATE', () => {
        purge.run(now());
        return remove.run(tokenHash);
      }));
      return Number(result.changes) === 1;
    },
    async summary() {
      const nowMs = now();
      await withBusyRetry(() => guarded('BEGIN IMMEDIATE', () => purge.run(nowMs)));
      const { n, rows } = await withBusyRetry(() => guarded('BEGIN', () => ({ n: Number(total.get().n), rows: grouped.all() })));
      const byTeamSize = { '2': 0, '3': 0, '4': 0 };
      for (const row of rows) byTeamSize[String(row.teamSize)] = Number(row.n);
      return { totalCount: n, byTeamSize };
    },
    close() {
      if (db.isOpen) db.close();
    },
  };
}

// ───────────── 서버 ─────────────

/**
 * 티켓 저장소 위치: ticketDataFile을 주면 그것, dataFile이 null(시험)이면 메모리,
 * dataFile을 따로 줬으면 같은 폴더의 ticket-revisit.sqlite(시험 임시 폴더 밖을 더럽히지 않게), 아니면 기본 파일.
 */
export function resolveTicketDataFile(options = {}) {
  if (options.ticketDataFile !== undefined) return options.ticketDataFile;
  if (options.dataFile === null) return null;
  if (typeof options.dataFile === 'string') return path.join(path.dirname(options.dataFile), 'ticket-revisit.sqlite');
  return DEFAULT_TICKET_DATA_FILE;
}

export const OPERATOR_TOKEN_HEADER = 'x-operator-token';
const OPERATOR_TOKEN_RE = /^[\x21-\x7e]{16,256}$/;

function operatorAuthError() {
  return new HttpError(401, 'operator_auth_required', '운영자 인증 키가 필요합니다.');
}

/** 헤더의 운영자 키를 길이가 달라도 시간 차가 새지 않게 sha256 다이제스트끼리 timingSafeEqual로 비교한다. */
function checkOperatorToken(req, expectedDigest) {
  const raw = req.headers[OPERATOR_TOKEN_HEADER];
  if (typeof raw !== 'string' || raw === '') throw operatorAuthError();
  const given = createHash('sha256').update(raw).digest();
  if (!timingSafeEqual(given, expectedDigest)) throw operatorAuthError();
}

const TOKEN_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function createBookingServer(options = {}) {
  const now = typeof options.now === 'function' ? options.now : Date.now;
  if (options.operatorToken !== undefined && (typeof options.operatorToken !== 'string' || !OPERATOR_TOKEN_RE.test(options.operatorToken))) {
    throw new TypeError('operatorToken은 공백 없는 16~256자 문자열이어야 합니다.');
  }
  const operatorToken = options.operatorToken ?? randomBytes(32).toString('hex');
  const operatorDigest = createHash('sha256').update(operatorToken).digest();
  const store = openWaitlistStore(options.dataFile, { now });
  let ticketStore;
  try {
    ticketStore = openTicketStore(resolveTicketDataFile(options), { now });
  } catch (error) {
    store.close();
    throw error;
  }

  const routes = {
    'POST /api/quote/team-talk': {
      keys: TEAM_TALK_KEYS,
      run: (body) => calculateTeamTalkQuote(body),
    },
    'POST /api/quote/orbit04': {
      keys: ORBIT_KEYS,
      run: (body) => calculateOrbitPopupQuote(body),
    },
    'POST /api/quote/rest-trip': {
      keys: REST_TRIP_KEYS,
      run: (body) => calculateRestTripQuote(body),
    },
    'POST /api/waitlist/orbit04': {
      keys: null, // 금지 식별자와 허용 키는 validateWaitlistInput이 가린다.
      run: async (body) => {
        // 이메일은 형식 검증에만 쓰고 여기서 버린다. 저장소로는 인원만 넘긴다.
        const { teamSize } = validateWaitlistInput(body);
        const { cancelToken, expiresAtMs } = await store.add({ teamSize });
        return {
          saved: true,
          emailStored: false,
          teamSize,
          cancelToken,
          expiresAt: new Date(expiresAtMs).toISOString(),
          notice: WAITLIST_NOTICE,
        };
      },
    },
    'DELETE /api/waitlist/orbit04': {
      keys: ['token'],
      run: async (body) => {
        if (typeof body.token !== 'string' || !TOKEN_RE.test(body.token)) {
          throw new HttpError(400, 'invalid_withdraw', '철회 번호를 확인해 주세요.');
        }
        const removed = await store.remove(body.token.toLowerCase());
        if (!removed) throw new HttpError(404, 'not_found', '일치하는 신청이 없습니다. 철회 번호를 확인해 주세요.');
        return { deleted: true };
      },
    },
    'GET /api/waitlist/orbit04/summary': {
      run: () => store.summary(),
    },
    // ───── 선행 관문(실결제 · 외부 발송은 출시 전 보안 잠금으로 막혀 있다)
    'GET /api/prelaunch/status': {
      // 운영자 키 자체는 절대 내보내지 않고, 티켓 API에 인증이 필요하다는 사실만 알린다.
      run: () => ({ ...getPrelaunchGateStatus(), operatorAuthRequired: true }),
    },
    'POST /api/prelaunch/refund': {
      keys: null, // 허용 키는 calculateRefund가 가린다.
      run: (body) => calculateRefund(body),
    },
    'POST /api/prelaunch/labor-cap': {
      keys: null,
      run: (body) => evaluateLaborCap(body),
    },
    'POST /api/prelaunch/payment-switch': {
      keys: null,
      // 본문과 상관없이 실결제로 바꾸는 길은 없다: 실결제 어댑터를 요청한 것으로 보고 항상 403 t2_locked.
      run: () => assertPaymentAdapterAllowed({ adapter: 'live_pg' }),
    },
    // ───── 개인정보 0건 1회용 티켓 · 재방문 대조(개인정보 키 거부는 unknown_field보다 먼저 저장소가 한다)
    // 네 주소 모두 운영자 전용: X-Operator-Token이 없거나 틀리면 본문을 읽기 전에 401 operator_auth_required.
    'POST /api/tickets/issue': {
      operator: true,
      keys: null,
      run: (body) => ticketStore.issueTicket(body),
    },
    'POST /api/tickets/checkin': {
      operator: true,
      keys: null,
      run: (body) => ticketStore.checkInTicket(body),
    },
    'POST /api/tickets/refund': {
      operator: true,
      keys: null,
      run: (body) => ticketStore.markRefunded(body),
    },
    'GET /api/tickets/summary': {
      operator: true,
      run: async (_body, url) => {
        const eventId = url.searchParams.get('eventId');
        if (eventId === null) return { paymentMode: PAYMENT_MODE, ...(await ticketStore.listEvents()) };
        return { paymentMode: PAYMENT_MODE, summary: await ticketStore.summarizeEvent(eventId) };
      },
    },
    'GET /api/health': {
      run: () => ({ mode: '사전 검증판 · 온라인 결제 및 외부 발송 미연동' }),
    },
  };

  const server = http.createServer(async (req, res) => {
    try {
      const method = req.method ?? 'GET';
      const rawUrl = req.url ?? '/';
      if (typeof rawUrl !== 'string' || !rawUrl.startsWith('/') || rawUrl.startsWith('//')) {
        throw new HttpError(400, 'invalid_url', '잘못된 요청 주소입니다.');
      }
      let url;
      try {
        url = new URL(rawUrl, 'http://127.0.0.1');
        decodeURIComponent(url.pathname);
      } catch {
        throw new HttpError(400, 'invalid_url', '잘못된 요청 주소입니다.');
      }
      const rawPath = rawUrl.split('?')[0].split('#')[0];
      if (hasTraversal(rawPath)) throw notFound();
      const pathname = url.pathname;

      if (pathname.startsWith('/api/')) {
        const route = routes[`${method} ${pathname}`];
        if (!route) {
          const exists = Object.keys(routes).some((key) => key.endsWith(` ${pathname}`));
          throw new HttpError(exists ? 405 : 404, exists ? 'method_not_allowed' : 'not_found', exists ? '허용하지 않는 방식입니다.' : '없는 주소입니다.');
        }
        if (route.operator) checkOperatorToken(req, operatorDigest);
        let body = {};
        if (method === 'POST' || method === 'DELETE') {
          body = await readJsonBody(req);
          if (body === null || typeof body !== 'object' || Array.isArray(body)) {
            throw new HttpError(400, 'invalid_body', '요청 본문은 JSON 객체여야 합니다.');
          }
          if (route.keys) {
            for (const key of Object.keys(body)) {
              if (!route.keys.includes(key)) throw new HttpError(400, 'unknown_field', `받지 않는 항목입니다: ${key}`);
            }
          }
        }
        const result = await route.run(body, url);
        sendJson(res, 200, { ok: true, ...result });
        return;
      }

      if (method !== 'GET' && method !== 'HEAD') throw new HttpError(405, 'method_not_allowed', 'GET만 받습니다.');

      if (Object.hasOwn(KIT_ROUTES, pathname)) {
        await serveFile(res, KIT_ROUTES[pathname], method, { inlineStyle: true });
        return;
      }

      const fontPrefix = FONT_PREFIXES.find((prefix) => pathname.startsWith(prefix));
      if (fontPrefix) {
        const name = pathname.slice(fontPrefix.length);
        if (!/^[A-Za-z0-9_-]+\.woff2$/.test(name)) throw notFound();
        const target = safeJoin(FONT_DIR, name);
        if (!target) throw notFound();
        await serveFile(res, target, method);
        return;
      }

      // 화면이 서버와 같은 계산을 그 자리에서 하도록 순수 계산 모듈 둘(가견적 · 선행 관문)만 내보낸다.
      if (pathname === '/src/quote-engine.mjs' || pathname === '/src/prelaunch-calc.mjs') {
        await serveFile(res, path.join(HERE, 'src', pathname.slice('/src/'.length)), method);
        return;
      }

      const relative = pathname === '/' ? 'index.html' : pathname.slice(1);
      if (!PUBLIC_FILES.has(relative)) throw notFound();
      await serveFile(res, path.join(PUBLIC_DIR, relative), method);
    } catch (error) {
      if (!res.headersSent) sendError(res, error, req);
      else if (error?.closeConnection) res.end(() => closeSocketAfterFlush(req));
      else res.end();
    }
  });

  // 요청이 없어도 10일 지난 행이 남지 않도록 주기적으로 지운다. 프로세스 종료를 붙잡지 않는다.
  const logPurgeError = (when) => (error) => {
    console.error(`[exp-booking] ${when} 만료 행 정리 실패: ${error?.message ?? error}`);
  };
  store.purgeExpired().catch(logPurgeError('기동 시'));
  const purgeInterval = setInterval(() => {
    store.purgeExpired().catch(logPurgeError('주기'));
  }, options.purgeMs || 60 * 60 * 1000);
  purgeInterval.unref?.();

  server.store = store;
  server.ticketStore = ticketStore;
  server.operatorToken = operatorToken;
  const originalClose = server.close.bind(server);
  server.close = (callback) => {
    clearInterval(purgeInterval);
    const result = originalClose((error) => {
      store.close();
      ticketStore.close();
      callback?.(error);
    });
    server.closeAllConnections?.();
    return result;
  };
  return server;
}

export function parseArgs(argv) {
  const read = (flag) => {
    const index = argv.indexOf(flag);
    if (index === -1) return undefined;
    const value = argv[index + 1];
    if (value === undefined || value.trim() === '' || value.startsWith('--')) throw new Error(`${flag} 값이 비어 있습니다.`);
    return value;
  };
  const rawPort = read('--port');
  const port = rawPort === undefined ? DEFAULT_PORT : Number(rawPort);
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error(`잘못된 포트입니다: ${rawPort}`);
  const host = read('--host') ?? DEFAULT_HOST;
  if (!/^[A-Za-z0-9.:-]+$/.test(host)) throw new Error(`잘못된 호스트입니다: ${host}`);
  const operatorToken = read('--operator-token');
  if (operatorToken !== undefined && !OPERATOR_TOKEN_RE.test(operatorToken)) throw new Error('--operator-token은 공백 없는 16~256자여야 합니다.');
  return { port, host, ...(operatorToken === undefined ? {} : { operatorToken }) };
}

function isSameModulePath(argvPath, modulePath) {
  if (!argvPath || !modulePath) return false;
  const norm = (p) => {
    let real;
    try { real = realpathSync(path.resolve(p)); } catch { real = path.resolve(p); }
    return process.platform === 'win32' ? real.toLowerCase() : real;
  };
  return norm(argvPath) === norm(modulePath);
}

if (isSameModulePath(process.argv[1], fileURLToPath(import.meta.url))) {
  const { port, host, operatorToken } = parseArgs(process.argv.slice(2));
  const server = createBookingServer({ operatorToken });
  server.listen(port, host, () => {
    const address = server.address();
    const displayHost = host.includes(':') ? `[${host}]` : host;
    console.log(`EXPERIENCE 가견적·사전 알림(사전 검증판): http://${displayHost}:${address.port}/`);
    // 사전 검증판 로컬 실행 편의: 운영자 접속 주소(해시는 서버로 보내지지 않고 화면이 읽은 뒤 주소창에서 지운다)
    console.log(`운영자 접속 주소: http://${displayHost}:${address.port}/#op=${encodeURIComponent(server.operatorToken)}`);
    console.log(`운영자 키: ${server.operatorToken}`);
  });
  const shutdown = () => server.close(() => process.exit(0));
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
