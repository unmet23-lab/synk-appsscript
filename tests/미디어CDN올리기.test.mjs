import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  normalizePrefix,
  objectNameFor,
  scanMediaFiles,
  parseArgs,
  verifyPublicItem,
  validateManifest,
  BUCKET,
  PUBLIC_BASE,
} from '../tools/미디어CDN올리기.mjs';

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
