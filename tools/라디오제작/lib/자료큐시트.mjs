// B-roll 자료: assets_manifest.json 보수적 기본값 · SSRF 방어 받기 · 매직바이트/HTML 2단계 해석 · FFmpeg 입력 격리 · cue_sheet.json(설계 v4 §5-3).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import dns from 'node:dns/promises';
import https from 'node:https';
import { sha256, writeJsonAtomic, inputArgs, runFfmpeg, runFfprobe, renameWithRetry } from './공용.mjs';
import { SURNAME, GIVEN, isNamedComment, isPersonLabel } from './브리프.mjs';

export const MAX_BYTES = 50 * 1024 * 1024;
export const MAX_HTML_BYTES = 2 * 1024 * 1024;
export const MAX_HTML_CANDIDATES = 12;
export const TIMEOUT_MS = 30000;
export const MAX_REDIRECTS = 5;
export const TIER1_MAX_SEC = 15;
export const TIER2_MAX_SEC = 10;
export const TIER2_CUMULATIVE_SEC = 10;
export const VS_CONTEXT_SEC = 12;
export const COMMENTARY_GAP_MS = 10000;
export const TIER1_LICENSES = ['kogl_1', 'open_license'];
export const BLOCKED_DOMAINS = ['youtube.com', 'youtu.be', 'youtube-nocookie.com', 'tiktok.com', 'tiktokcdn.com', 'instagram.com', 'cdninstagram.com'];
const SKIP = 'skipped_type_mismatch_or_no_media';

// ── assets_manifest.json ─────────────────────────────────────────────
/** #t=10 같은 조각은 서버에 가지 않는다. 조각만 다른 주소는 같은 자료다. */
export function canonicalUrl(url) {
  try { const u = new URL(url); u.hash = ''; return u.toString(); } catch { return String(url).split('#')[0]; }
}
export const assetIdFor = (url) => `a_${sha256(canonicalUrl(url)).slice(0, 12)}`;
/**
 * 수집 서버 mediaRefs는 도메인 · sourceName으로 1순위를 추정하지 않고 언제나 unknown · tier 2 · rightsVerified false로 시작한다.
 * 1순위는 own_recording이거나 사람 승인(licenseEvidenceUrl + kogl_1/open_license) 기록이 있을 때만.
 */
export function initAssetsManifest(cards, { approvals = {}, ownRecordings = [] } = {}) {
  const assets = [];
  const seen = new Set();
  for (const card of cards) {
    for (const ref of Array.isArray(card.mediaRefs) ? card.mediaRefs : []) {
      if (!ref?.url || seen.has(canonicalUrl(ref.url))) continue;
      seen.add(canonicalUrl(ref.url));
      const asset = { assetId: assetIdFor(ref.url), url: ref.url, type: ref.type, label: ref.label, sourceName: ref.sourceName, cardTitle: card.title,
        licenseType: 'unknown', licenseEvidenceUrl: null, tier: 2, rightsVerified: false, resolvedMediaUrl: null, verifiedDate: null, factIndex: null, status: 'pending', ...(ref.originAssetId ? { originAssetId: String(ref.originAssetId) } : {}) };
      assets.push(applyApproval(asset, approvals[ref.url] || approvals[canonicalUrl(ref.url)] || approvals[asset.assetId]));
    }
  }
  for (const r of ownRecordings) {
    assets.push({ assetId: r.assetId || `own_${sha256(r.path).slice(0, 12)}`, url: null, type: r.type || 'video', label: r.label, sourceName: 'SYNK', cardTitle: r.cardTitle || null,
      licenseType: 'own_recording', licenseEvidenceUrl: null, tier: 1, rightsVerified: true, resolvedMediaUrl: null, verifiedDate: r.verifiedDate || null, factIndex: null,
      status: 'ok', localPath: r.path, kind: r.kind || (r.type === 'image' ? 'png' : 'mp4'), keywords: r.keywords, ...(r.originAssetId ? { originAssetId: String(r.originAssetId) } : {}) });
  }
  return { schema: 'synkbrief-radio-assets/v1', assets };
}
/** 사람 승인 기록 반영: 근거 URL + kogl_1/open_license면 1순위, 그 밖의 승인은 2순위 그대로 rightsVerified만 켠다. */
export function applyApproval(asset, approval) {
  if (!approval) return asset;
  // originAssetId는 같은 원본끼리 묶는 이름표일 뿐이라, 승인이 새로 고쳐졌는지 가리는 열쇠에는 넣지 않는다.
  const { originAssetId, ...rights } = approval;
  const next = { ...asset, ...(originAssetId ? { originAssetId: String(originAssetId) } : {}), approvalKey: sha256(JSON.stringify(Object.entries(rights).sort(([a], [b]) => (a < b ? -1 : 1)))), rightsVerified: approval.rightsVerified === true, verifiedDate: approval.verifiedDate || null, approvedBy: approval.approvedBy || null, approvalSha256: approval.sha256 || null };
  if (TIER1_LICENSES.includes(approval.licenseType) && /^https:\/\/\S+$/.test(approval.licenseEvidenceUrl || '') && approval.rightsVerified === true && !asset.fromHtml) {
    Object.assign(next, { tier: 1, licenseType: approval.licenseType, licenseEvidenceUrl: approval.licenseEvidenceUrl });
  }
  return next;
}

// ── IP · 호스트 검사 ─────────────────────────────────────────────────
const V4_BLOCK = [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24],
  ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4], ['255.255.255.255', 32]];
const V4_STRICT = /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;
const v4int = (ip) => ip.split('.').reduce((n, o) => n * 256 + Number(o), 0);
const inV4 = (ip, [base, bits]) => bits === 0 || (v4int(ip) >>> (32 - bits)) === (v4int(base) >>> (32 - bits));

export function parseIPv6(ip) {
  let s = String(ip).replace(/^\[|\]$/g, '').split('%')[0].toLowerCase();
  let tail = [];
  const v4 = /^(.*:)(\d+\.\d+\.\d+\.\d+)$/.exec(s); // ::ffff:127.0.0.1 같은 IPv4 내장 꼴
  if (v4) {
    if (!V4_STRICT.test(v4[2])) return null;
    const n = v4int(v4[2]);
    tail = [(n >>> 16) & 0xFFFF, n & 0xFFFF];
    s = v4[1].endsWith('::') ? v4[1] : v4[1].slice(0, -1);
  }
  const halves = s.split('::');
  if (halves.length > 2) return null;
  const part = (x) => (x ? x.split(':') : []);
  const head = part(halves[0]), back = halves.length === 2 ? part(halves[1]) : [];
  const fill = 8 - tail.length - head.length - back.length;
  if (halves.length === 2 && fill < 1) return null;
  const groups = halves.length === 2 ? [...head, ...Array(fill).fill('0'), ...back] : head;
  const all = [...groups.map((g) => (/^[0-9a-f]{1,4}$/.test(g) ? parseInt(g, 16) : NaN)), ...tail];
  if (all.length !== 8 || all.some((g) => Number.isNaN(g))) return null;
  return all.reduce((n, g) => (n << 16n) | BigInt(g), 0n);
}
const V6_BLOCK = [['::', 128], ['::1', 128], ['::ffff:0:0', 96], ['64:ff9b::', 96], ['64:ff9b:1::', 48], ['100::', 64], ['2001::', 32], ['2001:db8::', 32], ['2002::', 16],
  ['fc00::', 7], ['fe80::', 10], ['ff00::', 8], ['3fff::', 20]];
const inV6 = (n, [base, bits]) => (n >> BigInt(128 - bits)) === (parseIPv6(base) >> BigInt(128 - bits));

/** IANA 전역 유니캐스트만 참. 비전역 IPv4/IPv6 대역과 비표준 표기(8진 · 10진 정수 · 줄임)는 거짓. */
export function isGlobalUnicastIp(ip) {
  const s = String(ip || '').trim();
  if (net.isIPv4(s)) return V4_STRICT.test(s) && !V4_BLOCK.some((r) => inV4(s, r));
  if (s.includes(':')) {
    const n = parseIPv6(s);
    if (n === null) return false;
    if ((n >> 125n) !== 1n) return false; // 2000::/3 밖은 전역 유니캐스트가 아니다
    return !V6_BLOCK.some((r) => inV6(n, r));
  }
  return false;
}

const isBlockedDomain = (host) => BLOCKED_DOMAINS.some((d) => host === d || host.endsWith(`.${d}`));
/** 받기 전 URL 검사: https만, 자격 증명 · 비표준 포트 · 비표준 IP 표기 · 막힌 출처(유튜브 · 틱톡 · 인스타) 거부. */
export function checkUrl(raw) {
  const text = String(raw || '').trim();
  if (!/^https:\/\//i.test(text)) return { ok: false, reason: 'https_only' };
  const authority = /^https:\/\/([^/?#]*)/i.exec(text)[1];
  if (authority.includes('@')) return { ok: false, reason: 'credentials_in_url' };
  const rawHost = authority.startsWith('[') ? authority.slice(0, authority.indexOf(']') + 1) : authority.split(':')[0];
  if (!rawHost.startsWith('[') && /^[0-9a-fx.]+$/i.test(rawHost) && /^(0x[0-9a-f]+|\d+)(\.(0x[0-9a-f]+|\d+))*\.?$/i.test(rawHost) && !V4_STRICT.test(rawHost)) {
    return { ok: false, reason: 'nonstandard_ip' };
  }
  let url;
  try { url = new URL(text); } catch { return { ok: false, reason: 'bad_url' }; }
  if (url.protocol !== 'https:') return { ok: false, reason: 'https_only' };
  if (url.port && url.port !== '443') return { ok: false, reason: 'nonstandard_port' };
  const host = url.hostname.replace(/^\[|\]$/g, '').replace(/\.+$/, '').toLowerCase(); // youtube.com. 같은 끝점 표기도 같은 이름
  if (!host) return { ok: false, reason: 'bad_url' };
  if (isBlockedDomain(host)) return { ok: false, reason: 'blocked_source' };
  const literal = net.isIP(host) ? host : null;
  if (literal && !isGlobalUnicastIp(literal)) return { ok: false, reason: 'non_global_ip' };
  return { ok: true, url, host, literal };
}

// ── 받기(SSRF 방어) ───────────────────────────────────────────────────
export async function defaultResolver(host) {
  return (await dns.lookup(host, { all: true, verbatim: true })).map((r) => r.address);
}
/** 검증한 IP로 직접 소켓을 열고 SNI · Host 헤더만 원래 호스트명으로 보낸다(DNS 리바인딩 차단). */
export function defaultRequest({ ip, host, path: reqPath, timeoutMs = TIMEOUT_MS, totalTimeoutMs = timeoutMs, maxBytes = MAX_BYTES, requestImpl = https.request }) {
  return new Promise((resolvePromise, rejectPromise) => {
    let total;
    const resolve = (v) => { clearTimeout(total); resolvePromise(v); };
    const reject = (e) => { clearTimeout(total); rejectPromise(e); };
    const req = requestImpl({ host: ip, port: 443, path: reqPath, method: 'GET', agent: false, servername: net.isIP(host) ? undefined : host,
      headers: { Host: host, 'User-Agent': 'SYNK-radio-fetch/1.0', Accept: '*/*' }, timeout: timeoutMs }, (res) => {
      const chunks = [];
      let size = 0;
      // HTML은 머리를 본 순간 2MB로 낮춰, 큰 페이지를 끝까지 받지 않고 끊는다.
      const limit = /text\/html/i.test(String(res.headers?.['content-type'] || '')) ? Math.min(maxBytes, MAX_HTML_BYTES) : maxBytes;
      res.on('data', (d) => { size += d.length; if (size > limit) { req.destroy(new Error('too_large')); return; } chunks.push(d); });
      res.on('end', () => resolve({ statusCode: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
      res.on('error', reject);
    });
    // 조금씩 흘려 보내 유휴 제한을 피하는 응답도 전체 시간으로 끊는다.
    total = setTimeout(() => req.destroy(new Error('download_total_timeout')), totalTimeoutMs);
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
    req.end();
  });
}

/** 초기 URL과 리다이렉트(최대 5홉)마다 URL 검사 → DNS 직접 해석 → 결과 IP 전부 전역 유니캐스트 → 그 IP로 연결. */
export async function safeFetch(rawUrl, { resolver = defaultResolver, request = defaultRequest, maxRedirects = MAX_REDIRECTS, maxBytes = MAX_BYTES, timeoutMs = TIMEOUT_MS, hops = [] } = {}) {
  let current = rawUrl;
  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    const c = checkUrl(current);
    if (!c.ok) throw Object.assign(new Error(`${c.reason}: ${current}`), { code: c.reason });
    const ips = c.literal ? [c.literal] : await resolver(c.host);
    if (!ips.length) throw Object.assign(new Error(`dns_empty: ${c.host}`), { code: 'dns_empty' });
    const bad = ips.filter((ip) => !isGlobalUnicastIp(ip));
    if (bad.length) throw Object.assign(new Error(`non_global_ip: ${c.host} → ${bad.join(',')}`), { code: 'non_global_ip' });
    hops.push({ url: current, host: c.host, ip: ips[0] });
    const res = await request({ ip: ips[0], host: c.host, path: `${c.url.pathname}${c.url.search}`, timeoutMs, maxBytes });
    if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) { current = new URL(res.headers.location, c.url).toString(); continue; }
    if (res.statusCode !== 200) throw Object.assign(new Error(`http_${res.statusCode}: ${current}`), { code: `http_${res.statusCode}` });
    if (res.body.length > maxBytes) throw Object.assign(new Error('too_large'), { code: 'too_large' });
    return { finalUrl: current, contentType: String(res.headers['content-type'] || '').toLowerCase(), body: res.body, hops };
  }
  throw Object.assign(new Error(`too_many_redirects: ${rawUrl}`), { code: 'too_many_redirects' });
}

/** 실제 파일 머리로 유형 판정: mp4 · gif · png · jpeg · webp(그 밖은 null). */
export function sniffMedia(buf) {
  if (!buf || buf.length < 12) return null;
  if (buf.toString('ascii', 4, 8) === 'ftyp') return 'mp4';
  if (buf.toString('ascii', 0, 6) === 'GIF87a' || buf.toString('ascii', 0, 6) === 'GIF89a') return 'gif';
  if (buf[0] === 0x89 && buf.toString('ascii', 1, 4) === 'PNG') return 'png';
  if (buf[0] === 0xFF && buf[1] === 0xD8 && buf[2] === 0xFF) return 'jpeg';
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  return null;
}
export const TYPE_KINDS = { video: ['mp4'], gif: ['gif'], image: ['png', 'jpeg', 'webp'] };
export const typeMatches = (type, kind) => (TYPE_KINDS[type] || []).includes(kind);

const attr = (tag, name) => new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag)?.slice(2).find((x) => x !== undefined) ?? null;
const decodeEntities = (s) => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
function metaContent(html, keys) {
  const out = [];
  for (const tag of html.match(/<meta\b[^>]*>/gi) || []) {
    const k = (attr(tag, 'property') || attr(tag, 'name') || '').toLowerCase();
    if (keys.includes(k)) { const v = attr(tag, 'content'); if (v) out.push({ key: k, url: v }); }
  }
  return keys.flatMap((k) => out.filter((o) => o.key === k).map((o) => o.url));
}
/** HTML 글에서 선언 type에 맞는 후보만 우선순위대로 뽑는다. */
export function extractHtmlCandidates(html, type, baseUrl) {
  const list = [];
  if (type === 'video') {
    list.push(...metaContent(html, ['twitter:player:stream']));
    for (const tag of html.match(/<(video|source)\b[^>]*>/gi) || []) { const v = attr(tag, 'src'); if (v) list.push(v); }
    list.push(...metaContent(html, ['og:video:secure_url', 'og:video:url', 'og:video']));
  } else if (type === 'gif') {
    for (const tag of html.match(/<img\b[^>]*>/gi) || []) { const v = attr(tag, 'src'); if (v && /\.gif(\?|#|$)/i.test(v)) list.push(v); }
  } else if (type === 'image') {
    const body = /<body\b[\s\S]*$/i.exec(html)?.[0] || html;
    for (const tag of body.match(/<img\b[^>]*>/gi) || []) { const v = attr(tag, 'src'); if (v) list.push(v); }
    list.push(...metaContent(html, ['og:image:secure_url', 'og:image']));
  }
  const out = [];
  for (const raw of list) {
    try { const u = new URL(decodeEntities(raw), baseUrl).toString(); if (u.startsWith('https://') && !out.includes(u)) out.push(u); } catch { /* 건너뜀 */ }
  }
  return out;
}

/** 파일에 진짜 영상 트랙이 있는지(소리만 든 M4A · 표지 그림은 아니다). ffprobe가 없거나 못 읽으면 거절한다. */
export function probeVideoFile(file) {
  const r = runFfprobe(['-protocol_whitelist', 'file,pipe', '-v', 'error', '-select_streams', 'V:0', '-show_entries', 'stream=codec_type', '-of', 'csv=p=0', file]);
  return !r.error && r.status === 0 && /^video\b/m.test(String(r.stdout || ''));
}
async function hasVideoTrack(body, probeVideo) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-radio-probe-'));
  try {
    const file = path.join(dir, 'candidate.mp4');
    fs.writeFileSync(file, body);
    return await probeVideo(file) === true;
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

/**
 * mediaRefs 하나를 안전하게 받는다. text/html이 아니면 매직바이트 + 선언 type 일치, text/html이면(2MB 안) 후보를 같은 방어로 받아 검사.
 * HTML에서 뽑은 자산은 언제나 tier 2 · rightsVerified false. 끝내 없으면 skipped_type_mismatch_or_no_media(자체 차트 카드 폴백).
 */
export async function validateAndFetchMedia(ref, { outDir, resolver, request, assetId = assetIdFor(ref.url), probeVideo = probeVideoFile } = {}) {
  const opts = { resolver, request };
  const save = (body, kind, extra) => {
    const ext = { mp4: 'mp4', gif: 'gif', png: 'png', jpeg: 'jpg', webp: 'webp' }[kind];
    const digest = sha256(body);
    // 파일 이름에 지문을 넣어, 원격 내용이 바뀌어도 승인받은 옛 파일을 덮지 않는다(임시 파일에 다 쓴 뒤 바꾼다).
    const file = outDir ? path.join(outDir, `${assetId}_${digest.slice(0, 12)}.${ext}`) : null;
    if (file) { fs.mkdirSync(outDir, { recursive: true }); fs.writeFileSync(`${file}.tmp.${process.pid}`, body); renameWithRetry(`${file}.tmp.${process.pid}`, file); }
    return { status: 'ok', kind, localPath: file, sha256: digest, bytes: body.length, ...extra };
  };
  let first;
  try { first = await safeFetch(ref.url, opts); } catch (error) { return { status: 'blocked', reason: error.code || error.message }; }
  if (!first.contentType.startsWith('text/html')) {
    const kind = sniffMedia(first.body);
    if (!kind || !typeMatches(ref.type, kind)) return { status: SKIP, reason: `magic:${kind || 'unknown'}≠${ref.type}` };
    if (ref.type === 'video' && !(await hasVideoTrack(first.body, probeVideo))) return { status: SKIP, reason: 'no_video_stream' };
    return save(first.body, kind, { resolvedMediaUrl: first.finalUrl, fromHtml: false });
  }
  if (first.body.length > MAX_HTML_BYTES) return { status: SKIP, reason: 'html_too_large' };
  const tried = [];
  for (const cand of extractHtmlCandidates(first.body.toString('utf8'), ref.type, first.finalUrl).slice(0, MAX_HTML_CANDIDATES)) {
    try {
      const r = await safeFetch(cand, opts);
      if (r.contentType.startsWith('text/html')) { tried.push({ url: cand, reason: 'html_embed' }); continue; }
      const kind = sniffMedia(r.body);
      if (!kind || !typeMatches(ref.type, kind)) { tried.push({ url: cand, reason: `magic:${kind || 'unknown'}` }); continue; }
      if (ref.type === 'video' && !(await hasVideoTrack(r.body, probeVideo))) { tried.push({ url: cand, reason: 'no_video_stream' }); continue; }
      return save(r.body, kind, { resolvedMediaUrl: r.finalUrl, fromHtml: true, tier: 2, rightsVerified: false, tried });
    } catch (error) { tried.push({ url: cand, reason: error.code || error.message }); }
  }
  return { status: SKIP, reason: 'no_matching_candidate', tried };
}

/** assets_manifest의 원격 자산을 모두 받아 결과를 적는다. HTML 추출 자산은 1순위가 될 수 없다.
 * previous(지난 assets_manifest)와 파일 지문이 달라졌으면 지난 승인은 다른 자료에 대한 것이므로 초기화하고,
 * 사람이 승인 기록을 새로 고칠 때까지 같은 승인으로는 다시 켜지지 않는다(지문이 같으면 CDN 서명 주소가 바뀌어도 그대로다).
 * 승인 기록에 sha256이 있으면 그 파일에만 유효하고, HTML에서 뽑은 자산은 그 sha256이 맞을 때만 승인이 남는다. */
export async function fetchAssets(manifest, { outDir, resolver, request, probeVideo, previous = null } = {}) {
  const previousById = new Map((previous?.assets || []).map((a) => [a.url ? assetIdFor(a.url) : a.assetId, a]));
  for (const a of manifest.assets) {
    if (a.licenseType === 'own_recording' || !a.url) continue;
    const r = await validateAndFetchMedia(a, { outDir, resolver, request, assetId: a.assetId, ...(probeVideo ? { probeVideo } : {}) });
    const prev = previousById.get(assetIdFor(a.url)) || (a.sha256 || a.resolvedMediaUrl ? { ...a } : null);
    if (!a.originAssetId && prev?.originAssetId) a.originAssetId = prev.originAssetId;
    const prevSha = prev?.rightsSha256 || prev?.sha256 || null;
    const approvedExact = r.status === 'ok' && !!a.approvalSha256 && a.approvalSha256 === r.sha256;
    const changed = r.status === 'ok' && !approvedExact && (!!a.approvalSha256 || (!!prevSha && prevSha !== r.sha256));
    Object.assign(a, { status: r.status, reason: r.reason || null, kind: r.kind || null, localPath: r.localPath || null, sha256: r.sha256 || null, resolvedMediaUrl: r.resolvedMediaUrl || null, fromHtml: !!r.fromHtml });
    a.rightsSha256 = r.sha256 || prevSha;
    if (prev?.revokedApprovalKey) a.revokedApprovalKey = prev.revokedApprovalKey;
    const stillRevoked = !changed && !approvedExact && prev?.revokedApprovalKey && prev.revokedApprovalKey === a.approvalKey;
    if (r.fromHtml || changed || stillRevoked) Object.assign(a, { tier: 2, licenseType: 'unknown', licenseEvidenceUrl: null, ...(approvedExact ? {} : { rightsVerified: false }) });
    if (changed || stillRevoked) Object.assign(a, { revokedApprovalKey: a.approvalKey || prev.revokedApprovalKey || null, rightsResetReason: 'content_changed' });
  }
  return manifest;
}

/** 받은 자산 정규화 인자(CFR 30fps · 1280×720 · yuv420p · 무음). 모든 입력 앞에 -protocol_whitelist file,pipe. */
export function brollNormalizeArgs(src, dst, kind, { stillSec = 10 } = {}) {
  const vf = 'scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2:color=0x0E1117,fps=30,format=yuv420p';
  if (['png', 'jpeg', 'webp'].includes(kind)) return [...inputArgs(src, ['-loop', '1', '-t', String(stillSec)]), '-vf', vf, '-an', '-r', '30', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', dst];
  return [...inputArgs(src), '-vf', vf, '-an', '-r', '30', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', dst];
}
export function normalizeBroll(asset, outDir, { ffmpeg } = {}) {
  const dst = path.join(outDir, `${asset.assetId}${asset.sha256 ? `_${asset.sha256.slice(0, 12)}` : ''}.norm.mp4`);
  const tmp = path.join(outDir, `${path.basename(dst, '.mp4')}.${process.pid}.tmp.mp4`);
  fs.mkdirSync(outDir, { recursive: true });
  try { runFfmpeg(brollNormalizeArgs(asset.localPath, tmp, asset.kind), { bin: ffmpeg }); renameWithRetry(tmp, dst); } finally { fs.rmSync(tmp, { force: true }); }
  return dst;
}

// ── 큐시트 ────────────────────────────────────────────────────────────
const STOP = new Set(['the', 'and', 'for', 'with', 'from', '그리고', '공식', '화면', '영상', '데모', '그래프', '자료', '출처', '보고서', '발표',
  'ai', '에이아이', '인공지능', '기술', '모델', '서비스', '플랫폼', '뉴스', '브리핑', '정책', '시장', '기업']);
export function assetKeywords(a) {
  if (Array.isArray(a.keywords) && a.keywords.length) return a.keywords.map((k) => String(k).toLowerCase());
  return [...new Set(`${a.label || ''} ${a.cardTitle || ''}`.toLowerCase().split(/[^a-z0-9가-힣.+-]+/).filter((w) => w.length >= 2 && !STOP.has(w)))];
}
/** 영문 · 숫자 낱말은 낱말 경계로(ai가 openai · said 안에서 맞지 않게), 한글은 부분 글자로 맞춘다. */
export function keywordMatches(keyword, text) {
  const t = String(text).toLowerCase();
  if (!/^[a-z0-9.+-]+$/.test(keyword)) return t.includes(keyword);
  return new RegExp(`(?<![a-z0-9])${keyword.replace(/[.+-]/g, '\\$&')}(?![a-z0-9])`).test(t);
}
/** 같은 파일이면 주소가 달라도 한 자료로 센다(2순위 누적 10초 · 재사용 간격). */
const exposureKey = (a) => (a.sha256 ? `sha:${a.sha256}` : a.url ? `url:${canonicalUrl(a.url)}` : `id:${a.assetId}`);
/** 해상도 표기만 다른 같은 원본(HD · SD)은 한 묶음으로 세어 2순위 누적 10초를 나눠 받지 못하게 한다. */
function sourceGroup(a) {
  const label = String(a.label || '').toLowerCase().replace(/(?<![a-z0-9])(?:f?hd|uhd|qhd|sd|[48]k|\d{3,4}p)(?![a-z0-9])/g, '').replace(/[^a-z0-9가-힣]+/g, '');
  return label ? `grp:${a.cardId ?? a.cardTitle ?? ''}|${String(a.sourceName || '').trim().toLowerCase()}|${label}` : null;
}
// 사람이 적은 originAssetId가 같으면 파일 지문과 이름이 달라도 같은 원본이다.
const exposureKeys = (a) => [exposureKey(a), sourceGroup(a), a.originAssetId ? `origin:${String(a.originAssetId).trim().toLowerCase()}` : null].filter(Boolean);
// 흔한 성 뒤 두 글자가 모두 이름에 흔한 글자일 때만 개인으로 본다(김민수). 현대차 · 신세계 · 하이브 · 서울시 같은 기관은 아니다.
const PERSON_NAME = new RegExp(`^[김이박최정강조윤장임한오신서권황안송류홍]${GIVEN}{2}$`);
const REPORTER = new RegExp(`^${SURNAME}[가-힣]{1,3}\\s?(?:기자|앵커|아나운서)(?:님)?$`);
const UNKNOWN_SOURCE = /^(?:확인\s?필요|출처\s?(?:미상|불명|없음|확인\s?필요)|미상|불명|익명|unknown|anonymous|undefined|null|none|n\/?a)$/i;
/** 화면에 적을 수 있는 출처인지: 두 글자 이상이고, 미확인 표기나 계정 · 이메일 · 개인 표기가 아니다. */
export function hasUsableSource(a) {
  if (a.licenseType === 'own_recording') return true;
  const name = String(a.sourceName || '').trim();
  if (name.length < 2 || UNKNOWN_SOURCE.test(name) || /^(?:@|\/?u\/)\S/i.test(name) || /\S@\S+\.\S/.test(name)) return false;
  return !isNamedComment(name) && !isPersonLabel(name) && !REPORTER.test(name) && !PERSON_NAME.test(name);
}
export function sourceBadge(a) {
  if (!hasUsableSource(a)) return '출처: 확인 필요';
  if (a.licenseType === 'own_recording') return 'SYNK 실측 화면';
  if (a.tier === 1 && a.licenseType === 'kogl_1') return `출처: ${a.sourceName} · 공공누리 제1유형`;
  if (a.tier === 1 && a.licenseType === 'open_license') return `출처: ${a.sourceName} · 자유 라이선스`;
  return `출처: ${a.sourceName}`;
}
const COMPARE = /\bvs\b|비교|반면|대비|보다|맞서|차이/i;
// 비평 · 비교 · 해설 문장. 2순위 자료는 이런 말이 있는 자리에만 놓는다(단순 소개에는 놓지 않는다).
const COMMENTARY = /비교|대비|차이|한계|장점|단점|논란|비판|분석|평가|성능|속도|품질|반면|문제|우려|주목|\b(?:vs|versus|bench\w*|review\w*|critiqu\w*|compar\w*|however|but|issues?|limit\w*|better|worse)\b/i;
const renderKind = (a) => (['png', 'jpeg', 'webp'].includes(a.kind) ? 'image' : 'video');
const clipPolicy = (a) => (a.kind === 'gif' || a.type === 'gif' ? 'loop' : 'hold_last_frame');

/**
 * transcript 문장 × assets_manifest 매칭으로 single_card / split_vs(비교 문맥 ±12초 안 2개) 큐를 만든다.
 * 단일 큐 1순위 15초 · 2순위 10초, 2순위는 같은 자산 누적 10초(본편 · 쇼츠 각각 이 함수 한 번씩)로 강제 클램핑.
 */
export function buildCueSheet({ sentences, assets, windowStartSec = 0, windowEndSec = Infinity, minCueSec = 6, reuseGapSec = 60 }) {
  const ready = assets.filter((a) => a.status === 'ok' && (a.normalizedPath || a.localPath));
  const usable = ready.filter(hasUsableSource);
  const lastUsed = {};
  const exposure = {};
  const cues = [];
  let cursor = windowStartSec;
  const inWindow = sentences.filter((s) => s.startMs / 1000 >= windowStartSec && s.startMs / 1000 < windowEndSec);
  const used = (a) => Math.max(...exposureKeys(a).map((k) => exposure[k] || 0));
  // 이 문장이나 바로 앞뒤 문장이 해설인지, 여기서 해설이 몇 초 이어지는지
  const comments = inWindow.map((s) => COMMENTARY.test(s.text));
  // 앞뒤 문장은 같은 코너에서 10초 안에 이어질 때만 같은 맥락이다.
  const adjoins = (a, b) => !!a && !!b && a.corner === b.corner && b.startMs - a.endMs <= COMMENTARY_GAP_MS;
  const hasCommentary = (i) => !!(comments[i] || (comments[i - 1] && adjoins(inWindow[i - 1], inWindow[i])) || (comments[i + 1] && adjoins(inWindow[i], inWindow[i + 1])));
  const spanSec = (i) => {
    let end = inWindow[i].endMs;
    for (let k = i + 1; comments[k] && inWindow[k].startMs - end <= 2000; k += 1) end = inWindow[k].endMs;
    return (end - inWindow[i].startMs) / 1000;
  };
  // 같은 자산은 60초 안에 다시 쓰지 않고, 2순위는 남은 누적이 최소 큐 길이보다 짧으면 더 고르지 않는다
  const free = (a, at) => (lastUsed[exposureKey(a)] === undefined || at - lastUsed[exposureKey(a)] >= reuseGapSec)
    && (a.tier === 1 || TIER2_CUMULATIVE_SEC - used(a) >= minCueSec - 1e-9);
  // at: 자산이 실제로 놓일 큐 시작 시각(비교 화면의 두 번째 자산도 이 시각으로 잰다)
  const matchesFor = (s, at, i) => usable.filter((a) => free(a, at) && (a.tier === 1 || hasCommentary(i) || a.commentaryContextVerified === true) && assetKeywords(a).some((k) => keywordMatches(k, s.text)));
  inWindow.forEach((s, i) => {
    const startSec = s.startMs / 1000;
    if (startSec < cursor) return;
    const here = matchesFor(s, startSec, i);
    if (!here.length) return;
    let pair = null;
    if (COMPARE.test(s.text)) {
      const near = inWindow.filter((o, j) => j !== i && Math.abs(o.startMs / 1000 - startSec) <= VS_CONTEXT_SEC);
      const other = [...here.slice(1), ...near.flatMap((o) => matchesFor(o, startSec, i))].find((a) => !exposureKeys(a).some((k) => exposureKeys(here[0]).includes(k)));
      if (other) pair = [here[0], other];
    }
    const chosen = pair || [here[0]];
    const tier = chosen.some((a) => a.tier !== 1) ? 2 : 1;
    const maxDurationSec = tier === 1 ? TIER1_MAX_SEC : TIER2_MAX_SEC;
    // 1순위만 최소 길이로 늘린다. 2순위는 해설이 이어지는 만큼만 보이고, 그게 최소 길이보다 짧으면 놓지 않는다.
    let dur = Math.min(tier === 1 ? Math.max((s.endMs - s.startMs) / 1000, minCueSec) : spanSec(i), maxDurationSec, windowEndSec - startSec);
    for (const a of chosen.filter((x) => x.tier !== 1)) dur = Math.min(dur, TIER2_CUMULATIVE_SEC - used(a));
    if (dur < minCueSec - 1e-9) return; // 자른 뒤 너무 짧으면 깜빡임이 되므로 넣지 않는다
    for (const a of chosen) { lastUsed[exposureKey(a)] = startSec; if (a.tier !== 1) for (const k of exposureKeys(a)) exposure[k] = (exposure[k] || 0) + dur; }
    cues.push({
      id: `cue_${String(cues.length + 1).padStart(3, '0')}`, assetIds: chosen.map((a) => a.assetId), startSec, durationSec: Number(dur.toFixed(3)), tier, maxDurationSec,
      cumulativeLimitSec: tier === 2 ? TIER2_CUMULATIVE_SEC : null, layout: pair ? 'split_vs' : 'single_card',
      shortClipPolicy: pair ? (chosen.some((a) => clipPolicy(a) === 'loop') ? 'loop' : 'hold_last_frame') : clipPolicy(chosen[0]),
      sourceBadge: chosen.map(sourceBadge).join(' / '), rightsVerified: chosen.filter((a) => a.tier !== 1).every((a) => a.rightsVerified === true),
      // 자산별 등급 · 권리 확인을 함께 싣는다. 렌더러는 2순위 자산만 누적 10초에 세고, 권리 미확인 2순위는 막는다.
      assets: chosen.map((a) => ({ assetId: a.assetId, path: a.normalizedPath || a.localPath, kind: renderKind(a), shortClipPolicy: clipPolicy(a), label: a.label, tier: a.tier === 1 ? 1 : 2, rightsVerified: a.rightsVerified === true })),
      caption: s.text.slice(0, 80),
    });
    cursor = startSec + dur;
  });
  const unverified = cues.some((c) => c.tier === 2 && c.assets.some((x) => x.tier === 2 && usable.find((a) => a.assetId === x.assetId)?.rightsVerified !== true));
  return { schema: 'synkbrief-radio-cue-sheet/v1', cues, tier2ExposureSec: Object.fromEntries(usable.filter((a) => exposure[exposureKey(a)] > 0 && a.tier !== 1).map((a) => [a.assetId, exposure[exposureKey(a)]])), excludedNoSource: ready.filter((a) => !hasUsableSource(a)).map((a) => a.assetId), publishBlockedReason: unverified ? 'unverified_tier2_assets' : null };
}

export const writeAssetsManifest = (file, manifest) => writeJsonAtomic(file, manifest);
