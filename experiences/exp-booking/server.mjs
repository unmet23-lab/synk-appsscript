// EXPERIENCE 가견적 계산기와 팝업 사전 알림 로컬 서버 (사전 검증판 · 온라인 결제 및 외부 발송 미연동).
// 실행: node experiences/exp-booking/server.mjs [--port 4175] [--host 127.0.0.1] [--operator-token <키>]
//   운영자 전용 티켓 API(발급 · 체크인 · 환불 · 집계)는 X-Operator-Token 헤더가 있어야 한다. 키를 주지 않으면 기동 때 새로 만들어 콘솔에 알린다.
// 외부 패키지와 외부 네트워크 요청 없이 Node 내장 모듈만 쓴다.

import http from 'node:http';
import https from 'node:https';
import nodeTls from 'node:tls';
import net from 'node:net';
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
import { createSecurityLockBridge, FailClosedBootError, SecurityLockError } from './src/security-lock/index.mjs';
import { HTTP_STATUS } from './src/security-lock/server-bridge.mjs';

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

function securityHeaders({ inlineStyle = false, formActionSelf = false } = {}) {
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
      // 확인 메일 화면만 같은 서버로 보내는 확인 버튼 폼을 허용한다
      formActionSelf ? "form-action 'self'" : "form-action 'none'",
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

/**
 * API 결과 전송. 결과에 ok가 이미 있으면 덮어쓰지 않고(실패가 ok: true로 둔갑하지 않게),
 * 결과가 숨은 HTTP 상태(HTTP_STATUS)를 가졌으면 그 상태로 보낸다.
 */
function sendApiResult(res, result) {
  const obj = result && typeof result === 'object' ? result : {};
  const status = Number.isInteger(obj[HTTP_STATUS]) ? obj[HTTP_STATUS] : 200;
  sendJson(res, status, Object.hasOwn(obj, 'ok') ? { ...obj } : { ok: true, ...obj });
}

const headerText = (v) => (typeof v === 'string' ? v : undefined);

function sendError(res, error, req) {
  const options = { closeConnection: Boolean(error?.closeConnection), req };
  // 보안 잠금 오류: 4xx는 코드와 안전 문구 그대로, 5xx는 내부 사정이 새지 않게 문구를 일반화한다
  if (error instanceof FailClosedBootError) {
    sendJson(res, 500, { ok: false, error: 'fail_closed_boot', message: '출시 전 보안 잠금 기동 조건을 채우지 못해 처리하지 않았습니다.' }, options);
    return;
  }
  if (error instanceof SecurityLockError) {
    if (Number.isInteger(error.status) && error.status >= 500) {
      sendJson(res, error.status, { ok: false, error: error.code, message: '보안 잠금 설정 문제로 처리하지 못했습니다.' }, options);
      return;
    }
    if (Number.isInteger(error.status) && error.status >= 400) {
      sendJson(res, error.status, { ok: false, error: error.code, message: error.message }, options);
      return;
    }
    sendJson(res, 500, { ok: false, error: 'internal', message: '서버에서 처리하지 못했습니다.' }, options);
    return;
  }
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
  return readJsonBodyWithRaw(req).then(({ body }) => body);
}

/** 요청 본문 바이트를 16KiB까지만 모은다(크기 초과 처리는 readJsonBody 설명과 같다) */
function readBodyBuffer(req) {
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
      finish(resolve, Buffer.concat(chunks));
    });
    if (Number.isFinite(declared) && declared > BODY_LIMIT_BYTES) { startDrain(); return; }
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > BODY_LIMIT_BYTES) { startDrain(); return; }
      chunks.push(chunk);
    });
  });
}

/**
 * 본문 바이트를 엄격한 UTF-8로만 푼다. 깨진 바이트(0xFF 등)를 대체 문자로 바꿔 서명 원문이 달라지는 일을 막고 400으로 거부한다.
 * 바이트 순서 표시도 지우지 않아 서명한 원문과 1바이트도 다르지 않다.
 */
function decodeUtf8Strict(buffer) {
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(buffer);
  } catch {
    throw new HttpError(400, 'invalid_utf8', '유효하지 않은 UTF-8 요청 본문입니다.');
  }
}

/** readJsonBody와 같되, 웹훅 서명 확인을 위해 파싱 전 원문 문자열도 함께 돌려준다. */
async function readJsonBodyWithRaw(req) {
  const rawBody = decodeUtf8Strict(await readBodyBuffer(req));
  const text = rawBody.trim();
  if (!text) return { body: {}, rawBody };
  try {
    return { body: JSON.parse(text), rawBody };
  } catch {
    throw new HttpError(400, 'invalid_json', 'JSON 형식이 아닙니다.');
  }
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

// ───────────── 확인 메일 링크 화면 ─────────────

/** HTML에 넣는 모든 동적 값은 이것으로 가린다 */
export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"'`=/]/g, (c) => `&#${c.charCodeAt(0)};`);
}

/** Accept에서 application/json을 text/html보다 먼저(또는 단독으로) 원할 때만 JSON으로 본다 */
function prefersJson(req) {
  const accept = String(req.headers.accept ?? '').toLowerCase();
  const json = accept.indexOf('application/json');
  if (json === -1) return false;
  const html = accept.indexOf('text/html');
  return html === -1 || json < html;
}

const VERIFY_PURPOSE_LABELS = Object.freeze({ waitlist: '팝업 오픈 사전 알림 신청', reservation: '예매 연락처 확인' });
const VERIFY_PAGE_STYLE = `*{box-sizing:border-box}body{margin:0;background:#fff;color:#111;font:16px/1.6 system-ui,-apple-system,"Segoe UI",sans-serif}
main{max-width:30rem;margin:12vh auto;padding:2rem 1.5rem;border:1px solid #111}h1{margin:0 0 1rem;font-size:1.375rem}p{margin:0 0 1rem}
dl{margin:0 0 1.5rem;display:grid;grid-template-columns:auto 1fr;gap:.25rem 1rem}dt{color:#555}dd{margin:0}
button{width:100%;padding:.875rem 1rem;border:0;background:#111;color:#fff;font:inherit;font-weight:600;cursor:pointer}button:focus-visible{outline:3px solid #555;outline-offset:2px}`;

function verifyPageShell(title, inner) {
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer"><meta name="robots" content="noindex, nofollow"><title>${escapeHtml(title)}</title><style>${VERIFY_PAGE_STYLE}</style></head>
<body><main>${inner}</main></body></html>`;
}

function confirmPageHtml(view, token) {
  const purpose = VERIFY_PURPOSE_LABELS[view.purpose] ?? '이메일 본인 확인';
  return verifyPageShell('이메일 본인 확인', `<h1>이메일 본인 확인</h1>
<p>아래 버튼을 누르면 이 메일 주소가 본인 것임을 확인하고 신청을 마칩니다. 버튼을 누르기 전에는 아무것도 처리되지 않습니다.</p>
<dl><dt>메일 주소</dt><dd>${escapeHtml(view.maskedEmail)}</dd><dt>신청 내용</dt><dd>${escapeHtml(purpose)}</dd><dt>동의 약관 판</dt><dd>${escapeHtml(view.consentVersion)}</dd></dl>
<form method="POST" action="${VERIFY_EMAIL_PAGE_PATH}"><input type="hidden" name="token" value="${escapeHtml(token)}"><input type="hidden" name="csrfToken" value="${escapeHtml(view.csrfToken)}"><button type="submit">이메일 본인 확인 완료</button></form>`);
}

function donePageHtml(result) {
  const purpose = VERIFY_PURPOSE_LABELS[result?.purpose] ?? '이메일 본인 확인';
  return verifyPageShell('이메일 본인 확인 완료', `<h1>이메일 본인 확인을 마쳤습니다</h1>
<p>${escapeHtml(purpose)}이 확인되었습니다. 이 창은 닫으셔도 됩니다.</p>`);
}

/** 오류 화면. 4xx는 모듈이 정한 안전 문구, 그 밖은 일반 문구만 싣는다. */
function errorPage(error) {
  const known = error instanceof SecurityLockError || error instanceof QuoteError || error instanceof HttpError;
  const status = known && Number.isInteger(error.status) && error.status >= 400 && error.status < 500 ? error.status : 500;
  const message = status < 500 ? String(error.message ?? '') : '서버에서 처리하지 못했습니다. 잠시 뒤 다시 시도해 주세요.';
  return {
    status,
    html: verifyPageShell('이메일 본인 확인', `<h1>확인을 진행할 수 없습니다</h1><p>${escapeHtml(message)}</p><p>메일의 링크를 다시 열거나 처음부터 다시 신청해 주세요.</p>`),
  };
}

function sendVerifyHtml(res, method, { status, html, formActionSelf = false }) {
  const body = Buffer.from(html, 'utf8');
  res.writeHead(status, {
    ...securityHeaders({ inlineStyle: true, formActionSelf }),
    'Content-Type': MIME['.html'],
    'Cache-Control': 'no-store',
    'Content-Length': body.length,
  });
  res.end(method === 'HEAD' ? undefined : body);
}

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

export const DEFAULT_TRUSTED_PROXIES = Object.freeze(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
export const DEFAULT_OUTBOX_INTERVAL_MS = 30_000;
export const VERIFY_EMAIL_PAGE_PATH = '/experience/verify-email';
const RESERVED_IDEMPOTENCY_PREFIX = 'pg-order:';

/**
 * 접속한 쪽의 IP. 신뢰 프록시를 켰고(trustProxy) 바로 앞 연결이 신뢰 프록시일 때만 X-Forwarded-For를 오른쪽부터 읽어,
 * 신뢰 프록시가 아닌 첫 유효 IP를 쓴다. 그 밖에는 헤더를 무시해 위조를 막는다.
 */
export function resolveClientIp(req, { trustProxy = false, trustedProxies = DEFAULT_TRUSTED_PROXIES } = {}) {
  const remote = req?.socket?.remoteAddress ?? 'unknown';
  if (trustProxy !== true || !trustedProxies.includes(remote)) return remote;
  const header = req.headers?.['x-forwarded-for'];
  const raw = Array.isArray(header) ? header.join(',') : header;
  if (typeof raw !== 'string' || raw.length > 2048) return remote;
  const hops = raw.split(',').map((x) => x.trim()).filter(Boolean);
  for (let i = hops.length - 1; i >= 0; i -= 1) {
    const ip = hops[i];
    if (net.isIP(ip) === 0) return remote; // 형식이 깨진 값이 섞이면 믿지 않는다
    if (!trustedProxies.includes(ip)) return ip;
  }
  return remote;
}

const TOKEN_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function createBookingServer(options = {}) {
  const now = typeof options.now === 'function' ? options.now : Date.now;
  if (options.operatorToken !== undefined && (typeof options.operatorToken !== 'string' || !OPERATOR_TOKEN_RE.test(options.operatorToken))) {
    throw new TypeError('operatorToken은 공백 없는 16~256자 문자열이어야 합니다.');
  }
  const operatorToken = options.operatorToken ?? randomBytes(32).toString('hex');
  const operatorDigest = createHash('sha256').update(operatorToken).digest();
  const tls = options.tls && typeof options.tls === 'object' ? options.tls : null;
  const hasTlsServer = Boolean(tls && tls.key && tls.cert);
  if (tls && !hasTlsServer) throw new TypeError('tls 옵션에는 key와 cert가 모두 있어야 합니다.');
  const tlsServerOptions = hasTlsServer ? { key: tls.key, cert: tls.cert, ...(tls.ca ? { ca: tls.ca } : {}), minVersion: 'TLSv1.3' } : null;
  if (tlsServerOptions) {
    // 인증서와 키의 PEM 형식, 둘이 짝인지를 저장소와 금고를 열기 전에 먼저 본다(깨진 값이면 파일을 하나도 만들지 않는다)
    try {
      nodeTls.createSecureContext(tlsServerOptions);
    } catch (error) {
      const invalid = new TypeError('tls 옵션의 인증서와 키가 올바른 PEM이 아니거나 서로 짝이 맞지 않습니다.');
      invalid.code = 'invalid_tls_material';
      invalid.cause = error;
      throw invalid;
    }
  }
  const trustProxy = options.trustProxy === true;
  const trustedProxies = Array.isArray(options.trustedProxies) ? options.trustedProxies.filter((x) => typeof x === 'string' && x !== '') : [...DEFAULT_TRUSTED_PROXIES];
  // 실제 TLS 1.3 서버로 열었거나, 앞단 신뢰 프록시가 TLS를 끝낸다고 운영자가 확인한 경우만 TLS 실행 확인으로 인정한다.
  // 신뢰 프록시 목록이 비어 있으면 어떤 연결도 프록시로 믿을 수 없으니 프록시 TLS 확인을 인정하지 않는다.
  const hasTrustedProxies = trustedProxies.length > 0;
  const tlsTransportVerified = hasTlsServer || (trustProxy && hasTrustedProxies && options.securityLock?.launchConfig?.trustedProxyTlsVerified === true);
  const store = openWaitlistStore(options.dataFile, { now });
  let ticketStore;
  try {
    ticketStore = openTicketStore(resolveTicketDataFile(options), { now });
  } catch (error) {
    store.close();
    throw error;
  }
  // 출시 전 보안 잠금 6모듈 배선. live 기동 조건이 하나라도 빠지면 여기서 거부되고, 이미 연 저장소를 닫은 뒤 오류를 그대로 던진다.
  let securityLock;
  try {
    securityLock = createSecurityLockBridge({
      options, ticketStore, env: options.env ?? process.env, now, tlsTransportVerified,
      operatorAuthReady: typeof operatorToken === 'string' && OPERATOR_TOKEN_RE.test(operatorToken),
    });
  } catch (error) {
    store.close();
    ticketStore.close();
    throw error;
  }
  // 실서비스를 평문 HTTP 서버로 연 경우(앞단 신뢰 프록시가 TLS를 끝내는 구성)는 요청마다 신뢰 프록시를 거친 HTTPS인지 확인한다
  const proxyHttpsRequired = (securityLock.paymentMode === 'live' || securityLock.emailMode === 'live') && !hasTlsServer;
  const assertProxiedHttps = (req) => {
    if (!proxyHttpsRequired) return;
    const remote = req.socket?.remoteAddress ?? '';
    const header = req.headers['x-forwarded-proto'];
    const proto = String(Array.isArray(header) ? header[0] : (header ?? '')).split(',')[0].trim().toLowerCase();
    if (!trustProxy || !hasTrustedProxies || !trustedProxies.includes(remote) || proto !== 'https') {
      throw new HttpError(403, 'https_required', '신뢰 프록시를 통한 HTTPS 접속만 허용됩니다.');
    }
  };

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
      run: () => {
        const base = getPrelaunchGateStatus();
        // 기본 잠금에서는 기존 응답 그대로, mock과 live에서는 실제 연동 모드를 반영한다
        const modes = securityLock.paymentMode === base.paymentMode && securityLock.emailMode === 'prelaunch_stub' ? {} : {
          paymentMode: securityLock.paymentMode, emailMode: securityLock.emailMode, salesOpen: securityLock.paymentMode === 'live',
        };
        return { ...base, ...modes, operatorAuthRequired: true, securityLockWired: true, securityLockModules: 6 };
      },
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
      run: (body) => {
        // 결제 자동 발권이 쓰는 멱등성 키 접두어를 수동 발권이 미리 차지하지 못하게 막는다
        if (typeof body.idempotencyKey === 'string' && body.idempotencyKey.trim().toLowerCase().startsWith(RESERVED_IDEMPOTENCY_PREFIX)) {
          throw new HttpError(400, 'reserved_idempotency_key', '결제 자동 발권 전용 멱등성 키 접두어는 수동 발권에 쓸 수 없습니다.');
        }
        return ticketStore.issueTicket(body);
      },
    },
    'POST /api/tickets/checkin': {
      operator: true,
      keys: null,
      // 결제 주문에 묶인 티켓은 주문 잠금 안에서 입장과 입장 시각을 함께 기록한다(입장 뒤 고객 자가 취소 차단)
      // 결제 발권 티켓은 결제 런타임이 꺼진 상태로 재기동했어도 주문 잠금 없이 입장시키지 않는다(브리지가 409로 거부)
      run: (body) => securityLock.checkInTicketWithOrderGuard(body),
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
        const paymentMode = securityLock.paymentMode ?? PAYMENT_MODE;
        if (eventId === null) return { paymentMode, ...(await ticketStore.listEvents()) };
        return { paymentMode, summary: await ticketStore.summarizeEvent(eventId) };
      },
    },
    // ───── 출시 전 보안 잠금 점검(운영자 전용). 비밀키, 원문 이메일, 확인 토큰은 어떤 응답에도 싣지 않는다.
    'GET /api/operator/security-lock/status': {
      operator: true,
      run: () => securityLock.getStatus(),
    },
    'POST /api/operator/security-lock/rehearsal': {
      operator: true,
      keys: [],
      run: () => securityLock.runIsolatedRehearsal(),
    },
    'POST /api/operator/security-lock/events': {
      operator: true,
      keys: ['eventId', 'product', 'eventStartAtMs', 'eventEndAtMs'],
      run: (body) => securityLock.registerEvent(body),
    },
    'POST /api/operator/security-lock/outbox/process': {
      operator: true,
      keys: ['orderId'],
      run: (body) => securityLock.processOutboxes(body),
    },
    // ───── 이메일 본인 확인과 주문 결제. 기본 prelaunch_stub에서는 모두 403 t2_locked.
    'POST /api/security-lock/waitlist/request': {
      keys: null, // 허용 키는 브리지가 가린다.
      run: (body, _url, ctx) => securityLock.requestOptIn(body, { clientIp: ctx.clientIp }),
    },
    'GET /api/security-lock/waitlist/verify': {
      // 메일 스캐너가 링크를 미리 열어도 토큰을 소비하지 않는 확인 화면 단계. 응답은 no-store, no-referrer.
      run: (_body, url) => securityLock.inspectOptIn(url.searchParams.get('token')),
    },
    'POST /api/security-lock/waitlist/verify': {
      keys: ['token', 'csrfToken'],
      run: (body, _url, ctx) => securityLock.confirmOptIn(body, { clientIp: ctx.clientIp }),
    },
    'POST /api/security-lock/orders': {
      keys: null,
      run: (body) => securityLock.createOrder(body),
    },
    'POST /api/security-lock/orders/confirm': {
      keys: null,
      // 서명 확인에 파싱 전 원문이 필요하다
      rawBody: true,
      run: (body, _url, ctx) => securityLock.confirmOrder(body, {
        rawBody: ctx.rawBody, signature: headerText(ctx.req.headers['x-webhook-signature']), timestamp: headerText(ctx.req.headers['x-webhook-timestamp']),
      }),
    },
    'POST /api/security-lock/orders/cancel': {
      keys: null,
      // X-Operator-Token이 오면 엄격히 확인하고(틀리면 401), 없을 때만 고객 자가 취소 경로로 간다.
      optionalOperator: true,
      run: (body, _url, ctx) => securityLock.cancelOrder(body, { isOperator: ctx.isOperator, clientIp: ctx.clientIp }),
    },
    'GET /api/health': {
      run: () => {
        if (securityLock.paymentMode === 'live' || securityLock.emailMode === 'live') return { mode: '실서비스 · 출시 전 보안 잠금 검증 완료' };
        if (securityLock.paymentMode === 'mock' || securityLock.emailMode === 'mock') return { mode: '로컬 모의 검증 · 외부 결제 및 발송 미연동' };
        return { mode: '사전 검증판 · 온라인 결제 및 외부 발송 미연동' };
      },
    },
  };

  /** 확인 메일 링크 GET: JSON을 먼저 원하는 클라이언트에는 JSON, 브라우저에는 확인 버튼 화면(토큰은 소비하지 않는다) */
  async function handleVerifyEmailPage(req, res, url, method) {
    const token = url.searchParams.get('token');
    if (prefersJson(req)) {
      sendApiResult(res, await securityLock.inspectOptIn(token));
      return;
    }
    let view;
    try {
      view = await securityLock.inspectOptIn(token);
    } catch (error) {
      sendVerifyHtml(res, method, errorPage(error));
      return;
    }
    sendVerifyHtml(res, method, { status: 200, html: confirmPageHtml(view, token), formActionSelf: true });
  }

  /** 확인 버튼 POST(폼 또는 JSON). 폼 요청에는 완료 화면, JSON 요청에는 JSON으로 답한다. */
  async function handleVerifyEmailConfirm(req, res, clientIp) {
    const type = String(req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase();
    const isForm = type === 'application/x-www-form-urlencoded';
    if (!isForm && type !== 'application/json') throw new HttpError(415, 'unsupported_media_type', '폼 또는 JSON 요청만 받습니다.');
    let body;
    if (isForm) {
      const params = new URLSearchParams(decodeUtf8Strict(await readBodyBuffer(req)));
      body = {};
      for (const [key, value] of params) {
        // 같은 항목이 두 번 오면 어느 값을 쓸지 애매하므로 거부한다
        if (Object.hasOwn(body, key)) throw new HttpError(400, 'duplicate_field', '같은 항목이 두 번 포함되어 있습니다.');
        body[key] = value;
      }
    } else {
      body = await readJsonBody(req);
      if (body === null || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'invalid_body', '요청 본문은 JSON 객체여야 합니다.');
    }
    for (const key of Object.keys(body)) {
      if (key !== 'token' && key !== 'csrfToken') throw new HttpError(400, 'unknown_field', '받지 않는 항목이 포함되어 있습니다.');
    }
    if (!isForm) {
      sendApiResult(res, await securityLock.confirmOptIn(body, { clientIp }));
      return;
    }
    let result;
    try {
      result = await securityLock.confirmOptIn(body, { clientIp });
    } catch (error) {
      sendVerifyHtml(res, 'POST', errorPage(error));
      return;
    }
    sendVerifyHtml(res, 'POST', { status: 200, html: donePageHtml(result) });
  }

  const requestHandler = async (req, res) => {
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

      if (pathname.startsWith('/api/') || pathname === VERIFY_EMAIL_PAGE_PATH) assertProxiedHttps(req);

      if (pathname.startsWith('/api/')) {
        const route = routes[`${method} ${pathname}`];
        if (!route) {
          const exists = Object.keys(routes).some((key) => key.endsWith(` ${pathname}`));
          throw new HttpError(exists ? 405 : 404, exists ? 'method_not_allowed' : 'not_found', exists ? '허용하지 않는 방식입니다.' : '없는 주소입니다.');
        }
        if (route.operator) checkOperatorToken(req, operatorDigest);
        const ctx = { clientIp: resolveClientIp(req, { trustProxy, trustedProxies }), isOperator: Boolean(route.operator), req, rawBody: null };
        if (route.optionalOperator && req.headers[OPERATOR_TOKEN_HEADER] !== undefined) {
          checkOperatorToken(req, operatorDigest);
          ctx.isOperator = true;
        }
        let body = {};
        if (method === 'POST' || method === 'DELETE') {
          if (route.rawBody) {
            const read = await readJsonBodyWithRaw(req);
            body = read.body;
            ctx.rawBody = read.rawBody;
          } else {
            body = await readJsonBody(req);
          }
          if (body === null || typeof body !== 'object' || Array.isArray(body)) {
            throw new HttpError(400, 'invalid_body', '요청 본문은 JSON 객체여야 합니다.');
          }
          if (route.keys) {
            for (const key of Object.keys(body)) {
              // 키 이름을 응답에 되비치지 않는다(원문 이메일이나 토큰이 키 이름으로 와도 새지 않게)
              if (!route.keys.includes(key)) throw new HttpError(400, 'unknown_field', '받지 않는 항목이 포함되어 있습니다.');
            }
          }
        }
        const result = await route.run(body, url, ctx);
        sendApiResult(res, result);
        return;
      }

      // 확인 메일 링크 화면. GET은 토큰을 소비하지 않는 확인 단계, 확정은 화면의 버튼(POST)으로만 한다.
      if (pathname === VERIFY_EMAIL_PAGE_PATH) {
        if (method === 'GET' || method === 'HEAD') {
          await handleVerifyEmailPage(req, res, url, method);
          return;
        }
        if (method === 'POST') {
          await handleVerifyEmailConfirm(req, res, resolveClientIp(req, { trustProxy, trustedProxies }));
          return;
        }
        throw new HttpError(405, 'method_not_allowed', '허용하지 않는 방식입니다.');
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
  };
  // tls 옵션이 있으면 실제 TLS 1.3 전용 HTTPS 서버로 연다
  let server;
  try {
    server = tlsServerOptions ? https.createServer(tlsServerOptions, requestHandler) : http.createServer(requestHandler);
  } catch (error) {
    // 서버를 만들지 못하면 이미 연 금고(파일 잠금과 파기 예약 포함)와 저장소를 모두 닫고 오류를 그대로 던진다
    try { securityLock.close(); } finally {
      store.close();
      ticketStore.close();
    }
    throw error;
  }

  // 요청이 없어도 10일 지난 행이 남지 않도록 주기적으로 지운다. 프로세스 종료를 붙잡지 않는다.
  const logPurgeError = (when) => (error) => {
    console.error(`[exp-booking] ${when} 만료 행 정리 실패: ${error?.message ?? error}`);
  };
  store.purgeExpired().catch(logPurgeError('기동 시'));
  const purgeInterval = setInterval(() => {
    store.purgeExpired().catch(logPurgeError('주기'));
  }, options.purgeMs || 60 * 60 * 1000);
  purgeInterval.unref?.();

  // 결제가 켜진(mock 또는 live) 동안 발권과 환불 아웃박스를 주기적으로 다시 돌린다. 겹쳐 돌지 않게 한 번에 하나만.
  let outboxInterval = null;
  // 지금 돌고 있는 주기 재처리(닫을 때 이것이 끝난 뒤에 저장소를 닫는다)
  let inFlightOutbox = null;
  let closing = false;
  if (securityLock.runtime && securityLock.paymentEnabled) {
    outboxInterval = setInterval(() => {
      if (inFlightOutbox || closing) return;
      inFlightOutbox = securityLock.processOutboxes()
        .catch((error) => console.error(`[exp-booking] 주기 아웃박스 재처리 실패: ${error?.code ?? 'error'}`))
        .finally(() => { inFlightOutbox = null; });
    }, options.outboxIntervalMs || DEFAULT_OUTBOX_INTERVAL_MS);
    outboxInterval.unref?.();
  }

  server.store = store;
  server.ticketStore = ticketStore;
  server.operatorToken = operatorToken;
  // 시험과 서버 내부용(mock 모드의 발송함, 모의 PG 확인). HTTP로는 내보내지 않는다.
  server.securityLock = securityLock;
  const originalClose = server.close.bind(server);
  server.close = (callback) => {
    closing = true;
    clearInterval(purgeInterval);
    if (outboxInterval) clearInterval(outboxInterval);
    let storesClosed = false;
    const closeStoresNow = () => {
      if (storesClosed) return;
      storesClosed = true;
      try {
        securityLock.close();
      } finally {
        store.close();
        ticketStore.close();
      }
    };
    // 주기 재처리가 돌고 있으면 그것이 끝난 뒤에 닫는다(닫힌 DB에 쓰다가 실패하는 일을 막는다)
    const closeStores = (done) => {
      const pending = inFlightOutbox;
      if (!pending) { closeStoresNow(); done?.(); return; }
      Promise.resolve(pending).finally(() => { closeStoresNow(); done?.(); });
    };
    // 리스닝하지 않은 서버는 콜백이 다음 틱으로 미뤄지므로, 저장소를 지금 바로 닫아 파일 핸들을 놓는다(Windows rmSync EPERM 방지).
    if (!server.listening && !inFlightOutbox) closeStoresNow();
    const result = originalClose((error) => {
      closeStores(() => callback?.(error));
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
