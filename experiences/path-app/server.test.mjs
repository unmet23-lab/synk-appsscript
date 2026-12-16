import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import os from 'node:os';
import { mkdtemp, readFile, writeFile, rm, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { FONT_FILES, serve, createServer } from './server.mjs';

let server, root, port;
const html = '<!doctype html><html lang="ko"><title>PATH 시험</title><p>준비</p></html>';
const sha = bytes => createHash('sha256').update(bytes).digest('hex');

before(async () => {
  root = await mkdtemp(path.join(os.tmpdir(), 'synk-path-server-test-'));
  await Promise.all([
    writeFile(path.join(root, 'index.html'), html),
    writeFile(path.join(root, 'styles.css'), 'body { color: #123; }'),
    ...['app.mjs', 'state.mjs', 'content.mjs'].map(name => writeFile(path.join(root, name), `export const name = '${name}';`)),
    writeFile(path.join(root, '.env'), 'PRIVATE_FIXTURE'),
    writeFile(path.join(root, 'server.mjs'), 'PRIVATE_SERVER_FIXTURE'),
    mkdir(path.join(root, 'assets')),
  ]);
  await writeFile(path.join(root, 'assets', 'unlisted.txt'), 'PRIVATE_ASSET_FIXTURE');
  server = await serve({ port: 0, root });
  port = server.address().port;
});

after(async () => {
  if (server?.listening) {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
  if (root) {
    assert.equal(path.dirname(path.resolve(root)), path.resolve(os.tmpdir()));
    assert.match(path.basename(root), /^synk-path-server-test-/);
    await rm(root, { recursive: true, force: true });
  }
});

function request(target, { method = 'GET', headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname: '127.0.0.1', port, path: target, method, headers, agent: false }, res => {
      const chunks = [];
      res.on('data', chunk => chunks.push(chunk));
      res.once('error', reject);
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.once('error', reject);
    req.end();
  });
}

test('GET serves the root and index alias with static security headers', async () => {
  assert.equal(server.address().address, '127.0.0.1');
  for (const target of ['/', '/index.html', '/index.html?v=preview']) {
    const result = await request(target);
    assert.equal(result.status, 200);
    assert.equal(result.body.toString(), html);
    assert.equal(result.headers['content-type'], 'text/html; charset=utf-8');
    assert.equal(Number(result.headers['content-length']), Buffer.byteLength(html));
    assert.equal(result.headers['x-content-type-options'], 'nosniff');
    assert.equal(result.headers['cache-control'], 'no-store');
    assert.match(result.headers['content-security-policy'], /connect-src 'none'/);
    assert.match(result.headers['content-security-policy'], /frame-ancestors 'none'/);
    assert.equal(result.headers['access-control-allow-origin'], undefined);
  }
});

test('HEAD returns the GET metadata without a response body', async () => {
  const get = await request('/styles.css');
  const head = await request('/styles.css', { method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal(head.body.length, 0);
  for (const name of ['content-type', 'content-length', 'content-security-policy', 'x-content-type-options']) assert.equal(head.headers[name], get.headers[name]);
  const missing = await request('/missing.html', { method: 'HEAD' });
  assert.equal(missing.status, 404);
  assert.equal(missing.body.length, 0);
});

test('non-reading methods are rejected with the supported methods', async () => {
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']) {
    const result = await request('/index.html', { method });
    assert.equal(result.status, 405, method);
    assert.equal(result.headers.allow, 'GET, HEAD');
    assert.equal(result.headers['x-content-type-options'], 'nosniff');
  }
});

test('only named app modules, fonts and font licenses are served with their MIME types', async () => {
  for (const name of ['app.mjs', 'state.mjs', 'content.mjs']) {
    const result = await request(`/${name}`);
    assert.equal(result.status, 200, name);
    assert.equal(result.headers['content-type'], 'text/javascript; charset=utf-8');
    if (name === 'app.mjs') assert.match(result.body.toString(), /app\.mjs/);
    else assert.equal(result.body.toString(), `export const name = '${name}';`);
  }
  for (const [route, source] of Object.entries(FONT_FILES)) {
    const result = await request(route);
    const expected = await readFile(source);
    assert.equal(result.status, 200, route);
    assert.equal(sha(result.body), sha(expected), route);
    assert.equal(result.headers['content-type'], route.endsWith('.woff2') ? 'font/woff2' : 'text/plain; charset=utf-8');
  }
});

test('private files, dynamic endpoints and raw or encoded traversal are not routable', async () => {
  const targets = [
    '/.env', '/server.mjs', '/server.test.mjs', '/config.json', '/README.md', '/api/health', '/api/account-config',
    '/assets/', '/assets/unlisted.txt', '/styles.CSS', '/app.mjs/extra',
    '/./app.mjs', '/../app.mjs', '/assets/../app.mjs', '/assets/%2e%2e/app.mjs',
    '/%2e/app.mjs', '/%2e%2e/app.mjs', '/%252e%252e/app.mjs', '/assets%2f..%2fapp.mjs',
    '/assets\\..\\app.mjs', '/assets/%5c..%5capp.mjs', '//app.mjs', '/app%2emjs', '/%00', '/%ZZ',
  ];
  for (const target of targets) {
    const result = await request(target);
    assert.equal(result.status, 404, target);
    assert.equal(result.body.toString(), 'Not found\n', target);
    assert.equal(result.headers['x-content-type-options'], 'nosniff');
  }
});

test('an unrelated Host header cannot read the preview', async () => {
  const result = await request('/', { headers: { Host: `example.invalid:${port}` } });
  assert.equal(result.status, 403);
  assert.doesNotMatch(result.body.toString(), /준비/);
});

test('invalid ports fail before opening a listener', async () => {
  for (const invalid of [-1, 65536, 1.5, NaN]) await assert.rejects(serve({ port: invalid, root }), /PATH_APP_PORT/);
});

test('explicit local configuration is projected and its source filename remains private', async () => {
  const config = { version: 1, supabaseUrl: 'https://synthetic-auth.example/', supabasePublishableKey: 'sb_publishable_fixture',
    accountApiUrl: 'https://synthetic-account.example/', portalUrl: 'https://synk.im/id/',
    clients: { 'path-app': { clientId: 'fixture-path', redirectUri: 'http://127.0.0.1:4326/' }, care: { clientId: 'unrelated', redirectUri: 'https://synk.im/care/' } } };
  await writeFile(path.join(root, 'private-config.json'), JSON.stringify(config));
  const configured = createServer({ root, config });
  await new Promise(resolve => configured.listen(0, '127.0.0.1', resolve));
  try {
    const base = `http://127.0.0.1:${configured.address().port}`;
    const response = await fetch(base + '/config.json');
    assert.equal(response.status, 200);
    const publicConfig = await response.json();
    assert.deepEqual(Object.keys(publicConfig.clients), ['path-app']);
    assert.equal(publicConfig.clients['path-app'].clientId, 'fixture-path');
    assert.match(response.headers.get('content-security-policy'), /connect-src 'self' https:\/\/synthetic-auth.example https:\/\/synthetic-account.example/);
    assert.equal((await fetch(base + '/private-config.json')).status, 404);
    assert.equal((await fetch(base + '/account.mjs')).status, 404);
    assert.equal((await fetch(base + '/document.mjs')).status, 404);
  } finally { configured.closeAllConnections(); await new Promise(resolve => configured.close(resolve)); }
  await assert.rejects(serve({ root, port: 0, configPath: path.join(root, 'private-config.json') }), /registered port 4326/);
  assert.throws(() => createServer({ root, config: { ...config, supabasePublishableKey: 'sb_secret_should_never_be_served' } }));
});

test('the live jobs preview uses only the loopback API and does not enable real account access', async () => {
  let calls = 0;
  const payload = { ok: true, scope: 'synk-path-jobs', jobs: [], sources: [] };
  const preview = createServer({ root, previewJobs: async () => { calls++; return payload; } });
  await new Promise(resolve => preview.listen(0, '127.0.0.1', resolve));
  const api = '/functions/v1/synk-path?action=jobs';
  try {
    const base = `http://127.0.0.1:${preview.address().port}`;
    assert.equal((await fetch(`http://127.0.0.1:${port}` + api)).status, 404);
    assert.equal((await fetch(base + '/functions/v1/synk-path?action=translate')).status, 404);
    assert.equal((await fetch(base + api + '&action=jobs')).status, 404);
    assert.equal((await fetch(base + api, { method: 'POST' })).status, 405);
    assert.equal((await fetch(base + api, { method: 'HEAD' })).status, 405);
    assert.equal(calls, 0);
    const config = await fetch(base + '/config.json');
    assert.match(config.headers.get('content-security-policy'), /connect-src 'self';/);
    assert.deepEqual(await config.json(), { version: 1, accountApiUrl: base + '/', supabasePublishableKey: 'sb_publishable_local_path_jobs' });
    const response = await fetch(base + api);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('access-control-allow-origin'), null);
    assert.deepEqual(await response.json(), payload);
    assert.equal(calls, 1);
  } finally { preview.closeAllConnections(); await new Promise(resolve => preview.close(resolve)); }
});

test('the local entry bundles newly added safe dependencies without exposing arbitrary files', async () => {
  const fixture = await mkdtemp(path.join(os.tmpdir(), 'synk-path-server-test-'));
  let preview;
  try {
    await writeFile(path.join(fixture, 'index.html'), html);
    await writeFile(path.join(fixture, 'app.mjs'), "import { marker } from './live-ui.mjs'; globalThis.fixtureMarker = marker;");
    await writeFile(path.join(fixture, 'live-ui.mjs'), "export const marker = 'DEPENDENCY_WAS_BUNDLED';");
    preview = await serve({ root: fixture, port: 0 });
    const base = `http://127.0.0.1:${preview.address().port}`;
    const body = await (await fetch(base + '/app.mjs')).text();
    assert.match(body, /DEPENDENCY_WAS_BUNDLED/); assert.doesNotMatch(body, /import\s+.*from/);
    assert.equal((await fetch(base + '/live-ui.mjs')).status, 404);
  } finally {
    if (preview) { preview.closeAllConnections(); await new Promise(resolve => preview.close(resolve)); }
    assert.equal(path.dirname(path.resolve(fixture)), path.resolve(os.tmpdir()));
    assert.match(path.basename(fixture), /^synk-path-server-test-/);
    await rm(fixture, { recursive: true, force: true });
  }
});

test('승인된 대학 그림만 image/webp로 주고, 목록에 없는 그림은 주지 않는다', async () => {
  const { IMAGE_IDS, PROGRAMS } = await import('./study-data.mjs');
  for (const program of PROGRAMS) assert.ok(program.image === null || IMAGE_IDS.includes(program.image), program.id);
  const real = new URL('./assets/', import.meta.url);
  for (const id of IMAGE_IDS) {
    const bytes = await readFile(new URL(id + '.webp', real));
    assert.equal(bytes.subarray(0, 4).toString('latin1'), 'RIFF', id + ' is a real WebP file in the app assets');
    assert.ok(bytes.length < 300000, id + ' stays small');
    assert.equal((await request('/assets/' + id + '.webp')).status, 404, 'a missing file is not invented');
    await writeFile(path.join(root, 'assets', id + '.webp'), bytes);
    const result = await request('/assets/' + id + '.webp');
    assert.equal(result.status, 200, id);
    assert.equal(result.headers['content-type'], 'image/webp');
    assert.equal(sha(result.body), sha(bytes));
  }
  await writeFile(path.join(root, 'assets', 'univ-z.webp'), 'UNLISTED_IMAGE_FIXTURE');
  for (const target of ['/assets/univ-z.webp', '/assets/univ-a.png', '/assets/univ-a.webp/', '/assets/UNIV-A.webp']) assert.equal((await request(target)).status, 404, target);
});

test('화면 실사 그림(UI_IMAGES: 옛 히어로 9종과 C 겉의 사진 무대 22장)만 image/webp로 주고, 대학 과정 그림 목록과 섞지 않는다', async () => {
  const { UI_IMAGES } = await import('../../tools/prepare-path-app-public.mjs');
  const { IMAGE_IDS } = await import('./study-data.mjs');
  assert.deepEqual([...UI_IMAGES], [
    'assets/airport-vr.webp',
    'assets/cafe-vr.webp',
    'assets/campus-hero.webp',
    'assets/hotel-vr.webp',
    'assets/interview-study.webp',
    'assets/kbeauty-vr.webp',
    'assets/medical-vr.webp',
    'assets/path-airport-m.webp',
    'assets/path-airport.webp',
    'assets/path-ask-m.webp',
    'assets/path-ask.webp',
    'assets/path-cafe-m.webp',
    'assets/path-cafe.webp',
    'assets/path-campus-m.webp',
    'assets/path-campus.webp',
    'assets/path-docs-m.webp',
    'assets/path-docs.webp',
    'assets/path-interview-m.webp',
    'assets/path-interview.webp',
    'assets/path-jbnu-m.webp',
    'assets/path-jbnu.webp',
    'assets/path-jj-m.webp',
    'assets/path-jj.webp',
    'assets/path-jobs-m.webp',
    'assets/path-jobs.webp',
    'assets/path-visa-m.webp',
    'assets/path-visa.webp',
    'assets/path-wku-m.webp',
    'assets/path-wku.webp',
    'assets/startup-vr.webp',
    'assets/trade-vr.webp',
  ]);
  for (const name of UI_IMAGES) assert.ok(!IMAGE_IDS.includes(path.basename(name, '.webp')), name + ' is a UI scene, not a program image');
  const real = new URL('./', import.meta.url);
  for (const name of UI_IMAGES) {
    const bytes = await readFile(new URL(name, real));
    assert.equal(bytes.subarray(0, 4).toString('latin1'), 'RIFF', name + ' is a real WebP file');
    assert.equal(bytes.subarray(8, 12).toString('latin1'), 'WEBP', name);
    assert.equal((await request('/' + name)).status, 404, 'a missing file is not invented');
    await writeFile(path.join(root, name), bytes);
    const result = await request('/' + name);
    assert.equal(result.status, 200, name);
    assert.equal(result.headers['content-type'], 'image/webp');
    assert.equal(sha(result.body), sha(bytes));
  }
  assert.equal((await request('/assets/jelly-study.webp')).status, 404, 'the retired jelly sticker is no longer routed');
});

test('the preview serves the same study feed that the public bundle ships for the study-abroad page', async () => {
  const { homeFeed } = await import('./home-feed.mjs');
  const { PROGRAMS, programsFor } = await import('./study-data.mjs');
  const get = await request('/home-feed.json');
  assert.equal(get.status, 200);
  assert.equal(get.headers['content-type'], 'application/json; charset=utf-8');
  const feed = JSON.parse(get.body.toString('utf8'));
  assert.deepEqual(feed, JSON.parse(JSON.stringify(homeFeed(programsFor(PROGRAMS, true)))));
  assert.ok(feed.programs.length && feed.programs.every(program => !PROGRAMS.find(p => p.id === program.id).example), 'example programs stay out');
  assert.equal((await request('/home-feed.mjs')).status, 404, 'the module itself is not routed');
  // 다 지은 묶음 폴더를 주면 앱과 홈 자료가 같은 묶음의 것이다(이 저장소의 과정 자료와 달라도)
  const candidate = '{"version":1,"oldest":"2027-01-12","same":true,"programs":[{"id":"candidate-ug"}]}\n';
  await writeFile(path.join(root, 'home-feed.json'), candidate);
  try {
    const result = await request('/home-feed.json');
    assert.deepEqual([result.status, result.headers['content-type'], result.body.toString('utf8')], [200, 'application/json; charset=utf-8', candidate]);
  } finally { await rm(path.join(root, 'home-feed.json')); }
  // 다 지은 묶음(명세가 있는 폴더)에 홈 자료가 없거나 읽지 못하면 작업본의 자료로 메우지 않는다(4차 교차 검수 GA2)
  await writeFile(path.join(root, 'build-manifest.json'), '{"version":1}\n');
  try {
    assert.equal((await request('/home-feed.json')).status, 404, '빠진 파일이 드러난다');
    await mkdir(path.join(root, 'home-feed.json'));
    assert.equal((await request('/home-feed.json')).status, 500, '읽지 못하면 오류다');
  } finally { await rm(path.join(root, 'home-feed.json'), { recursive: true, force: true }); await rm(path.join(root, 'build-manifest.json'), { force: true }); }
  // 명세를 읽지 못해 다 지은 묶음인지 모를 때도 작업본 자료로 메우지 않는다(5차 교차 검수 GA2)
  await mkdir(path.join(root, 'build-manifest.json'));
  try {
    const result = await request('/home-feed.json');
    assert.deepEqual([result.status, result.body.toString('utf8')], [500, 'The study feed could not be read\n']);
  } finally { await rm(path.join(root, 'build-manifest.json'), { recursive: true, force: true }); }
  assert.equal((await request('/home-feed.json')).status, 200, '명세가 없는 앱 폴더면 다시 작업본 자료로 짓는다');
});
