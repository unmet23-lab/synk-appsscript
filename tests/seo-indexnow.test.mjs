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

test('공개 저장소 파일 경로에서 알릴 쪽 주소만 고른다', async () => {
  const { publishedPages } = await import('../tools/seo/indexnow.mjs');
  assert.deepEqual(publishedPages([
    'index.html', 'studio/index.html', 'guides/a.html', 'studio/app.css', '.github/x.html', '_includes/head.html',
    '404.html', 'google1234abcd.html', 'en\\ai\\index.html', 'studio/index.html',
  ]), ['/', '/studio/', '/guides/a.html', '/en/ai/']);
});

function 가짜(쪽) {
  const 보낸 = [];
  const get = async (u) => (u in 쪽 ? { status: 200, text: 쪽[u] } : { status: 404, text: '' });
  const post = async (url, body) => { 보낸.push({ url, body }); return { status: url.includes('naver') ? 200 : 202, text: '' }; };
  return { get, post, 보낸 };
}
const 쪽글 = (머리 = '') => `<html lang="ko"><head><title>t</title>${머리}</head></html>`;

test('자동 판은 noindex · 정규 주소가 다른 쪽 · 없는 쪽을 조용히 빼고 나머지를 보낸다', async () => {
  const { notify } = await import('../tools/seo/indexnow.mjs');
  const f = 가짜({
    [`${SITE}/${KEY}.txt`]: KEY,
    [`${SITE}/a/`]: 쪽글('<link rel="canonical" href="https://synk.im/a/">'),
    [`${SITE}/b/`]: 쪽글('<meta name="robots" content="noindex">'),
    [`${SITE}/c/`]: 쪽글('<link rel="canonical" href="/a/">'),
    [`${SITE}/e/`]: 쪽글(),
  });
  const urls = ['a', 'b', 'c', 'd', 'e'].map((x) => `${SITE}/${x}/`);
  const r = await notify({ site: SITE, urls, run: true, auto: true, get: f.get, post: f.post });
  assert.deepEqual(r.알릴쪽.sort(), [`${SITE}/a/`, `${SITE}/e/`]);
  assert.equal(r.뺀쪽.length, 3);
  assert.deepEqual(r.문제, []);
  assert.equal(r.실패, false);
  assert.equal(f.보낸.length, 2);
  assert.deepEqual(f.보낸[0].body.urlList.sort(), [`${SITE}/a/`, `${SITE}/e/`]);
});

test('응답 머리의 X-Robots-Tag나 none으로 막은 쪽도 뺀다(max-image-preview:none은 막은 것이 아니다)', async () => {
  const { notify } = await import('../tools/seo/indexnow.mjs');
  const f = 가짜({ [`${SITE}/${KEY}.txt`]: KEY, [`${SITE}/a/`]: 쪽글(), [`${SITE}/b/`]: 쪽글('<meta content="none" name="robots">'), [`${SITE}/c/`]: 쪽글('<meta name="robots" content="index, max-image-preview:none">') });
  const get = async (u) => ({ ...(await f.get(u)), robots: u.endsWith('/a/') ? 'noindex' : '' });
  const r = await notify({ site: SITE, urls: ['a', 'b', 'c'].map((x) => `${SITE}/${x}/`), run: true, auto: true, get, post: f.post });
  assert.deepEqual(r.알릴쪽, [`${SITE}/c/`]);
  assert.equal(r.뺀쪽.length, 2);
});

test('시간이 다 되면 조회를 끊고 뒤늦게 보내지 않으며, 보내는 사이에 끊기면 남은 곳은 보내지 않는다', async () => {
  const { notify } = await import('../tools/seo/indexnow.mjs');
  const f = 가짜({ [`${SITE}/${KEY}.txt`]: KEY, [`${SITE}/a/`]: 쪽글() });
  const 끊 = new AbortController();
  const get = async (u, signal) => { assert.equal(signal, 끊.signal); if (u.endsWith('/a/')) 끊.abort(new Error('늦음')); return f.get(u); };
  await assert.rejects(notify({ site: SITE, urls: [`${SITE}/a/`], run: true, auto: true, get, post: f.post, signal: 끊.signal }), /늦음/);
  assert.equal(f.보낸.length, 0);
  const 끊2 = new AbortController();
  const post = async (url, body) => { 끊2.abort(); return f.post(url, body); };
  const r = await notify({ site: SITE, urls: [`${SITE}/a/`], run: true, auto: true, get: f.get, post, signal: 끊2.signal });
  assert.equal(f.보낸.length, 1);
  assert.deepEqual(r.결과.map((x) => x.status), [200, 0]);
});

test('사람이 부른 판은 이름을 댄 noindex 쪽이 있으면 아무것도 보내지 않는다', async () => {
  const { notify } = await import('../tools/seo/indexnow.mjs');
  const f = 가짜({ [`${SITE}/${KEY}.txt`]: KEY, [`${SITE}/a/`]: 쪽글(), [`${SITE}/b/`]: 쪽글('<meta name="robots" content="noindex">') });
  const r = await notify({ site: SITE, urls: [`${SITE}/a/`, `${SITE}/b/`], run: true, get: f.get, post: f.post });
  assert.equal(r.문제.length, 1);
  assert.equal(r.실패, true);
  assert.equal(f.보낸.length, 0);
});

test('열쇠 파일이 어긋나면 자동 판도 보내지 않는다', async () => {
  const { notify } = await import('../tools/seo/indexnow.mjs');
  const f = 가짜({ [`${SITE}/a/`]: 쪽글() });
  const r = await notify({ site: SITE, urls: [`${SITE}/a/`], run: true, auto: true, get: f.get, post: f.post });
  assert.match(r.문제[0], /열쇠 파일/);
  assert.equal(f.보낸.length, 0);
});
