// 기업 팀 반나절 공감과 소통 프로그램 로컬 서버.
// 실행: node experiences/exp-team-talk/server.mjs [--port 4173] [--host 127.0.0.1] [--tls-key key.pem --tls-cert cert.pem]
// 외부 패키지 없이 Node 내장 모듈만 쓰고, 기본은 127.0.0.1에서만 연다.
// Quest 3 브라우저가 LAN IP로 WebXR과 마이크를 쓰려면 HTTPS가 필요하므로, 현장에서는 --tls-key와 --tls-cert를 함께 준다.

import http from 'node:http';
import https from 'node:https';
import { open, readFile, stat } from 'node:fs/promises';
import { readFileSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import {
  createMissionEngine, EngineError, SURVEY_TEXT, SURVEY_SPEC, VR_EVENT_KEYS, OBSERVATION_KEYS, SUBMISSION_ID_KEY, findForbiddenKey,
} from './src/mission-engine.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(HERE, 'public');
const FONT_DIR = path.resolve(HERE, '..', 'synk-park', 'assets', 'fonts');
// 배경음은 이 파일 한 개만, 아래 고정 주소로만 내보낸다.
const BGM_FILE = path.resolve(HERE, '..', '..', 'docs', '홍보물', 'BGM', '따뜻_118.wav');
const BGM_PREFIX = '/shared-bgm/';
const BGM_PATH = `${BGM_PREFIX}workshop-ambient.wav`;
// 진행자 제어판의 QR 입장 패널이 쓰는 QR 생성기(런처와 같은 원본 파일 하나를 고정 주소로 내보낸다)
export const QR_MODULE_FILE = path.resolve(HERE, '..', 'exp-launcher', 'src', 'qr-svg.mjs');
export const QR_MODULE_PATH = '/shared-qr/qr-svg.mjs';

export const BODY_LIMIT_BYTES = 64 * 1024;
const DRAIN_LIMIT_BYTES = 1024 * 1024;
export const TICK_INTERVAL_MS = 250;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.wav': 'audio/wav',
};

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Content-Security-Policy': [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self'",
    "font-src 'self'",
    "img-src 'self' data: blob:",
    "media-src 'self' blob:",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
  ].join('; '),
  'Permissions-Policy': 'microphone=(self), xr-spatial-tracking=(self), camera=(), geolocation=()',
};

class HttpError extends Error {
  constructor(status, code, message, { closeConnection = false } = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.closeConnection = closeConnection;
  }
}

/** POST 주소마다 받는 본문 항목. 여기 없는 항목은 예외 없이 400으로 돌려보낸다. */
export const POST_BODY_KEYS = Object.freeze({
  '/api/session/roster': ['headcount'],
  '/api/session/block': ['index'],
  '/api/session/start': [],
  '/api/session/pause': [],
  '/api/session/reset': [],
  '/api/session/emergency-stop': [],
  '/api/session/resume': [],
  '/api/mr/stage1': ['order', 'resetVersion'],
  '/api/mr/stage2': ['mapping', 'resetVersion'],
  '/api/mr/stage3/start': ['resetVersion'],
  '/api/mr/stage3/submit': ['taskId', 'resetVersion'],
  '/api/mr/reset': [],
  '/api/vr/event': [...VR_EVENT_KEYS],
  '/api/survey/immediate': [...Object.keys(SURVEY_SPEC.immediate), SUBMISSION_ID_KEY],
  '/api/survey/day7': [...Object.keys(SURVEY_SPEC.day7), SUBMISSION_ID_KEY],
  '/api/observation/log': [...OBSERVATION_KEYS],
});

function checkBodyKeys(pathname, body) {
  const allowed = POST_BODY_KEYS[pathname];
  if (!allowed) throw new HttpError(400, 'unknown_field', '받지 않는 요청입니다.');
  const forbidden = findForbiddenKey(body);
  if (forbidden) throw new HttpError(400, 'forbidden_field', `음성, 이름, 연락처, 자유 서술(${forbidden})은 받지 않습니다.`);
  for (const key of Object.keys(body)) {
    if (!allowed.includes(key)) throw new HttpError(400, 'unknown_field', `받지 않는 항목입니다: ${key}`);
  }
}

const CLOSE_SAFETY_MS = 1000;

/**
 * 응답을 다 보낸 뒤 소켓을 닫는다(RFC 7230 §6.6). 읽지 않은 수신 바이트를 남긴 채 끊으면
 * Windows TCP가 RST를 보내 손님이 아직 읽지 않은 응답까지 날아가므로, 남은 본문은 계속 읽어 버리고
 * 송신 쪽만 닫는다. 끝없이 보내는 손님만 안전 시간 뒤에 끊는다.
 */
function closeSocketAfterFlush(req) {
  const socket = req?.socket;
  if (!socket) return;
  if (req && !req.complete) req.resume();
  socket.resume();
  socket.end();
  setTimeout(() => {
    if (!socket.destroyed) socket.destroy();
  }, CLOSE_SAFETY_MS).unref();
}

function sendJson(res, status, body, { closeConnection = false, req = null } = {}) {
  const text = JSON.stringify(body);
  const headers = {
    ...SECURITY_HEADERS,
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

function sendError(res, error, req = null) {
  const options = { closeConnection: Boolean(error?.closeConnection), req };
  if (error instanceof EngineError || error instanceof HttpError) {
    sendJson(res, error.status, { ok: false, error: error.code, message: error.message }, options);
    return;
  }
  sendJson(res, 500, { ok: false, error: 'internal', message: '서버에서 처리하지 못했습니다.' }, options);
}

/** JSON 본문을 64KB까지만 읽는다. 넘으면 남은 본문을 버리고 413을 낸다. */
function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const declared = Number(req.headers['content-length']);
    let size = 0;
    let draining = false;
    let tooLarge = Number.isFinite(declared) && declared > BODY_LIMIT_BYTES;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > BODY_LIMIT_BYTES) tooLarge = true;
      if (tooLarge) {
        chunks.length = 0;
        if (size > DRAIN_LIMIT_BYTES && !draining) {
          // 1MiB를 넘으면 남은 본문을 쌓지 않고 바로 버린다(req.resume). 읽지 않은 바이트가 남은 채 끊으면
          // Windows가 RST로 413까지 날리므로, 손님이 본문을 다 보냈을 때(또는 안전 시간 뒤) 413을 보내고 닫는다.
          draining = true;
          req.removeAllListeners('data');
          req.resume();
          const fail = () => {
            clearTimeout(timer);
            reject(new HttpError(413, 'body_too_large', '요청 본문이 64KB를 넘었습니다.', { closeConnection: true }));
          };
          const timer = setTimeout(fail, CLOSE_SAFETY_MS);
          timer.unref();
          req.once('end', fail);
          req.once('close', fail);
        }
        return;
      }
      chunks.push(chunk);
    });
    req.on('error', reject);
    req.on('end', () => {
      if (draining) return;
      if (tooLarge) {
        reject(new HttpError(413, 'body_too_large', '요청 본문이 64KB를 넘었습니다.'));
        return;
      }
      const text = Buffer.concat(chunks).toString('utf8').trim();
      if (!text) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(text));
      } catch {
        reject(new HttpError(400, 'invalid_json', 'JSON 형식이 아닙니다.'));
      }
    });
  });
}

function hasTraversal(rawUrl) {
  const rawPath = rawUrl.split('?')[0].split('#')[0];
  let decoded = rawPath;
  // 두 번까지 풀어 이중 인코딩(%252e)도 잡는다.
  for (let i = 0; i < 2; i += 1) {
    try {
      decoded = decodeURIComponent(decoded);
    } catch {
      return true;
    }
  }
  if (decoded.includes('\0')) return true;
  return decoded.split(/[\\/]+/).some((seg) => seg === '..' || seg === '.');
}

function safeJoin(root, relative) {
  const target = path.resolve(root, '.' + path.sep + relative);
  if (target !== root && !target.startsWith(root + path.sep)) return null;
  return target;
}

async function serveFile(res, filePath, method) {
  let info;
  try {
    info = await stat(filePath);
  } catch {
    throw new HttpError(404, 'not_found', '찾는 파일이 없습니다.');
  }
  if (!info.isFile()) throw new HttpError(404, 'not_found', '찾는 파일이 없습니다.');
  const ext = path.extname(filePath).toLowerCase();
  const type = MIME[ext];
  if (!type) throw new HttpError(404, 'not_found', '찾는 파일이 없습니다.');
  const body = await readFile(filePath);
  res.writeHead(200, {
    ...SECURITY_HEADERS,
    'Content-Type': type,
    'Content-Length': body.length,
    'Cache-Control': ext === '.woff2' ? 'public, max-age=86400' : 'no-cache',
  });
  res.end(method === 'HEAD' ? undefined : body);
}

/** 'bytes=시작-끝' 한 구간만 읽는다. 형식이 다르거나 여러 구간이면 null(전체), 범위를 벗어나면 'unsatisfiable'. */
function parseRange(header, size) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header ?? '');
  if (!match || (!match[1] && !match[2])) return null;
  const [, first, last] = match;
  if (first && last && Number(last) < Number(first)) return null;
  const start = first ? Number(first) : Math.max(0, size - Number(last));
  const end = first && last ? Math.min(Number(last), size - 1) : size - 1;
  if (start >= size) return 'unsatisfiable';
  return { start, end };
}

/** 배경음 파일을 통째로 메모리에 올리지 않고 흘려 보낸다. Range는 GET에서만 따른다. */
async function serveBgm(req, res, filePath) {
  let handle;
  try {
    handle = await open(filePath, 'r');
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') throw new HttpError(404, 'not_found', '찾는 파일이 없습니다.');
    throw error;
  }
  try {
    const info = await handle.stat();
    if (!info.isFile()) throw new HttpError(404, 'not_found', '찾는 파일이 없습니다.');
    const { size } = info;
    const range = req.method === 'GET' ? parseRange(req.headers.range, size) : null;
    const headers = { ...SECURITY_HEADERS, 'Accept-Ranges': 'bytes' };
    if (range === 'unsatisfiable') {
      res.writeHead(416, { ...headers, 'Content-Range': `bytes */${size}`, 'Content-Length': 0 });
      res.end();
      return;
    }
    headers['Content-Type'] = MIME['.wav'];
    headers['Cache-Control'] = 'public, max-age=86400';
    headers['Content-Length'] = range ? range.end - range.start + 1 : size;
    if (range) headers['Content-Range'] = `bytes ${range.start}-${range.end}/${size}`;
    res.writeHead(range ? 206 : 200, headers);
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    // 손님이 듣다가 끊는 것은 오류가 아니다. 어느 쪽이 끊겨도 pipeline이 파일과 응답을 함께 닫는다.
    await pipeline(handle.createReadStream({ ...range, autoClose: false }), res).catch(() => {});
  } finally {
    await handle.close();
  }
}

export function createTeamTalkServer(options = {}) {
  const bgmFile = options.bgmFile ?? BGM_FILE; // 시험에서만 바꾼다
  const engine = options.engine ?? createMissionEngine({ now: options.now, headcount: options.headcount });
  const sseClients = new Map();

  const broadcast = (event, data) => {
    const frame = `id: ${randomUUID()}\nevent: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const res of sseClients.values()) res.write(frame);
  };

  const unsubscribe = engine.subscribe((type, payload) => {
    if (type === 'emergency' || type === 'resume' || type === 'alert') broadcast(type, payload);
    broadcast('state', engine.getState());
  });

  const heartbeat = setInterval(() => {
    for (const res of sseClients.values()) res.write(': keep-alive\n\n');
  }, 15000);
  heartbeat.unref();

  // 3단계 30초 경고와 45초 미완료는 누가 조회하지 않아도 시계만으로 바뀐다.
  // 바뀌면 엔진이 'mr' 이벤트를 내고, 위 구독이 관찰지까지 담은 상태를 바로 방송한다.
  const ticker = setInterval(() => {
    try { engine.tick(); } catch { /* 시계 확인 실패가 서버를 멈추지 않게 한다 */ }
  }, options.tickMs ?? TICK_INTERVAL_MS);
  ticker.unref();

  // MR 제출 4개 경로는 보드 번호가 없으면 400, 다르면 409(stale_board)로 거부한다.
  const mrSubmitOpts = (body) => ({ resetVersion: body.resetVersion, requireResetVersion: true });
  const routes = {
    'GET /api/state': () => engine.getState(),
    'GET /api/schedule': () => engine.getSchedule(),
    'GET /api/roster': () => engine.getRoster(),
    'POST /api/session/roster': (body) => {
      if (!Number.isInteger(body.headcount)) throw new HttpError(400, 'invalid_headcount', '참가 인원은 12~30명 사이의 정수여야 합니다.');
      try {
        return engine.setHeadcount(body.headcount);
      } catch (error) {
        if (error instanceof EngineError) throw error; // 비상정지 423은 그대로 돌려준다
        throw new HttpError(400, 'invalid_headcount', error.message);
      }
    },
    'POST /api/session/block': (body) => engine.selectBlock(body.index),
    'POST /api/session/start': () => engine.startBlock(),
    'POST /api/session/pause': () => engine.pauseBlock(),
    'POST /api/session/reset': () => engine.resetBlock(),
    'POST /api/session/emergency-stop': () => engine.emergencyStop(),
    'POST /api/session/resume': () => engine.resume(),
    'GET /api/mr/wearer': () => engine.getMrWearerView(),
    'GET /api/mr/guide': () => engine.getMrGuideView(),
    'GET /api/mr/stage3': () => engine.getMrStage3State(),
    'POST /api/mr/stage1': (body) => engine.submitMrStage1(body.order, undefined, mrSubmitOpts(body)),
    'POST /api/mr/stage2': (body) => engine.submitMrStage2(body.mapping, undefined, mrSubmitOpts(body)),
    'POST /api/mr/stage3/start': (body) => engine.startMrStage3(undefined, mrSubmitOpts(body)),
    'POST /api/mr/stage3/submit': (body) => engine.submitMrStage3(body.taskId, undefined, mrSubmitOpts(body)),
    'POST /api/mr/reset': () => engine.resetMr(),
    'GET /api/vr/scenes': () => engine.getVrScenes(),
    'POST /api/vr/event': (body) => engine.recordVrEvent(body),
    'POST /api/survey/immediate': (body) => engine.submitSurvey('immediate', body),
    'POST /api/survey/day7': (body) => engine.submitSurvey('day7', body),
    'GET /api/survey/summary': () => ({
      immediate: engine.getSurveySummary('immediate'),
      day7: engine.getSurveySummary('day7'),
    }),
    'GET /api/survey/questions': () => ({ surveys: SURVEY_TEXT }),
    'GET /api/observation': () => engine.getObservation(),
    'POST /api/observation/log': (body) => engine.logObservation(body),
  };

  function openEventStream(req, res) {
    const id = randomUUID();
    res.writeHead(200, {
      ...SECURITY_HEADERS,
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-store',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.write('retry: 2000\n\n');
    res.write(`event: state\ndata: ${JSON.stringify(engine.getState())}\n\n`);
    sseClients.set(id, res);
    req.on('close', () => sseClients.delete(id));
  }

  const handler = async (req, res) => {
    try {
      const method = req.method ?? 'GET';
      const rawUrl = req.url ?? '/';
      // 스킴 상대 주소(//host/...)나 절대 주소, 빈 주소는 이 서버의 경로가 아니다.
      if (typeof rawUrl !== 'string' || !rawUrl.startsWith('/') || rawUrl.startsWith('//')) {
        throw new HttpError(400, 'invalid_url', '잘못된 요청 주소입니다.');
      }
      if (hasTraversal(rawUrl)) {
        if (rawUrl.startsWith(BGM_PREFIX)) throw new HttpError(404, 'not_found', '찾는 파일이 없습니다.');
        throw new HttpError(403, 'forbidden_path', '허용하지 않는 경로입니다.');
      }
      let url;
      try {
        url = new URL(rawUrl, 'http://127.0.0.1');
      } catch {
        throw new HttpError(400, 'invalid_url', '잘못된 요청 주소입니다.');
      }
      if (url.origin !== 'http://127.0.0.1') throw new HttpError(400, 'invalid_url', '잘못된 요청 주소입니다.');
      const pathname = url.pathname;

      if (pathname === '/api/events') {
        if (method !== 'GET') throw new HttpError(405, 'method_not_allowed', 'GET만 받습니다.');
        openEventStream(req, res);
        return;
      }

      if (pathname.startsWith('/api/')) {
        const handler = routes[`${method} ${pathname}`];
        if (!handler) {
          const exists = Object.keys(routes).some((key) => key.endsWith(` ${pathname}`));
          throw new HttpError(exists ? 405 : 404, exists ? 'method_not_allowed' : 'not_found', exists ? '허용하지 않는 방식입니다.' : '없는 주소입니다.');
        }
        const body = method === 'POST' ? await readJsonBody(req) : {};
        if (method === 'POST' && (body === null || typeof body !== 'object' || Array.isArray(body))) {
          throw new HttpError(400, 'invalid_body', '요청 본문은 JSON 객체여야 합니다.');
        }
        if (method === 'POST') checkBodyKeys(pathname, body);
        const result = await handler(body);
        sendJson(res, 200, { ok: true, ...result });
        return;
      }

      if (method !== 'GET' && method !== 'HEAD') throw new HttpError(405, 'method_not_allowed', 'GET만 받습니다.');

      if (pathname.startsWith(BGM_PREFIX)) {
        if (pathname !== BGM_PATH) throw new HttpError(404, 'not_found', '찾는 파일이 없습니다.');
        await serveBgm(req, res, bgmFile);
        return;
      }

      if (pathname.startsWith('/shared-qr/')) {
        if (pathname !== QR_MODULE_PATH) throw new HttpError(404, 'not_found', '찾는 파일이 없습니다.');
        await serveFile(res, QR_MODULE_FILE, method);
        return;
      }

      if (pathname.startsWith('/shared-fonts/')) {
        const name = pathname.slice('/shared-fonts/'.length);
        if (!/^[A-Za-z0-9_-]+\.woff2$/.test(name)) throw new HttpError(404, 'not_found', '찾는 글꼴이 없습니다.');
        const target = safeJoin(FONT_DIR, name);
        if (!target) throw new HttpError(403, 'forbidden_path', '허용하지 않는 경로입니다.');
        await serveFile(res, target, method);
        return;
      }

      const relative = pathname === '/' ? 'index.html' : pathname.slice(1);
      const target = safeJoin(PUBLIC_DIR, relative);
      if (!target) throw new HttpError(403, 'forbidden_path', '허용하지 않는 경로입니다.');
      await serveFile(res, target, method);
    } catch (error) {
      // closeConnection이면 sendError가 Connection: close로 응답을 다 보낸 뒤 소켓을 닫는다.
      if (!res.headersSent) sendError(res, error, req);
      else if (error?.closeConnection) res.end(() => closeSocketAfterFlush(req));
      else res.end();
    }
  };
  // tls({ key, cert })를 주면 HTTPS로, 없으면 지금처럼 HTTP로 연다.
  const server = options.tls ? https.createServer(options.tls, handler) : http.createServer(handler);

  server.engine = engine;
  server.broadcast = broadcast;
  const originalClose = server.close.bind(server);
  server.close = (callback) => {
    clearInterval(heartbeat);
    clearInterval(ticker);
    unsubscribe();
    for (const res of sseClients.values()) res.end();
    sseClients.clear();
    const result = originalClose(callback);
    server.closeAllConnections?.();
    return result;
  };
  return server;
}

/** 이 PC 안에서만 닿는 주소인지 본다(localhost, ::1, 127.0.0.0/8). 모르는 표기는 바깥 주소로 친다. */
const isLoopbackHost = (h) => h === 'localhost' || h === '::1'
  || /^127\.(?:25[0-5]|2[0-4]\d|1?\d?\d)\.(?:25[0-5]|2[0-4]\d|1?\d?\d)\.(?:25[0-5]|2[0-4]\d|1?\d?\d)$/.test(h);

/**
 * 직접 실행 인자: --port <n>(기본 4173), --host <ip>(기본 127.0.0.1), --tls-key <파일>, --tls-cert <파일>.
 * TLS 파일은 둘 다 주거나 둘 다 빼야 한다(하나만 주면 오류).
 * 루프백이 아닌 주소로 열 때는 TLS 파일이 반드시 있어야 한다(평문 HTTP를 LAN에 열지 않는다).
 */
export function parseArgs(argv) {
  const out = { port: 4173, host: '127.0.0.1', tlsKey: null, tlsCert: null };
  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i];
    const value = argv[i + 1];
    const need = () => {
      if (typeof value !== 'string' || !value.trim() || value.startsWith('--')) throw new Error(`${flag} 값이 비어 있습니다.`);
      i += 1;
      return value;
    };
    if (flag === '--port') {
      const raw = need();
      const port = Number(raw);
      if (!/^\d+$/.test(raw) || !Number.isInteger(port) || port < 0 || port > 65535) throw new Error(`잘못된 포트입니다: ${raw}`);
      out.port = port;
    } else if (flag === '--host') out.host = need();
    else if (flag === '--tls-key') out.tlsKey = need();
    else if (flag === '--tls-cert') out.tlsCert = need();
    else throw new Error(`모르는 옵션입니다: ${flag}`);
  }
  if (Boolean(out.tlsKey) !== Boolean(out.tlsCert)) throw new Error('--tls-key와 --tls-cert는 함께 지정해야 합니다.');
  if (!isLoopbackHost(out.host) && (!out.tlsKey || !out.tlsCert)) {
    throw new Error('루프백 외 주소(--host)로 열 때는 --tls-key와 --tls-cert가 필수입니다.');
  }
  return out;
}

/** 직접 실행했는지 본다. 심볼릭 링크와 Windows 드라이브·경로 대소문자 차이를 풀어 비교한다. */
export function isSameModulePath(argvPath, modulePath, platform = process.platform) {
  if (!argvPath || !modulePath) return false;
  const norm = (p) => {
    let real;
    try { real = realpathSync(path.resolve(p)); } catch { real = path.resolve(p); }
    return platform === 'win32' ? real.toLowerCase() : real;
  };
  return norm(argvPath) === norm(modulePath);
}

/** 콘솔에 알릴 접속 주소. IPv6 주소(콜론 포함, 대괄호 없음)는 [::1]처럼 대괄호로 감싼다. */
export function formatServerUrl(protocol, host, port) {
  const h = host.includes(':') && !host.startsWith('[') ? `[${host}]` : host;
  return `${protocol}://${h}:${port}/`;
}

/** 열기 실패(포트 사용 중 · 주소 바인드 불가 등)를 스택 없이 한 줄로 알린다. */
export function listenErrorMessage(error, host, port) {
  const where = formatServerUrl('tcp', host, port).replace(/^tcp:\/\//, '').replace(/\/$/, '');
  if (error?.code === 'EADDRINUSE') return `팀 소통 체험 서버를 열지 못했습니다: ${where} 포트를 이미 다른 프로그램이 쓰고 있습니다. --port로 다른 포트를 지정해 주세요.`;
  if (error?.code === 'EADDRNOTAVAIL') return `팀 소통 체험 서버를 열지 못했습니다: ${where} 주소를 이 PC에서 쓸 수 없습니다. --host 값을 확인해 주세요.`;
  if (error?.code === 'EACCES') return `팀 소통 체험 서버를 열지 못했습니다: ${where} 포트를 열 권한이 없습니다.`;
  return `팀 소통 체험 서버를 열지 못했습니다: ${error?.code ? `${error.code} ` : ''}${error?.message ?? error}`;
}

const isMain = isSameModulePath(process.argv[1], fileURLToPath(import.meta.url));
if (isMain) {
  let args;
  let tls;
  let server;
  try {
    args = parseArgs(process.argv.slice(2));
    if (args.tlsKey) tls = { key: readFileSync(args.tlsKey), cert: readFileSync(args.tlsCert) };
    // 깨진 PEM이나 서로 맞지 않는 키·인증서는 여기서 오류가 난다.
    server = createTeamTalkServer({ tls });
  } catch (error) {
    console.error(`팀 소통 체험 서버를 열지 못했습니다: ${error.message}`);
    process.exit(2);
  }
  // 포트 충돌 · 바인드 실패는 listen 전에 붙인 오류 처리기로 받아 스택 대신 한 줄 안내 후 종료 코드 2로 끝낸다.
  server.on('error', (error) => {
    console.error(listenErrorMessage(error, args.host, args.port));
    process.exit(2);
  });
  server.listen(args.port, args.host, () => {
    const address = server.address();
    console.log(`팀 소통 체험 서버: ${formatServerUrl(tls ? 'https' : 'http', args.host, address.port)}`);
  });
  const shutdown = () => server.close(() => process.exit(0));
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
