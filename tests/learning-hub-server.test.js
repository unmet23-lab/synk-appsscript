'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
test('local account entry serves only reviewed public files, never its build sources or dependencies', async () => {
  const { targetFor } = await import('../experiences/learning-hub/server.mjs');
  for (const p of ['/', '/synk-account/', '/synk-account/platform.html', '/synk-account/platform.css', '/synk-account/dist/platform.js', '/synk-account/assets/synk-logo.svg', '/synk-account/client.html?product=world', '/synk-account/preview.html', '/synk-account/config.json', '/synk-account/dist/client.js', '/synk-account/assets/slab-coral-long.webp', '/synk-account/src/core.mjs']) assert.ok(targetFor(p), p);
  for (const p of ['/synk-account/package.json', '/synk-account/config.example.json', '/synk-account/build-manifest.json', '/synk-account/src/unknown.mjs', '/synk-account/node_modules/anything/index.js', '/synk-account/dist/unknown.js', '/synk-account/../../Code.js', '/synk-account/%2eenv', '/learning-hub/qa/result.json']) assert.equal(targetFor(p), null, p);
});
test('the sign-in screens find every stylesheet, font and bundle they name', async () => {
  const fs = require('node:fs'), path = require('node:path'), { targetFor } = await import('../experiences/learning-hub/server.mjs');
  for (const [page, sheet] of [['index.html', 'id.css'], ['client.html', 'client.css']]) {
    const read = name => fs.readFileSync(path.join(__dirname, '../experiences/synk-account', name), 'utf8');
    const asked = [...read(sheet).matchAll(/url\('\.\/(assets\/[\w.-]+\.woff2)'\)/g), ...read(page).matchAll(/\bsrc="\.\/(dist\/[\w.-]+)/g)].map(([, file]) => file);
    asked.push(...[...read(page).matchAll(/<link\b[^>]*\bhref="\.\/([\w./-]+\.css)/g)].map(([, file]) => file));
    assert.ok(asked.length > 2 && asked.includes(sheet), page);
    assert.deepEqual(asked.filter(file => !targetFor('/synk-account/' + file)), [], `${page}: server.mjs의 accountPublic에 더한다`);
  }
});
test('local root opens the platform while the learning hub remains directly available', async () => {
  const { createServer } = await import('../experiences/learning-hub/server.mjs');
  const server = createServer();await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try { const base = `http://127.0.0.1:${server.address().port}`;
    const entry = await fetch(base, { redirect: 'manual' });assert.equal(entry.status, 302);assert.equal(entry.headers.get('location'), '/synk-account/platform.html');
    for (const path of ['/synk-account/platform.html', '/synk-account/dist/platform.js', '/learning-hub/']) {
      const response = await fetch(base + path);
      assert.equal(response.status, 200);
      await response.arrayBuffer();
    }
  } finally { await new Promise(resolve => server.close(resolve)); }
});
