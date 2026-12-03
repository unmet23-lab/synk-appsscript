#!/usr/bin/env node
/**
 * 미디어 CDN 올리기 — PULSE 고객 앱·LAB·PATH 공개 대용량 미디어를 서울 GCS 버킷(synk-public-cdn-media, synk-id-unmet23)에
 * 콘텐츠 해시 경로로 멱등 업로드하고 HEAD / 206 Range / CORS 응답 속도까지 검증한다.
 *
 * 사용법:
 *   node tools/미디어CDN올리기.mjs --목록 <로컬 폴더> --접두사 <예: pulse/v1> [--최소KB 256] [--매니페스트 <JSON>] [--미리보기] [--점검]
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
});

const PREFIX_RE = /^[a-z0-9][a-z0-9/_-]{0,80}[a-z0-9]$/i;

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
export function scanMediaFiles(rootDir, { minBytes = 256 * 1024, prefix = 'pulse/v1' } = {}) {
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
        url: PUBLIC_BASE + object.split('/').map(encodeURIComponent).join('/'),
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
    else throw new Error(`알 수 없는 인자: ${a}`);
  }
  if (!opt.dir && !(opt.checkOnly && opt.manifest)) {
    throw new Error('--목록 <폴더> 또는 --점검 --매니페스트 <JSON>을 지정해 주세요');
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
  if (!d.access_token) throw new Error(`unmet23 OAuth 토큰 갱신 실패(${r.status})`);
  return d.access_token;
}

const ALLOWED_ORIGINS = ['https://synk.im', 'https://www.synk.im', 'https://workspace.synk.im'];

async function uploadOne(token, item) {
  const base = 'https://storage.googleapis.com/storage/v1';
  const authHeaders = { Authorization: `Bearer ${token}`, 'x-goog-user-project': PROJECT };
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

export function validateManifest(manifestObj, sourceLabel = 'manifest') {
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
    if (o.url !== expectedUrl) {
      throw new Error(`매니페스트 항목의 URL이 대상 버킷/객체와 일치하지 않는다(기대 ${expectedUrl}, 실제 ${o.url})`);
    }
  }
  return manifestObj.objects;
}

async function main(argv) {
  const opt = parseArgs(argv);
  let items;
  if (opt.checkOnly && !opt.dir && opt.manifest) {
    const m = JSON.parse(fs.readFileSync(opt.manifest, 'utf8'));
    items = validateManifest(m, opt.manifest);
  } else {
    items = scanMediaFiles(opt.dir, { minBytes: opt.minBytes, prefix: opt.prefix });
  }
  const totalBytes = items.reduce((s, x) => s + (x.bytes || 0), 0);

  if (opt.preview) {
    console.log(JSON.stringify({
      mode: 'preview',
      bucket: BUCKET,
      prefix: opt.prefix,
      count: items.length,
      totalMB: Number((totalBytes / 1048576).toFixed(2)),
      sample: items.slice(0, 10).map((x) => ({ rel: x.rel, MB: Number((x.bytes / 1048576).toFixed(2)), object: x.object })),
    }, null, 2));
    return 0;
  }
  if (!items.length) {
    throw new Error('올리거나 점검할 미디어 파일이 0개다(경로 또는 --최소KB 값을 확인해 주세요 — 기존 매니페스트는 덮어쓰지 않는다)');
  }

  let uploaded = 0;
  let kept = 0;
  if (!opt.checkOnly) {
    const token = await getAccessToken();
    for (const item of items) {
      const status = await uploadOne(token, item);
      item.status = status;
      if (status === 'uploaded') {
        uploaded++;
        console.error(`[미디어CDN] 올림 ${item.rel} (${(item.bytes / 1048576).toFixed(2)}MB)`);
      } else {
        kept++;
      }
    }
  }

  const checks = [];
  for (const item of items) {
    const v = await verifyPublicItem(item);
    checks.push(v);
    if (!v.ok) throw new Error(`공개 검증 실패 ${item.rel}: ${JSON.stringify(v)}`);
  }

  const manifestObj = {
    schema: 'synk-public-cdn-manifest/v1',
    at: new Date().toISOString(),
    project: PROJECT,
    bucket: BUCKET,
    location: LOCATION,
    publicBase: PUBLIC_BASE,
    prefix: opt.prefix,
    count: items.length,
    totalBytes,
    uploaded,
    kept,
    avgVerifyMs: checks.length ? Math.round(checks.reduce((s, c) => s + c.latencyMs, 0) / checks.length) : 0,
    objects: items.map((x) => ({
      rel: x.rel,
      object: x.object,
      url: x.url,
      bytes: x.bytes,
      sha256: x.sha256,
      contentType: x.contentType,
    })),
  };
  if (opt.manifest && !opt.checkOnly) {
    fs.mkdirSync(path.dirname(opt.manifest), { recursive: true });
    const tmpManifest = `${opt.manifest}.${process.pid}.tmp`;
    fs.writeFileSync(tmpManifest, JSON.stringify(manifestObj, null, 2) + '\n');
    fs.renameSync(tmpManifest, opt.manifest);
  }
  console.log(JSON.stringify({
    ok: true,
    bucket: BUCKET,
    count: items.length,
    totalMB: Number((totalBytes / 1048576).toFixed(2)),
    uploaded,
    kept,
    verified: checks.length,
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
