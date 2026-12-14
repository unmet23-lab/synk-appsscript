import test from 'node:test';
import assert from 'node:assert/strict';
import { SaxesParser } from 'saxes';
import { makeRss, readPage, koreanPath, skipReason } from '../tools/seo/rss.mjs';

const site = 'https://synk.im';
const page = ({ title, desc = '', lang = 'ko', robots = '', canonical = null }) =>
  `<!doctype html><html lang="${lang}"><head><title>${title}</title>` +
  (desc ? `<meta name="description" content="${desc}">` : '') +
  (robots ? `<meta name="robots" content="${robots}">` : '') +
  (canonical ? `<link rel="canonical" href="${canonical}">` : '') + '</head><body></body></html>';

const sitemap = (locs) => `<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${
  locs.map(([l, d]) => `<url><loc>${l}</loc><lastmod>${d}</lastmod></url>`).join('')}</urlset>`;

function fakeSite(pages, locs) {
  return async (url) => {
    if (url === `${site}/sitemap.xml`) return { status: 200, text: sitemap(locs) };
    if (url in pages) return { status: 200, text: pages[url] };
    return { status: 404, text: '' };
  };
}

test('주소로 한국어 쪽만 고른다', () => {
  assert.equal(koreanPath(`${site}/studio/`, site), true);
  assert.equal(koreanPath(`${site}/en/studio/`, site), false);
  assert.equal(koreanPath(`${site}/ai/book/mn/`, site), false);
  assert.equal(koreanPath(`${site}/privacy/`, site), false);
  assert.equal(koreanPath(`${site}/brief/skills/`, site), false);
  assert.equal(koreanPath(`${site}/brief/`, site), false);
  assert.equal(koreanPath('https://other.example/x/', site), false);
});

test('쪽 머리를 읽고 넣지 않을 까닭을 낸다', () => {
  const p = readPage(page({ title: '광고 &amp; 브랜딩 | SYNK', desc: '설명 &quot;따옴표&quot;', canonical: `${site}/studio/` }));
  assert.equal(p.title, '광고 & 브랜딩 | SYNK');
  assert.equal(p.description, '설명 "따옴표"');
  assert.equal(skipReason(p, `${site}/studio/`), null);
  assert.match(skipReason(readPage(page({ title: 'x', robots: 'noindex, follow' })), `${site}/a/`), /noindex/);
  assert.match(skipReason(readPage(page({ title: 'x', lang: 'en' })), `${site}/a/`), /lang/);
  assert.match(skipReason(readPage(page({ title: 'x', canonical: `${site}/b/` })), `${site}/a/`), /canonical/);
});

test('사이트맵에서 RSS를 짓고, 영어 · noindex · 열리지 않는 쪽은 뺀다', async () => {
  const pages = {
    [`${site}/`]: page({ title: '홈 | SYNK', desc: '홈 설명 &lt;b&gt;' }),
    [`${site}/studio/`]: page({ title: '광고 <제작>', desc: '광고 설명 & 비용' }),
    [`${site}/guides/a/`]: page({ title: '가이드', desc: '' }),
    [`${site}/manual/`]: page({ title: '책', robots: 'noindex' }),
    [`${site}/check/`]: page({ title: 'Check', lang: 'en' }),
  };
  const locs = [[`${site}/`, '2026-12-10'], [`${site}/studio/`, '2026-12-13'], [`${site}/guides/a/`, '2026-12-09'],
    [`${site}/manual/`, '2026-12-10'], [`${site}/check/`, '2026-12-10'], [`${site}/en/studio/`, '2026-12-13'], [`${site}/gone/`, '2026-12-01']];
  const r = await makeRss({ site, fetchText: fakeSite(pages, locs) });
  assert.deepEqual(r.items.map((i) => i.link), [`${site}/studio/`, `${site}/`, `${site}/guides/a/`]);
  assert.deepEqual(r.skipped.map((s) => s.loc.slice(site.length)).sort(), ['/check/', '/gone/', '/manual/']);
  let items = 0;
  const parser = new SaxesParser();
  const titles = [];
  let inTitle = false;
  parser.on('opentag', (t) => { if (t.name === 'item') items++; inTitle = t.name === 'title'; });
  parser.on('text', (t) => { if (inTitle) titles.push(t); });
  parser.on('closetag', () => { inTitle = false; });
  parser.write(r.text).close();
  assert.equal(items, 3);
  assert.deepEqual(titles, ['SYNK', '광고 <제작>', '홈 | SYNK', '가이드']);
  assert.match(r.text, /<pubDate>Sun, 13 Dec 2026 00:00:00 \+0000<\/pubDate>/);
  assert.match(r.text, /<description>홈 설명 &lt;b&gt;<\/description>/);
  assert.doesNotMatch(r.text.split('<item>')[3], /<description>/, '설명 없는 쪽은 description을 비운다');
});

test('사이트맵이나 홈을 못 읽으면 멈춘다', async () => {
  await assert.rejects(makeRss({ site, fetchText: async () => ({ status: 500, text: '' }) }), /사이트맵/);
  const onlyMap = async (u) => (u.endsWith('sitemap.xml') ? { status: 200, text: sitemap([]) } : { status: 404, text: '' });
  await assert.rejects(makeRss({ site, fetchText: onlyMap }), /홈/);
});
