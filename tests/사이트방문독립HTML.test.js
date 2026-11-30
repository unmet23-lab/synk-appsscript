'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { checkCandidate } = require('../tools/lib/사이트방문범위.js');
const tracker = '<script type="module" src="/assets/v10/visit-count.js"></script>';
const manifestFile = 'site-visit-scope.json';
const scope = (measured, excluded = [], retiredMeasured = []) => JSON.stringify({version: 1, measured, excluded, retiredMeasured});
const sitemap = routes => '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
  routes.map(route => '<url><loc>https://synk.im' + route + '</loc></url>').join('') + '</urlset>';
const baseline = {
  [manifestFile]: scope(['/']),
  'sitemap.xml': sitemap(['/']),
  'assets/v10/visit-count.js': 'module source',
  'index.html': tracker,
};
function check(changes, before = baseline) {
  const now = {...before, ...changes};
  return checkCandidate({
    changed: new Map(Object.entries(changes).map(([file, value]) => [file, {전: before[file] ?? null, 후: value}])),
    read: file => now[file] ?? null,
    previous: file => before[file] ?? null,
  }).map(error => error.이유);
}

test('unlisted standalone pages require a classification, declaration or exact verification file', () => {
  for (const file of ['promo.html', 'landing/event.htm', 'section/index.htm']) {
    assert.match(check({[file]: '<title>행사</title>'}).join(), /독립 HTML/);
  }
  const mark = '<meta name="synk-visit-scope" content="excluded">';
  assert.deepEqual(check({'tools/calculator.html': mark + '<title>도구</title>'}), []);
  assert.ok(check({'old-offer.html': '<meta http-equiv="refresh" content="0;url=https://">'}).length);
  assert.ok(check({'old-offer.html': '<meta http-equiv="refresh" content="0;url=#top">'}).length);
  const moved = '<meta http-equiv="refresh" content="0; url=/offer/">';
  assert.ok(check({'old-offer.html': moved}).length);
  assert.deepEqual(check({'old-offer.html': mark + moved}), []);
  assert.deepEqual(check({'private-tool/index.html': mark + '<title>내 도구</title>'}), []);
  const previous = {...baseline, 'private-tool.html': mark + '<title>내 도구</title>'};
  assert.ok(check({'private-tool.html': '<title>리뉴얼 소개</title>'}, previous).length);
  assert.deepEqual(check({'googleabc123.html': 'google-site-verification: googleabc123.html'}), []);
  assert.ok(check({'googleabc123.html': '<title>캠페인</title>'}).length);
  assert.ok(check({'tools/calculator.html': mark + tracker}).length);
});

test('measured and excluded standalone pages keep their published filenames', () => {
  const measured = ['/', '/promo.html', '/landing/event.htm', '/section/index.htm', '/_guide/-offer.html'];
  const excluded = ['/tools/checkout.html'];
  const pages = {'_guide/-offer.html': tracker, 'promo.html': tracker, 'landing/event.htm': tracker, 'section/index.htm': tracker, 'tools/checkout.html': '<title>개인 도구</title>'};
  const add = {...pages, [manifestFile]: scope(measured, excluded), 'sitemap.xml': sitemap([...measured, ...excluded])};
  assert.deepEqual(check(add), []);
  const before = {...baseline, ...add};
  assert.ok(check({'promo.html': null}, before).length);
  assert.ok(check({'landing/event.htm': '<title>비어 있음</title>'}, before).length);
  assert.ok(check({'tools/checkout.html': tracker}, before).length);
  assert.ok(check({[manifestFile]: scope(measured), 'sitemap.xml': sitemap(measured)}, before).length);
  assert.deepEqual(check({[manifestFile]: scope(measured), 'sitemap.xml': sitemap(measured), 'tools/checkout.html': null}, before), []);
  for (const alias of ['/index.html', '/section/index.html', '/file.htm?x=1', '/promo.html#fragment', '/'+ 'a'.repeat(76) +'.html']) {
    assert.ok(check({[manifestFile]: scope(['/', alias])}).length);
  }
  assert.ok(check({[manifestFile]: scope(['/', '/promo.html'], ['/promo.html'])}).length);
});

test('historical standalone cutoff stays fixed after a page closes', () => {
  const retired = [{path: '/promo.html', until: '2026-11-30T07:50:51.000Z'}];
  const before = {...baseline, 'promo.html': tracker, [manifestFile]: scope(['/', '/promo.html'])};
  const close = {'promo.html': null, [manifestFile]: scope(['/'], [], retired)};
  assert.deepEqual(check(close, before), []);
  const previous = {...before, ...close};
  assert.ok(check({[manifestFile]: scope(['/'])}, previous).length);
  assert.ok(check({[manifestFile]: scope(['/'], [], [{...retired[0], until: '2026-12-01T00:00:00Z'}])}, previous).length);
});

test('ordinary nested documents and in-page navigation do not establish a collector for the outer page', () => {
  const frame = body => '<iframe srcdoc="' + body.replaceAll('"', '&quot;') + '"></iframe>';
  assert.ok(check({'index.html': frame(tracker)}).length);
  assert.deepEqual(check({'index.html': frame('<base href="/help/"><p>안내</p>') + tracker}), []);
  const before = {...baseline, [manifestFile]: scope(['/'], ['/about/']), 'about/index.html': '<main></main>'};
  assert.deepEqual(check({'about/index.html': '<a href="#visit-count">방문 집계</a>'}, before), []);
});
