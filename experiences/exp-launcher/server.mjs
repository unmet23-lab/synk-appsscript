// EXPERIENCE 현장 통합 런처: 인터넷 없는 행사장 LAN에서 노트북 한 대로 체험 앱 4종을 같은 LAN 인증서로 함께 띄우고,
// 진행자 대시보드(기본 4170)에서 방을 열어 역할과 좌석별 QR 코드를 바로 보여 준다.
// 실행은 cli.mjs가 맡는다. 이 파일은 createLauncherServer만 내보낸다.

import http from 'node:http';
import https from 'node:https';
import { X509Certificate, createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createTeamTalkServer } from '../exp-team-talk/server.mjs';
import { createOrbitServer } from '../exp-orbit04/server.mjs';
import { createBookingServer } from '../exp-booking/server.mjs';
import { createRestTripServer } from '../exp-rest-trip/server.mjs';
import { renderQrSvg } from './src/qr-svg.mjs';
import {
  ensureLanCert, listLanIPv4s, sortLanIps, isIpv4, parseSubjectAltName, publicCertDownload, canonicalIp, CERT_DOWNLOAD_NAME, DEFAULT_DATA_DIR,
} from './src/lan-tls.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(HERE, 'public');
const FONTS_DIR = path.resolve(HERE, '..', 'synk-park', 'assets', 'fonts');
export const QR_MODULE_FILE = path.join(HERE, 'src', 'qr-svg.mjs');

export const DEFAULT_PORT = 4170;
export const DEFAULT_HOST = '0.0.0.0';
export const CERT_PATH = `/cert/${CERT_DOWNLOAD_NAME}`;
export const OPERATOR_TOKEN_HEADER = 'x-operator-token';
const OPERATOR_TOKEN_RE = /^[\x21-\x7e]{16,256}$/;
const BODY_LIMIT_BYTES = 8 * 1024;
const QR_TEXT_LIMIT = 600;

/** 체험 앱 4종. key는 --ports에 쓰는 이름, id는 빠른 방 API에 쓰는 이름이다. */
export const APPS = Object.freeze([
  Object.freeze({ key: 'team', id: 'team_talk', name: '기업 팀 소통 체험', port: 4173, hostPath: '/#host' }),
  Object.freeze({ key: 'orbit', id: 'orbit04', name: '궤도 04', port: 4174, hostPath: '/' }),
  Object.freeze({ key: 'booking', id: 'booking', name: '예약과 키트', port: 4175, hostPath: '/' }),
  Object.freeze({ key: 'rest', id: 'rest_trip', name: '기억의 소풍', port: 4178, hostPath: '/' }),
]);
export const DEFAULT_PORTS = Object.freeze(Object.fromEntries(APPS.map((a) => [a.key, a.port])));

export const ORBIT_ROLE_LABEL = Object.freeze({
  power: '전력실', oxygen: '산소실', orbit: '궤도실', comms: '통신실',
  orbit_comms: '궤도와 통신실', crew_a: 'A 전력과 궤도', crew_b: 'B 산소와 통신',
});

const SECURITY_HEADERS = Object.freeze({
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Content-Security-Policy': [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self'",
    "font-src 'self'",
    "img-src 'self' data:",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; '),
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
});

const STATIC_FILES = Object.freeze({
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/index.html': ['index.html', 'text/html; charset=utf-8'],
  '/styles.css': ['styles.css', 'text/css; charset=utf-8'],
  '/app.mjs': ['app.mjs', 'text/javascript; charset=utf-8'],
});
const FONT_FILES = Object.freeze({
  '/shared-fonts/SUIT.woff2': 'SUIT.woff2',
  '/shared-fonts/InterTight.woff2': 'InterTight.woff2',
});

class HttpError extends Error {
  constructor(status, code, message) {
    super(message || code);
    this.status = status;
    this.code = code;
  }
}

/** --ports team:4173,orbit:4174,booking:4175,rest:4178 꼴을 읽는다(빠진 앱은 기본 포트) */
export function parsePorts(text, base = DEFAULT_PORTS) {
  const out = { ...base };
  if (text == null || text === '') return out;
  for (const part of String(text).split(',')) {
    const m = /^\s*([a-z][a-z0-9_]*)\s*:\s*(\d{1,5})\s*$/.exec(part);
    if (!m) throw new Error(`--ports 형식이 틀렸습니다: ${part}`);
    const app = APPS.find((a) => a.key === m[1] || a.id === m[1]);
    if (!app) throw new Error(`모르는 앱 이름입니다: ${m[1]}`);
    const port = Number(m[2]);
    if (port > 65535) throw new Error(`잘못된 포트입니다: ${m[2]}`);
    out[app.key] = port;
  }
  return out;
}

/** URL의 실제 포트. 기본 포트(https 443, http 80)는 URL.port에서 빠지므로 되살린다 */
export function effectivePort(u) {
  return u.port || (u.protocol === 'https:' ? '443' : u.protocol === 'http:' ? '80' : '');
}

export const isLoopbackAddress = (a) => typeof a === 'string' && (a === '::1' || /^(::ffff:)?127\./.test(a));
const urlHost = (h) => (h.includes(':') ? `[${h}]` : h);

function listenOn(server, port, host) {
  return new Promise((resolve, reject) => {
    const onError = (e) => { server.off('listening', onListening); reject(e); };
    const onListening = () => { server.off('error', onError); resolve(server.address().port); };
    server.once('error', onError);
    server.once('listening', onListening);
    server.listen(port, host);
  });
}
function closeServer(server) {
  return new Promise((resolve) => {
    if (!server.listening) { resolve(); return; }
    server.close(() => resolve());
    server.closeAllConnections?.();
  });
}

function sendJson(res, status, body, extra = {}) {
  const text = JSON.stringify(body);
  res.writeHead(status, { ...SECURITY_HEADERS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Length': Buffer.byteLength(text), ...extra });
  res.end(text);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let failed = false;
    req.on('data', (c) => {
      if (failed) return;
      size += c.length;
      if (size > BODY_LIMIT_BYTES) { failed = true; chunks.length = 0; reject(new HttpError(413, 'body_too_large', '요청 본문이 너무 큽니다.')); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      if (failed) return;
      const text = Buffer.concat(chunks).toString('utf8').trim();
      if (!text) { resolve({}); return; }
      let v;
      try { v = JSON.parse(text); } catch { reject(new HttpError(400, 'invalid_json', 'JSON 형식이 아닙니다.')); return; }
      if (!v || typeof v !== 'object' || Array.isArray(v)) { reject(new HttpError(400, 'invalid_body', '요청 본문은 JSON 객체여야 합니다.')); return; }
      resolve(v);
    });
    req.on('error', (e) => { if (!failed) { failed = true; reject(e); } });
  });
}

/**
 * 하위 앱에 이 PC 안에서 JSON을 보낸다. LAN 인증서 하나만 믿고, 받은 인증서의 지문이 그 인증서와 같아야 한다.
 * ::1이나 127.0.0.2처럼 인증서 SAN에 없는 루프백 주소로 열어도 부를 수 있게, 이름 대조 대신 지문을 맞춘다.
 */
export function childJson({ protocol, host, port, ca, fingerprint }, method, pathname, body) {
  return new Promise((resolve, reject) => {
    const data = body === undefined ? null : Buffer.from(JSON.stringify(body));
    const mod = protocol === 'https' ? https : http;
    const req = mod.request({
      host, port, method, path: pathname,
      ...(protocol === 'https' ? {
        ca, rejectUnauthorized: true,
        checkServerIdentity: (_name, cert) => (cert?.fingerprint256 === fingerprint ? undefined : new Error('child_cert_mismatch')),
      } : {}),
      headers: data ? { 'Content-Type': 'application/json', 'Content-Length': data.length } : {},
      timeout: 5000,
    }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        let json = null;
        try { json = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { /* 본문 없음 */ }
        resolve({ status: res.statusCode, json });
      });
      // 응답 도중 하위 앱이 끊기면 기다리지 않고 실패로 돌려준다(끝난 뒤의 close는 이미 resolve되어 영향 없음)
      res.on('error', reject);
      res.on('aborted', () => reject(new Error('child_aborted')));
      res.on('close', () => { if (!res.complete) reject(new Error('child_aborted')); });
    });
    req.on('timeout', () => req.destroy(new Error('child_timeout')));
    req.on('error', reject);
    req.end(data);
  });
}

const HOP_BY_HOP = ['connection', 'keep-alive', 'proxy-connection', 'upgrade', 'te', 'trailer'];
// 손님이 보낸 출처 주소 머리글은 믿지 않는다. 프록시가 실제 접속 주소만 다시 적는다
const CLIENT_FORWARD_HEADERS = ['x-forwarded-for', 'x-real-ip', 'forwarded', 'x-forwarded-host', 'x-forwarded-port'];
// 예약과 키트의 운영자 주소(운영자 키를 받는 곳)
const BOOKING_OPERATOR_PATH_RE = /^\/api\/(prelaunch|tickets)(\/|$)/;

/** 요청 주소의 경로를 대조용으로 다듬는다(퍼센트 풀기, 소문자, 겹친 빗금 하나로) */
function normalizedPath(rawUrl) {
  let p = String(rawUrl || '/').split(/[?#]/)[0];
  for (let i = 0; i < 3; i++) {
    try { const d = decodeURIComponent(p); if (d === p) break; p = d; } catch { break; }
  }
  return p.replace(/\\/g, '/').replace(/\/{2,}/g, '/').toLowerCase();
}

/**
 * --http-only로 켠 예약과 키트 넘김 포트에서, 이 PC 밖 기기가 평문으로 운영자 키를 보내거나 운영자 주소를 부르면 막는다.
 * 막아야 하면 HttpError, 아니면 null.
 */
export function bookingLanAuthBlock({ httpOnly, remoteAddress, headers = {}, url = '/' }) {
  if (!httpOnly || isLoopbackAddress(remoteAddress)) return null;
  const hasToken = headers[OPERATOR_TOKEN_HEADER] !== undefined;
  if (hasToken || BOOKING_OPERATOR_PATH_RE.test(normalizedPath(url))) {
    return new HttpError(403, 'https_required_for_lan_auth', '다른 기기에서 운영자 기능을 쓰려면 런처를 보안 접속(HTTPS)으로 켜 주세요.');
  }
  return null;
}

/** exp-booking(HTTP 전용)을 이 PC 안 포트에 두고, 바깥 포트(HTTPS)에서 그대로 넘겨주는 처리기 */
export function bookingProxy(targetPort, proto, { httpOnly = proto !== 'https', innerHost = '127.0.0.1' } = {}) {
  return (req, res) => {
    const blocked = bookingLanAuthBlock({ httpOnly, remoteAddress: req.socket?.remoteAddress, headers: req.headers, url: req.url });
    if (blocked) {
      sendJson(res, blocked.status, { ok: false, error: blocked.code, message: blocked.message });
      req.resume?.();
      return;
    }
    const headers = { ...req.headers, 'x-forwarded-proto': proto };
    for (const h of HOP_BY_HOP) delete headers[h];
    for (const h of CLIENT_FORWARD_HEADERS) delete headers[h];
    const peer = req.socket?.remoteAddress;
    if (typeof peer === 'string' && peer) headers['x-forwarded-for'] = peer;
    const upstream = http.request({ host: innerHost, port: targetPort, method: req.method, path: req.url, headers }, (up) => {
      const out = { ...up.headers };
      for (const h of HOP_BY_HOP) delete out[h];
      // 하위 서버가 응답 도중 끊기면 바깥 응답도 끊어, 손님이 잘린 본문을 끝난 것으로 받지 않게 한다
      up.on('error', () => res.destroy());
      up.on('aborted', () => res.destroy());
      up.on('close', () => { if (!up.complete) res.destroy(); });
      res.writeHead(up.statusCode || 502, out);
      up.pipe(res);
    });
    upstream.on('error', () => {
      if (!res.headersSent) sendJson(res, 502, { ok: false, error: 'booking_unreachable', message: '예약과 키트 서버에 닿지 못했습니다.' });
      else res.destroy();
    });
    // 손님이 먼저 끊으면 하위 요청도 끊는다
    req.on('aborted', () => upstream.destroy());
    req.on('error', () => upstream.destroy());
    res.on('close', () => { if (!res.writableFinished) upstream.destroy(); });
    req.pipe(upstream);
  };
}

/**
 * @param {{
 *   host?: string, port?: number, httpOnly?: boolean, children?: boolean, ips?: string[], operatorToken?: string,
 *   ports?: Partial<Record<'team'|'orbit'|'booking'|'rest', number>>, dataDir?: string, tls?: { key, cert } | null,
 *   memoryStores?: boolean, now?: () => number, localIps?: string[], childRequest?: Function,
 * }} [options]
 * memoryStores: 시험 전용. 하위 앱의 설문과 예약 저장소를 디스크 대신 메모리에 둔다.
 * localIps: 시험 전용. 이 PC의 실제 공유기 주소 목록(기본은 네트워크 어댑터에서 읽는다).
 * childRequest: 시험 전용. 하위 앱을 부르는 함수를 바꿔 끼워 하위 앱 실패를 흉내 낸다.
 */
export function createLauncherServer(options = {}) {
  const host = options.host || DEFAULT_HOST;
  const wantPort = options.port ?? DEFAULT_PORT;
  const httpOnly = Boolean(options.httpOnly);
  const runChildren = options.children !== false;
  const ports = { ...DEFAULT_PORTS, ...(options.ports || {}) };
  const dataDir = options.dataDir || DEFAULT_DATA_DIR;
  if (options.operatorToken !== undefined && (typeof options.operatorToken !== 'string' || !OPERATOR_TOKEN_RE.test(options.operatorToken))) {
    throw new TypeError('operatorToken은 공백 없는 16~256자 문자열이어야 합니다.');
  }
  const operatorToken = options.operatorToken ?? randomBytes(24).toString('hex');
  const operatorDigest = createHash('sha256').update(operatorToken).digest();

  // 0.0.0.0이나 ::로 열면 모든 주소, 127.x나 ::1, localhost로 열면 이 PC 안에서만 닿는다
  const wildcard = host === '0.0.0.0' || host === '::';
  const loopbackBind = host === 'localhost' || host === '::1' || /^127\./.test(host);
  // 특정 IPv4로만 열 때는 그 주소도 SAN과 접속 주소에 넣는다
  const boundIp = isIpv4(host) && !wildcard && !loopbackBind ? host : null;
  // 이 PC에 실제로 있는 공유기 주소. --ips로 준 주소가 여기에 없으면 손님이 들어올 수 없으므로 쓰지 않는다
  const localIps = sortLanIps(options.localIps ? options.localIps.filter(isIpv4) : listLanIPv4s());
  const givenIps = options.ips ? sortLanIps(options.ips.filter(isIpv4)) : null;
  const presentIps = givenIps ? givenIps.filter((ip) => localIps.includes(ip)) : localIps;
  // 전체로 열 때는 준 주소 가운데 이 PC에 있는 것만 실제 서비스 주소로 쓰고, 없는 주소는 목록, 인증서, QR 어디에도 넣지 않는다.
  // 특정 주소나 루프백으로 열 때는 그 주소만 알리고 받으므로, 준 주소는 전처럼 인증서에만 담는다
  const unmatchedIps = wildcard && givenIps ? givenIps.filter((ip) => !localIps.includes(ip)) : [];
  const lanIps = [...new Set([
    ...presentIps, ...(!wildcard && givenIps ? givenIps.filter((ip) => !presentIps.includes(ip)) : []), ...(boundIp ? [boundIp] : []),
  ])];
  // 실제로 연 루프백 주소(127.0.0.2, ::1 같은)도 인증서에 넣어 일반 TLS 검증이 통과하게 한다
  const extraIps = loopbackBind && host !== 'localhost' ? [canonicalIp(host)] : [];
  let tls = null;
  // 새 인증서는 포트를 모두 연 뒤에만 디스크에 쓴다(포트 충돌로 멈출 때 쓰던 인증서를 덮지 않게)
  if (!httpOnly) tls = options.tls ? describeTls(options.tls, lanIps) : ensureLanCert({ dataDir, ips: lanIps, extraIps, deferWrite: true });
  let certSaveError = null;
  const protocol = tls ? 'https' : 'http';
  const childTls = tls ? { key: tls.key, cert: tls.cert } : undefined;
  // 이 PC 안에서 하위 앱을 부를 주소. 전체로 열면 루프백, 그 밖에는 실제로 연 주소 그대로(::1, 127.0.0.2, 공유기 주소 포함)
  const innerHost = wildcard ? (host === '::' ? '::1' : '127.0.0.1') : host;
  // 이 PC에서 런처를 여는 주소. 특정 공유기 주소로만 열면 127.0.0.1은 열려 있지 않으므로 그 주소를 쓴다.
  // localhost로 열면 Node가 ::1이나 127.0.0.1 한쪽에만 열 수 있으므로, 열기 전에는 이름 그대로 두고 연 뒤 실제 주소로 맞춘다
  let loopbackHost = wildcard ? (host === '::' ? '::1' : '127.0.0.1') : host;
  // 참가자에게 알리는 주소. 전체로 열 때는 이 PC에 실제로 있는 1순위 공유기 주소(없으면 이 PC 주소), 그 밖에는 실제로 연 주소
  const publicHost = wildcard ? (presentIps[0] || loopbackHost) : host;
  // 런처 화면과 QR이 가리켜도 되는 호스트(URL.hostname 꼴). 실제로 열린 주소만 넣고, 외부 인증서의 지난 SAN 주소와 이 PC에 없는 --ips 주소는 넣지 않는다.
  // localhost 이름은 브라우저가 127.0.0.1과 ::1을 모두 시도하므로 그 둘로 열 때만 넣는다(127.0.0.2로 열면 닿지 않는다)
  const servedHosts = new Set(wildcard
    ? ['127.0.0.1', 'localhost', ...(host === '::' ? ['[::1]'] : []), ...lanIps]
    : loopbackBind
      ? [urlHost(host), ...(host === '127.0.0.1' || host === '::1' ? ['localhost'] : [])]
      : [urlHost(host)]);

  /** 이 PC에 손님이 들어올 수 있는 공유기 주소가 있는지 */
  function lanIpCheck() {
    if (loopbackBind) return { id: 'lan_ip', ok: false, label: '이 PC 전용으로 열려 다른 기기에서 들어올 수 없습니다' };
    if (boundIp) return { id: 'lan_ip', ok: true, label: `공유기 주소 ${boundIp}` };
    if (givenIps && givenIps.length && !presentIps.length) {
      return { id: 'lan_ip', ok: false, label: '지정한 공유기 주소가 현재 PC 네트워크와 다릅니다', unmatchedIps };
    }
    if (!lanIps.length) return { id: 'lan_ip', ok: false, label: '공유기 주소를 찾지 못했습니다. 공유기에 연결해 주세요' };
    if (unmatchedIps.length) {
      return { id: 'lan_ip', ok: true, label: `공유기 주소 ${publicHost} (이 PC에 없는 주소 ${unmatchedIps.join(', ')}는 쓰지 않습니다)`, unmatchedIps };
    }
    return { id: 'lan_ip', ok: true, label: `공유기 주소 ${publicHost}` };
  }

  /** key → { app, port, protocol, close, via } */
  const running = new Map();
  let launcherPort = null;
  let started = false;
  let closing = null;
  let closed = false;
  // listen()이 포트를 여는 중이면 끝날 때 풀리는 약속. close()는 이것까지 기다려 포트가 새지 않게 한다
  let opening = null;

  const memory = options.memoryStores ? { dataFile: null } : {};

  async function startChild(app) {
    const port = ports[app.key];
    if (app.key === 'team') {
      const s = createTeamTalkServer({ tls: childTls });
      try { const p = await listenOn(s, port, host); return { port: p, close: () => closeServer(s), via: 'direct' }; }
      catch (e) { await closeServer(s); throw e; }
    }
    if (app.key === 'orbit') {
      const a = createOrbitServer({ tls: childTls, ...memory });
      try { const r = await a.listen(port, host); return { port: r.port, close: () => a.close(), via: 'direct' }; }
      catch (e) { await a.close(); throw e; }
    }
    if (app.key === 'rest') {
      const a = createRestTripServer({ tls: childTls, ...memory });
      try { const r = await a.listen(port, host); return { port: r.port, close: () => a.close(), via: 'direct' }; }
      catch (e) { await a.close(); throw e; }
    }
    // exp-booking은 HTTP 전용이라 이 PC 안(127.0.0.1)에만 열고, 바깥 포트는 런처가 같은 인증서로 넘겨준다
    const inner = createBookingServer({ operatorToken, ...memory });
    let innerPort;
    try { innerPort = await listenOn(inner, 0, '127.0.0.1'); }
    catch (e) { await closeServer(inner); throw e; }
    const handler = bookingProxy(innerPort, protocol, { httpOnly: !tls });
    const front = tls ? https.createServer(childTls, handler) : http.createServer(handler);
    try {
      const p = await listenOn(front, port, host);
      return { port: p, close: () => Promise.all([closeServer(front), closeServer(inner)]), via: 'proxy' };
    } catch (e) {
      await closeServer(front); await closeServer(inner);
      throw e;
    }
  }

  const baseUrl = (port, h = publicHost) => `${protocol}://${urlHost(h)}:${port}`;

  function appStatus(app) {
    const r = running.get(app.key);
    if (!r) return { key: app.key, id: app.id, name: app.name, running: false, port: ports[app.key] || null, protocol, via: app.key === 'booking' ? 'proxy' : 'direct' };
    return {
      key: app.key, id: app.id, name: app.name, running: true, port: r.port, protocol, via: r.via,
      lanUrl: `${baseUrl(r.port)}/`, loopbackUrl: `${baseUrl(r.port, loopbackHost)}/`, hostUrl: `${baseUrl(r.port)}${app.hostPath}`,
    };
  }

  function fontsReady() {
    return Object.values(FONT_FILES).every((f) => existsSync(path.join(FONTS_DIR, f)));
  }

  function status() {
    const apps = APPS.map(appStatus);
    const daysLeft = tls ? Math.floor((Date.parse(tls.validTo) - Date.now()) / 86_400_000) : null;
    const checks = [
      lanIpCheck(),
      { id: 'https', ok: Boolean(tls), label: tls ? 'HTTPS 켜짐 (헤드셋과 카메라 사용 가능)' : 'HTTP로 실행 중이라 헤드셋 몰입과 카메라가 막힙니다' },
      { id: 'apps', ok: apps.every((a) => a.running), label: `체험 앱 ${apps.filter((a) => a.running).length}개 실행 중 (4개 중)` },
      { id: 'fonts', ok: fontsReady(), label: fontsReady() ? '글꼴을 이 PC에서 바로 냅니다' : '로컬 글꼴 파일이 없습니다' },
      { id: 'cert_valid', ok: !tls || daysLeft >= 1, label: tls ? `인증서 ${daysLeft}일 남음` : '인증서 없음 (HTTP)' },
      { id: 'no_internet', ok: true, label: '인터넷 없이 동작 (외부 주소 호출 없음)' },
    ];
    return {
      ok: true,
      offline: true,
      launcher: {
        port: launcherPort, protocol, bind: host,
        loopbackUrl: launcherPort ? `${baseUrl(launcherPort, loopbackHost)}/` : null,
        lanUrl: launcherPort ? `${baseUrl(launcherPort)}/` : null,
      },
      network: { lanIps, primaryLanIp: wildcard ? (presentIps[0] || null) : (boundIp || null), publicHost, unmatchedIps },
      tls: tls ? {
        enabled: true,
        certFingerprintSha256: tls.certFingerprintSha256,
        sanIps: tls.sanIps,
        subjectAltName: tls.subjectAltName,
        validTo: tls.validTo,
        downloadPath: CERT_PATH,
        saved: !tls.pending && !certSaveError,
        saveError: certSaveError,
      } : { enabled: false, downloadPath: null },
      apps,
      operatorToken: { configured: true, masked: '********', where: '런처를 켠 PC의 콘솔 창' },
      readiness: { ready: checks.every((c) => c.ok), checks },
    };
  }

  // QR로 만들어도 되는 주소: 지금 연 주소(루프백, 바인딩 주소, 전체로 열면 이 PC의 LAN 주소)와 실행 중인 체험 앱과 런처 포트만
  function allowedQrUrl(text) {
    if (typeof text !== 'string' || !text || text.length > QR_TEXT_LIMIT) return null;
    let u;
    try { u = new URL(text); } catch { return null; }
    if (u.username || u.password) return null;
    if (u.protocol !== `${protocol}:`) return null;
    if (!servedHosts.has(u.hostname)) return null;
    const effPort = effectivePort(u);
    const portsOk = new Set([launcherPort, ...[...running.values()].map((r) => r.port)].filter(Boolean).map(String));
    if (!portsOk.has(effPort)) return null;
    return u.href;
  }

  /** 지금 실행 중인 런처 대시보드의 출처(Origin) 목록 */
  function launcherOrigins() {
    if (!launcherPort) return new Set();
    return new Set([...servedHosts].map((hh) => new URL(`${protocol}://${hh}:${launcherPort}`).origin));
  }

  /** 다른 사이트가 이 PC 브라우저를 빌려 방을 여는 요청(루프백 CSRF)을 막는다 */
  function checkSameOrigin(req) {
    if (String(req.headers['sec-fetch-site'] || '').toLowerCase() === 'cross-site') {
      throw new HttpError(403, 'cross_site_forbidden', '다른 사이트에서 보낸 요청은 받지 않습니다.');
    }
    const origin = req.headers.origin;
    if (origin !== undefined) {
      let o = null;
      try { o = new URL(String(origin)).origin; } catch { /* null 같은 불투명 출처 */ }
      if (!o || !launcherOrigins().has(o)) throw new HttpError(403, 'cross_site_forbidden', '런처 화면에서 보낸 요청만 받습니다.');
    }
    const mediaType = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
    if (mediaType !== 'application/json') throw new HttpError(415, 'unsupported_media_type', '요청 본문은 application/json이어야 합니다.');
  }

  function checkOperator(req) {
    if (isLoopbackAddress(req.socket.remoteAddress)) return;
    // 현장 LAN에서 운영자 키는 HTTPS로만 받는다(평문 HTTP로 보낸 키는 같은 공유기에서 엿볼 수 있다)
    if (!tls) throw new HttpError(403, 'https_required_for_lan_auth', '다른 기기에서 방을 열려면 런처를 보안 접속(HTTPS)으로 켜 주세요.');
    const raw = req.headers[OPERATOR_TOKEN_HEADER];
    if (typeof raw !== 'string' || !raw) throw new HttpError(401, 'operator_auth_required', '이 PC 밖에서 방을 열려면 운영자 키가 필요합니다.');
    const given = createHash('sha256').update(raw).digest();
    if (!timingSafeEqual(given, operatorDigest)) throw new HttpError(401, 'operator_auth_required', '운영자 키가 맞지 않습니다.');
  }

  /** QR SVG를 만든다. 담을 수 없을 만큼 길면 400 qr_too_long */
  function qrSvg(text, label) {
    try { return renderQrSvg(text, { label }); } catch (e) {
      if (e instanceof RangeError) throw new HttpError(400, 'qr_too_long', '주소가 너무 길어 QR 코드에 담을 수 없습니다.');
      throw e;
    }
  }

  function qrEntry(role, label, url) {
    return { role, label, url, qrSvg: qrSvg(url, label) };
  }

  const callChild = options.childRequest || childJson;
  const isPath = (v) => typeof v === 'string' && v.startsWith('/') && !v.startsWith('//');

  /** 하위 앱에 방을 만든다. 닿지 않거나(시간 초과, 연결 거부, 인증서 불일치) 응답 꼴이 틀리면 502 room_failed */
  async function makeChildRoom(target, body, appName) {
    const fail = () => new HttpError(502, 'room_failed', `${appName} 방을 만들지 못했습니다.`);
    let made;
    try { made = await callChild(target, 'POST', '/api/rooms', body); } catch { throw fail(); }
    const json = made?.json;
    if (made?.status !== 201 || !json?.ok || typeof json.id !== 'string' || !json.id) throw fail();
    if (!json.links || typeof json.links !== 'object' || !isPath(json.links.host)) throw fail();
    return { json, fail };
  }

  async function quickRoom(body) {
    const kind = body.app;
    if (kind !== 'orbit04' && kind !== 'rest_trip') throw new HttpError(400, 'unknown_app', 'app은 orbit04 또는 rest_trip만 됩니다.');
    let teamSize = 4;
    if (kind === 'orbit04') {
      teamSize = body.teamSize === undefined ? 4 : body.teamSize;
      if (typeof teamSize !== 'number' || !Number.isSafeInteger(teamSize) || ![2, 3, 4].includes(teamSize)) {
        throw new HttpError(400, 'bad_team_size', 'teamSize는 2, 3, 4만 됩니다.');
      }
    }
    const appKey = kind === 'orbit04' ? 'orbit' : 'rest';
    const r = running.get(appKey);
    if (!r) throw new HttpError(409, 'app_not_running', '그 체험 앱이 실행 중이 아닙니다.');
    const target = { protocol, host: innerHost, port: r.port, ca: tls?.cert, fingerprint: tls?.certFingerprintSha256 };
    const base = baseUrl(r.port);
    if (kind === 'orbit04') {
      const { json, fail } = await makeChildRoom(target, { teamSize }, '궤도 04');
      const { id, links } = json;
      const roles = Array.isArray(json.roles) ? json.roles : [];
      if (!roles.length || !links.roles || typeof links.roles !== 'object') throw fail();
      if (!roles.every((role) => typeof role === 'string' && Object.hasOwn(links.roles, role) && isPath(links.roles[role]))) throw fail();
      const entries = roles.map((role) => qrEntry(role, Object.hasOwn(ORBIT_ROLE_LABEL, role) ? ORBIT_ROLE_LABEL[role] : role, `${base}${links.roles[role]}`));
      entries.push(qrEntry('queue_ar', '대기 줄 미리 보기', `${base}/go/exp-orbit04/`));
      return { ok: true, app: kind, appName: '궤도 04', teamSize, roomId: id, roomCode: id, baseUrl: `${base}/`, hostUrl: `${base}${links.host}`, entries };
    }
    const { json, fail } = await makeChildRoom(target, {}, '기억의 소풍');
    const { id, links } = json;
    const seats = links.seats;
    if (!seats || typeof seats !== 'object' || ![1, 2, 3, 4].every((n) => Object.hasOwn(seats, n) && isPath(seats[n])) || !isPath(links.tv)) throw fail();
    const entries = [1, 2, 3, 4].map((n) => qrEntry(`seat_${n}`, `좌석 ${n}`, `${base}${seats[n]}`));
    entries.push(qrEntry('tv', '대형 TV 함께 보기', `${base}${links.tv}`));
    return { ok: true, app: kind, appName: '기억의 소풍', roomId: id, roomCode: id, baseUrl: `${base}/`, hostUrl: `${base}${links.host}`, entries };
  }

  async function serveStatic(res, file, type, method, cache = 'no-cache') {
    let info;
    try { info = await stat(file); } catch { throw new HttpError(404, 'not_found', '없는 주소입니다.'); }
    if (!info.isFile()) throw new HttpError(404, 'not_found', '없는 주소입니다.');
    const body = await readFile(file);
    res.writeHead(200, { ...SECURITY_HEADERS, 'Content-Type': type, 'Content-Length': body.length, 'Cache-Control': cache });
    res.end(method === 'HEAD' ? undefined : body);
  }

  const handler = async (req, res) => {
    try {
      const method = req.method || 'GET';
      const raw = req.url || '/';
      if (!raw.startsWith('/') || raw.startsWith('//')) throw new HttpError(400, 'invalid_url', '잘못된 요청 주소입니다.');
      let url;
      try { url = new URL(raw, 'http://launcher.local'); } catch { throw new HttpError(400, 'invalid_url', '잘못된 요청 주소입니다.'); }
      const p = url.pathname;

      if (p === '/api/status') {
        if (method !== 'GET') throw new HttpError(405, 'method_not_allowed', 'GET만 받습니다.');
        sendJson(res, 200, status());
        return;
      }
      if (p === '/api/qr') {
        if (method !== 'GET') throw new HttpError(405, 'method_not_allowed', 'GET만 받습니다.');
        const given = url.searchParams.get('text');
        if (typeof given === 'string' && given.length > QR_TEXT_LIMIT) throw new HttpError(400, 'qr_too_long', '주소가 너무 길어 QR 코드에 담을 수 없습니다.');
        const text = allowedQrUrl(given);
        if (!text) throw new HttpError(400, 'qr_not_allowed', '이 PC에서 실행 중인 체험 앱 주소만 QR 코드로 만듭니다.');
        const label = String(url.searchParams.get('label') || '').slice(0, 40);
        const svg = qrSvg(text, label);
        res.writeHead(200, { ...SECURITY_HEADERS, 'Content-Type': 'image/svg+xml; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Length': Buffer.byteLength(svg) });
        res.end(method === 'HEAD' ? undefined : svg);
        return;
      }
      if (p === '/api/quick-room') {
        if (method !== 'POST') throw new HttpError(405, 'method_not_allowed', 'POST만 받습니다.');
        checkSameOrigin(req);
        checkOperator(req);
        const body = await readJsonBody(req);
        const extra = Object.keys(body).filter((k) => k !== 'app' && k !== 'teamSize');
        if (extra.length) throw new HttpError(400, 'unknown_field', `받지 않는 항목입니다: ${extra.join(', ')}`);
        sendJson(res, 201, await quickRoom(body));
        return;
      }
      if (p.startsWith('/api/')) throw new HttpError(404, 'not_found', '없는 주소입니다.');

      if (method !== 'GET' && method !== 'HEAD') throw new HttpError(405, 'method_not_allowed', 'GET만 받습니다.');
      if (p === CERT_PATH) {
        if (!tls) throw new HttpError(404, 'no_certificate', 'HTTP로 실행 중이라 내려받을 인증서가 없습니다.');
        const body = publicCertDownload(tls.cert);
        res.writeHead(200, {
          ...SECURITY_HEADERS,
          'Content-Type': 'application/x-x509-ca-cert',
          'Content-Disposition': `attachment; filename="${CERT_DOWNLOAD_NAME}"`,
          'Content-Length': body.length,
          'Cache-Control': 'no-store',
        });
        res.end(method === 'HEAD' ? undefined : body);
        return;
      }
      if (Object.hasOwn(FONT_FILES, p)) {
        await serveStatic(res, path.join(FONTS_DIR, FONT_FILES[p]), 'font/woff2', method, 'public, max-age=86400');
        return;
      }
      if (p === '/shared-qr/qr-svg.mjs') {
        await serveStatic(res, QR_MODULE_FILE, 'text/javascript; charset=utf-8', method);
        return;
      }
      if (Object.hasOwn(STATIC_FILES, p)) {
        const [file, type] = STATIC_FILES[p];
        await serveStatic(res, path.join(PUBLIC_DIR, file), type, method);
        return;
      }
      throw new HttpError(404, 'not_found', '없는 주소입니다.');
    } catch (e) {
      if (res.headersSent) { res.destroy(); return; }
      if (e instanceof HttpError) { sendJson(res, e.status, { ok: false, error: e.code, message: e.message }); return; }
      sendJson(res, 500, { ok: false, error: 'internal', message: '런처가 요청을 처리하지 못했습니다.' });
    }
  };

  const server = tls ? https.createServer(childTls, handler) : http.createServer(handler);

  async function close() {
    if (closing) return closing;
    closed = true;
    closing = (async () => {
      const jobs = [...running.values()].map((r) => Promise.resolve().then(r.close).catch(() => {}));
      running.clear();
      jobs.push(closeServer(server));
      await Promise.all(jobs);
      if (opening) await opening;
    })();
    return closing;
  }

  async function listen() {
    if (started) throw new Error('런처는 한 번만 열 수 있습니다.');
    started = true;
    let settle;
    opening = new Promise((resolve) => { settle = resolve; });
    try {
      launcherPort = await listenOn(server, wantPort, host);
      // localhost로 열었으면 Node가 실제로 연 루프백 주소(::1 또는 127.0.0.1)로 이 PC 주소와 받아 주는 호스트를 맞춘다
      if (host === 'localhost') {
        const actual = server.address()?.address;
        if (actual === '::1' || actual === '127.0.0.1') {
          loopbackHost = actual;
          servedHosts.add(urlHost(actual));
        }
      }
      // 여는 도중 close()가 불렸으면 방금 연 포트까지 닫고 멈춘다
      if (closed) { await closeServer(server); throw closedError(); }
      if (runChildren) {
        for (const app of APPS) {
          try {
            const r = await startChild(app);
            if (closed) { await Promise.resolve().then(r.close).catch(() => {}); throw closedError(); }
            running.set(app.key, r);
          } catch (e) {
            e.app = app.key;
            e.appName = app.name;
            e.port = ports[app.key];
            throw e;
          }
        }
      }
    } catch (e) {
      settle();
      if (e.app === undefined) { e.app = 'launcher'; e.appName = '런처 대시보드'; e.port = wantPort; }
      await close();
      throw e;
    }
    settle();
    // 포트를 모두 연 뒤에야 새 인증서를 저장한다. 저장에 실패하면 디스크는 이전 짝 그대로 두고(lan-tls가 되돌린다)
    // 이번 실행은 메모리의 인증서로 계속하되, 상태와 콘솔에 저장 실패를 알린다
    try { tls?.commit?.(); certSaveError = null; } catch (e) {
      certSaveError = `인증서를 저장하지 못했습니다(${e?.code || 'error'}). 이번 실행은 계속되지만 다음 실행에서 새 인증서를 다시 설치해야 할 수 있습니다.`;
    }
    return status();
  }

  function closedError() {
    const e = new Error('런처를 여는 도중 닫았습니다.');
    e.code = 'ERR_LAUNCHER_CLOSED';
    return e;
  }

  return {
    server,
    get tls() { return tls; },
    get operatorToken() { return operatorToken; },
    get port() { return launcherPort; },
    get protocol() { return protocol; },
    get lanIps() { return lanIps; },
    get certSaveError() { return certSaveError; },
    /** 알리는 주소와 받아 주는 호스트(시험과 진단용) */
    get addresses() { return { publicHost, loopbackHost, innerHost, servedHosts: [...servedHosts] }; },
    status,
    allowedQrUrl,
    listen,
    close,
  };
}

/** 시험이나 바깥에서 받은 key와 cert 짝을 런처가 쓰는 꼴로 바꾼다 */
function describeTls(given, lanIps) {
  const x509 = new X509Certificate(given.cert);
  return {
    key: given.key,
    cert: String(given.cert),
    sanIps: parseSubjectAltName(x509.subjectAltName).ips,
    primaryLanIp: lanIps[0] || null,
    lanIps,
    certFingerprintSha256: x509.fingerprint256,
    subjectAltName: x509.subjectAltName,
    validFrom: x509.validFrom,
    validTo: x509.validTo,
    reused: true,
    renewReason: null,
    certFile: null,
    keyFile: null,
  };
}
