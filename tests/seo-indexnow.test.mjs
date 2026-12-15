import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { KEY, changedSince, parseArgs, payload, toUrl } from '../tools/seo/indexnow.mjs';

const SITE = 'https://synk.im';

test('열쇠 파일이 홈 공개 폴더에 같은 값으로 있다', () => {
  const f = new URL(`../experiences/synk-home-v2/public/${KEY}.txt`, import.meta.url);
  assert.match(KEY, /^[A-Za-z0-9-]{8,128}$/);
  assert.equal(fs.readFileSync(f, 'utf8').trim(), KEY);
});

test('경로는 온전한 주소로 바꾸고 다른 사이트는 거절한다', () => {
  assert.equal(toUrl(SITE, '/studio/'), 'https://synk.im/studio/');
  assert.equal(toUrl(SITE, 'https://synk.im/ai/#plan'), 'https://synk.im/ai/');
  assert.throws(() => toUrl(SITE, 'https://example.com/'), /이 사이트 주소가 아니다/);
});

test('사이트맵에서 최근에 바뀐 쪽만 고른다', () => {
  const list = [{ loc: 'a', lastmod: '2026-12-15' }, { loc: 'b', lastmod: '2026-12-12T09:00:00+09:00' }, { loc: 'c', lastmod: '2026-12-01' }, { loc: 'd', lastmod: null }];
  assert.deepEqual(changedSince(list, 3, new Date('2026-12-15T08:00:00Z')), ['a', 'b']);
});

test('보낼 글은 같은 주소를 한 번만 담고 열쇠 자리를 가리킨다', () => {
  const b = payload(SITE, ['https://synk.im/a/', 'https://synk.im/a/']);
  assert.deepEqual(b, { host: 'synk.im', key: KEY, keyLocation: `https://synk.im/${KEY}.txt`, urlList: ['https://synk.im/a/'] });
});

test('알릴 것이 없거나 날수가 틀리면 멈춘다', () => {
  assert.throws(() => parseArgs([]), /알릴 경로/);
  assert.throws(() => parseArgs(['--바뀐', 'x']), /날수/);
  assert.equal(parseArgs(['/ai/']).run, false);
});
