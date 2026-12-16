import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  normalizePrefix,
  objectNameFor,
  scanMediaFiles,
  parseArgs,
  verifyPublicItem,
  validateManifest,
  BUCKET,
  PROJECT,
  PUBLIC_BASE,
  normalizeDomain,
  normalizeBucket,
  normalizeProject,
  urlsFor,
  storageHeaders,
  uploadOne,
  listSourceObjects,
  syncOne,
  buildManifest,
} from '../tools/미디어CDN올리기.mjs';

const NEW_PROJECT = 'project-ca6bc991-c9d4-42ba-8b2';
const NEW_BUCKET = 'synk-cdn-media-unmet25';
const CDN = 'https://cdn.synk.im';

test('normalizePrefix와 objectNameFor는 안전한 콘텐츠 해시 경로를 만들고 경로 순회를 차단한다', () => {
  assert.equal(normalizePrefix('/pulse/v1/'), 'pulse/v1');
  assert.equal(
    objectNameFor('pulse/v1', 'films/seoullo.mp4', '0123456789abcdef9999'),
    'pulse/v1/films/0123456789abcdef/seoullo.mp4'
  );
  assert.throws(() => normalizePrefix('../bad'), /유효하지 않은/);
  assert.throws(() => objectNameFor('pulse/v1', '../secret.mp4', '0123456789abcdef'), /유효하지 않은/);
});

test('scanMediaFiles는 허용된 미디어 확장자와 최소 용량 이상만 선별하고 비밀·설정 파일을 제외한다', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-cdn-scan-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir, 'big.mp4'), Buffer.alloc(300 * 1024, 1));
  fs.writeFileSync(path.join(dir, 'small.mp4'), Buffer.alloc(10 * 1024, 2));
  fs.writeFileSync(path.join(dir, 'secret.env'), Buffer.alloc(400 * 1024, 3));
  fs.writeFileSync(path.join(dir, 'config.json'), Buffer.alloc(400 * 1024, 4));
  fs.writeFileSync(path.join(dir, '.hidden.mp4'), Buffer.alloc(400 * 1024, 5));

  const items = scanMediaFiles(dir, { minBytes: 256 * 1024, prefix: 'pulse/v1' });
  assert.equal(items.length, 1);
  assert.equal(items[0].rel, 'big.mp4');
  assert.equal(items[0].contentType, 'video/mp4');
  assert.ok(items[0].url.startsWith(`https://storage.googleapis.com/${BUCKET}/pulse/v1/`));
});

test('verifyPublicItem은 모든 허용 오리진의 HEAD 200과 Range 206 CORS 헤더를 모두 검증한다', async () => {
  const seenHead = [];
  const seenRange = [];
  const fakeFetch = async (_url, init) => {
    const origin = init.headers?.Origin || '';
    if (init.method === 'HEAD') {
      seenHead.push(origin);
      return new Response(null, {
        status: 200,
        headers: {
          'access-control-allow-origin': origin,
          'cache-control': 'public, max-age=31536000, immutable',
        },
      });
    }
    seenRange.push(origin);
    return new Response(new Uint8Array(1024), {
      status: 206,
      headers: { 'access-control-allow-origin': origin },
    });
  };
  const res = await verifyPublicItem({ rel: 'a.mp4', url: 'https://example.invalid/a.mp4' }, fakeFetch);
  assert.equal(res.ok, true);
  assert.equal(res.headStatus, 200);
  assert.equal(res.rangeStatus, 206);
  assert.equal(res.corsOk, true);
  assert.deepEqual(seenHead, ['https://synk.im', 'https://www.synk.im', 'https://workspace.synk.im']);
  assert.deepEqual(seenRange, ['https://synk.im', 'https://www.synk.im', 'https://workspace.synk.im']);

  // synk.im의 Range GET 응답에만 CORS 헤더가 빠져도 실패해야 한다
  const missingSynkRangeCors = async (_url, init) => {
    const origin = init.headers?.Origin || '';
    if (init.method === 'HEAD') {
      return new Response(null, { status: 200, headers: { 'access-control-allow-origin': origin } });
    }
    return new Response(new Uint8Array(1024), {
      status: 206,
      headers: origin === 'https://synk.im' ? {} : { 'access-control-allow-origin': origin },
    });
  };
  const bad = await verifyPublicItem({ rel: 'a.mp4', url: 'https://example.invalid/a.mp4' }, missingSynkRangeCors);
  assert.equal(bad.ok, false);
  assert.equal(bad.corsOk, false);
});

test('validateManifest는 스키마·버킷·객체 경로와 일치하는 공개 URL만 허용한다', () => {
  const base = PUBLIC_BASE.replace(/\/+$/, '');
  const valid = validateManifest({
    schema: 'synk-public-cdn-manifest/v1',
    bucket: BUCKET,
    objects: [{ object: 'pulse/v1/a.mp4', url: `${base}/pulse/v1/a.mp4` }],
  });
  assert.equal(valid.length, 1);
  assert.throws(() => validateManifest({}), /스키마/);
  assert.throws(() => validateManifest({ schema: 'synk-public-cdn-manifest/v1', bucket: 'other', objects: [] }), /버킷 불일치/);
  assert.throws(() => validateManifest({
    schema: 'synk-public-cdn-manifest/v1',
    bucket: BUCKET,
    objects: [{ object: 'pulse/v1/a.mp4', url: 'https://evil.invalid/a.mp4' }],
  }), /일치하지 않는다/);
  assert.throws(() => validateManifest({
    schema: 'synk-public-cdn-manifest/v1',
    bucket: BUCKET,
    objects: [{ object: 'pulse/v1/./a.mp4', url: `${base}/pulse/v1/./a.mp4` }],
  }), /유효하지 않다/);
});

test('parseArgs는 필수 인자와 --최소KB·--매니페스트 단독 거부 검증을 수행한다', () => {
  const o = parseArgs(['--목록', '.', '--접두사', 'lab/v1', '--최소KB', '100', '--미리보기']);
  assert.equal(o.prefix, 'lab/v1');
  assert.equal(o.minBytes, 102400);
  assert.equal(o.preview, true);
  assert.equal(parseArgs(['--점검', '--매니페스트', 'm.json']).checkOnly, true);
  assert.throws(() => parseArgs([]), /지정해 주세요/);
  assert.throws(() => parseArgs(['--매니페스트', 'm.json']), /지정해 주세요/);
  assert.throws(() => parseArgs(['--목록', '.', '--최소KB', '-5']), /0 이상/);
});

test('기본값은 예전 unmet23 버킷 그대로다(하위 호환)', () => {
  assert.equal(PROJECT, 'synk-id-unmet23');
  assert.equal(BUCKET, 'synk-public-cdn-media');
  const o = parseArgs(['--목록', '.']);
  assert.equal(o.project, PROJECT);
  assert.equal(o.bucket, BUCKET);
  assert.equal(o.domain, null);
  assert.equal(o.syncSrcBucket, null);
  assert.deepEqual(urlsFor('pulse/v1/a b.mp4'), { url: `${PUBLIC_BASE}pulse/v1/a%20b.mp4` });
});

test('parseArgs는 --프로젝트 · --버킷 · --도메인 · --동기화원본버킷을 받고 잘못된 조합을 막는다', () => {
  const o = parseArgs(['--목록', '.', '--프로젝트', NEW_PROJECT, '--버킷', NEW_BUCKET, '--도메인', 'https://cdn.synk.im/']);
  assert.equal(o.project, NEW_PROJECT);
  assert.equal(o.bucket, NEW_BUCKET);
  assert.equal(o.bucketExplicit, true);
  assert.equal(o.domain, CDN);
  const s = parseArgs(['--동기화원본버킷', BUCKET, '--버킷', NEW_BUCKET, '--프로젝트', NEW_PROJECT]);
  assert.equal(s.syncSrcBucket, BUCKET);
  assert.equal(s.dir, null);
  assert.throws(() => parseArgs(['--동기화원본버킷', BUCKET]), /대상 버킷과 같다/);
  assert.throws(() => parseArgs(['--목록', '.', '--동기화원본버킷', 'other-bucket', '--버킷', NEW_BUCKET]), /함께 쓸 수 없다/);
  assert.throws(() => parseArgs(['--목록', '.', '--프로젝트', 'Bad_Project']), /프로젝트 ID/);
  assert.throws(() => parseArgs(['--목록', '.', '--버킷', 'UPPER']), /버킷 이름/);
  assert.throws(() => parseArgs(['--목록', '.', '--도메인']), /값이 없다/);
});

test('normalizeDomain은 https 호스트만 받고 사용자정보 · 쿼리 · 프래그먼트 · 경로 · 포트 · IP · 비https를 막는다', () => {
  assert.equal(normalizeDomain('https://cdn.synk.im'), CDN);
  assert.equal(normalizeDomain('https://CDN.synk.im/'), CDN);
  for (const bad of [
    '', 'cdn.synk.im', 'http://cdn.synk.im', 'javascript:alert(1)', 'ftp://cdn.synk.im',
    'https://user@cdn.synk.im', 'https://user:pw@cdn.synk.im', 'https://cdn.synk.im?x=1', 'https://cdn.synk.im/#a',
    'https://cdn.synk.im/path', 'https://cdn.synk.im:8443', 'https://127.0.0.1', 'https://localhost',
    'https://cdn.synk.im\\evil.com', 'https://cdn .synk.im', 'https://-bad.synk.im', 'https://[::1]',
  ]) assert.throws(() => normalizeDomain(bad), /도메인/, bad);
  assert.equal(normalizeBucket(NEW_BUCKET), NEW_BUCKET);
  assert.throws(() => normalizeBucket('../x'), /버킷/);
  assert.throws(() => normalizeBucket('google-x'), /버킷/);
  assert.equal(normalizeProject(NEW_PROJECT), NEW_PROJECT);
});

test('--도메인을 주면 스캔 항목과 매니페스트에 cdnUrl · gcsUrl을 함께 적고 url은 cdnUrl이 된다', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-cdn-domain-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.mkdirSync(path.join(dir, 'films'));
  fs.writeFileSync(path.join(dir, 'films', 'a.mp4'), Buffer.alloc(300 * 1024, 7));
  const items = scanMediaFiles(dir, { prefix: 'pulse/v1', bucket: NEW_BUCKET, domain: CDN });
  assert.equal(items.length, 1);
  const it = items[0];
  assert.ok(it.gcsUrl.startsWith(`https://storage.googleapis.com/${NEW_BUCKET}/pulse/v1/films/`));
  assert.ok(it.cdnUrl.startsWith(`${CDN}/pulse/v1/films/`));
  assert.equal(it.url, it.cdnUrl);
  assert.equal(it.cdnUrl.slice(CDN.length), it.gcsUrl.slice(`https://storage.googleapis.com/${NEW_BUCKET}`.length));

  const m = buildManifest(items, { project: NEW_PROJECT, bucket: NEW_BUCKET, domain: CDN, prefix: 'pulse/v1', at: 'x' });
  assert.equal(m.project, NEW_PROJECT);
  assert.equal(m.bucket, NEW_BUCKET);
  assert.equal(m.cdnBase, CDN);
  assert.equal(m.publicBase, `https://storage.googleapis.com/${NEW_BUCKET}/`);
  assert.equal(m.objects[0].url, it.cdnUrl);
  assert.equal(m.objects[0].cdnUrl, it.cdnUrl);
  assert.equal(m.objects[0].gcsUrl, it.gcsUrl);
  // CDN 매니페스트도 점검 모드에서 다시 받아들여진다(물러설 자리 gcsUrl 포함)
  assert.equal(validateManifest(m, 'cdn', { bucket: NEW_BUCKET }).length, 1);

  // 도메인 없이 만들면 예전 꼴 그대로(cdnUrl · gcsUrl · cdnBase 없음)
  const legacyItems = scanMediaFiles(dir, { prefix: 'pulse/v1' });
  const legacy = buildManifest(legacyItems, { prefix: 'pulse/v1', at: 'x' });
  assert.equal(legacy.bucket, BUCKET);
  assert.equal(legacy.project, PROJECT);
  assert.equal('cdnBase' in legacy, false);
  assert.deepEqual(Object.keys(legacy.objects[0]), ['rel', 'object', 'url', 'bytes', 'sha256', 'contentType']);
  assert.equal(validateManifest(legacy).length, 1);
});

test('validateManifest는 CDN 매니페스트의 cdnUrl · gcsUrl 바꿔치기와 위험한 cdnBase를 거부한다', () => {
  const object = 'pulse/v1/h/a.mp4';
  const good = () => ({
    schema: 'synk-public-cdn-manifest/v1', bucket: NEW_BUCKET, cdnBase: CDN,
    objects: [{ object, url: `${CDN}/${object}`, cdnUrl: `${CDN}/${object}`, gcsUrl: `https://storage.googleapis.com/${NEW_BUCKET}/${object}` }],
  });
  assert.equal(validateManifest(good(), 'm', { bucket: NEW_BUCKET }).length, 1);
  assert.throws(() => validateManifest(good(), 'm'), /버킷 불일치/);
  const evilCdn = good(); evilCdn.objects[0].cdnUrl = evilCdn.objects[0].url = `https://evil.example/${object}`;
  assert.throws(() => validateManifest(evilCdn, 'm', { bucket: NEW_BUCKET }), /cdnUrl/);
  const evilGcs = good(); evilGcs.objects[0].gcsUrl = `https://storage.googleapis.com/other/${object}`;
  assert.throws(() => validateManifest(evilGcs, 'm', { bucket: NEW_BUCKET }), /gcsUrl/);
  const urlMismatch = good(); urlMismatch.objects[0].url = urlMismatch.objects[0].gcsUrl;
  assert.throws(() => validateManifest(urlMismatch, 'm', { bucket: NEW_BUCKET }), /cdnUrl\/url/);
  const badBase = good(); badBase.cdnBase = 'http://cdn.synk.im';
  assert.throws(() => validateManifest(badBase, 'm', { bucket: NEW_BUCKET }), /https/);
  const userBase = good(); userBase.cdnBase = 'https://x@cdn.synk.im';
  assert.throws(() => validateManifest(userBase, 'm', { bucket: NEW_BUCKET }), /도메인/);
});

function recorder(handler) {
  const calls = [];
  const f = async (url, init = {}) => { calls.push({ url: String(url), init }); return handler(String(url), init, calls.length); };
  f.calls = calls;
  return f;
}
const json = (status, body, headers = {}) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });

test('uploadOne은 대상 버킷에 올리고 모든 Storage 호출에 x-goog-user-project=대상 프로젝트를 싣는다', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-cdn-up-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir, 'a.mp4'), Buffer.alloc(300 * 1024, 9));
  const [item] = scanMediaFiles(dir, { prefix: 'pulse/v1', bucket: NEW_BUCKET, domain: CDN });
  const f = recorder((url, init) => {
    if (!init.method) return json(404, {});
    return json(200, { md5Hash: item.md5 });
  });
  assert.equal(await uploadOne('tok', item, { project: NEW_PROJECT, bucket: NEW_BUCKET, fetchImpl: f }), 'uploaded');
  assert.equal(f.calls.length, 2);
  for (const c of f.calls) {
    assert.equal(c.init.headers['x-goog-user-project'], NEW_PROJECT);
    assert.equal(c.init.headers.Authorization, 'Bearer tok');
    assert.ok(c.url.includes(`/b/${NEW_BUCKET}/o`), c.url);
  }
  assert.match(f.calls[1].url, /uploadType=multipart&ifGenerationMatch=0/);

  // 같은 md5 · 캐시 머리가 이미 있으면 건드리지 않는다
  const kept = recorder(() => json(200, { md5Hash: item.md5, cacheControl: 'public, max-age=31536000, immutable', generation: '1', metageneration: '1' }));
  assert.equal(await uploadOne('tok', item, { project: NEW_PROJECT, bucket: NEW_BUCKET, fetchImpl: kept }), 'kept');
  assert.equal(kept.calls.length, 1);

  // 기본값은 예전 프로젝트 · 버킷
  const legacy = recorder((url, init) => (!init.method ? json(404, {}) : json(200, { md5Hash: item.md5 })));
  await uploadOne('tok', item, { fetchImpl: legacy });
  assert.equal(legacy.calls[0].init.headers['x-goog-user-project'], PROJECT);
  assert.ok(legacy.calls[0].url.includes(`/b/${BUCKET}/o`));
  assert.deepEqual(storageHeaders('t', NEW_PROJECT), { Authorization: 'Bearer t', 'x-goog-user-project': NEW_PROJECT });
});

test('--동기화원본버킷: 목록 · rewrite가 대상 프로젝트로 청구되고 페이지 · 재시작 토큰 · 이미 있는 객체를 처리한다', async () => {
  const listed = recorder((url) => {
    const u = new URL(url);
    assert.equal(u.searchParams.get('prefix'), 'pulse/v1/');
    if (!u.searchParams.get('pageToken')) {
      return json(200, { items: [
        { name: 'pulse/v1/films/aaaa/a.mp4', size: '400000', md5Hash: 'MD5A', metadata: { sha256: 'sa', rel: 'films/a.mp4' } },
        { name: 'pulse/v1/secret.env', size: '999999', md5Hash: 'X' },
        { name: 'pulse/v1/../x.mp4', size: '999999', md5Hash: 'X' },
      ], nextPageToken: 'p2' });
    }
    return json(200, { items: [{ name: 'pulse/v1/b.webp', size: '10', md5Hash: 'MD5B' }] });
  });
  const items = await listSourceObjects('tok', { srcBucket: BUCKET, prefix: 'pulse/v1', project: NEW_PROJECT, bucket: NEW_BUCKET, domain: CDN, fetchImpl: listed });
  assert.equal(listed.calls.length, 2);
  for (const c of listed.calls) assert.equal(c.init.headers['x-goog-user-project'], NEW_PROJECT);
  assert.deepEqual(items.map((x) => x.object), ['pulse/v1/b.webp', 'pulse/v1/films/aaaa/a.mp4']);
  const a = items.find((x) => x.rel === 'films/a.mp4');
  assert.equal(a.cdnUrl, `${CDN}/pulse/v1/films/aaaa/a.mp4`);
  assert.equal(a.gcsUrl, `https://storage.googleapis.com/${NEW_BUCKET}/pulse/v1/films/aaaa/a.mp4`);
  assert.equal(a.srcBucket, BUCKET);

  const rw = recorder((url, init, n) => {
    if (!init.method) return json(404, {});
    if (n === 2) return json(200, { done: false, rewriteToken: 'RT' });
    return json(200, { done: true, resource: { md5Hash: 'MD5A' } });
  });
  assert.equal(await syncOne('tok', a, { project: NEW_PROJECT, bucket: NEW_BUCKET, fetchImpl: rw }), 'uploaded');
  assert.equal(rw.calls.length, 3);
  for (const c of rw.calls) assert.equal(c.init.headers['x-goog-user-project'], NEW_PROJECT);
  assert.ok(rw.calls[1].url.includes(`/b/${BUCKET}/o/pulse%2Fv1%2Ffilms%2Faaaa%2Fa.mp4/rewriteTo/b/${NEW_BUCKET}/o/`));
  assert.match(rw.calls[1].url, /ifGenerationMatch=0$/);
  assert.match(rw.calls[2].url, /rewriteToken=RT/);
  assert.equal(JSON.parse(rw.calls[1].init.body).cacheControl, 'public, max-age=31536000, immutable');

  const same = recorder(() => json(200, { md5Hash: 'MD5A', cacheControl: 'public, max-age=31536000, immutable', generation: '5' }));
  assert.equal(await syncOne('tok', a, { project: NEW_PROJECT, bucket: NEW_BUCKET, fetchImpl: same }), 'kept');

  const badMd5 = recorder((url, init) => (!init.method ? json(404, {}) : json(200, { done: true, resource: { md5Hash: 'OTHER' } })));
  await assert.rejects(syncOne('tok', a, { project: NEW_PROJECT, bucket: NEW_BUCKET, fetchImpl: badMd5 }), /md5 불일치/);
});

test('scanMediaFiles는 3D(.glb) · ONNX(.onnx)만 추가 허용하고 모든 .gz · .pdf · 비밀 파일은 원천 차단한다', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-cdn-ext-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.mkdirSync(path.join(dir, 'internal'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'vosk-model-small-ko-0.22.tar.gz'), Buffer.alloc(1024, 1));
  fs.writeFileSync(path.join(dir, 'internal', 'vosk-model-small-ko-0.22.tar.gz'), Buffer.alloc(1024, 1));
  fs.writeFileSync(path.join(dir, 'scene.glb'), Buffer.alloc(1024, 2));
  fs.writeFileSync(path.join(dir, 'enc.onnx'), Buffer.alloc(1024, 3));
  fs.writeFileSync(path.join(dir, 'measurements-20261202.json.gz'), Buffer.alloc(1024, 4));
  fs.writeFileSync(path.join(dir, 'backup.sql.gz'), Buffer.alloc(1024, 5));
  fs.writeFileSync(path.join(dir, 'internal-guide.pdf'), Buffer.alloc(1024, 6));
  fs.writeFileSync(path.join(dir, 'key.pem'), Buffer.alloc(1024, 7));

  const items = scanMediaFiles(dir, { minBytes: 0, prefix: 'site/v1/models', bucket: NEW_BUCKET, domain: CDN });
  assert.deepEqual(items.map((x) => [x.rel, x.contentType]), [
    ['enc.onnx', 'application/octet-stream'],
    ['scene.glb', 'model/gltf-binary'],
  ]);
  for (const it of items) assert.ok(it.cdnUrl.startsWith(`${CDN}/site/v1/models/`));
});

test('정본 매니페스트(docs/_ops/cdn-media-manifest.json)와 소스 내 CDN URL 및 WORLD 노래 호스트 분기가 일치한다', () => {
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const manifest = JSON.parse(fs.readFileSync(path.join(repoRoot, 'docs', '_ops', 'cdn-media-manifest.json'), 'utf8'));
  const validCdnUrls = new Set(Object.values(manifest.liveMedia).map((v) => v.cdnUrl));
  const sources = [
    'docs/디자인/synk.im_줄이기_20261125/광고_20261127/광고.js',
    'docs/디자인/synk.im_줄이기_20261125/광고_20261127/본문_ko.html',
    'docs/디자인/synk.im_줄이기_20261125/광고_20261127/본문_en.html',
    'experiences/path-vr/interview/voice.mjs',
    'experiences/drama/pilot/pilot.mjs',
    'experiences/brand-opening/opening.mjs',
    'experiences/synk-world-app/app-shell.mjs',
    'experiences/synk-world-home/app.mjs',
  ];
  let matchedCount = 0;
  for (const rel of sources) {
    const text = fs.readFileSync(path.join(repoRoot, rel), 'utf8');
    const urls = text.match(/https:\/\/cdn\.synk\.im\/site\/v1\/[^\s'"`<>]+/g) || [];
    assert.ok(urls.length > 0, `${rel}에 CDN URL이 없다`);
    for (const u of urls) {
      assert.ok(validCdnUrls.has(u), `${rel}의 CDN URL이 정본 매니페스트에 없다: ${u}`);
      matchedCount += 1;
    }
  }
  assert.ok(matchedCount >= 20, `예상보다 적은 CDN 참조(${matchedCount})`);

  // CA1 회귀: synk-world-app/app-shell.mjs와 synk-world-home/app.mjs의 songVideoSrc 분기 검증
  const worldSongs = ['vowel-dance', 'geu-a-ga', 'batchim'];
  for (const rel of ['experiences/synk-world-app/app-shell.mjs', 'experiences/synk-world-home/app.mjs']) {
    const src = fs.readFileSync(path.join(repoRoot, rel), 'utf8');
    const fnMatch = src.match(/const SONG_VIDEO_CDN=Object\.freeze\([^;]+\);\r?\nfunction songVideoSrc\([^\n]+\n/);
    assert.ok(fnMatch, `${rel}에 songVideoSrc 정의가 없다`);
    const makeFn = new Function('location', 'worldUrl', `${fnMatch[0]} return songVideoSrc;`);
    const pubFn = makeFn({ hostname: 'synk.im' }, (p) => `/world/${p}`);
    const wwwFn = makeFn({ hostname: 'www.synk.im' }, (p) => `/world/${p}`);
    const localFn = makeFn({ hostname: '127.0.0.1' }, (p) => `/world/${p}`);
    for (const id of worldSongs) {
      const expected = manifest.liveMedia[`world/assets/videos/${id}.mp4`].cdnUrl;
      assert.equal(pubFn(id), expected, `${rel} synk.im ${id}`);
      assert.equal(wwwFn(id), expected, `${rel} www.synk.im ${id}`);
      assert.ok(!localFn(id).startsWith('https://cdn.synk.im/'), `${rel} localhost ${id} must stay local`);
      assert.ok(localFn(id).endsWith(`assets/videos/${id}.mp4`), `${rel} localhost ${id}`);
    }
  }
});
