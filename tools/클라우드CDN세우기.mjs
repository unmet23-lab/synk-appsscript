#!/usr/bin/env node
/**
 * 클라우드 CDN 세우기 — cdn.synk.im 글로벌 Cloud CDN(Anycast IP + HTTPS 부하분산 + 서울 공개 미디어 버킷)을
 * unmet25 프로젝트에 멱등으로 세우고, 상태를 보고, 실제 응답(CDN 헤더)까지 확인한다.
 *
 * 사용법:
 *   node tools/클라우드CDN세우기.mjs --상태 [--json]
 *   node tools/클라우드CDN세우기.mjs --세우기 [--미리보기]
 *   node tools/클라우드CDN세우기.mjs --검증 [--객체 <경로>] [--json]
 *   공통: [--프로젝트 <id> --버킷 <이름>]  (기본 project-ca6bc991-c9d4-42ba-8b2 = unmet25, 버킷 synk-cdn-media-unmet25)
 *         다른 프로젝트를 줄 때는 --버킷도 꼭 준다 — 기본 버킷을 다른 프로젝트가 고치지 않게.
 *
 * 세우는 것(이미 있으면 건너뛰고 상태만 본다):
 *   0) compute API 켜기  1) 공개 미디어 버킷  2) 글로벌 고정 IPv4  3) Backend Bucket(CDN 켬)  4) URL Map
 *   5) Google 관리 SSL 인증서  6) HTTPS 프록시 + 443 전달 규칙  7) HTTP→HTTPS 돌려보내기 URL Map + HTTP 프록시 + 80 전달 규칙
 * 끝나면 Cloudflare DNS에 넣을 A 레코드 한 줄을 알려준다(인증서 발급을 위해 프록시는 끈 「DNS only」).
 *
 * OAuth는 ~/.clasprc.json(clasp 로그인)을 다시 쓰고, 모든 호출의 x-goog-user-project는 대상 프로젝트다.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import { pathToFileURL } from 'node:url';

export const DEFAULTS = Object.freeze({
  project: 'project-ca6bc991-c9d4-42ba-8b2', // unmet25 (결제 01EEE4-09F127-F69636)
  domain: 'cdn.synk.im',
  bucket: 'synk-cdn-media-unmet25',
  location: 'ASIA-NORTHEAST3',
  ip: 'synk-cdn-ip',
  backend: 'synk-cdn-backend',
  urlMap: 'synk-cdn-urlmap',
  cert: 'synk-cdn-cert',
  httpsProxy: 'synk-cdn-https-proxy',
  httpsRule: 'synk-cdn-https-fr',
  redirectUrlMap: 'synk-cdn-http-redirect-urlmap',
  httpProxy: 'synk-cdn-http-proxy',
  httpRule: 'synk-cdn-http-fr',
});
export const CORS_ORIGINS = Object.freeze(['https://synk.im', 'https://www.synk.im', 'https://workspace.synk.im', 'https://cdn.synk.im']);
export const LB_SCHEME = 'EXTERNAL_MANAGED';
const COMPUTE = 'https://compute.googleapis.com/compute/v1';
const SELF = 'https://www.googleapis.com/compute/v1';
const STORAGE = 'https://storage.googleapis.com/storage/v1';
const PROJECT_RE = /^[a-z][a-z0-9-]{4,28}[a-z0-9]$/;
const BUCKET_RE = /^[a-z0-9][a-z0-9_-]{1,61}[a-z0-9]$/;
const CRM = 'https://cloudresourcemanager.googleapis.com/v1';
export const CORS_METHODS = Object.freeze(['GET', 'HEAD', 'OPTIONS']);
export const CORS_REQUIRED_HEADERS = Object.freeze(['Content-Type', 'Content-Length', 'Content-Range', 'Accept-Ranges', 'ETag']);
const CORS_RESPONSE_HEADERS = Object.freeze([...CORS_REQUIRED_HEADERS, 'Range', 'Cache-Control']);

export const selfLink = (project, collection, name) => `${SELF}/projects/${project}/global/${collection}/${name}`;

// ── 인자 ────────────────────────────────────────────────────────────────

export function parseArgs(argv) {
  const opt = { mode: null, json: false, preview: false, object: null, project: DEFAULTS.project, bucket: null };
  const setMode = (m) => {
    if (opt.mode && opt.mode !== m) throw new Error('--상태, --세우기, --검증 중 하나만 쓴다');
    opt.mode = m;
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const val = () => {
      if (i + 1 >= argv.length || String(argv[i + 1]).startsWith('--')) throw new Error(`${a} 뒤에 값이 없다`);
      return argv[++i];
    };
    if (a === '--상태') setMode('status');
    else if (a === '--세우기') setMode('setup');
    else if (a === '--검증') setMode('verify');
    else if (a === '--json') opt.json = true;
    else if (a === '--미리보기') opt.preview = true;
    else if (a === '--객체') opt.object = normalizeObjectPath(val());
    else if (a === '--프로젝트') {
      const p = String(val()).trim();
      if (!PROJECT_RE.test(p)) throw new Error(`유효하지 않은 GCP 프로젝트 ID다: ${p}`);
      opt.project = p;
    } else if (a === '--버킷') {
      const b = String(val()).trim();
      if (!BUCKET_RE.test(b) || b.includes('..')) throw new Error(`유효하지 않은 버킷 이름이다: ${b}`);
      opt.bucket = b;
    } else throw new Error(`알 수 없는 인자: ${a}`);
  }
  if (!opt.mode) throw new Error('--상태, --세우기, --검증 중 하나를 지정해 주세요');
  if (opt.preview && opt.mode !== 'setup') throw new Error('--미리보기는 --세우기와 함께만 쓴다');
  if (opt.object && opt.mode !== 'verify') throw new Error('--객체는 --검증과 함께만 쓴다');
  if (!opt.bucket) {
    if (opt.project !== DEFAULTS.project) throw new Error(`--프로젝트를 ${opt.project}로 바꿀 때는 --버킷 <이름>도 주세요 — 기본 버킷 ${DEFAULTS.bucket}은 기본 프로젝트 전용이다`);
    opt.bucket = DEFAULTS.bucket;
  }
  return opt;
}

/** --객체 경로: 버킷 안 상대 경로만(앞 / 허용). 쿼리·프래그먼트·점 경로·역슬래시·공백 금지. 끝은 '/<인코딩된 경로>'. */
export function normalizeObjectPath(value) {
  const raw = String(value || '').trim().replace(/^\/+/, '');
  if (!raw || /[\u0000- \\?#%]/.test(raw) || raw.length > 512) throw new Error(`유효하지 않은 객체 경로다: ${value}`);
  const segs = raw.split('/');
  if (segs.some((s) => !s || s === '.' || s === '..')) throw new Error(`유효하지 않은 객체 경로다: ${value}`);
  return '/' + segs.map(encodeURIComponent).join('/');
}

// ── 순수 본문 만들기 ─────────────────────────────────────────────────────

export function buildBucketBody(cfg = DEFAULTS) {
  return {
    name: cfg.bucket,
    location: cfg.location,
    storageClass: 'STANDARD',
    iamConfiguration: { uniformBucketLevelAccess: { enabled: true }, publicAccessPrevention: 'inherited' },
    cors: [synkCorsRule()],
  };
}

const synkCorsRule = () => ({ origin: [...CORS_ORIGINS], method: [...CORS_METHODS], responseHeader: [...CORS_RESPONSE_HEADERS], maxAgeSeconds: 3600 });
const lowerSet = (xs) => new Set((xs || []).map((x) => String(x).toLowerCase()));

/** 한 규칙이 이 오리진에 GET · HEAD · OPTIONS와 필수 응답 머리를 모두 허용하는가. */
function corsRuleCovers(rule, origin) {
  if (!(rule?.origin || []).includes(origin)) return false;
  const m = new Set((rule.method || []).map((x) => String(x).toUpperCase()));
  const h = lowerSet(rule.responseHeader);
  return CORS_METHODS.every((x) => m.has(x)) && CORS_REQUIRED_HEADERS.every((x) => h.has(x.toLowerCase()));
}

/** 버킷 CORS가 SYNK 네 오리진 모두에 메서드 · 머리를 다 허용하는가 → { ok, missing: [{ origin, why }] }. GCS는 오리진이 맞는 첫 규칙을 쓰므로 첫 매칭 규칙으로 본다. */
export function corsCovers(cors = []) {
  const missing = [];
  for (const o of CORS_ORIGINS) {
    const first = (cors || []).find((r) => (r?.origin || []).includes(o));
    if (!first) missing.push({ origin: o, why: '규칙 없음' });
    else if (!corsRuleCovers(first, o)) missing.push({ origin: o, why: '메서드 또는 응답 머리 모자람' });
  }
  return { ok: missing.length === 0, missing };
}

/**
 * 기존 CORS에 SYNK 규칙만 병합한다(순수). 다른 서비스의 규칙은 그대로 두고, SYNK 규칙을 맨 앞에 둬 SYNK 오리진의 첫 매칭이 되게 한다.
 * SYNK 오리진만 담았던 옛 규칙은 새 규칙에 흡수되므로 빼고, 그 규칙의 추가 메서드 · 머리 · maxAge는 새 규칙에 합친다.
 */
export function mergeCors(existing = []) {
  const cur = Array.isArray(existing) ? existing : [];
  if (corsCovers(cur).ok) return cur;
  const want = synkCorsRule();
  const synk = new Set(CORS_ORIGINS);
  const keep = [];
  for (const r of cur) {
    const origins = r?.origin || [];
    if (origins.some((o) => synk.has(o))) {
      for (const m of r.method || []) if (!want.method.some((x) => x.toUpperCase() === String(m).toUpperCase())) want.method.push(String(m).toUpperCase());
      for (const h of r.responseHeader || []) if (!lowerSet(want.responseHeader).has(String(h).toLowerCase())) want.responseHeader.push(h);
      if (Number(r.maxAgeSeconds) > want.maxAgeSeconds) want.maxAgeSeconds = Number(r.maxAgeSeconds);
      if (origins.every((o) => synk.has(o))) continue;
    }
    keep.push(r);
  }
  return [want, ...keep];
}

export function buildAddressBody(cfg = DEFAULTS) {
  return { name: cfg.ip, ipVersion: 'IPV4', addressType: 'EXTERNAL', networkTier: 'PREMIUM', description: `${cfg.domain} 글로벌 Anycast IP` };
}

export function buildBackendBucketBody(cfg = DEFAULTS) {
  return {
    name: cfg.backend,
    bucketName: cfg.bucket,
    enableCdn: true,
    description: `${cfg.domain} 공개 미디어`,
    cdnPolicy: { cacheMode: 'CACHE_ALL_STATIC', defaultTtl: 86400, maxTtl: 31536000, clientTtl: 86400, negativeCaching: true },
  };
}

export function buildUrlMapBody(cfg = DEFAULTS) {
  return { name: cfg.urlMap, defaultService: selfLink(cfg.project, 'backendBuckets', cfg.backend) };
}

export function buildRedirectUrlMapBody(cfg = DEFAULTS) {
  return {
    name: cfg.redirectUrlMap,
    defaultUrlRedirect: { httpsRedirect: true, redirectResponseCode: 'MOVED_PERMANENTLY_DEFAULT', stripQuery: false },
  };
}

export function buildSslCertBody(cfg = DEFAULTS) {
  return { name: cfg.cert, type: 'MANAGED', managed: { domains: [cfg.domain] } };
}

export function buildHttpsProxyBody(cfg = DEFAULTS) {
  return {
    name: cfg.httpsProxy,
    urlMap: selfLink(cfg.project, 'urlMaps', cfg.urlMap),
    sslCertificates: [selfLink(cfg.project, 'sslCertificates', cfg.cert)],
  };
}

export function buildHttpProxyBody(cfg = DEFAULTS) {
  return { name: cfg.httpProxy, urlMap: selfLink(cfg.project, 'urlMaps', cfg.redirectUrlMap) };
}

export function buildForwardingRuleBody(cfg = DEFAULTS, { https: secure = true } = {}) {
  return {
    name: secure ? cfg.httpsRule : cfg.httpRule,
    IPAddress: selfLink(cfg.project, 'addresses', cfg.ip),
    IPProtocol: 'TCP',
    portRange: secure ? '443' : '80',
    loadBalancingScheme: LB_SCHEME,
    networkTier: 'PREMIUM',
    target: secure ? selfLink(cfg.project, 'targetHttpsProxies', cfg.httpsProxy) : selfLink(cfg.project, 'targetHttpProxies', cfg.httpProxy),
  };
}

/** 세울 compute 자원 순서(의존 순). 버킷과 API 켜기는 따로 다룬다. */
export function computePlan(cfg = DEFAULTS) {
  return [
    { key: 'ip', label: '글로벌 고정 IPv4', collection: 'addresses', name: cfg.ip, body: buildAddressBody(cfg) },
    { key: 'backend', label: 'Backend Bucket(CDN)', collection: 'backendBuckets', name: cfg.backend, body: buildBackendBucketBody(cfg) },
    { key: 'urlMap', label: 'URL Map', collection: 'urlMaps', name: cfg.urlMap, body: buildUrlMapBody(cfg) },
    { key: 'cert', label: 'Google 관리 SSL 인증서', collection: 'sslCertificates', name: cfg.cert, body: buildSslCertBody(cfg) },
    { key: 'httpsProxy', label: 'HTTPS 프록시', collection: 'targetHttpsProxies', name: cfg.httpsProxy, body: buildHttpsProxyBody(cfg) },
    { key: 'httpsRule', label: '443 전달 규칙', collection: 'forwardingRules', name: cfg.httpsRule, body: buildForwardingRuleBody(cfg, { https: true }) },
    { key: 'redirectUrlMap', label: 'HTTP→HTTPS URL Map', collection: 'urlMaps', name: cfg.redirectUrlMap, body: buildRedirectUrlMapBody(cfg) },
    { key: 'httpProxy', label: 'HTTP 프록시', collection: 'targetHttpProxies', name: cfg.httpProxy, body: buildHttpProxyBody(cfg) },
    { key: 'httpRule', label: '80 전달 규칙', collection: 'forwardingRules', name: cfg.httpRule, body: buildForwardingRuleBody(cfg, { https: false }) },
  ];
}

export const dnsRecordLine = (domain, ip) => `${domain}  A  ${ip || '<IP 미정>'}  (Cloudflare 프록시 끔 · DNS only, TTL 자동)`;

/**
 * 조회 결과 → 사람이 읽을 요약(순수).
 * state: { ip, bucket, backend, urlMap, cert, httpsProxy, httpsRule, redirectUrlMap, httpProxy, httpRule, dns }
 *   각 자원은 null(없음) 또는 API가 준 객체. bucket은 { exists, ubla, cors:[], public }. dns는 { a:[...] } 또는 { error }.
 */
export function summarizeCdnState(state = {}, cfg = DEFAULTS) {
  const ip = state.ip?.address || null;
  const steps = [];
  const add = (key, label, ok, detail) => steps.push({ key, label, ok: Boolean(ok), detail });

  const b = state.bucket || {};
  const corsOk = corsCovers(b.cors || []).ok;
  const papEnforced = b.publicAccessPrevention === 'enforced';
  add('bucket', '공개 미디어 버킷', b.exists && b.ubla && b.public && !papEnforced && corsOk,
    !b.exists ? '없음' : [b.ubla ? 'UBLA' : 'UBLA 꺼짐', b.public ? '공개 읽기' : '공개 읽기 없음', corsOk ? 'CORS 맞음' : 'CORS 모자람', ...(papEnforced ? ['공개 접근 차단 enforced'] : [])].join(', '));
  add('ip', '글로벌 고정 IPv4', Boolean(ip), ip || '없음');
  const be = state.backend;
  const cdnOn = Boolean(be?.enableCdn);
  add('backend', 'Backend Bucket(CDN)', be && cdnOn && be.bucketName === cfg.bucket,
    !be ? '없음' : `${cdnOn ? 'CDN 켬' : 'CDN 꺼짐'}${be.cdnPolicy?.cacheMode ? ` · ${be.cdnPolicy.cacheMode}` : ''}${be.bucketName !== cfg.bucket ? ` · 버킷 다름(${be.bucketName})` : ''}`);
  const ref = (r, collection, name) => refersTo(r, cfg.project, collection, name);
  const linked = (key, label, obj, checks) => {
    if (!obj) return add(key, label, false, '없음');
    const bad = checks.filter(([ok]) => !ok).map(([, why]) => why);
    add(key, label, bad.length === 0, bad.length ? `연결 어긋남: ${bad.join(', ')}` : '있음 · 연결 맞음');
  };
  linked('urlMap', 'URL Map', state.urlMap, [[ref(state.urlMap?.defaultService, 'backendBuckets', cfg.backend), `defaultService가 ${cfg.backend}이 아님(${tail(state.urlMap?.defaultService)})`]]);
  const certStatus = state.cert?.managed?.status || (state.cert ? 'UNKNOWN' : null);
  const domainStatus = state.cert?.managed?.domainStatus?.[cfg.domain] || null;
  add('cert', 'Google 관리 SSL 인증서', certStatus === 'ACTIVE',
    !state.cert ? '없음' : `${certStatus}${domainStatus ? ` (${cfg.domain}: ${domainStatus})` : ''}`);
  linked('httpsProxy', 'HTTPS 프록시', state.httpsProxy, [
    [ref(state.httpsProxy?.urlMap, 'urlMaps', cfg.urlMap), `urlMap이 ${cfg.urlMap}이 아님(${tail(state.httpsProxy?.urlMap)})`],
    [(state.httpsProxy?.sslCertificates || []).some((c) => ref(c, 'sslCertificates', cfg.cert)), `인증서에 ${cfg.cert} 없음`],
  ]);
  const ruleIp = (r) => r?.IPAddress || null;
  const ruleChecks = (r, collection, proxy) => [
    [ref(r?.target, collection, proxy), `target이 ${proxy}이 아님(${tail(r?.target)})`],
    [Boolean(ip) && ruleIp(r) === ip, `IP ${ruleIp(r) || '-'}가 고정 IP ${ip || '-'}와 다름`],
  ];
  linked('httpsRule', '443 전달 규칙', state.httpsRule, ruleChecks(state.httpsRule, 'targetHttpsProxies', cfg.httpsProxy));
  linked('redirectUrlMap', 'HTTP→HTTPS URL Map', state.redirectUrlMap, [[state.redirectUrlMap?.defaultUrlRedirect?.httpsRedirect === true, 'httpsRedirect 꺼짐']]);
  linked('httpProxy', 'HTTP 프록시', state.httpProxy, [[ref(state.httpProxy?.urlMap, 'urlMaps', cfg.redirectUrlMap), `urlMap이 ${cfg.redirectUrlMap}이 아님(${tail(state.httpProxy?.urlMap)})`]]);
  linked('httpRule', '80 전달 규칙', state.httpRule, ruleChecks(state.httpRule, 'targetHttpProxies', cfg.httpProxy));

  const aRecords = Array.isArray(state.dns?.a) ? state.dns.a : [];
  const dnsMatch = Boolean(ip) && aRecords.length > 0 && aRecords.every((x) => x === ip);
  add('dns', `DNS A 레코드(${cfg.domain})`, dnsMatch,
    state.dns?.error ? `조회 실패(${state.dns.error})` : aRecords.length ? `${aRecords.join(', ')}${dnsMatch ? ' — IP 일치' : ` — 기대 ${ip || '?'}`}` : '레코드 없음');

  const infraReady = steps.filter((s) => !['cert', 'dns'].includes(s.key)).every((s) => s.ok);
  let nextAction;
  const miswired = steps.filter((s) => /연결 어긋남/.test(s.detail || ''));
  if (miswired.length) nextAction = `이미 있는 자원의 연결이 어긋났어요(${miswired.map((s) => s.label).join(', ')}) — --세우기는 있는 자원을 고치지 않으니 콘솔에서 연결을 확인해 주세요`;
  else if (!infraReady) nextAction = 'node tools/클라우드CDN세우기.mjs --세우기 로 빠진 자원을 세워 주세요';
  else if (!dnsMatch) nextAction = `Cloudflare DNS에 다음 줄을 넣어 주세요: ${dnsRecordLine(cfg.domain, ip)}`;
  else if (certStatus !== 'ACTIVE') nextAction = '인증서 발급을 기다리는 중이에요(DNS가 맞으면 보통 15~60분). 잠시 뒤 --상태로 다시 보세요';
  else nextAction = 'node tools/클라우드CDN세우기.mjs --검증 으로 실제 응답과 CDN 헤더를 확인하세요';
  return {
    project: cfg.project,
    domain: cfg.domain,
    ip,
    bucket: cfg.bucket,
    cdnEnabled: cdnOn,
    certStatus,
    dnsMatch,
    ready: infraReady && dnsMatch && certStatus === 'ACTIVE',
    infraReady,
    steps,
    dnsRecord: dnsRecordLine(cfg.domain, ip),
    nextAction,
  };
}

const tail = (u) => (u ? String(u).split('/').pop() : '-');

/** compute 참조(전체 selfLink · compute.googleapis.com 주소 · 이름만)가 이 프로젝트의 그 자원을 가리키는가(순수). */
export function refersTo(refValue, project, collection, name) {
  if (!refValue) return false;
  const r = String(refValue);
  const i = r.indexOf('projects/');
  if (i < 0) return r === name;
  return r.slice(i) === `projects/${project}/global/${collection}/${name}`;
}

/** HTTP/HTTPS 응답 머리 → CDN 판정(순수). */
export function judgeCdnResponse({ status, headers = {} } = {}) {
  const h = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), Array.isArray(v) ? v.join(', ') : String(v)]));
  const via = h.via || null;
  const age = h.age !== undefined ? Number(h.age) : null;
  const viaGoogle = Boolean(via && /\bgoogle\b/i.test(via));
  const cacheHeader = ['x-cache', 'cdn-cache-status', 'cache-status'].map((k) => h[k]).filter(Boolean).join(', ') || null;
  const cacheControl = h['cache-control'] || null;
  return {
    status: status || 0,
    via,
    age: Number.isFinite(age) ? age : null,
    cacheControl,
    viaGoogle,
    cacheStatus: cacheHeader,
    // Via: 1.1 google은 CDN이 꺼진 부하분산기도 붙인다 — 실제 캐시 적중은 Age > 0이나 캐시 상태 머리의 HIT로만 본다.
    cacheHit: (Number.isFinite(age) && age > 0) || Boolean(cacheHeader && /\bhit\b/i.test(cacheHeader)),
    cacheable: !(cacheControl && /\b(no-store|private|no-cache)\b/i.test(cacheControl)),
    location: h.location || null,
  };
}

// ── 바깥 호출 ───────────────────────────────────────────────────────────

async function getAccessToken() {
  const credPath = path.join(os.homedir(), '.clasprc.json');
  const j = JSON.parse(fs.readFileSync(credPath, 'utf8'));
  const t = (j.tokens && j.tokens.default) || j;
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: t.client_id, client_secret: t.client_secret, refresh_token: t.refresh_token, grant_type: 'refresh_token' }),
  });
  const d = await r.json().catch(() => ({}));
  if (!d.access_token) throw new Error(`OAuth 토큰 갱신 실패(${r.status}) — ~/.clasprc.json을 확인해 주세요`);
  return d.access_token;
}

export function makeApi(token, project, fetchImpl = fetch) {
  const headers = { Authorization: `Bearer ${token}`, 'x-goog-user-project': project };
  const call = async (method, url, body) => {
    const r = await fetchImpl(url, {
      method,
      headers: body !== undefined ? { ...headers, 'Content-Type': 'application/json; charset=UTF-8' } : headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(130000),
    });
    const d = await r.json().catch(() => ({}));
    return { status: r.status, ok: r.ok, data: d };
  };
  const errText = (res) => res.data?.error?.message || JSON.stringify(res.data).slice(0, 300);
  const getOrNull = async (url) => {
    const res = await call('GET', url);
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`조회 실패 ${url} (${res.status}): ${errText(res)}`);
    return res.data;
  };
  const waitOp = async (op) => {
    let cur = op;
    const deadline = Date.now() + 10 * 60 * 1000;
    while (cur && cur.status !== 'DONE') {
      if (Date.now() > deadline) throw new Error(`작업이 10분 안에 끝나지 않았다: ${cur.name}`);
      const res = await call('POST', `${COMPUTE}/projects/${project}/global/operations/${encodeURIComponent(cur.name)}/wait`);
      if (!res.ok) throw new Error(`작업 대기 실패 ${cur.name} (${res.status}): ${errText(res)}`);
      cur = res.data;
    }
    if (cur?.error?.errors?.length) throw new Error(`작업 실패 ${cur.name}: ${cur.error.errors.map((e) => e.message).join('; ')}`);
    return cur;
  };
  return { call, getOrNull, waitOp, errText };
}

const iamUrl = (cfg) => `${STORAGE}/b/${cfg.bucket}/iam?optionsRequestedPolicyVersion=3`;
const isPublicViewer = (x) => x.role === 'roles/storage.objectViewer' && !x.condition && (x.members || []).includes('allUsers');

export async function readBucket(api, cfg) {
  const meta = await api.getOrNull(`${STORAGE}/b/${cfg.bucket}`);
  if (!meta) return { exists: false };
  const iam = await api.call('GET', iamUrl(cfg));
  const bindings = iam.ok ? iam.data.bindings || [] : [];
  const isPublic = bindings.some(isPublicViewer);
  return {
    exists: true,
    location: meta.location,
    projectNumber: meta.projectNumber != null ? String(meta.projectNumber) : null,
    publicAccessPrevention: meta.iamConfiguration?.publicAccessPrevention || null,
    ubla: Boolean(meta.iamConfiguration?.uniformBucketLevelAccess?.enabled),
    cors: meta.cors || [],
    public: isPublic,
    iam: iam.ok ? iam.data : null,
  };
}

export async function resolveA(domain) {
  const r = new dns.promises.Resolver({ timeout: 4000, tries: 2 });
  r.setServers(['1.1.1.1', '8.8.8.8']);
  try { return { a: await r.resolve4(domain) }; } catch (e) { return e.code === 'ENOTFOUND' || e.code === 'ENODATA' ? { a: [] } : { a: [], error: e.code || e.message }; }
}

async function readState(api, cfg, { withDns = true } = {}) {
  const state = { bucket: await readBucket(api, cfg) };
  for (const step of computePlan(cfg)) {
    state[step.key] = await api.getOrNull(`${COMPUTE}/projects/${cfg.project}/global/${step.collection}/${step.name}`);
  }
  state.dns = withDns ? await resolveA(cfg.domain) : { a: [] };
  return state;
}

async function ensureComputeApi(api, cfg, log) {
  const svc = await api.call('GET', `https://serviceusage.googleapis.com/v1/projects/${cfg.project}/services/compute.googleapis.com`);
  if (svc.ok && svc.data.state === 'ENABLED') return 'kept';
  log('compute API 켜는 중…');
  const res = await api.call('POST', `https://serviceusage.googleapis.com/v1/projects/${cfg.project}/services/compute.googleapis.com:enable`, {});
  if (!res.ok) throw new Error(`compute API 켜기 실패(${res.status}): ${api.errText(res)}`);
  let op = res.data;
  const deadline = Date.now() + 5 * 60 * 1000;
  while (op && op.name && !op.done) {
    if (Date.now() > deadline) throw new Error('compute API 켜기가 5분 안에 끝나지 않았다');
    await new Promise((r) => setTimeout(r, 3000));
    const p = await api.call('GET', `https://serviceusage.googleapis.com/v1/${op.name}`);
    if (!p.ok) break;
    op = p.data;
  }
  if (op?.error) throw new Error(`compute API 켜기 실패: ${op.error.message}`);
  return 'created';
}

/**
 * 기존 버킷을 고치기 전에 대상 프로젝트 소유인지 본다. 버킷 메타에 projectNumber가 없으면(옛 응답 · 모의) 대조할 근거가 없어 넘어가고,
 * 있으면 대상 프로젝트 번호를 조회해 다르거나 조회가 안 되면 고치지 않고 멈춘다.
 */
export async function assertBucketOwned(api, cfg, cur) {
  if (!cur?.projectNumber) return 'unchecked';
  const res = await api.call('GET', `${CRM}/projects/${encodeURIComponent(cfg.project)}`);
  const want = res.ok && res.data?.projectNumber != null ? String(res.data.projectNumber) : null;
  if (!want) throw new Error(`대상 프로젝트 ${cfg.project}의 번호를 확인하지 못해 버킷 ${cfg.bucket}을 고치지 않는다(${res.status})`);
  if (want !== cur.projectNumber) throw new Error(`다른 프로젝트 소유의 버킷이다: ${cfg.bucket}(버킷 프로젝트 번호 ${cur.projectNumber}, 대상 ${cfg.project} = ${want}) — 고치지 않는다`);
  return 'ok';
}

export async function ensureBucket(api, cfg, log = () => {}) {
  const cur = await readBucket(api, cfg);
  let result = 'kept';
  let enforced = false;
  if (!cur.exists) {
    log(`버킷 ${cfg.bucket} 만드는 중(${cfg.location})…`);
    const res = await api.call('POST', `${STORAGE}/b?project=${encodeURIComponent(cfg.project)}`, buildBucketBody(cfg));
    if (!res.ok) throw new Error(`버킷 만들기 실패(${res.status}): ${api.errText(res)}`);
    result = 'created';
  } else {
    enforced = cur.publicAccessPrevention === 'enforced';
    const corsOk = corsCovers(cur.cors).ok;
    const needPatch = !cur.ubla || !corsOk;
    if (needPatch || !cur.public || enforced) await assertBucketOwned(api, cfg, cur);
    if (needPatch) {
      log(`버킷 ${cfg.bucket} UBLA·CORS 맞추는 중…`);
      // 공개 접근 차단 값은 건드리지 않는다 — 있던 값(enforced 포함)을 그대로 실어 보내 하향되지 않게 한다.
      const iamConfiguration = { uniformBucketLevelAccess: { enabled: true }, ...(cur.publicAccessPrevention ? { publicAccessPrevention: cur.publicAccessPrevention } : {}) };
      const res = await api.call('PATCH', `${STORAGE}/b/${cfg.bucket}`, { iamConfiguration, cors: mergeCors(cur.cors) });
      if (!res.ok) throw new Error(`버킷 설정 맞추기 실패(${res.status}): ${api.errText(res)}`);
      result = 'updated';
    }
  }
  if (enforced) throw new Error(`기존 버킷의 공개 접근 차단이 enforced 상태여서 공개 CDN 버킷으로 열 수 없다: ${cfg.bucket} — 손으로 확인해 주세요`);
  const after = await readBucket(api, cfg);
  if (!after.public) {
    log('버킷 공개 읽기(allUsers: objectViewer) 붙이는 중…');
    const iam = await api.call('GET', iamUrl(cfg));
    if (!iam.ok) throw new Error(`버킷 IAM 조회 실패(${iam.status}): ${api.errText(iam)}`);
    // 정책 버전(최소 3) · etag · 조건 달린 바인딩을 그대로 두고, 조건 없는 objectViewer 바인딩에만 allUsers를 더한다.
    const policy = { ...iam.data, version: Math.max(3, Number(iam.data?.version) || 1) };
    policy.bindings = (iam.data?.bindings || []).map((x) => ({ ...x }));
    const viewer = policy.bindings.find((x) => x.role === 'roles/storage.objectViewer' && !x.condition);
    if (viewer) viewer.members = [...new Set([...(viewer.members || []), 'allUsers'])];
    else policy.bindings.push({ role: 'roles/storage.objectViewer', members: ['allUsers'] });
    const put = await api.call('PUT', `${STORAGE}/b/${cfg.bucket}/iam`, policy);
    if (!put.ok) throw new Error(`버킷 공개 읽기 붙이기 실패(${put.status}): ${api.errText(put)} — 조직 정책(공개 액세스 방지)을 확인해 주세요`);
    if (result === 'kept') result = 'updated';
  }
  return result;
}

async function ensureComputeResource(api, cfg, step, log) {
  const base = `${COMPUTE}/projects/${cfg.project}/global/${step.collection}`;
  const cur = await api.getOrNull(`${base}/${step.name}`);
  if (cur) {
    if (step.key === 'backend' && (!cur.enableCdn || cur.bucketName !== cfg.bucket)) {
      if (cur.bucketName !== cfg.bucket) throw new Error(`Backend Bucket ${step.name}이 다른 버킷(${cur.bucketName})을 가리킨다 — 손으로 확인해 주세요`);
      log(`${step.label}: CDN 켜는 중…`);
      const res = await api.call('PATCH', `${base}/${step.name}`, { enableCdn: true, cdnPolicy: step.body.cdnPolicy, fingerprint: cur.fingerprint });
      if (!res.ok) throw new Error(`${step.label} CDN 켜기 실패(${res.status}): ${api.errText(res)}`);
      await api.waitOp(res.data);
      return 'updated';
    }
    return 'kept';
  }
  log(`${step.label} ${step.name} 만드는 중…`);
  const res = await api.call('POST', base, step.body);
  if (res.status === 409) return 'kept';
  if (!res.ok) throw new Error(`${step.label} 만들기 실패(${res.status}): ${api.errText(res)}`);
  await api.waitOp(res.data);
  return 'created';
}

function rawRequest(mod, { ip, port, domain, reqPath, method = 'GET' }) {
  return new Promise((resolve) => {
    const req = mod.request({
      host: ip,
      port,
      path: reqPath,
      method,
      servername: mod === https ? domain : undefined,
      headers: { Host: domain, 'User-Agent': 'synk-cdn-check/1', Range: 'bytes=0-1023' },
      timeout: 15000,
    }, (res) => {
      res.resume();
      resolve({ status: res.statusCode, headers: res.headers });
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', (e) => resolve({ status: 0, headers: {}, error: e.code || e.message }));
    req.end();
  });
}

export function sameHttpsRedirect(location, expected) {
  if (!location || !expected) return false;
  try {
    const a = new URL(location);
    const b = new URL(expected);
    return a.protocol === 'https:' && b.protocol === 'https:' && a.href === b.href;
  } catch {
    return false;
  }
}

export async function verifyLive(cfg, ip, objectPath, dnsMatch, { request = rawRequest, fetchImpl = fetch, delayMs = request === rawRequest ? 1100 : 0 } = {}) {
  const reqPath = objectPath || '/';
  const out = { ip, path: reqPath };
  const httpRes = await request(http, { ip, port: 80, domain: cfg.domain, reqPath });
  out.http = { ...judgeCdnResponse(httpRes), error: httpRes.error || null };
  out.http.redirectsToHttps = [301, 308].includes(httpRes.status) && sameHttpsRedirect(out.http.location, `https://${cfg.domain}${reqPath}`);
  const first = await request(https, { ip, port: 443, domain: cfg.domain, reqPath });
  if (delayMs > 0) await new Promise((r) => setTimeout(r, delayMs));
  const second = await request(https, { ip, port: 443, domain: cfg.domain, reqPath });
  out.httpsFirst = { ...judgeCdnResponse(first), error: first.error || null };
  out.httpsSecond = { ...judgeCdnResponse(second), error: second.error || null };
  if (dnsMatch) {
    const checkOrigins = CORS_ORIGINS.filter((o) => o !== `https://${cfg.domain}`);
    const corsByOrigin = {};
    let firstDirect = null;
    for (const origin of checkOrigins) {
      try {
        const r = await fetchImpl(`https://${cfg.domain}${reqPath}`, { headers: { Range: 'bytes=0-1023', Origin: origin }, signal: AbortSignal.timeout(15000) });
        if (r.body) await r.arrayBuffer();
        const acao = r.headers.get('access-control-allow-origin');
        const judged = { ...judgeCdnResponse({ status: r.status, headers: Object.fromEntries(r.headers) }), cors: acao };
        if (!firstDirect) firstDirect = judged;
        corsByOrigin[origin] = { status: r.status, acao, ok: (r.status === 200 || r.status === 206) && (acao === origin || acao === '*') };
      } catch (e) {
        const err = e.cause?.code || e.message;
        if (!firstDirect) firstDirect = { status: 0, error: err, cors: null };
        corsByOrigin[origin] = { status: 0, acao: null, ok: false, error: err };
      }
    }
    const missingCors = checkOrigins.filter((o) => !corsByOrigin[o]?.ok);
    out.direct = { ...(firstDirect || { status: 0, cors: null }), corsByOrigin, corsOk: missingCors.length === 0, missingCors };
  }
  const okStatus = (s) => s === 200 || s === 206;
  const reasons = [];
  if (!out.http.redirectsToHttps) reasons.push('HTTP가 https로 돌려보내지 않음');
  if (!okStatus(out.httpsSecond.status)) reasons.push(`HTTPS 2차 응답 ${out.httpsSecond.status}(200/206 아님${objectPath ? '' : ' — --객체로 실제 파일을 주세요'})`);
  if (!out.httpsSecond.viaGoogle) reasons.push('Via: google 없음');
  if (!out.httpsFirst.cacheable) reasons.push(`첫 응답이 캐시 불가(Cache-Control: ${out.httpsFirst.cacheControl}) — 객체 메타의 Cache-Control을 public으로 고쳐 주세요`);
  if (!out.httpsSecond.cacheHit) reasons.push('2차 응답이 CDN 캐시 적중 아님(Age 0 또는 없음, 캐시 상태 HIT 없음) — Backend Bucket의 CDN 켜짐을 확인해 주세요');
  if (!dnsMatch) reasons.push(`DNS가 아직 ${ip}을 가리키지 않음`);
  else if (!okStatus(out.direct?.status)) reasons.push(`도메인 직접 응답 ${out.direct?.status ?? 0}${out.direct?.error ? ` (${out.direct.error})` : ''}`);
  else if (!out.direct?.corsOk) reasons.push(`도메인 직접 응답 CORS 누락(${(out.direct?.missingCors || []).join(', ')}) — 버킷 CORS와 Vary: Origin을 확인해 주세요`);
  out.reasons = reasons;
  out.ok = reasons.length === 0;
  return out;
}

function printSummary(sum) {
  console.log(`\n[클라우드CDN] ${sum.domain} · 프로젝트 ${sum.project}`);
  for (const s of sum.steps) console.log(`  ${s.ok ? '✅' : '⬜'} ${s.label}: ${s.detail}`);
  console.log(`\n  DNS 줄: ${sum.dnsRecord}`);
  console.log(`  다음: ${sum.nextAction}\n`);
}

async function main(argv) {
  const opt = parseArgs(argv);
  const cfg = { ...DEFAULTS, project: opt.project, bucket: opt.bucket };
  const log = (m) => console.error(`[클라우드CDN] ${m}`);

  if (opt.mode === 'setup' && opt.preview) {
    let sum = null;
    try {
      const api = makeApi(await getAccessToken(), cfg.project);
      sum = summarizeCdnState(await readState(api, cfg), cfg);
    } catch (e) {
      log(`현재 상태를 읽지 못해 계획만 보여준다: ${e.message}`);
    }
    console.log(JSON.stringify({
      mode: 'preview',
      project: cfg.project,
      bucket: buildBucketBody(cfg),
      plan: computePlan(cfg).map((s) => ({ step: s.label, collection: s.collection, name: s.name, exists: sum ? sum.steps.find((x) => x.key === s.key)?.detail !== '없음' : null, body: s.body })),
      dnsRecord: dnsRecordLine(cfg.domain, sum?.ip),
    }, null, 2));
    return 0;
  }

  const api = makeApi(await getAccessToken(), cfg.project);

  if (opt.mode === 'setup') {
    const results = {};
    results.computeApi = await ensureComputeApi(api, cfg, log);
    results.bucket = await ensureBucket(api, cfg, log);
    for (const step of computePlan(cfg)) results[step.key] = await ensureComputeResource(api, cfg, step, log);
    const sum = summarizeCdnState(await readState(api, cfg), cfg);
    console.log(JSON.stringify({ ok: sum.infraReady, results }, null, 2));
    printSummary(sum);
    console.log(`👉 Cloudflare DNS에 넣을 한 줄: ${sum.dnsRecord}`);
    return sum.infraReady ? 0 : 1;
  }

  const state = await readState(api, cfg);
  const sum = summarizeCdnState(state, cfg);
  if (opt.mode === 'status') {
    if (opt.json) console.log(JSON.stringify(sum, null, 2));
    else printSummary(sum);
    return 0;
  }

  // verify
  if (!sum.ip) throw new Error('글로벌 IP가 아직 없다 — 먼저 --세우기를 실행해 주세요');
  const v = await verifyLive(cfg, sum.ip, opt.object, sum.dnsMatch);
  if (opt.json) console.log(JSON.stringify({ summary: sum, verify: v }, null, 2));
  else {
    printSummary(sum);
    console.log(`  HTTP  ${v.http.status}${v.http.redirectsToHttps ? ' → https 돌려보냄 ✅' : ` ⚠ (${v.http.error || v.http.location || '돌려보내기 없음'})`}`);
    for (const [k, r] of [['HTTPS 1차', v.httpsFirst], ['HTTPS 2차', v.httpsSecond]]) {
      console.log(`  ${k} ${r.status}${r.error ? ` ⚠ ${r.error}` : ''} · Via ${r.via || '-'} · Age ${r.age ?? '-'} · 캐시 ${r.cacheHit ? 'HIT' : '아님'} · Cache-Control ${r.cacheControl || '-'}`);
    }
    if (v.direct) console.log(`  https://${cfg.domain}${v.path} 직접: ${v.direct.status}${v.direct.error ? ` ⚠ ${v.direct.error}` : ''} · Via ${v.direct.via || '-'} · Age ${v.direct.age ?? '-'} · CORS ${v.direct.cors || '-'}`);
    else console.log(`  (DNS가 아직 ${sum.ip}을 가리키지 않아 도메인 직접 확인은 건너뜀)`);
    for (const why of v.reasons) console.log(`  ⚠ ${why}`);
    console.log(`\n  판정: ${v.ok ? '✅ CDN 캐시 적중까지 확인' : '⬜ 아직 — 위 ⚠ 줄과 인증서 상태를 확인해 주세요'}\n`);
  }
  return v.ok ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main(process.argv.slice(2)).then((c) => { process.exitCode = c; }).catch((e) => {
    console.error(`\n🔴 [클라우드CDN] ${e.message}\n`);
    process.exitCode = 1;
  });
}
