// SYNK Filter 무쿠키 격리 메타 페처 (WaveC v0.6 2.1절 링크 읽기 계약)
// POST /filter/meta-token : 당일 dayKey(04:00 KST) 만료, 최대 24시간 HMAC 서명 익명 토큰. 발급 IP 분당 10회.
// POST /filter/meta       : Authorization: Bearer <metaToken> 전용. Cookie 헤더가 오면 400. CORS credentials 미허용. Cache-Control: no-store.
// - safeFetch: 매 홉 guardUrl 1~4 재검사 → DNS 직접 해석(홉당 1회) → 결과 IP 모두 전역 유니캐스트 → 소켓 lookup을 검증 IP로 고정(2차 DNS 0회)
//   → SNI · Host만 원래 이름 → 리다이렉트 5홉(6홉째 차단), https → http 내려감 차단, 2MB · 전체 8초 · 유휴 4초, GET만.
// - 같은 호스트는 서버 전체 동시 4 · 초당 2를 최대 6초 토큰 버킷 대기열로 페이싱, 6초 넘는 분만 FETCH_RATE_LIMIT_MINUTE(일일 미차감).
// - 호스트 카운터 열쇠는 부팅 휘발 키 HMAC-SHA256(host). 주소 · 본문은 저장하지 않고 로그에는 숫자와 코드만 남긴다.
// - 응답에 본문 원문 필드는 없다(특징 꾸러미만). 유튜브는 oEmbed 한 경로만(영상 번호 없는 채널 · 재생목록은 읽지 않음).
// - 리다이렉트 Location은 new URL로 정규화하기 전 원문 그대로 guardUrl로 검사한다(16진 · 정수 IP 표기 차단).
// - 한 주소 읽기는 DNS 해석과 모든 홉이 하나의 마감(Date.now()+totalMs)을 나눠 쓴다.
// - 리다이렉트도 실제 GET마다 목적지 호스트의 초당 · 동시 칸을 쓴다. 호스트 대기가 (대기 시작부터) 6초나 주소 마감을 넘으면 차감 없이 rate_limited.
// - 일일 한도는 dbPath(META_LIMIT_DB_PATH)를 주면 SQLite에 남아 재시작 뒤에도 이어진다(토큰 · IP는 서명 키 HMAC).
// - 클라이언트 IP는 X-Forwarded-For 오른쪽에서 TRUST_PROXY_HOPS번째(기본 0: 소켓 주소).
// - 지난 카운터와 쉬는 호스트 버킷은 요청 때 게으르게 치운다(타이머 0).

import http from 'node:http';
import https from 'node:https';
import dns from 'node:dns';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { guardUrl, mergeVerdict, maskBlockedUrl, isGlobalUnicastIp, registrableDomain } from '../core/url-guard.mjs';
import { extractFeatures } from '../core/extract.mjs';
import { dayKeyOf, nextDayBoundary } from '../core/budget.mjs';
import { pathToFileURL } from 'node:url';
import { REASON_TO_ERROR } from '../core/copy.mjs';

export const META_LIMITS = Object.freeze({
  maxRedirects: 5, maxBytes: 2 * 1024 * 1024, totalMs: 8000, idleMs: 4000,
  perRequestConcurrency: 6, perRequestHostConcurrency: 2, hostConcurrency: 4, hostRatePerSec: 2, hostBurst: 4, hostMaxWaitMs: 6000,
  tokenPerMinute: 60, tokenPerDay: 100, ipPerMinute: 120, ipPerDay: 400, globalPerDay: 20000, tokenIssuePerMinute: 10,
  urlsPerRequest: 20, bodyBytes: 64 * 1024, tokenMaxMs: 24 * 3600 * 1000,
});
export const USER_AGENT = 'SYNK-Filter-Preview/1.0 (+https://synk.im/filter/)';
export const ALLOWED_ORIGINS = Object.freeze(['https://filter.synk.im', 'https://synk.im']);
/** 하위 호환: 예전 단일 허용 출처 */
export const ALLOWED_ORIGIN = 'https://synk.im';
const EUC_KR = /^(?:euc-?kr|cp-?949|ks_c_5601(?:-19(?:87|89))?|x-windows-949|windows-949|ksc5601|korean)$/i;
const HTML_TYPES = /^(?:text\/html|application\/xhtml\+xml)\b/i;
const JSON_TYPE = /^application\/json\b/i;
const YT_HOSTS = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be', 'music.youtube.com']);

const b64u = (buf) => Buffer.from(buf).toString('base64url');
const fail = (code, extra = {}) => Object.assign(new Error(code), { code, ...extra });

export async function defaultResolver(host) {
  return (await dns.promises.lookup(host, { all: true, verbatim: true })).map((r) => r.address);
}

/** 검증한 IP로만 소켓을 여는 lookup. Node가 이름 해석을 부르면 DNS 대신 이 IP를 돌려준다. */
export function pinnedLookup(ip, onCall) {
  const family = ip.includes(':') ? 6 : 4;
  return (hostname, options, cb) => {
    if (typeof options === 'function') { cb = options; options = {}; }
    if (onCall) onCall(hostname);
    if (options && options.all) cb(null, [{ address: ip, family }]);
    else cb(null, ip, family);
  };
}

/** 한 홉 GET. transport: { request, port, secure } (시험은 http.request와 로컬 포트) */
function requestOnce({ ip, host, path, transport, limits, onLookup, totalMs = limits.totalMs }) {
  return new Promise((resolve, reject) => {
    let done = false;
    const finish = (fn, v) => { if (!done) { done = true; clearTimeout(total); fn(v); } };
    const secure = transport.secure !== false;
    const opts = {
      host, port: transport.port || 443, path, method: 'GET', agent: false, lookup: pinnedLookup(ip, onLookup),
      headers: { Host: host.includes(':') ? `[${host}]` : host, 'User-Agent': USER_AGENT, Accept: 'text/html,application/xhtml+xml,application/json;q=0.9', 'Accept-Encoding': 'identity' },
    };
    if (secure && !/^[\d.]+$|:/.test(host)) opts.servername = host;
    const req = transport.request(opts, (res) => {
      const chunks = [];
      let size = 0;
      res.on('data', (d) => {
        size += d.length;
        if (size > limits.maxBytes) { req.destroy(); finish(reject, fail('TOO_LARGE')); return; }
        chunks.push(d);
      });
      res.on('end', () => finish(resolve, { statusCode: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
      res.on('error', () => finish(reject, fail('FETCH_FAILED')));
    });
    const total = setTimeout(() => { req.destroy(); finish(reject, fail('TIMEOUT')); }, Math.max(1, totalMs));
    req.setTimeout(limits.idleMs, () => { req.destroy(); finish(reject, fail('TIMEOUT')); });
    req.on('error', () => finish(reject, fail('FETCH_FAILED')));
    req.end();
  });
}

/** 마감까지 남은 시간 안에 끝나지 않으면 TIMEOUT */
function withDeadline(promise, deadline) {
  const left = deadline - Date.now();
  if (left <= 0) return Promise.reject(fail('TIMEOUT'));
  let timer;
  return Promise.race([promise, new Promise((_, rej) => { timer = setTimeout(() => rej(fail('TIMEOUT')), left); })]).finally(() => clearTimeout(timer));
}

/**
 * 리다이렉트 Location 원문을 정규화 없이 절대 주소 문자열로 만든다.
 * 절대 주소와 스킴 상대(//host, /\host)는 원문 그대로(스킴만 붙임) 두어 guardUrl이 16진 · 정수 IP 같은 원래 표기를 보게 하고,
 * 같은 호스트 안의 상대 경로만 현재 출처와 합친다.
 */
export function redirectTarget(location, base) {
  const loc = String(location ?? '').trim().replace(/[\u0000-\u001f\u007f]/g, '');
  if (/^[a-z][a-z0-9+.-]*:/i.test(loc)) return loc;
  if (/^[\\/]{2}/.test(loc)) return `${base.protocol}//${loc.replace(/^[\\/]+/, '')}`;
  return new URL(loc, base.origin + base.pathname + base.search).toString();
}

/**
 * safeFetch(rawUrl, opts) → { finalUrl, verdict, contentType, headers, body, hops }
 * 실패는 code가 붙은 Error: URL_BLOCKED_*(reasonCode 포함), TIMEOUT, TOO_LARGE, FETCH_FAILED (beforeHop이 던진 오류는 그대로)
 * opts.trustedFirst: 우리가 만든 oEmbed 주소처럼 첫 홉 쿼리를 검사하지 않을 때(호스트 · 경로 검사만)
 * opts.deadline: 이 주소 전체 마감(기본 Date.now()+totalMs). DNS와 모든 홉이 나눠 쓴다.
 * opts.beforeHop({ host, hop, url, verdict }): 리다이렉트 홉(hop ≥ 1)마다 연결 전에 부른다(목적지 호스트 칸 잡기 · 유튜브 분기).
 */
export async function safeFetch(rawUrl, { resolver = defaultResolver, ipPolicy = isGlobalUnicastIp, transport = { request: https.request, port: 443, secure: true }, limits = META_LIMITS, trustedFirst = null, onLookup = null, deadline = Date.now() + limits.totalMs, beforeHop = null } = {}) {
  let current = rawUrl;
  const hops = [];
  let verdict = 'safe';
  for (let hop = 0; hop <= limits.maxRedirects + 1; hop += 1) {
    if (Date.now() >= deadline) throw fail('TIMEOUT');
    const g = hop === 0 && trustedFirst ? { ...guardUrl(trustedFirst, { upgradeHttp: false }), url: current } : guardUrl(current, { upgradeHttp: false });
    if (!g.ok) {
      const reasonCode = hop === 0 ? g.reasonCode : 'redirect_blocked';
      throw fail(REASON_TO_ERROR[reasonCode], { reasonCode, displayUrl: maskBlockedUrl(current) });
    }
    if (hop > limits.maxRedirects) throw fail('URL_BLOCKED_REDIRECT', { reasonCode: 'redirect_blocked', displayUrl: maskBlockedUrl(current) });
    verdict = mergeVerdict(verdict, g.verdict);
    const u = new URL(g.url);
    const host = u.hostname.replace(/^\[|\]$/g, '');
    const literal = /^[\d.]+$/.test(host) || host.includes(':');
    if (hop > 0 && beforeHop) await beforeHop({ host, hop, url: g.url, verdict });
    const ips = literal ? [host] : await withDeadline(Promise.resolve().then(() => resolver(host)), deadline);
    if (!ips || !ips.length) throw fail('FETCH_FAILED');
    if (ips.some((ip) => !ipPolicy(ip))) {
      const reasonCode = hop === 0 ? 'private_network' : 'redirect_blocked';
      throw fail(REASON_TO_ERROR[reasonCode], { reasonCode, displayUrl: maskBlockedUrl(current) });
    }
    hops.push({ host, ip: ips[0] });
    const left = deadline - Date.now();
    if (left <= 0) throw fail('TIMEOUT');
    const res = await requestOnce({ ip: ips[0], host, path: `${u.pathname}${u.search}`, transport, limits, onLookup, totalMs: left });
    if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
      try { current = redirectTarget(res.headers.location, u); } catch { throw fail('URL_BLOCKED_REDIRECT', { reasonCode: 'redirect_blocked', displayUrl: maskBlockedUrl(String(res.headers.location)) }); }
      continue;
    }
    if (res.statusCode !== 200) throw fail('FETCH_FAILED');
    return { finalUrl: u.toString(), verdict, contentType: String(res.headers['content-type'] || '').toLowerCase(), headers: res.headers, body: res.body, hops };
  }
  throw fail('URL_BLOCKED_REDIRECT', { reasonCode: 'redirect_blocked', displayUrl: maskBlockedUrl(current) });
}

// ── 카운터 ──
export class LimitWindow {
  constructor() { this.m = new Map(); }
  count(key, bucket) { const e = this.m.get(key); return e && e.b === bucket ? e.n : 0; }
  add(key, bucket, n = 1) { const e = this.m.get(key); if (e && e.b === bucket) e.n += n; else this.m.set(key, { b: bucket, n }); }
  keys() { return [...this.m.keys()]; }
  /** 지금 칸(bucket)이 아닌 항목을 지운다 */
  evict(current) { for (const [k, e] of this.m) if (e.b !== current) this.m.delete(k); }
  get size() { return this.m.size; }
}

/** LimitWindow와 같은 꼴의 SQLite 카운터(재시작 뒤에도 남는다). 열쇠는 HMAC만 넣는다. */
export function createSqliteWindow(sql, table) {
  sql.exec(`CREATE TABLE IF NOT EXISTS ${table} (k TEXT PRIMARY KEY, b TEXT NOT NULL, n INTEGER NOT NULL) WITHOUT ROWID`);
  const get = sql.prepare(`SELECT n FROM ${table} WHERE k = ? AND b = ?`), all = sql.prepare(`SELECT k FROM ${table}`), del = sql.prepare(`DELETE FROM ${table} WHERE b <> ?`);
  const put = sql.prepare(`INSERT INTO ${table} (k, b, n) VALUES (?, ?, ?) ON CONFLICT(k) DO UPDATE SET n = CASE WHEN b = excluded.b THEN n + excluded.n ELSE excluded.n END, b = excluded.b`);
  return {
    count: (k, b) => get.get(k, String(b))?.n ?? 0, add: (k, b, n = 1) => { put.run(k, String(b), n); },
    keys: () => all.all().map((r) => r.k), evict: (b) => { del.run(String(b)); }, get size() { return all.all().length; },
  };
}
export function openSqlite(filePath) {
  if (filePath !== ':memory:') mkdirSync(dirname(filePath), { recursive: true });
  const sql = new DatabaseSync(filePath);
  sql.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;');
  return sql;
}

/** 열쇠별 동시 칸. take(열쇠, 최대 대기 ms) → 놓기 함수, 시간 안에 못 잡으면 null(기다리던 자리도 비운다) */
function createSlots(max) {
  const active = new Map(), waiters = new Map();
  const free = (k) => {
    let done = false;
    return () => {
      if (done) return;
      done = true;
      const next = waiters.get(k)?.values().next().value;
      if (next) { next(); return; } // 칸을 그대로 넘긴다
      const n = active.get(k) - 1;
      if (n > 0) active.set(k, n); else active.delete(k);
    };
  };
  const count = (k) => active.get(k) || 0;
  function take(k, ms) {
    if (count(k) < max) { active.set(k, count(k) + 1); return Promise.resolve(free(k)); }
    if (ms <= 0) return Promise.resolve(null);
    return new Promise((resolve) => {
      const list = waiters.get(k) || new Set();
      waiters.set(k, list);
      const leave = (v) => { clearTimeout(timer); list.delete(wake); if (!list.size) waiters.delete(k); resolve(v); };
      const wake = () => leave(free(k));
      const timer = setTimeout(() => leave(null), ms);
      list.add(wake);
    });
  }
  return { take, count, active, waiters };
}

/** 신뢰하는 프록시 수(hops)만큼 X-Forwarded-For 오른쪽에서 고른 클라이언트 IP. hops 0이면 소켓 주소. */
export function trustedClientIp(req, hops = Number(process.env.TRUST_PROXY_HOPS ?? 0)) {
  const sock = req.socket?.remoteAddress || '0.0.0.0';
  const n = Number.isInteger(hops) && hops > 0 ? hops : 0;
  if (!n) return sock;
  const list = String(req.headers?.['x-forwarded-for'] || '').split(',').map((x) => x.trim()).filter(Boolean);
  if (!list.length) return sock;
  return list[Math.max(0, list.length - n)];
}

/** Content-Type 또는 <meta charset>이 한국어 완성형(euc-kr · cp949 · ks_c_5601)이면 euc-kr로, 아니면 utf-8로 푼다 */
export function decodeHtml(body, contentType = '') {
  let cs = /charset\s*=\s*["']?([\w.:-]+)/i.exec(String(contentType))?.[1] || '';
  if (!cs) {
    const head = Buffer.from(body).subarray(0, 4096).toString('latin1');
    cs = /<meta[^>]+charset\s*=\s*["']?\s*([\w.:-]+)/i.exec(head)?.[1] || '';
  }
  if (EUC_KR.test(cs)) { try { return new TextDecoder('euc-kr').decode(body); } catch { /* ICU 없음 */ } }
  return Buffer.from(body).toString('utf8');
}

/** 유튜브 도메인인가 */
const isYoutubeHost = (url) => { try { return YT_HOSTS.has(new URL(url).hostname.toLowerCase()); } catch { return false; } };

function youtubeVideo(url) {
  try {
    const u = new URL(url);
    if (!YT_HOSTS.has(u.hostname.toLowerCase())) return null;
    if (u.hostname === 'youtu.be') return u.pathname.split('/')[1] || null;
    if (u.pathname === '/watch') return u.searchParams.get('v');
    return /^\/(?:shorts|embed|live)\/([^/?#]+)/.exec(u.pathname)?.[1] || null;
  } catch { return null; }
}

/**
 * createMetaService(deps)
 * deps: secret(토큰 서명 키), resolver, ipPolicy, transport, now(), sleepUntil(ms 시각), log({ code, n, ms }), ipOf(req), hostKeySecret(시험용, 기본은 부팅 난수), dbPath(일일 한도 SQLite, 없으면 메모리)
 */
export function createMetaService({
  secret = randomBytes(32), resolver = defaultResolver, ipPolicy = isGlobalUnicastIp, transport = { request: https.request, port: 443, secure: true },
  now = () => Date.now(), sleepUntil = (t) => new Promise((r) => setTimeout(r, Math.max(0, t - Date.now()))), log = () => {},
  ipOf = (req) => trustedClientIp(req), hostKeySecret = randomBytes(32), limits = META_LIMITS, onLookup = null, allowedOrigins = ALLOWED_ORIGINS, dbPath = null,
} = {}) {
  const origins = new Set(allowedOrigins);
  const bootKey = Buffer.from(hostKeySecret);
  const hostKey = (host) => createHmac('sha256', bootKey).update(String(host).toLowerCase()).digest('hex');
  // 토큰 · IP 열쇠는 서명 키에서 만든다(재시작 뒤에도 일일 한도가 같은 열쇠로 이어진다)
  const limitKey = createHmac('sha256', secret).update('limit-key').digest();
  const ipKey = (ip) => createHmac('sha256', limitKey).update(`ip:${ip}`).digest('hex');
  const sql = dbPath ? openSqlite(dbPath) : null;
  const minute = new LimitWindow(), day = sql ? createSqliteWindow(sql, 'meta_day') : new LimitWindow(), issue = new LimitWindow();
  const buckets = new Map();
  const hostSlots = createSlots(limits.hostConcurrency);

  // ── 토큰 ──
  function sign(body) { return b64u(createHmac('sha256', secret).update(body).digest()); }
  function issueToken() {
    const t = now();
    const exp = Math.min(t + limits.tokenMaxMs, nextDayBoundary(t));
    const body = b64u(JSON.stringify({ d: dayKeyOf(t), e: exp, n: randomBytes(9).toString('hex') }));
    return { metaToken: `${body}.${sign(body)}`, expiresAt: new Date(exp).toISOString() };
  }
  function verifyToken(token) {
    const [body, sig] = String(token || '').split('.');
    if (!body || !sig) return null;
    const want = Buffer.from(sign(body)), got = Buffer.from(sig);
    if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
    let p;
    try { p = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')); } catch { return null; }
    const t = now();
    if (!p || typeof p.e !== 'number' || p.e <= t || p.d !== dayKeyOf(t)) return null;
    return { id: createHmac('sha256', limitKey).update(`tk:${body}`).digest('hex'), dayKey: p.d };
  }

  // ── 같은 호스트 토큰 버킷(최대 6초 대기) ──
  function reserveHost(hk, maxWait = limits.hostMaxWaitMs) {
    const t = now();
    let b = buckets.get(hk);
    if (!b) { b = { tokens: limits.hostBurst, last: t }; buckets.set(hk, b); }
    b.tokens = Math.min(limits.hostBurst, b.tokens + ((t - b.last) * limits.hostRatePerSec) / 1000);
    b.last = t;
    const wait = b.tokens >= 1 ? 0 : ((1 - b.tokens) * 1000) / limits.hostRatePerSec;
    if (wait > maxWait) return { ok: false, retryAfterSec: Math.ceil(wait / 1000) };
    b.tokens -= 1;
    return { ok: true, at: t + wait };
  }
  /** 예약했던 버킷 토큰을 돌려준다(차감 전 취소) */
  function returnHost(hk) { const b = buckets.get(hk); if (b) b.tokens = Math.min(limits.hostBurst, b.tokens + 1); }
  /**
   * 버킷을 예약한 호스트의 칸(요청별 · 서버 전체)을 잡아 h.release에 둔다. 대기는 여기서부터 재고,
   * hostMaxWaitMs나 주소 마감을 넘으면 칸과 버킷을 돌려주고 FETCH_RATE_LIMIT_MINUTE를 던진다.
   */
  async function occupy(h, hk, at, deadline) {
    const t0 = now();
    const left = () => Math.min(limits.hostMaxWaitMs - (now() - t0), deadline - Date.now());
    h.hk = hk; h.release = () => {};
    const mine = await h.slots.take(hk, left());
    if (mine && at > now()) await sleepUntil(at);
    const all = mine && await hostSlots.take(hk, left());
    if (all && left() >= 0) { h.release = () => { all(); mine(); }; return; }
    all?.(); mine?.(); returnHost(hk);
    throw fail('FETCH_RATE_LIMIT_MINUTE', { retryAfterSec: Math.max(1, Math.ceil((now() - t0 - limits.hostMaxWaitMs) / 1000)) });
  }

  // ── 게으른 청소(GB34): 지난 분 · 날 카운터, 가득 찬 채 쉬는 호스트 버킷 ──
  let lastSweep = -Infinity;
  function sweep(force = false) {
    const t = now();
    if (!force && t - lastSweep < 60000) return;
    lastSweep = t;
    const mi = minuteOf(t), d = dayKeyOf(t);
    minute.evict(mi); issue.evict(mi); day.evict(d);
    for (const [hk, b] of buckets) {
      const full = Math.min(limits.hostBurst, b.tokens + ((t - b.last) * limits.hostRatePerSec) / 1000) >= limits.hostBurst;
      if (full && !hostSlots.count(hk)) buckets.delete(hk);
    }
  }

  const minuteOf = (t) => Math.floor(t / 60000);
  /** 일 · 분 상한 검사. 통과하면 예약(차감은 실제 읽을 때). */
  function checkCaps(tokenId, ipk) {
    const t = now(), d = dayKeyOf(t), mi = minuteOf(t);
    if (day.count(`t:${tokenId}`, d) >= limits.tokenPerDay || day.count(`i:${ipk}`, d) >= limits.ipPerDay || day.count('g', d) >= limits.globalPerDay) return { code: 'FETCH_RATE_LIMIT_DAILY' };
    if (minute.count(`t:${tokenId}`, mi) >= limits.tokenPerMinute || minute.count(`i:${ipk}`, mi) >= limits.ipPerMinute) return { code: 'FETCH_RATE_LIMIT_MINUTE', retryAfterSec: 60 - Math.floor((t % 60000) / 1000) };
    return null;
  }
  function charge(tokenId, ipk) {
    const t = now(), d = dayKeyOf(t), mi = minuteOf(t);
    day.add(`t:${tokenId}`, d); day.add(`i:${ipk}`, d); day.add('g', d);
    minute.add(`t:${tokenId}`, mi); minute.add(`i:${ipk}`, mi);
    return { d, mi };
  }
  /** 차감 취소(호스트 한도로 읽지 못한 주소) */
  function uncharge(tokenId, ipk, { d, mi }) {
    for (const k of [`t:${tokenId}`, `i:${ipk}`, 'g']) if (day.count(k, d) > 0) day.add(k, d, -1);
    for (const k of [`t:${tokenId}`, `i:${ipk}`]) if (minute.count(k, mi) > 0) minute.add(k, mi, -1);
  }

  function blockedResult(url, reasonCode, displayUrl) {
    const shown = displayUrl || maskBlockedUrl(url);
    return { url: shown, displayUrl: shown, fetchState: 'blocked', urlVerdict: 'block', reasonCode, sensitivity: 'daily_taste', finalUrl: null, canonicalUrl: null, siteName: '', title: '', publishedAt: null, lede: '', features: null, errorCode: REASON_TO_ERROR[reasonCode] };
  }
  function unreadableResult(url, errorCode, urlVerdict, extra = {}) {
    const reasonCode = errorCode === 'FETCH_RATE_LIMIT_MINUTE' || errorCode === 'FETCH_RATE_LIMIT_DAILY' ? 'rate_limited' : { TIMEOUT: 'fetch_timeout', TOO_LARGE: 'too_large', EMPTY_TEXT: 'empty_text' }[errorCode] || 'fetch_failed';
    return { url, displayUrl: url, fetchState: 'unreadable', urlVerdict: urlVerdict || 'unknown', reasonCode, sensitivity: 'daily_taste', finalUrl: null, canonicalUrl: null, siteName: '', title: '', publishedAt: null, lede: '', features: null, errorCode, ...extra };
  }

  /** 한 주소 읽기(이미 예약된 상태). 리다이렉트의 실제 GET마다 목적지 호스트 버킷과 칸을 쓴다. */
  async function readOne(url, g, holder, deadline) {
    const t = now();
    const moveHost = async (host) => {
      const hk = hostKey(host);
      const rsv = reserveHost(hk, Math.min(limits.hostMaxWaitMs, deadline - Date.now()));
      if (!rsv.ok) throw fail('FETCH_RATE_LIMIT_MINUTE', { retryAfterSec: rsv.retryAfterSec });
      if (hk === holder.hk) { if (rsv.at > now()) await sleepUntil(rsv.at); return; }
      holder.release(); // 먼저 놓아 서로 기다림이 없게 한다
      await occupy(holder, hk, rsv.at, deadline);
    };
    const beforeHop = async (h) => {
      if (isYoutubeHost(h.url)) throw fail('YOUTUBE_REDIRECT', { ytUrl: h.url, verdict: h.verdict });
      await moveHost(h.host);
    };
    const fetchOpts = { resolver, ipPolicy, transport, limits, onLookup, beforeHop, deadline };
    const readYoutube = async (yt, finalUrl, verdict) => {
      const oembed = `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${yt}`)}&format=json`;
      const r = await safeFetch(oembed, { ...fetchOpts, trustedFirst: 'https://www.youtube.com/oembed' });
      if (!JSON_TYPE.test(r.contentType)) return unreadableResult(g.url, 'FETCH_FAILED', verdict);
      let j;
      try { j = JSON.parse(r.body.toString('utf8')); } catch { return unreadableResult(g.url, 'FETCH_FAILED', verdict); }
      const x = extractFeatures({ kind: 'youtube', meta: { title: String(j.title || ''), siteName: String(j.author_name || '') }, now: t });
      if (!x.title) return unreadableResult(g.url, 'EMPTY_TEXT', verdict);
      return { url: g.url, displayUrl: g.url, fetchState: 'ok', urlVerdict: mergeVerdict(verdict, r.verdict), reasonCode: null, sensitivity: x.sensitivity, finalUrl, canonicalUrl: null, siteName: x.siteName, title: x.title, publishedAt: null, lede: '', features: x.features, errorCode: null };
    };
    try {
      const yt = youtubeVideo(g.url);
      if (yt) return await readYoutube(yt, g.url, g.verdict);
      let r;
      try { r = await safeFetch(g.url, fetchOpts); } catch (e) {
        if (e.code !== 'YOUTUBE_REDIRECT') throw e;
        // 처음부터 유튜브였던 것과 같은 분기: 영상은 oEmbed만, 채널 · 재생목록은 읽지 않는다
        const id = youtubeVideo(e.ytUrl);
        if (!id) return unreadableResult(g.url, 'FETCH_FAILED', e.verdict);
        await moveHost('www.youtube.com');
        return await readYoutube(id, e.ytUrl, e.verdict);
      }
      if (!HTML_TYPES.test(r.contentType)) return unreadableResult(g.url, 'FETCH_FAILED', r.verdict);
      const nosnippet = /nosnippet|noindex.*nosnippet/i.test(String(r.headers['x-robots-tag'] || ''));
      const html = decodeHtml(r.body, r.contentType);
      const x = extractFeatures({ html, url: r.finalUrl, kind: 'url', thirdParty: false, fetchState: 'ok', nosnippet, now: t });
      if (!x.title && !x.bodyUsed) return unreadableResult(g.url, 'EMPTY_TEXT', r.verdict);
      let verdict = r.verdict, canonicalUrl = null;
      if (x.canonicalUrl) {
        try {
          const abs = new URL(x.canonicalUrl, r.finalUrl).toString();
          const cg = guardUrl(abs, { upgradeHttp: false });
          if (cg.ok && registrableDomain(new URL(cg.url).hostname) === registrableDomain(new URL(r.finalUrl).hostname)) { canonicalUrl = cg.url; verdict = mergeVerdict(verdict, cg.verdict); }
        } catch { /* 잘못된 canonical은 버린다 */ }
      }
      const metaOnly = x.features.stats.isAccessibleForFree === false;
      return {
        url: g.url, displayUrl: g.url, fetchState: metaOnly ? 'meta_only' : 'ok', urlVerdict: verdict, reasonCode: null, sensitivity: x.sensitivity,
        finalUrl: r.finalUrl, canonicalUrl, siteName: x.siteName, title: x.title, publishedAt: x.publishedAt, lede: x.lede, features: x.features, errorCode: null,
      };
    } catch (e) {
      if (e.reasonCode) return blockedResult(url, e.reasonCode, e.displayUrl);
      return unreadableResult(g.url, e.code && e.code !== 'YOUTUBE_REDIRECT' ? e.code : 'FETCH_FAILED', g.verdict, e.retryAfterSec ? { retryAfterSec: e.retryAfterSec } : {});
    }
  }

  /**
   * fetchBatch(urls, { tokenId, ip }) → results (입력 순서). 주소마다 예약을 먼저 동기적으로 잡고(대기열 순서 고정) 읽는다.
   */
  async function fetchBatch(urls, { tokenId, ip }) {
    sweep();
    const started = now();
    const ipk = ipKey(ip);
    const plan = urls.map((raw) => {
      const g = guardUrl(raw, { upgradeHttp: false });
      if (!g.ok) return { done: blockedResult(raw, g.reasonCode, g.displayUrl) };
      // 영상 번호 없는 유튜브(채널 · 재생목록 · 홈)는 HTML을 읽지 않는다(차감 없음)
      if (isYoutubeHost(g.url) && !youtubeVideo(g.url)) return { done: unreadableResult(g.url, 'FETCH_FAILED', g.verdict) };
      const cap = checkCaps(tokenId, ipk);
      if (cap) return { done: unreadableResult(g.url, cap.code, g.verdict, cap.retryAfterSec ? { retryAfterSec: cap.retryAfterSec } : {}) };
      const host = new URL(g.url).hostname;
      const hk = hostKey(youtubeVideo(g.url) ? 'www.youtube.com' : host);
      const rsv = reserveHost(hk);
      if (!rsv.ok) return { done: unreadableResult(g.url, 'FETCH_RATE_LIMIT_MINUTE', g.verdict, { retryAfterSec: rsv.retryAfterSec }) };
      const charged = charge(tokenId, ipk);
      return { g, hk, at: rsv.at, charged };
    });
    const results = new Array(urls.length);
    const queue = [];
    plan.forEach((p, i) => { if (p.done) results[i] = p.done; else queue.push({ ...p, i }); });
    queue.sort((a, b) => a.at - b.at || a.i - b.i);
    let active = 0;
    const slots = createSlots(limits.perRequestHostConcurrency);
    await new Promise((resolveAll) => {
      if (!queue.length) { resolveAll(); return; }
      const pump = () => {
        for (let k = 0; k < queue.length && active < limits.perRequestConcurrency; k += 1) {
          const job = queue[k];
          if (slots.count(job.hk) >= limits.perRequestHostConcurrency) continue;
          queue.splice(k, 1); k -= 1;
          active += 1;
          (async () => {
            const deadline = Date.now() + limits.totalMs;
            const holder = { slots, release: () => {} };
            try {
              await occupy(holder, job.hk, job.at, deadline);
              results[job.i] = await readOne(urls[job.i], job.g, holder, deadline);
            } catch (e) {
              results[job.i] = unreadableResult(job.g.url, e.code || 'FETCH_FAILED', job.g.verdict, e.retryAfterSec ? { retryAfterSec: e.retryAfterSec } : {});
            } finally { holder.release(); }
            if (results[job.i].errorCode === 'FETCH_RATE_LIMIT_MINUTE') uncharge(tokenId, ipk, job.charged);
          })().catch(() => { results[job.i] = unreadableResult(job.g.url, 'FETCH_FAILED', job.g.verdict); }).finally(() => {
            active -= 1;
            if (!queue.length && active === 0) resolveAll(); else pump();
          });
        }
      };
      pump();
    });
    log({ code: 'META_BATCH', n: urls.length, ms: now() - started, blocked: results.filter((r) => r.fetchState === 'blocked').length, unreadable: results.filter((r) => r.fetchState === 'unreadable').length });
    return results;
  }

  // ── HTTP ──
  function headers(req, extra = {}) {
    const h = { 'Cache-Control': 'no-store', 'Content-Type': 'application/json; charset=utf-8', 'X-Content-Type-Options': 'nosniff', Vary: 'Origin', ...extra };
    if (origins.has(req.headers.origin)) {
      h['Access-Control-Allow-Origin'] = req.headers.origin;
      h['Access-Control-Allow-Methods'] = 'POST';
      h['Access-Control-Allow-Headers'] = 'Authorization, Content-Type';
      h['Access-Control-Max-Age'] = '600';
    }
    return h;
  }
  const send = (req, res, status, body, extra) => { res.writeHead(status, headers(req, extra)); res.end(body == null ? '' : JSON.stringify(body)); };
  function readBody(req) {
    return new Promise((resolve, reject) => {
      const chunks = []; let n = 0;
      req.on('data', (d) => { n += d.length; if (n > limits.bodyBytes) { reject(fail('VALUE')); req.destroy(); } else chunks.push(d); });
      req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
      req.on('error', () => reject(fail('VALUE')));
    });
  }

  async function handle(req, res) {
    sweep();
    const path = (req.url || '').split('?')[0];
    if (req.headers.cookie != null) return send(req, res, 400, { errorCode: 'VALUE' });
    if (req.method === 'OPTIONS') return send(req, res, 204, null);
    if (req.method !== 'POST') return send(req, res, 405, { errorCode: 'VALUE' });
    if (path === '/filter/meta-token') {
      const t = now(), ipk = ipKey(ipOf(req)), mi = minuteOf(t);
      if (issue.count(ipk, mi) >= limits.tokenIssuePerMinute) return send(req, res, 429, { errorCode: 'FETCH_RATE_LIMIT_MINUTE', retryAfterSec: 60 - Math.floor((t % 60000) / 1000) }, { 'Retry-After': String(60 - Math.floor((t % 60000) / 1000)) });
      issue.add(ipk, mi);
      log({ code: 'META_TOKEN', n: 1, ms: 0 });
      return send(req, res, 200, issueToken());
    }
    if (path !== '/filter/meta') return send(req, res, 404, { errorCode: 'VALUE' });
    const auth = /^Bearer\s+(\S+)$/i.exec(String(req.headers.authorization || ''));
    const tok = auth ? verifyToken(auth[1]) : null;
    if (!tok) return send(req, res, 401, { errorCode: 'META_TOKEN' });
    let body;
    try { body = JSON.parse(await readBody(req)); } catch { return send(req, res, 400, { errorCode: 'VALUE' }); }
    const urls = body && Array.isArray(body.urls) ? body.urls : null;
    if (!urls || !urls.length || urls.length > limits.urlsPerRequest || urls.some((u) => typeof u !== 'string' || u.length > 2048)) return send(req, res, 400, { errorCode: 'VALUE' });
    const results = await fetchBatch(urls, { tokenId: tok.id, ip: ipOf(req) });
    const retry = results.map((r) => r.retryAfterSec).filter(Boolean);
    return send(req, res, 200, { results }, retry.length ? { 'Retry-After': String(Math.max(...retry)) } : {});
  }

  return {
    handle, fetchBatch, issueToken, verifyToken, hostKey,
    /** 시험용: 카운터 열쇠 목록(평문 호스트가 없어야 한다) */
    counterKeys: () => [...buckets.keys(), ...hostSlots.active.keys(), ...minute.keys(), ...day.keys(), ...issue.keys()],
    /** 시험용: 지금 바로 청소하고 남은 항목 수 */
    sweepNow: () => { sweep(true); return { buckets: buckets.size, hostActive: hostSlots.active.size, hostWaiters: hostSlots.waiters.size, minute: minute.size, day: day.size, issue: issue.size }; },
    usage: (tokenId) => ({ day: day.count(`t:${tokenId}`, dayKeyOf(now())), global: day.count('g', dayKeyOf(now())) }),
    close: () => sql?.close(),
  };
}

/** 단독 실행: node experiences/synk-filter/server/meta-fetcher.mjs [포트] (Cloud Run은 PORT) */
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const secret = Buffer.from(process.env.META_TOKEN_SECRET || '', 'base64');
  if (secret.length < 32) { console.error('META_TOKEN_SECRET: base64 32바이트 이상이 필요합니다'); process.exit(1); }
  const svc = createMetaService({ secret, dbPath: process.env.META_LIMIT_DB_PATH || null, log: (e) => console.log(JSON.stringify(e)) });
  const port = Number(process.env.PORT || process.argv[2] || 8080);
  http.createServer((req, res) => { svc.handle(req, res).catch(() => { if (!res.headersSent) res.writeHead(500, { 'Cache-Control': 'no-store' }); res.end(); }); }).listen(port);
}
