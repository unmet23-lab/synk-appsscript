#!/usr/bin/env node
/**
 * 미디어 CDN 올리기 — PULSE 고객 앱·LAB·PATH 공개 대용량 미디어를 서울 GCS 버킷(synk-public-cdn-media, synk-id-unmet23)에
 * 콘텐츠 해시 경로로 멱등 업로드하고 HEAD / 206 Range / CORS 응답 속도까지 검증한다.
 *
 * 사용법:
 *   node tools/미디어CDN올리기.mjs --목록 <로컬 폴더> --접두사 <예: pulse/v1> [--최소KB 256] [--매니페스트 <JSON>] [--미리보기] [--점검]
 *   대상 바꾸기(기본은 위 unmet23 버킷 — 하위 호환):
 *     [--프로젝트 project-ca6bc991-c9d4-42ba-8b2] [--버킷 synk-cdn-media-unmet25] [--도메인 https://cdn.synk.im]
 *   다른 버킷에서 옮겨 담기(서버 쪽 rewrite, 로컬로 내려받지 않음):
 *     --동기화원본버킷 synk-public-cdn-media --접두사 pulse/v1 --프로젝트 … --버킷 … [--도메인 …]
 *   --도메인을 주면 매니페스트 항목마다 cdnUrl(도메인)과 gcsUrl(버킷 공개 주소)을 함께 적고 url은 cdnUrl이 된다.
 *   앱은 cdnUrl이 안 열리면 gcsUrl로 물러설 수 있다. 모든 Storage 호출의 x-goog-user-project는 대상 프로젝트다.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';

export const PROJECT = 'synk-id-unmet23';
export const BUCKET = 'synk-public-cdn-media';
export const LOCATION = 'ASIA-NORTHEAST3';
export const PUBLIC_BASE = `https://storage.googleapis.com/${BUCKET}/`;
export const CORS_ORIGINS = Object.freeze(['https://synk.im', 'https://www.synk.im', 'https://workspace.synk.im']);
export const CACHE_CONTROL = 'public, max-age=31536000, immutable';
const RESUMABLE_THRESHOLD = 5 * 1024 * 1024; // 5 MiB 이상은 Resumable Upload

export const ALLOWED_MEDIA_TYPES = Object.freeze({
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.m4a': 'audio/mp4',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.avif': 'image/avif',
  '.woff2': 'font/woff2',
  '.glb': 'model/gltf-binary',
  '.onnx': 'application/octet-stream',
});

const PREFIX_RE = /^[a-z0-9][a-z0-9/_-]{0,80}[a-z0-9]$/i;
const PROJECT_RE = /^[a-z][a-z0-9-]{4,28}[a-z0-9]$/;
const BUCKET_RE = /^[a-z0-9][a-z0-9_-]{1,61}[a-z0-9]$/;
const HOST_LABEL_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

export function normalizeProject(value) {
  const s = String(value || '').trim();
  if (!PROJECT_RE.test(s)) throw new Error(`유효하지 않은 GCP 프로젝트 ID다: ${value}`);
  return s;
}

export function normalizeBucket(value) {
  const s = String(value || '').trim();
  if (!BUCKET_RE.test(s) || s.startsWith('goog') || s.includes('google')) {
    throw new Error(`유효하지 않은 버킷 이름이다: ${value}`);
  }
  return s;
}

/** --도메인 검증: https만, 사용자정보·포트·경로·쿼리·프래그먼트 금지, 점으로 나뉜 DNS 호스트 이름만(IP 금지). 끝 / 없는 origin을 돌려준다. */
export function normalizeDomain(value) {
  const raw = String(value || '').trim();
  if (!raw || /[\u0000-\u0020\\?#@]/.test(raw)) throw new Error(`유효하지 않은 CDN 도메인이다: ${value}`);
  let url;
  try { url = new URL(raw); } catch { throw new Error(`유효하지 않은 CDN 도메인이다: ${value}`); }
  if (url.protocol !== 'https:') throw new Error(`CDN 도메인은 https://만 쓴다: ${value}`);
  if (url.username || url.password || url.port || url.search || url.hash || (url.pathname !== '/' && url.pathname !== '')) {
    throw new Error(`CDN 도메인에는 사용자정보·포트·경로·쿼리·프래그먼트를 넣지 않는다: ${value}`);
  }
  const host = url.hostname;
  const labels = host.split('.');
  if (labels.length < 2 || host.length > 253 || !labels.every((l) => HOST_LABEL_RE.test(l)) || /^\d+$/.test(labels[labels.length - 1])) {
    throw new Error(`CDN 도메인 호스트 형식이 맞지 않는다: ${value}`);
  }
  return `https://${host}`;
}

export const gcsBaseFor = (bucket) => `https://storage.googleapis.com/${bucket}/`;
const encodeObject = (object) => object.split('/').map(encodeURIComponent).join('/');

/** 대상 설정(기본은 unmet23 버킷)으로 공개 주소를 만든다. domain이 있으면 url=cdnUrl, 없으면 url=gcsUrl. */
export function urlsFor(object, { bucket = BUCKET, domain = null } = {}) {
  const gcsUrl = gcsBaseFor(bucket) + encodeObject(object);
  if (!domain) return { url: gcsUrl };
  const cdnUrl = `${domain}/${encodeObject(object)}`;
  return { url: cdnUrl, cdnUrl, gcsUrl };
}

export function storageHeaders(token, project = PROJECT) {
  return { Authorization: `Bearer ${token}`, 'x-goog-user-project': project };
}

export function normalizePrefix(prefix) {
  const s = String(prefix || '').replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
  if (!PREFIX_RE.test(s) || s.includes('..') || s.includes('//')) {
    throw new Error(`유효하지 않은 객체 접두사다: ${prefix}`);
  }
  return s;
}

export function objectNameFor(prefix, relPath, sha256) {
  const cleanPrefix = normalizePrefix(prefix);
  const rel = String(relPath || '').replace(/\\/g, '/').replace(/^\/+/, '');
  if (!rel || rel.split('/').some((p) => !p || p === '.' || p === '..')) {
    throw new Error(`유효하지 않은 상대 경로다: ${relPath}`);
  }
  const dir = path.posix.dirname(rel);
  const base = path.posix.basename(rel);
  const hashPart = String(sha256).slice(0, 16);
  return dir === '.' ? `${cleanPrefix}/${hashPart}/${base}` : `${cleanPrefix}/${dir}/${hashPart}/${base}`;
}

export function fileHashes(filePath) {
  const bytes = fs.readFileSync(filePath);
  return {
    bytes: bytes.length,
    sha256: crypto.createHash('sha256').update(bytes).digest('hex'),
    md5: crypto.createHash('md5').update(bytes).digest('base64'),
  };
}

/** 폴더를 재귀 탐색해 허용된 미디어 확장자 + 최소 용량 이상 파일만 수집(비밀/설정 파일 원천 배제) */
export function scanMediaFiles(rootDir, { minBytes = 256 * 1024, prefix = 'pulse/v1', bucket = BUCKET, domain = null } = {}) {
  const absRoot = path.resolve(rootDir);
  if (!fs.existsSync(absRoot) || !fs.statSync(absRoot).isDirectory()) {
    throw new Error(`미디어 폴더를 찾지 못했다: ${absRoot}`);
  }
  const cleanPrefix = normalizePrefix(prefix);
  const items = [];
  const walk = (dir) => {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      if (ent.name.startsWith('.')) continue;
      const full = path.join(dir, ent.name);
      if (ent.isSymbolicLink()) continue;
      if (ent.isDirectory()) {
        if (ent.name === 'node_modules') continue;
        walk(full);
        continue;
      }
      if (!ent.isFile()) continue;
      const ext = path.extname(ent.name).toLowerCase();
      const contentType = ALLOWED_MEDIA_TYPES[ext];
      if (!contentType) continue;
      const st = fs.statSync(full);
      if (st.size < minBytes) continue;
      const rel = path.relative(absRoot, full).replace(/\\/g, '/');
      const { bytes, sha256, md5 } = fileHashes(full);
      const object = objectNameFor(cleanPrefix, rel, sha256);
      items.push({
        rel,
        file: full,
        bytes,
        sha256,
        md5,
        contentType,
        object,
        ...urlsFor(object, { bucket, domain }),
      });
    }
  };
  walk(absRoot);
  items.sort((a, b) => a.rel.localeCompare(b.rel));
  return items;
}

export function parseArgs(argv) {
  const opt = {
    dir: null,
    prefix: 'pulse/v1',
    minBytes: 256 * 1024,
    manifest: null,
    preview: false,
    checkOnly: false,
    project: PROJECT,
    bucket: BUCKET,
    bucketExplicit: false,
    domain: null,
    syncSrcBucket: null,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const val = () => {
      if (i + 1 >= argv.length) throw new Error(`${a} 뒤에 값이 없다`);
      return argv[++i];
    };
    if (a === '--목록') opt.dir = path.resolve(val());
    else if (a === '--접두사') opt.prefix = normalizePrefix(val());
    else if (a === '--최소KB') {
      const kb = Number(val());
      if (!Number.isFinite(kb) || kb < 0) throw new Error('--최소KB는 0 이상 숫자여야 한다');
      opt.minBytes = Math.round(kb * 1024);
    } else if (a === '--매니페스트') opt.manifest = path.resolve(val());
    else if (a === '--미리보기') opt.preview = true;
    else if (a === '--점검') opt.checkOnly = true;
    else if (a === '--프로젝트') opt.project = normalizeProject(val());
    else if (a === '--버킷') { opt.bucket = normalizeBucket(val()); opt.bucketExplicit = true; }
    else if (a === '--도메인') opt.domain = normalizeDomain(val());
    else if (a === '--동기화원본버킷') opt.syncSrcBucket = normalizeBucket(val());
    else throw new Error(`알 수 없는 인자: ${a}`);
  }
  if (opt.dir && opt.syncSrcBucket) throw new Error('--목록과 --동기화원본버킷은 함께 쓸 수 없다');
  if (opt.syncSrcBucket && opt.syncSrcBucket === opt.bucket) {
    throw new Error(`--동기화원본버킷이 대상 버킷과 같다(${opt.bucket}) — --버킷으로 다른 대상을 지정해 주세요`);
  }
  if (!opt.dir && !opt.syncSrcBucket && !(opt.checkOnly && opt.manifest)) {
    throw new Error('--목록 <폴더>, --동기화원본버킷 <버킷> 또는 --점검 --매니페스트 <JSON>을 지정해 주세요');
  }
  return opt;
}

async function getAccessToken() {
  const credPath = path.join(os.homedir(), '.clasprc.json');
  const j = JSON.parse(fs.readFileSync(credPath, 'utf8'));
  const t = (j.tokens && j.tokens.default) || j;
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: t.client_id,
      client_secret: t.client_secret,
      refresh_token: t.refresh_token,
      grant_type: 'refresh_token',
    }),
  });
  const d = await r.json().catch(() => ({}));
  if (!d.access_token) throw new Error(`OAuth 토큰 갱신 실패(${r.status}) — ~/.clasprc.json을 확인해 주세요`);
  return d.access_token;
}

const ALLOWED_ORIGINS = ['https://synk.im', 'https://www.synk.im', 'https://workspace.synk.im'];

export async function uploadOne(token, item, { project = PROJECT, bucket = BUCKET, fetchImpl = fetch } = {}) {
  const fetch = fetchImpl;
  const BUCKET = bucket;
  const base = 'https://storage.googleapis.com/storage/v1';
  const authHeaders = storageHeaders(token, project);
  const existing = await fetch(`${base}/b/${BUCKET}/o/${encodeURIComponent(item.object)}`, { headers: authHeaders });
  let precondQuery = '&ifGenerationMatch=0';
  if (existing.status === 200) {
    const meta = await existing.json();
    if (meta.md5Hash === item.md5 && meta.cacheControl === CACHE_CONTROL) {
      return 'kept';
    }
    if (meta.md5Hash === item.md5) {
      if (!meta.generation || !meta.metageneration) {
        throw new Error(`기존 객체 세대 정보 누락: ${item.rel}`);
      }
      const patch = await fetch(
        `${base}/b/${BUCKET}/o/${encodeURIComponent(item.object)}?ifGenerationMatch=${encodeURIComponent(meta.generation)}&ifMetagenerationMatch=${encodeURIComponent(meta.metageneration)}`,
        {
          method: 'PATCH',
          headers: { ...authHeaders, 'Content-Type': 'application/json; charset=UTF-8' },
          body: JSON.stringify({
            cacheControl: CACHE_CONTROL,
            contentType: item.contentType,
            metadata: { sha256: item.sha256, rel: item.rel },
          }),
        }
      );
      if (!patch.ok) throw new Error(`메타데이터 갱신 실패 ${item.rel} (${patch.status})`);
      return 'kept';
    }
    if (!meta.generation) throw new Error(`기존 객체 generation 누락: ${item.rel}`);
    precondQuery = `&ifGenerationMatch=${encodeURIComponent(meta.generation)}`;
  } else if (existing.status !== 404) {
    throw new Error(`기존 객체 조회 실패 ${item.rel} (${existing.status})`);
  }
  const bytes = fs.readFileSync(item.file);
  const metadata = {
    name: item.object,
    contentType: item.contentType,
    cacheControl: CACHE_CONTROL,
    md5Hash: item.md5,
    metadata: { sha256: item.sha256, rel: item.rel },
  };
  if (bytes.length > RESUMABLE_THRESHOLD) {
    const init = await fetch(
      `https://storage.googleapis.com/upload/storage/v1/b/${BUCKET}/o?uploadType=resumable${precondQuery}`,
      {
        method: 'POST',
        headers: {
          ...authHeaders,
          'Content-Type': 'application/json; charset=UTF-8',
          'X-Upload-Content-Type': item.contentType,
          'X-Upload-Content-Length': String(bytes.length),
        },
        body: JSON.stringify(metadata),
      }
    );
    if (!init.ok) throw new Error(`resumable 시작 실패 ${item.rel} (${init.status})`);
    const sessionUrl = init.headers.get('location');
    if (!sessionUrl) throw new Error(`resumable location 누락: ${item.rel}`);
    const put = await fetch(sessionUrl, {
      method: 'PUT',
      headers: { 'Content-Type': item.contentType, 'Content-Length': String(bytes.length) },
      body: bytes,
    });
    const res = await put.json().catch(() => ({}));
    if (!put.ok || res.md5Hash !== item.md5) {
      throw new Error(`resumable 업로드 실패 ${item.rel} (${put.status})`);
    }
    return 'uploaded';
  }
  const boundary = 'synkcdn' + crypto.randomBytes(10).toString('hex');
  const body = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n--${boundary}\r\nContent-Type: ${item.contentType}\r\n\r\n`),
    bytes,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  const up = await fetch(`https://storage.googleapis.com/upload/storage/v1/b/${BUCKET}/o?uploadType=multipart${precondQuery}`, {
    method: 'POST',
    headers: { ...authHeaders, 'Content-Type': `multipart/related; boundary=${boundary}` },
    body,
  });
  const res = await up.json().catch(() => ({}));
  if (!up.ok || res.md5Hash !== item.md5) {
    throw new Error(`multipart 업로드 실패 ${item.rel} (${up.status})`);
  }
  return 'uploaded';
}

/** 원본 버킷의 접두사 아래 미디어 객체 목록(허용 확장자만). 요청 비용은 x-goog-user-project(대상 프로젝트)가 진다. */
export async function listSourceObjects(token, { srcBucket, prefix, project = PROJECT, bucket = BUCKET, domain = null, fetchImpl = fetch }) {
  const cleanPrefix = normalizePrefix(prefix);
  const items = [];
  let pageToken = '';
  for (let page = 0; page < 1000; page++) {
    const q = new URLSearchParams({ prefix: `${cleanPrefix}/`, maxResults: '1000', fields: 'items(name,size,md5Hash,contentType,metadata),nextPageToken' });
    if (pageToken) q.set('pageToken', pageToken);
    const r = await fetchImpl(`https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(srcBucket)}/o?${q}`, { headers: storageHeaders(token, project) });
    if (!r.ok) throw new Error(`원본 버킷 목록 조회 실패 ${srcBucket} (${r.status})`);
    const d = await r.json();
    for (const o of d.items || []) {
      const name = String(o.name || '');
      if (!name.startsWith(`${cleanPrefix}/`) || name.split('/').some((s) => !s || s === '.' || s === '..')) continue;
      const contentType = ALLOWED_MEDIA_TYPES[path.posix.extname(name).toLowerCase()];
      if (!contentType || !o.md5Hash) continue;
      items.push({
        rel: (o.metadata && typeof o.metadata.rel === 'string' && o.metadata.rel) || name.slice(cleanPrefix.length + 1),
        object: name,
        bytes: Number(o.size) || 0,
        sha256: (o.metadata && o.metadata.sha256) || null,
        md5: o.md5Hash,
        contentType,
        srcBucket,
        ...urlsFor(name, { bucket, domain }),
      });
    }
    pageToken = d.nextPageToken || '';
    if (!pageToken) break;
  }
  items.sort((a, b) => a.rel.localeCompare(b.rel));
  return items;
}

/** 원본 버킷 → 대상 버킷 서버 쪽 rewrite. 같은 md5·캐시 머리가 이미 있으면 kept. */
export async function syncOne(token, item, { project = PROJECT, bucket = BUCKET, fetchImpl = fetch } = {}) {
  const base = 'https://storage.googleapis.com/storage/v1';
  const headers = storageHeaders(token, project);
  const obj = encodeURIComponent(item.object);
  const existing = await fetchImpl(`${base}/b/${bucket}/o/${obj}`, { headers });
  let precond = 'ifGenerationMatch=0';
  if (existing.status === 200) {
    const meta = await existing.json();
    if (meta.md5Hash === item.md5 && meta.cacheControl === CACHE_CONTROL) return 'kept';
    if (!meta.generation) throw new Error(`기존 객체 generation 누락: ${item.rel}`);
    precond = `ifGenerationMatch=${encodeURIComponent(meta.generation)}`;
  } else if (existing.status !== 404) {
    throw new Error(`대상 객체 조회 실패 ${item.rel} (${existing.status})`);
  }
  const body = JSON.stringify({
    contentType: item.contentType,
    cacheControl: CACHE_CONTROL,
    metadata: { ...(item.sha256 ? { sha256: item.sha256 } : {}), rel: item.rel },
  });
  let rewriteToken = '';
  for (let round = 0; round < 200; round++) {
    const q = `${precond}${rewriteToken ? `&rewriteToken=${encodeURIComponent(rewriteToken)}` : ''}`;
    const r = await fetchImpl(`${base}/b/${encodeURIComponent(item.srcBucket)}/o/${obj}/rewriteTo/b/${bucket}/o/${obj}?${q}`, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json; charset=UTF-8' },
      body,
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`rewrite 실패 ${item.rel} (${r.status})`);
    if (d.done) {
      if (d.resource && d.resource.md5Hash && d.resource.md5Hash !== item.md5) throw new Error(`rewrite md5 불일치: ${item.rel}`);
      return 'uploaded';
    }
    rewriteToken = d.rewriteToken || '';
    if (!rewriteToken) throw new Error(`rewrite 토큰 누락: ${item.rel}`);
  }
  throw new Error(`rewrite가 끝나지 않았다: ${item.rel}`);
}

export async function verifyPublicItem(item, fetchImpl = fetch) {
  const t0 = Date.now();
  let primaryHead = null;
  let primaryRange = null;
  let allHeadOk = true;
  let allRangeOk = true;
  for (const origin of ALLOWED_ORIGINS) {
    const h = await fetchImpl(item.url, {
      method: 'HEAD',
      headers: { Origin: origin },
      signal: AbortSignal.timeout(15000),
    });
    const r = await fetchImpl(item.url, {
      method: 'GET',
      headers: { Origin: origin, Range: 'bytes=0-1023' },
      signal: AbortSignal.timeout(15000),
    });
    if (r.body) await r.arrayBuffer();
    if (origin === 'https://workspace.synk.im') {
      primaryHead = h;
      primaryRange = r;
    }
    if (h.status !== 200 || h.headers.get('access-control-allow-origin') !== origin) {
      allHeadOk = false;
    }
    if (r.status !== 206 || r.headers.get('access-control-allow-origin') !== origin) {
      allRangeOk = false;
    }
  }
  const latencyMs = Date.now() - t0;
  const corsOk = allHeadOk && allRangeOk;
  const ok = primaryHead?.status === 200 && primaryRange?.status === 206 && corsOk;
  return {
    rel: item.rel,
    url: item.url,
    ok,
    headStatus: primaryHead?.status ?? 0,
    rangeStatus: primaryRange?.status ?? 0,
    corsOk,
    cacheControl: primaryHead?.headers.get('cache-control') || null,
    latencyMs,
  };
}

export function validateManifest(manifestObj, sourceLabel = 'manifest', { bucket = BUCKET } = {}) {
  const BUCKET = bucket;
  const PUBLIC_BASE = gcsBaseFor(bucket);
  if (!manifestObj || typeof manifestObj !== 'object') {
    throw new Error(`유효하지 않은 매니페스트 JSON이다: ${sourceLabel}`);
  }
  if (manifestObj.schema !== 'synk-public-cdn-manifest/v1') {
    throw new Error(`지원하지 않는 매니페스트 스키마다(${manifestObj.schema}): ${sourceLabel}`);
  }
  if (manifestObj.bucket !== BUCKET) {
    throw new Error(`매니페스트 버킷 불일치(기대 ${BUCKET}, 실제 ${manifestObj.bucket}): ${sourceLabel}`);
  }
  if (!Array.isArray(manifestObj.objects) || !manifestObj.objects.length) {
    throw new Error(`매니페스트 objects 배열이 비어 있다: ${sourceLabel}`);
  }
  for (const o of manifestObj.objects) {
    const segs = typeof o?.object === 'string' ? o.object.split('/') : [];
    if (!o || typeof o.object !== 'string' || !o.object.trim() || o.object.startsWith('/') || segs.some((s) => !s || s === '.' || s === '..')) {
      throw new Error(`매니페스트 항목의 object 경로가 유효하지 않다: ${JSON.stringify(o)}`);
    }
    const expectedUrl = `${PUBLIC_BASE.replace(/\/+$/, '')}/${segs.map(encodeURIComponent).join('/')}`;
    if (o.cdnUrl !== undefined || manifestObj.cdnBase) {
      // CDN 매니페스트: url=cdnUrl(검증된 도메인 + 같은 객체), gcsUrl=버킷 공개 주소(물러설 자리)
      const domain = normalizeDomain(manifestObj.cdnBase);
      const expectedCdn = `${domain}/${segs.map(encodeURIComponent).join('/')}`;
      if (o.gcsUrl !== expectedUrl) {
        throw new Error(`매니페스트 항목의 gcsUrl이 대상 버킷/객체와 일치하지 않는다(기대 ${expectedUrl}, 실제 ${o.gcsUrl})`);
      }
      if (o.cdnUrl !== expectedCdn || o.url !== expectedCdn) {
        throw new Error(`매니페스트 항목의 cdnUrl/url이 CDN 도메인/객체와 일치하지 않는다(기대 ${expectedCdn}, 실제 ${o.cdnUrl} / ${o.url})`);
      }
    } else if (o.url !== expectedUrl) {
      throw new Error(`매니페스트 항목의 URL이 대상 버킷/객체와 일치하지 않는다(기대 ${expectedUrl}, 실제 ${o.url})`);
    }
  }
  return manifestObj.objects;
}

export const KNOWN_BUCKETS = Object.freeze([BUCKET, 'synk-cdn-media-unmet25']);

/** 매니페스트 객체(순수). domain이 있으면 각 항목에 cdnUrl·gcsUrl을 함께 적고 cdnBase를 남긴다. 없으면 예전 꼴 그대로. */
export function buildManifest(items, { project = PROJECT, bucket = BUCKET, domain = null, prefix, uploaded = 0, kept = 0, checks = [], at = new Date().toISOString(), syncSrcBucket = null } = {}) {
  const totalBytes = items.reduce((s, x) => s + (x.bytes || 0), 0);
  return {
    schema: 'synk-public-cdn-manifest/v1',
    at,
    project,
    bucket,
    location: LOCATION,
    publicBase: gcsBaseFor(bucket),
    ...(domain ? { cdnBase: domain } : {}),
    ...(syncSrcBucket ? { syncedFrom: syncSrcBucket } : {}),
    prefix,
    count: items.length,
    totalBytes,
    uploaded,
    kept,
    avgVerifyMs: checks.length ? Math.round(checks.reduce((s, c) => s + c.latencyMs, 0) / checks.length) : 0,
    objects: items.map((x) => {
      const urls = urlsFor(x.object, { bucket, domain });
      return {
        rel: x.rel,
        object: x.object,
        url: urls.url,
        ...(domain ? { cdnUrl: urls.cdnUrl, gcsUrl: urls.gcsUrl } : {}),
        bytes: x.bytes,
        sha256: x.sha256,
        contentType: x.contentType,
      };
    }),
  };
}

async function main(argv) {
  const opt = parseArgs(argv);
  const target = { project: opt.project, bucket: opt.bucket, domain: opt.domain };
  let items;
  let token = null;
  if (opt.checkOnly && !opt.dir && !opt.syncSrcBucket && opt.manifest) {
    const m = JSON.parse(fs.readFileSync(opt.manifest, 'utf8'));
    // --버킷을 안 주면 매니페스트에 적힌 버킷을 알려진 두 버킷 안에서만 믿는다
    const bucket = opt.bucketExplicit ? opt.bucket : (KNOWN_BUCKETS.includes(m?.bucket) ? m.bucket : BUCKET);
    target.bucket = bucket;
    if (!opt.domain && m?.cdnBase) target.domain = normalizeDomain(m.cdnBase);
    items = validateManifest(m, opt.manifest, { bucket });
  } else if (opt.syncSrcBucket) {
    token = await getAccessToken();
    items = await listSourceObjects(token, { srcBucket: opt.syncSrcBucket, prefix: opt.prefix, ...target });
    items = items.filter((x) => x.bytes >= opt.minBytes);
  } else {
    items = scanMediaFiles(opt.dir, { minBytes: opt.minBytes, prefix: opt.prefix, bucket: opt.bucket, domain: opt.domain });
  }
  const totalBytes = items.reduce((s, x) => s + (x.bytes || 0), 0);

  if (opt.preview) {
    console.log(JSON.stringify({
      mode: 'preview',
      project: target.project,
      bucket: target.bucket,
      domain: target.domain,
      syncFrom: opt.syncSrcBucket,
      prefix: opt.prefix,
      count: items.length,
      totalMB: Number((totalBytes / 1048576).toFixed(2)),
      sample: items.slice(0, 10).map((x) => ({ rel: x.rel, MB: Number((x.bytes / 1048576).toFixed(2)), object: x.object, url: x.url })),
    }, null, 2));
    return 0;
  }
  if (!items.length) {
    throw new Error('올리거나 점검할 미디어 파일이 0개다(경로 또는 --최소KB 값을 확인해 주세요 — 기존 매니페스트는 덮어쓰지 않는다)');
  }

  let uploaded = 0;
  let kept = 0;
  if (!opt.checkOnly) {
    token = token || await getAccessToken();
    for (const item of items) {
      const status = opt.syncSrcBucket
        ? await syncOne(token, item, { project: target.project, bucket: target.bucket })
        : await uploadOne(token, item, { project: target.project, bucket: target.bucket });
      item.status = status;
      if (status === 'uploaded') {
        uploaded++;
        console.error(`[미디어CDN] ${opt.syncSrcBucket ? '옮김' : '올림'} ${item.rel} (${(item.bytes / 1048576).toFixed(2)}MB)`);
      } else {
        kept++;
      }
    }
  }

  // 원본(GCS 공개 주소)은 반드시 통과해야 한다. CDN 주소는 DNS·인증서가 아직일 수 있어 결과만 적고 경고한다.
  const checks = [];
  let cdnOk = 0;
  let cdnFail = 0;
  for (const item of items) {
    const urls = urlsFor(item.object, target);
    const v = await verifyPublicItem({ rel: item.rel, url: urls.gcsUrl || urls.url });
    checks.push(v);
    if (!v.ok) throw new Error(`공개 검증 실패 ${item.rel}: ${JSON.stringify(v)}`);
    if (urls.cdnUrl) {
      const c = await verifyPublicItem({ rel: item.rel, url: urls.cdnUrl }).catch((e) => ({ ok: false, error: e.message }));
      if (c.ok) cdnOk++;
      else {
        cdnFail++;
        console.error(`[미디어CDN] ⚠ CDN 주소 검증 실패(원본 버킷 주소로 물러설 수 있음) ${urls.cdnUrl}: ${JSON.stringify(c)}`);
      }
    }
  }

  const manifestObj = buildManifest(items, { ...target, prefix: opt.prefix, uploaded, kept, checks, syncSrcBucket: opt.syncSrcBucket });
  if (opt.manifest && !opt.checkOnly) {
    fs.mkdirSync(path.dirname(opt.manifest), { recursive: true });
    const tmpManifest = `${opt.manifest}.${process.pid}.tmp`;
    fs.writeFileSync(tmpManifest, JSON.stringify(manifestObj, null, 2) + '\n');
    fs.renameSync(tmpManifest, opt.manifest);
  }
  console.log(JSON.stringify({
    ok: true,
    project: target.project,
    bucket: target.bucket,
    domain: target.domain,
    count: items.length,
    totalMB: Number((totalBytes / 1048576).toFixed(2)),
    uploaded,
    kept,
    verified: checks.length,
    ...(target.domain ? { cdnVerified: cdnOk, cdnFailed: cdnFail } : {}),
    avgVerifyMs: manifestObj.avgVerifyMs,
    manifest: opt.manifest || null,
  }, null, 2));
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main(process.argv.slice(2)).then((c) => { process.exitCode = c; }).catch((e) => {
    console.error(`\n🔴 [미디어CDN] ${e.message}\n`);
    process.exitCode = 1;
  });
}
