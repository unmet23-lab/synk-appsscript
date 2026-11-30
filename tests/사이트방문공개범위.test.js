'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { checkCandidate } = require('../tools/lib/사이트방문범위.js');
const counter = 'assets/v10/visit-count.js';
const manifest = 'site-visit-scope.json';
const script = '<script type="module" src="/assets/v10/visit-count.js?v=aa"></script>';
const xml = routes => '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' + routes.map(route => '<url><loc>https://synk.im' + route + '</loc></url>').join('') + '</urlset>';
function candidate(changes, previous = {}) {
  const current = { ...previous, ...changes };
  return checkCandidate({
    changed: new Map(Object.entries(changes).map(([s, v]) => [s, { 전: previous[s] || null, 후: v || null }])),
    read: k => current[k] ?? null,
    previous: k => previous[k] ?? null,
  }).map(err => err.이유);
}
const scope = (measured, excluded = [], retiredMeasured = []) => JSON.stringify({ version: 1, measured, excluded, retiredMeasured });
const old = { [counter]: 'module', [manifest]: scope(['/'], ['/privacy/']), 'sitemap.xml': xml(['/', '/privacy/']), 'index.html': script, 'privacy/index.html': '<main/>' };
test('new primary page is classified even when its sitemap link is forgotten', () => {
  assert.match(candidate({ 'studio/index.html': script }, old).join(), /studio/);
  assert.match(candidate({ 'en/studio/index.html': 'hello' }, old).join(), /studio/);
  assert.match(candidate({ 'sitemap.xml': xml(['/', '/privacy/', '/learn/drama/']) }, old).join(), /drama/);
  assert.deepEqual(candidate({ 'studio/index.html': script, 'sitemap.xml': xml(['/', '/studio/', '/privacy/']), [manifest]: scope(['/','/studio/'],['/privacy/']) }, old), []);
});
test('actual module installation and opt-out agree with the candidate HTML', () => {
  for (const fake of ['<!-- '+script+' -->', '<template>'+script+'</template>', script.replace('type="module"','type="text/plain"'),script.replace('src="/','src="https://not-synk.example/')]) {
    assert.match(candidate({ 'index.html': fake }, old).join(), /태그/);
  }
  assert.match(candidate({ 'privacy/index.html': script }, old).join(), /태그/);
  assert.match(candidate({ [counter]: null }, old).join(), /스크립트/);
});
test('removed scope does not erase history and old unrelated sites can still be previewed', () => {
  const until='2026-12-01T00:00:00.000Z';
  const prev = { ...old, 'sitemap.xml': xml(['/', '/studio/', '/privacy/']), [manifest]: scope(['/','/studio/'],['/privacy/']), 'studio/index.html':script };
  assert.match(candidate({ [manifest]:null }, prev).join(), /삭제/);
  assert.match(candidate({ [manifest]:scope(['/'],['/studio/','/privacy/']), 'studio/index.html':'closed' },prev).join(), /retiredMeasured/);
  assert.deepEqual(candidate({ [manifest]:scope(['/'],['/studio/','/privacy/'],[{path:'/studio/',until}]), 'studio/index.html':'closed' },prev),[]);
  assert.deepEqual(candidate({ 'index.html': 'a separate publication' }),[]);
});
test('browser URL resolution, script namespaces, malformed XML and end dates', () => {
  assert.match(candidate({ 'privacy/index.html': '<base href="/">' + script.replace('src="/assets','src="assets') },old).join(), /태그/);
  assert.match(candidate({ 'index.html': '<svg>'+script+'</svg>' },old).join(), /태그/);
  assert.ok(candidate({ 'sitemap.xml': xml(['/', '/privacy/']).replace('</urlset>','<url><loc>https://synk.im/privacy/</loc></urlset>') },old).length);
  assert.match(candidate({ 'a-new/deep/index.html': '<main/>' },old).join(), /분류|측정 또는 제외/);
  assert.match(candidate({ [manifest]: scope(['/'],['/privacy/'],[{path:'/old/',until:'2026-11-31T00:00:00Z'}]) },old).join(), /종료 시각/);
});

test('scope handles malformed structures and parser-time module addresses', () => {
  const known = xml(['/', '/privacy/']);
  for (const broken of [
    known.replace('<loc>https://synk.im/</loc>', '<x:loc xmlns:x="urn:other">https://synk.im/</x:loc>'),
    known.replace('</urlset>', '<group><url><loc>https://synk.im/not-classified/</loc></url></group></urlset>'),
    known.replace('<loc>https://synk.im/</loc>', '<loc><span>https://synk.im/</span></loc>'),
  ]) assert.ok(candidate({ 'sitemap.xml': broken }, old).length);
  assert.match(candidate({ 'privacy/index.html': '<base href="data:,ignored">'+script },old).join(),/태그/);
  assert.match(candidate({ 'privacy/index.html': '<table>'+script.replace('src="/assets','src="../assets')+'<base href="/a/b/"></table>' },old).join(),/태그/);
});

test('publish accepts one canonical collector whose address is independent of parser timing', () => {
  const nestedBases = '<table><tr><td><base href="/other/"></td></tr><base href="/"></table>';
  const absolute = script.replace('src="/assets', 'src="https://synk.im/assets');
  for (const html of [nestedBases + script, nestedBases + script.replace('src="/assets', 'src="assets'), script + absolute,
    script.replace('type="module"', 'type=" module "'), script.replace('type="module"', 'type="module" integrity="bad"')]) {
    assert.match(candidate({ 'index.html': html }, old).join(), /태그/);
  }
  assert.deepEqual(candidate({ 'index.html': nestedBases + absolute }, old), []);
  assert.match(candidate({ 'privacy/index.html': nestedBases + script.replace('src="/assets', 'src="assets') }, old).join(), /태그/);
  assert.match(candidate({ 'privacy/index.html': '<script type="module">import "/assets/v10/visit%2Dcount.js"</script>' }, old).join(), /태그/);
  const escapedImport = String.raw`<script type="module">import "/assets/v10/visit\u002dcount.js"</script>`;
  assert.match(candidate({ 'privacy/index.html': escapedImport }, old).join(), /태그/);
  assert.match(candidate({ 'privacy/index.html': script.replace('visit-count.js?v=aa', 'visit%2Dcount.js?%') }, old).join(), /태그/);
  assert.deepEqual(candidate({ 'privacy/index.html': '<h2 id="visit-count">방문 집계</h2>' }, old), []);
  assert.match(candidate({ 'New/index.html':'new' }, old).join(), /측정 또는 제외/);
  assert.deepEqual(candidate({ 'index.html': '<main>'+'<span></span>'.repeat(200_000)+'</main>'+script },old), []);
  const externalMetadata='<e:meta xmlns:e="urn:example">metadata</e:meta>';
  const extensible=xml(['/', '/privacy/']).replace('<url>',externalMetadata+'<url>');
  assert.deepEqual(candidate({ 'sitemap.xml': extensible }, old), []);
});
