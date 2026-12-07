#!/usr/bin/env node
/* SYNK 2.0 시안 로컬 미리보기 서버(2026-12-07). 127.0.0.1 전용, 기본 포트 4310(PORT로 바꿈).
   /                      비교 화면(index.html) · 시안 a/b/c · common.css/js
   /diagnosis/*           저장소 experiences/boss-diagnosis/* (원본 무변경, 응답에서만 핸드오프 주소를 로컬로 바꿈)
   /studio/fit/*          저장소 experiences/studio-fit/* (handoff.mjs의 꺼내기 주소도 응답에서만 로컬로 바꿈 → #handoff= 코드를 이 서버에서 1회 꺼낸다)
   /assets/*              ~/Documents/synk-vendor/synk-policy-publish.git 의 refs/remotes/origin/main blob(메모리 캐시, Range 206)
                          → 없으면 저장소 안 같은 경로 → 그래도 없으면 https://synk.im 에서 받아 캐시
   /api/public/handoff*   인메모리 핸드오프(customer-handoff.mjs 규격 그대로: 만들기 · 미리보기 · 꺼내기 · 철회.
                          꺼내기는 targetService가 필수이고 발급 때의 받는 서비스와 같아야 하며, 꺼내는 즉시 원문을 지운다)
   그 밖의 사이트 주소(/study-abroad/ 등)는 https://synk.im 같은 주소로 넘긴다. */
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { homedir } from 'node:os';
import { dirname, extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = resolve(HERE, '..', '..', '..');
export const DEFAULT_PORT = 4310;
export const VENDOR_GIT = process.env.SYNK_PUBLISH_GIT || join(homedir(), 'Documents', 'synk-vendor', 'synk-policy-publish.git');
export const VENDOR_REF = 'refs/remotes/origin/main';
export const LIVE_ORIGIN = 'https://synk.im';
export const LIVE_HANDOFF = 'https://workspace.synk.im/api/public/handoff';
export const LOCAL_HANDOFF = '/api/public/handoff';
const HANDOFF_MODULE = join(REPO, 'docs', '마케팅', '온라인마케팅지도', 'engagement', 'company', 'customer-handoff.mjs');

export const MOCKUP_FILES = new Map([
  ['/', 'index.html'], ['/index.html', 'index.html'], ['/a.html', 'a.html'], ['/b.html', 'b.html'], ['/c.html', 'c.html'],
  ['/common.css', 'common.css'], ['/common.js', 'common.js'],
]);
export const MOUNTS = [
  ['/diagnosis/', join(REPO, 'experiences', 'boss-diagnosis')],
  ['/studio/fit/', join(REPO, 'experiences', 'studio-fit')],
];
const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.gif': 'image/gif', '.ico': 'image/x-icon', '.mp4': 'video/mp4', '.webm': 'video/webm', '.mp3': 'audio/mpeg', '.woff2': 'font/woff2', '.woff': 'font/woff',
  '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8',
};
/** 응답에서 핸드오프 주소를 로컬로 바꿔 끼우는 묶음(원본 파일은 그대로) */
export const REWRITE_MOUNTS = new Set(['/diagnosis/', '/studio/fit/']);
const mimeOf = (p) => MIME[extname(p).toLowerCase()] || 'application/octet-stream';
const isScript = (p) => /\.(?:m?js)$/i.test(p);

/** 핸드오프 주소를 로컬로 바꾼다(진단 data.mjs · handoff-client.mjs, 광고 진단 handoff.mjs 응답 본문에만) */
export const rewriteHandoff = (text) => text.split(LIVE_HANDOFF).join(LOCAL_HANDOFF);

/** base 안쪽 파일만. 밖으로 나가면 null */
export function safeJoin(base, rel) {
  let decoded;
  try { decoded = decodeURIComponent(rel); } catch { return null; }
  if (decoded.includes('\0')) return null;
  const full = normalize(join(base, decoded));
  return full === base || full.startsWith(base + sep) ? full : null;
}

/* ---------------- 인메모리 저장소(customer-handoff.mjs가 쓰는 모양 그대로) ---------------- */
export function memoryStore() {
  const key = randomBytes(32), tables = new Map();
  const table = (n) => { if (!tables.has(n)) tables.set(n, new Map()); return tables.get(n); };
  const clone = (v) => (v === undefined ? null : structuredClone(v));
  return {
    key,
    all: (n) => [...table(n).values()].map(clone),
    get: (n, id) => clone(table(n).get(id)),
    count: (n) => table(n).size,
    put: (n, id, row) => { table(n).set(id, clone(row)); },
    remove: (n, id) => { table(n).delete(id); },
    transaction: (fn) => fn(),
    encrypt(value) {
      const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', key, iv);
      const body = Buffer.concat([c.update(JSON.stringify(value), 'utf8'), c.final()]);
      return [iv, c.getAuthTag(), body].map((b) => b.toString('base64')).join('.');
    },
    decrypt(text) {
      const [iv, tag, body] = String(text).split('.').map((s) => Buffer.from(s, 'base64'));
      const d = createDecipheriv('aes-256-gcm', key, iv); d.setAuthTag(tag);
      return JSON.parse(Buffer.concat([d.update(body), d.final()]).toString('utf8'));
    },
  };
}

/** 저장소의 customer-handoff.mjs를 그대로 쓴다. 파일이 없을 때만 같은 응답 모양의 작은 대체본을 쓴다 */
export async function loadHandoffService(store = memoryStore()) {
  if (existsSync(HANDOFF_MODULE)) {
    const mod = await import(pathToFileURL(HANDOFF_MODULE).href);
    return { impl: 'customer-handoff.mjs', service: mod.createCustomerHandoffService({ store }) };
  }
  return { impl: 'fallback', service: fallbackHandoff() };
}
/** customer-handoff.mjs의 HANDOFF_TARGETS와 같은 목록(대체본이 받는 서비스를 같은 규칙으로 본다) */
export const HANDOFF_TARGETS = Object.freeze(['academy', 'shift', 'solio', 'marketing', 'studio-fit', 'life', 'artist', 'contents', 'inquiry']);
export function fallbackHandoff() {
  const rows = new Map(), A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const fail = (code, message, status = 400) => Object.assign(new Error(message), { code, status });
  const find = (code) => { const r = [...rows.values()].find((x) => x.handoffCode === String(code || '').trim().toUpperCase()); if (!r) throw fail('HANDOFF_NOT_FOUND', '연결 코드를 찾을 수 없습니다.', 404); return r; };
  return {
    create(input) {
      if (input?.consentAccepted !== true) throw fail('CONSENT_REQUIRED', '넘기기 전에 동의가 필요합니다.');
      if (!HANDOFF_TARGETS.includes(input.targetService)) throw fail('HANDOFF_INVALID', '받는 서비스를 확인해 주세요.');
      const b = randomBytes(8); let t = ''; for (const x of b) t += A[x % A.length];
      const handoffCode = `SYNK-${t.slice(0, 4)}-${t.slice(4)}`, withdrawToken = randomBytes(32).toString('hex');
      const payload = {}; for (const f of input.allowedFields || []) if (f in (input.payload || {})) payload[f] = input.payload[f];
      const row = { handoffCode, withdrawToken, payload, status: 'active', targetService: input.targetService, expiresAt: new Date(Date.now() + 7 * 864e5).toISOString() };
      rows.set(handoffCode, row);
      return { ok: true, duplicate: false, handoffCode, withdrawToken, expiresAt: row.expiresAt, consentId: 'consent-local', status: 'active' };
    },
    preview: ({ handoffCode }) => { const r = find(handoffCode); return { ok: true, status: r.status, targetService: r.targetService, expiresAt: r.expiresAt }; },
    redeem({ handoffCode, targetService } = {}) {
      if (typeof targetService !== 'string' || !HANDOFF_TARGETS.includes(targetService)) throw fail('HANDOFF_INVALID', '받는 서비스를 확인해 주세요.');
      const r = find(handoffCode);
      if (r.targetService !== targetService) throw fail('HANDOFF_TARGET_MISMATCH', '이 서비스에서 쓸 수 없는 연결 코드입니다.', 403);
      if (r.status === 'withdrawn') throw fail('CONSENT_WITHDRAWN', '동의가 철회되어 내용을 넘길 수 없습니다.', 410);
      if (r.status === 'consumed') throw fail('HANDOFF_ALREADY_CONSUMED', '이미 사용한 연결 코드입니다.', 409);
      if (Date.now() >= Date.parse(r.expiresAt)) throw fail('HANDOFF_EXPIRED', '연결 코드의 사용 기한이 지났습니다.', 410);
      // 꺼내는 즉시 원문을 지운다(실규격과 같이 소비와 삭제가 한 자리)
      const payload = r.payload; r.payload = null; r.status = 'consumed';
      return { ok: true, status: 'consumed', targetService: r.targetService, payload };
    },
    withdraw({ handoffCode, withdrawToken }) {
      const r = find(handoffCode); if (r.withdrawToken !== withdrawToken) throw fail('HANDOFF_WITHDRAW_FORBIDDEN', '철회 확인 값을 확인해 주세요.', 403);
      r.status = 'withdrawn'; r.payload = null; return { ok: true, withdrawn: true };
    },
  };
}

/* ---------------- 실사이트 미디어: git blob → 저장소 → synk.im ---------------- */
function gitBlob(gitDir, path) {
  return new Promise((done) => {
    if (!existsSync(gitDir)) { done(null); return; }
    execFile('git', ['--git-dir', gitDir, 'cat-file', 'blob', `${VENDOR_REF}:${path}`], { encoding: 'buffer', maxBuffer: 256 * 1024 * 1024, windowsHide: true },
      (err, out) => done(err ? null : out));
  });
}
export function createAssetSource({ gitDir = VENDOR_GIT, repo = REPO, live = LIVE_ORIGIN, fetchImpl = globalThis.fetch } = {}) {
  const cache = new Map();
  async function load(path) {
    const fromGit = await gitBlob(gitDir, path);
    if (fromGit) return { body: fromGit, from: 'git' };
    const local = safeJoin(repo, path);
    if (local) { try { if ((await stat(local)).isFile()) return { body: await readFile(local), from: 'repo' }; } catch { /* 다음 */ } }
    if (live && typeof fetchImpl === 'function') {
      try {
        const res = await fetchImpl(`${live}/${path}`, { redirect: 'follow' });
        if (res.ok) return { body: Buffer.from(await res.arrayBuffer()), from: 'live' };
      } catch { /* 없음 */ }
    }
    return null;
  }
  return {
    cache,
    get(path) {
      if (!cache.has(path)) cache.set(path, load(path).then((v) => { if (!v) cache.delete(path); return v; }));
      return cache.get(path);
    },
  };
}

/* ---------------- 응답 도우미 ---------------- */
function sendBody(req, res, status, type, body, extra = {}) {
  res.writeHead(status, { 'Content-Type': type, 'Content-Length': body.length, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...extra });
  res.end(req.method === 'HEAD' ? undefined : body);
}
const sendJson = (req, res, status, obj, extra) => sendBody(req, res, status, 'application/json; charset=utf-8', Buffer.from(JSON.stringify(obj)), extra);
const notFound = (req, res) => sendBody(req, res, 404, 'text/plain; charset=utf-8', Buffer.from('찾는 파일이 없습니다.'));

/** Range 요청(영상 재생)을 받는 바이너리 응답 */
export function sendRanged(req, res, type, body, extra = {}) {
  const size = body.length, range = req.headers.range;
  const head = { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff', ...extra };
  const m = range && /^bytes=(\d*)-(\d*)$/.exec(range.trim());
  if (range && !m) { res.writeHead(416, { ...head, 'Content-Range': `bytes */${size}` }); res.end(); return; }
  if (m) {
    let start = m[1] === '' ? size - Number(m[2]) : Number(m[1]);
    let end = m[1] === '' || m[2] === '' ? size - 1 : Number(m[2]);
    start = Math.max(0, start); end = Math.min(end, size - 1);
    if (!Number.isFinite(start) || start > end || start >= size) { res.writeHead(416, { ...head, 'Content-Range': `bytes */${size}` }); res.end(); return; }
    res.writeHead(206, { ...head, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': end - start + 1 });
    res.end(req.method === 'HEAD' ? undefined : body.subarray(start, end + 1));
    return;
  }
  res.writeHead(200, { ...head, 'Content-Length': size });
  res.end(req.method === 'HEAD' ? undefined : body);
}

async function readJson(req, max = 16000) {
  const chunks = []; let n = 0;
  for await (const c of req) { n += c.length; if (n > max) throw Object.assign(new Error('요청이 너무 큽니다.'), { code: 'PAYLOAD_TOO_LARGE', status: 413 }); chunks.push(c); }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8') || 'null'); } catch { throw Object.assign(new Error('요청 내용을 확인해 주세요.'), { code: 'INVALID', status: 400 }); }
}

/* ---------------- 서버 ---------------- */
const HANDOFF_ROUTES = new Map([
  ['/api/public/handoff', 'create'], ['/api/public/handoff/preview', 'preview'],
  ['/api/public/handoff/redeem', 'redeem'], ['/api/public/handoff/withdraw', 'withdraw'],
]);

export async function createPreviewServer({ assets = createAssetSource(), live = LIVE_ORIGIN, log = () => {} } = {}) {
  const { impl, service } = await loadHandoffService();

  async function handoff(req, res, action) {
    const head = { 'Referrer-Policy': 'no-referrer' };
    try {
      const origin = req.headers.origin;
      // 같은 미리보기 서버 화면에서 보낸 요청만 받는다(실서버의 SYNK 홈페이지 출처 확인과 같은 자리)
      if (origin && origin !== `http://${req.headers.host}`) throw Object.assign(new Error('SYNK 미리보기 화면에서 요청해 주세요.'), { code: 'ORIGIN_FORBIDDEN', status: 403 });
      if (req.method !== 'POST') throw Object.assign(new Error('요청 방식을 확인해 주세요.'), { code: 'METHOD_NOT_ALLOWED', status: 405 });
      if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || '')) throw Object.assign(new Error('JSON으로 보내 주세요.'), { code: 'UNSUPPORTED_MEDIA_TYPE', status: 415 });
      const input = await readJson(req);
      if (!input || typeof input !== 'object' || Array.isArray(input)) throw Object.assign(new Error('요청 내용을 확인해 주세요.'), { code: 'INVALID', status: 400 });
      const result = service[action](input, { origin, client: req.socket.remoteAddress || '' });
      log(`handoff ${action} → ${result.handoffCode || result.status || 'ok'}`);
      sendJson(req, res, action === 'create' && !result.duplicate ? 201 : 200, result, head);
    } catch (error) {
      const status = Number.isInteger(error?.status) && error.status >= 400 && error.status < 600 ? error.status : 500;
      sendJson(req, res, status, { ok: false, error: status < 500 ? String(error.message) : '잠시 후 다시 시도해 주세요.', code: status < 500 ? String(error.code || 'INVALID') : 'UNAVAILABLE' }, head);
    }
  }

  async function serveFile(req, res, file, { rewrite = false } = {}) {
    let info;
    try { info = await stat(file); } catch { notFound(req, res); return; }
    if (info.isDirectory()) { await serveFile(req, res, join(file, 'index.html'), { rewrite }); return; }
    let body = await readFile(file);
    if (rewrite && isScript(file)) body = Buffer.from(rewriteHandoff(body.toString('utf8')));
    if (/^(?:video|audio)\//.test(mimeOf(file))) { sendRanged(req, res, mimeOf(file), body); return; }
    sendBody(req, res, 200, mimeOf(file), body);
  }

  const server = http.createServer(async (req, res) => {
    let url;
    try { url = new URL(req.url, 'http://127.0.0.1'); } catch { notFound(req, res); return; }
    const path = url.pathname;
    try {
      const action = HANDOFF_ROUTES.get(path);
      if (action) { await handoff(req, res, action); return; }
      if (req.method !== 'GET' && req.method !== 'HEAD') { sendBody(req, res, 405, 'text/plain; charset=utf-8', Buffer.from('요청 방식을 확인해 주세요.'), { Allow: 'GET, HEAD' }); return; }
      if (MOCKUP_FILES.has(path)) { await serveFile(req, res, join(HERE, MOCKUP_FILES.get(path))); return; }
      if (path === '/favicon.ico') { res.writeHead(204); res.end(); return; }
      if (path === '/diagnosis' || path === '/studio/fit') { res.writeHead(301, { Location: path + '/' + url.search }); res.end(); return; }
      for (const [prefix, base] of MOUNTS) {
        if (!path.startsWith(prefix)) continue;
        const file = safeJoin(base, path.slice(prefix.length));
        if (!file) { notFound(req, res); return; }
        await serveFile(req, res, file, { rewrite: REWRITE_MOUNTS.has(prefix) });
        return;
      }
      if (path.startsWith('/assets/')) {
        const rel = path.slice(1);
        if (!safeJoin(REPO, rel)) { notFound(req, res); return; }
        const got = await assets.get(decodeURIComponent(rel));
        if (!got) { notFound(req, res); return; }
        sendRanged(req, res, mimeOf(rel), got.body, { 'X-Asset-Source': got.from });
        return;
      }
      // 시안 밖 사이트 주소는 실제 synk.im 같은 주소로 이어 준다
      if (live) { res.writeHead(302, { Location: live + path + url.search, 'Cache-Control': 'no-store' }); res.end(); return; }
      notFound(req, res);
    } catch (error) {
      log(`error ${path}: ${error?.message}`);
      if (!res.headersSent) sendBody(req, res, 500, 'text/plain; charset=utf-8', Buffer.from('서버 오류'));
      else res.destroy();
    }
  });
  server.handoffImpl = impl;
  return server;
}

/** 127.0.0.1에서 듣는다. port 0이면 빈 포트 */
export async function startPreviewServer({ port = Number(process.env.PORT) || DEFAULT_PORT, host = '127.0.0.1', ...opts } = {}) {
  const server = await createPreviewServer(opts);
  await new Promise((ok, no) => { server.once('error', no); server.listen(port, host, ok); });
  const url = `http://${host}:${server.address().port}/`;
  return { server, url, impl: server.handoffImpl, close: () => new Promise((ok) => { server.closeAllConnections?.(); server.close(() => ok()); }) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const { url, impl } = await startPreviewServer({ log: (m) => console.log(new Date().toISOString().slice(11, 19), m) });
  console.log(`SYNK 2.0 시안 미리보기: ${url}`);
  console.log(`  미디어: ${existsSync(VENDOR_GIT) ? VENDOR_GIT + ' (' + VENDOR_REF + ')' : '저장소 → ' + LIVE_ORIGIN}`);
  console.log(`  핸드오프: 인메모리 (${impl})`);
}
