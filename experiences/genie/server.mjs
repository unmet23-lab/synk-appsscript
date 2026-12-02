// SYNK 지니 1차 시제품 로컬 서버. 127.0.0.1 전용.
// 실행: node experiences/genie/server.mjs  (GENIE_PORT, GENIE_MODE=demo|live, GENIE_LIVE_MAX_CALLS)
// 정본: docs/지니/설계_v1.md §3-2.

import http from 'node:http';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { realpathSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DOMAINS } from '../../packages/genie/src/index.mjs';
import { trustedGenieApiBase } from './public/cloud-adapter.mjs';
import { readConfig as readAccountConfig } from '../synk-account/src/core.mjs';
import { defaultProofTask, parseCorrection, proofTaskCount } from './lib/demo-generator.mjs';
import { LIVE_MODEL, createLiveLlm, generateAb, generateBeforeAfterPair, liveErrorStatus } from './lib/live-llm.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..', '..');
export const DEFAULT_PORT = 4177;
/** 요청 본문 상한. 기억이 커진 지침(genieMd 12,000자, 한글 3바이트)도 넉넉히 들어간다. */
export const BODY_LIMIT = 128 * 1024;
/** 상한을 넘긴 본문을 버리며 읽어 줄 최대 양. 이보다 더 보내면 연결을 끊는다. */
const DRAIN_LIMIT = 1024 * 1024;
/** 글꼴과 마스코트 그림처럼 바뀌지 않는 자산의 짧은 캐시. */
const ASSET_CACHE = 'public, max-age=3600';

const ROOTS = Object.freeze({
  public: path.join(HERE, 'public'),
  engine: path.join(REPO, 'packages', 'genie', 'src'),
  mascot: path.join(REPO, 'docs', '캐릭터', '화면_1024'),
  font: path.join(REPO, 'docs', '브랜드_폰트', 'SUIT', 'SUIT-Variable.woff2'),
  idSdk: path.join(HERE, '../synk-account/node_modules/@supabase/supabase-js/dist/umd/supabase.js'),
  id: path.join(HERE, '../synk-account'),
  learning: path.join(HERE, '../learning-hub'),
});
const ID_SDK_PATH = '/assets/genie-auth/supabase.js';
const idAssets = new Map([
  ['/id/', 'index.html'],
  ['/id/index.html', 'index.html'],
  ['/id/id.css', 'id.css'],
  ['/id/dist/app.js', 'dist/app.js'],
  ['/id/assets/SYNKSans-ui.woff2', 'assets/SYNKSans-ui.woff2'],
  ['/id/assets/SYNKSans-rest.woff2', 'assets/SYNKSans-rest.woff2'],
]);

// Only explicitly public host settings enter HTML. readAccountConfig is shared with synk.im/id.
function hostSettings(env) {
  let apiBase = null;
  try { if (env.GENIE_CLOUD_API_BASE) apiBase = trustedGenieApiBase(env.GENIE_CLOUD_API_BASE); }
  catch { throw new Error('지니 API 주소 형식을 확인해 주세요.'); }
  const authUrl = env.GENIE_AUTH_URL, key = env.GENIE_AUTH_PUBLISHABLE_KEY;
  if (!authUrl && !key) return { apiBase, account: null };
  if (!apiBase || !authUrl || typeof key !== 'string') throw new Error('지니 계정 연결에는 API 주소, 인증 주소와 공개 키가 필요합니다.');
  let url;
  try { url = new URL(trustedGenieApiBase(authUrl)); }
  catch { throw new Error('지니 인증 주소 형식을 확인해 주세요.'); }
  if (url.pathname !== '/') throw new Error('지니 인증 주소에는 Supabase의 원점만 지정해 주세요.');
  if (!(key.length <= 4096 && (/^sb_publishable_[A-Za-z0-9_-]{8,}$/.test(key) || /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(key)))) {
    throw new Error('지니 인증 키에는 Supabase의 브라우저 공개 키만 사용할 수 있습니다.');
  }
  readAccountConfig({version: 1, supabaseUrl: url.origin, supabasePublishableKey: key}, url.origin);
  return { apiBase, account: {url: url.origin, key} };
}
const escapeAttr = value => value.replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;').replaceAll('>','&gt;');

const TYPES = Object.freeze({
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
});

const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "media-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');

function baseHeaders(type, cache = 'no-store') {
  return {
    'Content-Type': type,
    'Cache-Control': cache,
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'Content-Security-Policy': CSP,
  };
}

function sendJson(res, status, value, headOnly = false) {
  const body = JSON.stringify(value);
  res.writeHead(status, { ...baseHeaders('application/json; charset=utf-8'), 'Content-Length': Buffer.byteLength(body) });
  res.end(headOnly ? undefined : body);
}

function sendError(res, status, error) {
  sendJson(res, status, { ok: false, error });
}

/** 경로 탈출 시도(.., 역슬래시, 인코딩된 점·빗금·역슬래시·퍼센트, 널)를 찾는다. */
export function isSuspiciousPath(rawPath) {
  const p = String(rawPath);
  if (p.includes('\\') || p.includes('\0')) return true;
  if (/%(2e|2f|5c|25|00)/i.test(p)) return true;
  let decoded;
  try {
    decoded = decodeURIComponent(p);
  } catch {
    return true;
  }
  if (decoded.includes('\\') || decoded.includes('\0')) return true;
  return decoded.split('/').some((seg) => seg === '..' || seg === '.');
}

function inside(root, file) {
  const rel = path.relative(root, file);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

/** 퍼센트 인코딩을 푼 경로. 풀 수 없으면 null. */
export function normalizePathname(rawPath) {
  try {
    return decodeURIComponent(String(rawPath));
  } catch {
    return null;
  }
}

/**
 * 화이트리스트 정적 경로를 실제 파일로 바꾼다.
 * 막을 경로(탈출, 숨김 파일, 허용 밖 자산)는 'forbidden', 그 밖은 { file, root, cache }.
 * 파일이 실제로 있는지는 여기서 보지 않는다(없으면 서빙 단계에서 404).
 */
export function resolveStatic(pathname, withAccount = false) {
  if (isSuspiciousPath(pathname)) return 'forbidden';
  const decoded = normalizePathname(pathname);
  if (decoded === null) return 'forbidden';
  if (decoded.split('/').some((seg) => seg.startsWith('.'))) return 'forbidden';
  if (decoded.startsWith('/packages/genie/src/')) {
    const name = decoded.slice('/packages/genie/src/'.length);
    if (!/^[a-z][a-z0-9-]*\.mjs$/.test(name)) return 'forbidden';
    return { file: path.join(ROOTS.engine, name), root: ROOTS.engine, cache: 'no-store' };
  }
  if (decoded.startsWith('/assets/mascot/')) {
    const name = decoded.slice('/assets/mascot/'.length);
    if (!/^[가-힣A-Za-z0-9_]+\.webp$/u.test(name)) return 'forbidden';
    return { file: path.join(ROOTS.mascot, name), root: ROOTS.mascot, cache: ASSET_CACHE };
  }
  if (decoded === '/assets/fonts/SUIT-Variable.woff2') return { file: ROOTS.font, root: path.dirname(ROOTS.font), cache: ASSET_CACHE };
  if (withAccount && decoded === ID_SDK_PATH) return {file: ROOTS.idSdk, root: path.dirname(ROOTS.idSdk), cache: 'no-store'};
  if (withAccount && idAssets.has(decoded)) return {file:path.join(ROOTS.id,idAssets.get(decoded)), root:ROOTS.id, cache:'no-store'};
  if (withAccount && decoded === '/learning-hub/atlas-learning.js') return {file:path.join(ROOTS.learning,'atlas-learning.js'), root:ROOTS.learning, cache:'no-store'};
  if (decoded.startsWith('/assets/')) return 'forbidden';
  if (decoded.startsWith('/packages/')) return 'forbidden';
  const rel = decoded === '/' ? 'index.html' : decoded.replace(/^\/+/, '');
  if (!/^[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(rel)) return 'forbidden';
  const file = path.join(ROOTS.public, rel);
  if (!inside(ROOTS.public, file)) return 'forbidden';
  return { file, root: ROOTS.public, cache: 'no-store' };
}

/**
 * 심볼릭 링크나 정션으로 허용 루트 밖을 가리키는지 실제 경로로 확인한다.
 * @returns {'ok'|'missing'|'forbidden'}
 */
export function checkRealPath(file, root) {
  let realRoot;
  let realFile;
  try {
    realRoot = realpathSync(root);
    realFile = realpathSync(file);
  } catch {
    return 'missing';
  }
  return inside(realRoot, realFile) ? 'ok' : 'forbidden';
}

function tokenMatches(given, expected) {
  if (typeof given !== 'string') return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

const UTF8 = new TextDecoder('utf-8', { fatal: true });

/**
 * 본문을 상한까지만 모은다. 상한을 넘기면 더 모으지 않고 413으로 거절하며,
 * 남은 흐름은 쌓지 않고 버리다가 DRAIN_LIMIT를 넘기면 연결을 끊는다. 깨진 UTF-8은 400.
 */
export function readBody(req, limit = BODY_LIMIT) {
  return new Promise((resolve, reject) => {
    const tooLarge = () => Object.assign(new Error('too large'), { status: 413, code: 'payload_too_large' });
    let drained = 0;
    const discard = () => {
      req.removeAllListeners('data');
      req.on('data', (chunk) => {
        drained += chunk.length;
        if (drained > DRAIN_LIMIT) req.destroy();
      });
      req.resume();
    };
    const declared = Number(req.headers['content-length']);
    if (Number.isFinite(declared) && declared > limit) {
      discard();
      reject(tooLarge());
      return;
    }
    const chunks = [];
    let size = 0;
    let failed = false;
    req.on('data', (chunk) => {
      if (failed) return;
      size += chunk.length;
      if (size > limit) {
        failed = true;
        chunks.length = 0;
        discard();
        reject(tooLarge());
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (failed) return;
      try {
        resolve(UTF8.decode(Buffer.concat(chunks)));
      } catch {
        reject(Object.assign(new Error('bad utf8'), { status: 400, code: 'invalid_utf8' }));
      }
    });
    req.on('error', (err) => { if (!failed) { failed = true; reject(err); } });
  });
}

const str = (v, max) => (typeof v === 'string' && v.trim() && [...v].length <= max ? v.trim() : null);

/**
 * 지니 서버를 만든다.
 * @param {{ port?: number, mode?: 'live'|'demo', env?: object, transport?: Function, maxCalls?: number, token?: string, timeoutMs?: number }} options
 */
export function createGenieServer(options = {}) {
  const env = options.env ?? process.env;
  const {apiBase, account} = hostSettings(env);
  const destinations = new Set([apiBase && new URL(apiBase).origin, account?.url].filter(Boolean));
  const pagePolicy = CSP.replace("connect-src 'self'", ["connect-src 'self'", ...destinations].join(' '));
  const accountHead = account ? [
    `<meta name="genie-api-base" content="${escapeAttr(apiBase)}">`,
    `<meta name="genie-auth-url" content="${escapeAttr(account.url)}">`,
    `<meta name="genie-auth-key" content="${escapeAttr(account.key)}">`,
    `<script src="${ID_SDK_PATH}"></script>`,
  ].join('\n  ') : '';
  const sessionToken = options.token ?? randomBytes(32).toString('hex');
  const llm = createLiveLlm({ mode: options.mode, env, transport: options.transport, maxCalls: options.maxCalls, timeoutMs: options.timeoutMs });
  let listeningPort = options.port ?? (Number(env.GENIE_PORT) || DEFAULT_PORT);
  let indexTemplate = null;

  const allowedHosts = () => [`127.0.0.1:${listeningPort}`, `localhost:${listeningPort}`];

  function health() {
    return {
      ok: true,
      mode: llm.mode,
      model: llm.mode === 'live' ? LIVE_MODEL : null,
      reason: llm.reason,
      liveCallsUsed: llm.callsUsed,
      liveCallsMax: llm.maxCalls,
    };
  }

  /** index.html은 고친 시각이 바뀌면 다시 읽어 개발 중 수정이 바로 보이게 한다. */
  async function serveIndex(res, headOnly) {
    const file = path.join(ROOTS.public, 'index.html');
    const info = await stat(file);
    if (!indexTemplate || indexTemplate.mtimeMs !== info.mtimeMs) {
      indexTemplate = { mtimeMs: info.mtimeMs, text: await readFile(file, 'utf8') };
    }
    const html = indexTemplate.text.replace('<!-- GENIE_HOST_CONFIG -->', () => accountHead)
      .replace('__GENIE_TOKEN__', sessionToken).replace('__GENIE_MODE__', llm.mode);
    res.writeHead(200, { ...baseHeaders(TYPES['.html']), 'Content-Security-Policy': pagePolicy, 'Content-Length': Buffer.byteLength(html) });
    res.end(headOnly ? undefined : html);
  }

  async function serveStatic(rawPath, res, headOnly, host) {
    if (account && rawPath === '/id/config.json') {
      return sendJson(res, 200, {
        version:1, supabaseUrl:account.url, supabasePublishableKey:account.key,
        accountApiUrl:account.url, portalUrl:`http://${host}/id/`,
      }, headOnly);
    }
    const resolved = resolveStatic(rawPath, !!account);
    if (resolved === 'forbidden') return sendError(res, 403, 'forbidden_path');
    const { file, root, cache } = resolved;
    // 인코딩된 /index.html(예: /%69ndex.html)도 토큰을 넣은 같은 쪽으로 보낸다.
    if (file === path.join(ROOTS.public, 'index.html')) return serveIndex(res, headOnly);
    const real = checkRealPath(file, root);
    if (real === 'missing') return sendError(res, 404, 'not_found');
    if (real === 'forbidden') return sendError(res, 403, 'forbidden_path');
    const type = TYPES[path.extname(file).toLowerCase()];
    if (!type) return sendError(res, 403, 'forbidden_type');
    let data;
    try {
      data = await readFile(file);
    } catch {
      return sendError(res, 404, 'not_found');
    }
    const headers = baseHeaders(type, cache);
    if (file === path.join(ROOTS.id,'index.html')) {
      // The canonical portal has a small inline login-intent script. Authorize only its exact bytes.
      const html = data.toString('utf8').replace(/\r\n?/g, '\n');
      const hashes = [...html.matchAll(/<script>([\s\S]*?)<\/script>/gi)]
        .map(match => "'sha256-" + createHash('sha256').update(match[1]).digest('base64') + "'");
      headers['Content-Security-Policy'] = pagePolicy.replace("script-src 'self'", ["script-src 'self'", ...hashes].join(' '));
    }
    res.writeHead(200, { ...headers, 'Content-Length': data.length });
    res.end(headOnly ? undefined : data);
  }

  /** 라이브 오류를 응답으로: 상한 429, 시간 초과 504, 라이브를 쓸 수 없는 서버 503, 그 밖 상류 실패 502. */
  function sendLiveError(res, reason) {
    const { status, code } = liveErrorStatus(reason);
    return sendJson(res, status, { ok: false, error: code, reason, mode: llm.mode });
  }

  async function handleApi(req, res, pathname, host) {
    const origin = req.headers.origin;
    if (typeof origin !== 'string' || origin !== `http://${host}`) return sendError(res, 403, 'bad_origin');
    const ctype = String(req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase();
    if (ctype !== 'application/json') return sendError(res, 415, 'unsupported_media_type');
    if (!tokenMatches(req.headers['x-genie-token'], sessionToken)) return sendError(res, 403, 'bad_token');
    let raw;
    try {
      raw = await readBody(req, BODY_LIMIT);
    } catch (err) {
      if (err.status === 413) res.setHeader('Connection', 'close');
      return sendError(res, err.status ?? 400, err.code ?? 'bad_body');
    }
    let body;
    try {
      body = JSON.parse(raw || '{}');
    } catch {
      return sendError(res, 400, 'invalid_json');
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) return sendError(res, 400, 'invalid_json');

    // 브라우저가 요청을 끊으면(새 일 시작, 초기화, 페이지 이탈) 진행 중인 상류 호출도 멈춘다.
    const abort = new AbortController();
    res.on('close', () => { if (!res.writableFinished) abort.abort(); });
    const { signal } = abort;

    if (pathname === '/api/generate-ab') {
      const domain = DOMAINS.includes(body.domain) ? body.domain : null;
      const topic = str(body.topic, 300);
      const roundIndex = [1, 2, 3].includes(body.roundIndex) ? body.roundIndex : null;
      if (!domain || !topic || !roundIndex) return sendError(res, 400, 'invalid_request');
      const r1 = ['directness', 'warmth'].includes(body.round1Winner) ? body.round1Winner : null;
      const r2 = ['evidence', 'conciseness'].includes(body.round2Winner) ? body.round2Winner : null;
      if (roundIndex >= 2 && !r1) return sendError(res, 400, 'round1_winner_required');
      if (roundIndex === 3 && !r2) return sendError(res, 400, 'round2_winner_required');
      const fallback = body.fallback === 'none' ? 'none' : 'demo';
      // 3라운드는 주제와 트레이드오프 명세만 쓴다. body.profile 같은 사용자 정보는 넘기지 않는다.
      const pair = await generateAb(llm, { domain, topic, roundIndex, round1Winner: r1, round2Winner: r2, signal, fallback });
      if (signal.aborted) return undefined;
      if (pair.ok === false) return sendLiveError(res, pair.error);
      return sendJson(res, 200, { ok: true, mode: llm.mode, ...pair });
    }

    if (pathname === '/api/before-after') {
      const domain = DOMAINS.includes(body.domain) ? body.domain : 'work';
      const taskPrompt = str(body.taskPrompt, 500);
      if (!taskPrompt) return sendError(res, 400, 'invalid_request');
      // 화면이 compileForLive로 12,000자 안에서 중요도 순으로 줄여 보낸다. 서버는 받은 그대로 쓰되 상한만 지킨다.
      const genieMd = typeof body.genieMd === 'string' ? body.genieMd.slice(0, 20000) : '';
      const fallback = body.fallback === 'none' ? 'none' : 'demo';
      const result = await generateBeforeAfterPair(llm, { domain, taskPrompt, genieMd, signals: body.signals ?? {}, fallback, signal });
      if (signal.aborted) return undefined;
      if (!result.ok) return sendLiveError(res, result.error);
      return sendJson(res, 200, { mode: llm.mode, ...result });
    }

    if (pathname === '/api/proof-task') {
      const domain = DOMAINS.includes(body.domain) ? body.domain : 'work';
      const index = Number.isInteger(body.index) ? body.index : 0;
      const task = defaultProofTask(domain, typeof body.topic === 'string' ? body.topic : '', index);
      // count는 1막 주제와 겹치는 과제를 뺀, 실제로 돌아가는 과제 수다.
      return sendJson(res, 200, { ok: true, ...task, total: proofTaskCount(domain) });
    }

    if (pathname === '/api/refine') {
      const text = str(body.text, 300);
      if (!text) return sendError(res, 400, 'invalid_request');
      const parsed = parseCorrection(text);
      if (!parsed.ok) return sendError(res, 400, parsed.error);
      return sendJson(res, 200, { ok: true, mode: llm.mode, parser: 'rule', rule: parsed.rule, rules: parsed.rules });
    }

    return sendError(res, 404, 'not_found');
  }

  async function handle(req, res) {
    const host = String(req.headers.host ?? '').toLowerCase();
    if (!allowedHosts().includes(host)) return sendError(res, 403, 'bad_host');
    let url;
    try {
      url = new URL(req.url, `http://${host}`);
    } catch {
      return sendError(res, 400, 'bad_url');
    }
    const pathname = String(req.url).split('?')[0];
    if (pathname.startsWith('/api/')) {
      if (pathname === '/api/health') {
        if (req.method !== 'GET') return sendError(res, 405, 'method_not_allowed');
        return sendJson(res, 200, health());
      }
      if (req.method !== 'POST') return sendError(res, 405, 'method_not_allowed');
      return handleApi(req, res, url.pathname, host);
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return sendError(res, 405, 'method_not_allowed');
    return serveStatic(pathname, res, req.method === 'HEAD', host);
  }

  const server = http.createServer((req, res) => {
    handle(req, res).catch(() => {
      if (!res.headersSent) sendError(res, 500, 'internal_error');
      else res.end();
    });
  });

  return {
    server,
    llm,
    get token() { return sessionToken; },
    get port() { return listeningPort; },
    get url() { return `http://127.0.0.1:${listeningPort}`; },
    listen(port = options.port ?? (Number(env.GENIE_PORT) || DEFAULT_PORT)) {
      return new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(port, '127.0.0.1', () => {
          server.off('error', reject);
          listeningPort = server.address().port;
          resolve({ port: listeningPort, url: `http://127.0.0.1:${listeningPort}` });
        });
      });
    },
    close() {
      return new Promise((resolve) => {
        server.closeAllConnections?.();
        server.close(() => resolve());
      });
    },
  };
}

/** 서버를 열지 못했을 때 사람에게 보여 줄 한국어 안내. */
export function listenErrorMessage(err, port) {
  if (err?.code === 'EADDRINUSE') {
    return `${port}번 포트를 이미 다른 프로그램이 쓰고 있어요. GENIE_PORT=<다른번호>로 포트를 바꿔 다시 실행해 주세요. 예: GENIE_PORT=${port + 1} node experiences/genie/server.mjs`;
  }
  return `지니 서버를 열지 못했어요: ${err?.message ?? err}`;
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  const app = createGenieServer();
  app.listen().then(({ url }) => {
    const label = app.llm.mode === 'live' ? '실제 AI 모드' : '체험 모드';
    process.stdout.write(`SYNK 지니가 ${url} 에서 열렸어요 (${label}).\n`);
  }).catch((err) => {
    process.stderr.write(`${listenErrorMessage(err, app.port)}\n`);
    process.exitCode = 1;
  });
}
