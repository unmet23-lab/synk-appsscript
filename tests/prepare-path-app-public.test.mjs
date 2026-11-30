import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash, randomUUID } from 'node:crypto';
import { preparePathAppPublic, validatePathConfig, bundlePathApp, PATH_PUBLIC_URL } from '../tools/prepare-path-app-public.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TEMP = path.join(ROOT, '.tmp', 'path-public-test-' + randomUUID());
const fixture = path.join(TEMP, 'workspace');
const app = path.join(fixture, 'experiences/path-app');
const account = path.join(fixture, 'experiences/synk-account/src');
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const config = () => ({ version: 1, supabaseUrl: 'https://synthetic-auth.example/', supabasePublishableKey: 'sb_publishable_synthetic',
  accountApiUrl: 'https://synthetic-account.example/', portalUrl: 'https://synk.im/id/',
  clients: { 'path-app': { clientId: 'path-app-fixture', redirectUri: PATH_PUBLIC_URL }, path: { clientId: 'unrelated-path', redirectUri: 'https://synk.im/path/' } } });
const output = () => path.join(fixture, '.tmp', 'out-' + randomUUID());
let built;

before(async () => {
  await fs.mkdir(app, { recursive: true }); await fs.mkdir(account, { recursive: true });
  await fs.writeFile(path.join(app, 'app.mjs'), "import { start } from './account.mjs'; import { marker } from './future-ui.mjs'; globalThis.fixture = marker; start();");
  await fs.writeFile(path.join(app, 'account.mjs'), "export { start } from '../synk-account/src/product-account.mjs';");
  await fs.writeFile(path.join(app, 'future-ui.mjs'), "export const marker = 'NEW_DEPENDENCY_INCLUDED';");
  await fs.writeFile(path.join(account, 'product-account.mjs'), "export async function start(){ const core = await import('./core.mjs'); return core.value; }");
  await fs.writeFile(path.join(account, 'core.mjs'), "export const value = 'DYNAMIC_CORE_INCLUDED';");
  await fs.writeFile(path.join(app, 'index.html'), '<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="styles.css"><script type="module" src="app.mjs"></script></head><body><div id="app"></div></body></html>');
  await fs.writeFile(path.join(app, 'styles.css'), "@font-face{font-family:SUIT;src:url('/assets/SUIT-Variable.woff2')} body{color:#123}");
  await fs.writeFile(path.join(app, '.env'), 'DO_NOT_SHIP_SECRET_FIXTURE');
  await fs.writeFile(path.join(app, 'server.mjs'), 'DO_NOT_SHIP_SERVER_FIXTURE');
  for (const name of ['SUIT/SUIT-Variable.woff2', '플랫폼_웹/InterTight-Regular.woff2', 'SUIT/LICENSE_OFL.txt', 'InterTight/OFL.txt', '플랫폼_웹/InterTight-Medium.woff2', '플랫폼_웹/InterTight-SemiBold.woff2', '플랫폼_웹/DMMono-Medium.woff2', 'DM_Mono/OFL.txt']) {
    const target = path.join(fixture, 'docs/브랜드_폰트', name);
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.copyFile(path.join(ROOT, 'docs/브랜드_폰트', name), target);
  }
  // 화면 꾸밈 그림(UI_IMAGES)은 앱 폴더의 승인된 파일을 그대로 싣는다.
  await fs.mkdir(path.join(app, 'assets'), { recursive: true });
  await fs.copyFile(path.join(ROOT, 'experiences/path-app/assets/jelly-study.webp'), path.join(app, 'assets/jelly-study.webp'));
  built = await preparePathAppPublic({ root: fixture, out: output(), config: config() });
});

after(async () => {
  const actual = await fs.realpath(TEMP), workspace = await fs.realpath(ROOT);
  assert.ok(actual.startsWith(path.join(workspace, '.tmp') + path.sep));
  assert.match(path.basename(actual), /^path-public-test-/);
  await fs.rm(actual, { recursive: true, force: true });
});

test('one bundled entry includes newly named app modules and the literal dynamic account core', async () => {
  const js = await fs.readFile(path.join(built.output, 'app.mjs'), 'utf8');
  assert.match(js, /NEW_DEPENDENCY_INCLUDED/); assert.match(js, /DYNAMIC_CORE_INCLUDED/);
  assert.doesNotMatch(js, /\bimport\s*\(/);
  assert.equal(built.manifest.files.filter(file => /\.(?:mjs|js)$/.test(file.name)).length, 1);
  assert.ok(built.manifest.sourceFiles.some(file => file.file.endsWith('/future-ui.mjs')));
  assert.ok(built.manifest.sourceFiles.some(file => file.file.endsWith('/core.mjs')));
  for (const source of built.manifest.sourceFiles) assert.equal(sha(await fs.readFile(path.join(fixture, source.file))), source.sha256);
  for (const file of built.manifest.files) {
    const bytes = await fs.readFile(path.join(built.output, file.name));
    assert.equal(sha(bytes), file.sha256); assert.equal(bytes.length, file.bytes);
    assert.doesNotMatch(file.name, /server|\.env|test/);
  }
  assert.deepEqual(built.manifest.limitations, { registrationVerified: false, realLoginVerified: false, browserVerified: false, deployed: false });
});

test('public config contains only PATH identity and HTML uses fixed CSP and hashed relative entries', async () => {
  const publicConfig = JSON.parse(await fs.readFile(path.join(built.output, 'config.json')));
  assert.deepEqual(Object.keys(publicConfig.clients), ['path-app']);
  assert.equal(publicConfig.clients['path-app'].redirectUri, PATH_PUBLIC_URL);
  assert.deepEqual(publicConfig.authorizationClients, [{ product: 'platform', clientId: 'path-app-fixture', redirectUris: [PATH_PUBLIC_URL] }]);
  const html = await fs.readFile(path.join(built.output, 'index.html'), 'utf8');
  assert.equal([...html.matchAll(/<script\b/g)].length, 1);
  assert.match(html, /script-src 'self'; style-src 'self'/);
  assert.match(html, /connect-src 'self' https:\/\/synthetic-auth.example https:\/\/synthetic-account.example/);
  assert.doesNotMatch(html, /unsafe-inline|unsafe-eval/);
  for (const [, name, hash] of html.matchAll(/(?:src|href)="\.\/([^"?]+)\?v=([a-f0-9]+)"/g)) assert.equal(sha(await fs.readFile(path.join(built.output, name))), hash);
  assert.match(await fs.readFile(path.join(built.output, 'styles.css'), 'utf8'), /url\('\.\/assets\/SUIT-Variable\.woff2'\)/);
  for (const name of ['SUIT-LICENSE.txt', 'InterTight-LICENSE.txt', 'DMMono-LICENSE.txt']) assert.match(await fs.readFile(path.join(built.output, 'assets', name), 'utf8'), /SIL OPEN FONT LICENSE/i);
});

test('wrong callbacks, reused clients and secret configuration are refused before output', async () => {
  const invalid = [];
  for (const target of ['https://synk.im/path/', 'http://127.0.0.1:4326/', 'https://elsewhere.example/path/app/', 'https://synk.im/a/../path/app/', PATH_PUBLIC_URL + '?code=x']) {
    const value = config(); value.clients['path-app'].redirectUri = target; invalid.push({ config: value, targetUrl: target });
  }
  invalid.push({ config: { ...config(), supabasePublishableKey: 'sb_secret_never_publish' } });
  invalid.push({ config: { ...config(), supabasePublishableKey: 'e30.' + Buffer.from('{"role":"service_role"}').toString('base64url') + '.signature' } });
  invalid.push({ config: { ...config(), accountApiUrl: 'https://synthetic-account.example/?token=private' } });
  invalid.push({ config: { ...config(), clientSecret: 'never-copy' } });
  const nested = config(); nested.clients['path-app'].clientSecret = 'never-copy'; invalid.push({ config: nested });
  const reused = config(); reused.clients.path.clientId = reused.clients['path-app'].clientId; invalid.push({ config: reused });
  for (const options of invalid) {
    const out = output();
    await assert.rejects(preparePathAppPublic({ root: fixture, out, ...options }));
    await assert.rejects(fs.access(out), /ENOENT/);
  }
  const local = config(); local.clients['path-app'].redirectUri = 'http://127.0.0.1:4326/';
  assert.equal(validatePathConfig(local, { local: true, targetUrl: 'http://127.0.0.1:4326/' }).clients['path-app'].redirectUri, 'http://127.0.0.1:4326/');
  assert.throws(() => validatePathConfig(local, { local: true, targetUrl: 'http://127.0.0.1:9999/' }));
});

test('existing, traversed, external and linked output directories cannot be overwritten', async () => {
  await assert.rejects(preparePathAppPublic({ root: fixture, out: built.output, config: config() }), /already exists/);
  for (const out of [fixture, path.join(fixture, 'not-tmp'), path.join(fixture, '.tmp', '..', 'escape'), path.join(TEMP, 'outside')])
    await assert.rejects(preparePathAppPublic({ root: fixture, out, config: config() }), /inside the workspace .tmp/);
  const outside = path.join(TEMP, 'linked-target'); await fs.mkdir(outside);
  const link = path.join(fixture, '.tmp', 'link'); await fs.symlink(outside, link, 'junction');
  await assert.rejects(preparePathAppPublic({ root: fixture, out: path.join(link, 'candidate'), config: config() }), /directory link/);
  assert.deepEqual(await fs.readdir(outside), []);
});

test('dependency graph rejects private modules and dependencies outside both allowed source roots', async () => {
  const graph = path.join(TEMP, 'graph'); await fs.mkdir(graph);
  await fs.writeFile(path.join(graph, 'server.mjs'), 'export const value = 1;');
  await fs.writeFile(path.join(TEMP, 'outside.mjs'), 'export const value = 1;');
  for (const dependency of ['./server.mjs', '../outside.mjs']) {
    await fs.writeFile(path.join(graph, 'app.mjs'), `import { value } from '${dependency}'; globalThis.fixture = value;`);
    await assert.rejects(bundlePathApp({ root: fixture, appRoot: graph }), /outside the PATH source allowlist/);
  }
  await fs.writeFile(path.join(graph, 'app.mjs'), 'globalThis.openModule = name => import(name);');
  await assert.rejects(bundlePathApp({ root: fixture, appRoot: graph }), /complete module graph/);
});

test('public images: example programs ship no image, real programs ship only approved images', async () => {
  const { publicImages } = await import('../tools/prepare-path-app-public.mjs');
  const { PROGRAMS } = await import('../experiences/path-app/study-data.mjs');
  assert.deepEqual(publicImages(PROGRAMS.filter(program => program.example)), []);
  assert.deepEqual(built.manifest.files.filter(file => file.name.endsWith('.webp')).map(file => file.name), ['assets/jelly-study.webp'], 'the current all-example data adds no university image; only the approved UI jelly ships');
  const real = PROGRAMS.map(program => ({ ...program, example: false }));
  assert.deepEqual(publicImages(real), ['assets/univ-a.webp', 'assets/univ-b.webp', 'assets/univ-c.webp']);
  assert.deepEqual(publicImages([real[0], real[0]]), ['assets/univ-a.webp']);
  assert.throws(() => publicImages([{ ...real[0], image: '../secret' }]), /Unapproved PATH image/);
});

test('channel posts are checked before any public bundle is made', async () => {
  const { checkChannelData } = await import('../tools/prepare-path-app-public.mjs');
  const { POSTS } = await import('../experiences/path-app/channel-data.mjs');
  assert.equal(checkChannelData(), true);
  const first = POSTS[0];
  assert.throws(() => checkChannelData([{ ...first, source: { ...first.source, url: 'http://example.com/' } }, ...POSTS.slice(1)]), /Invalid channel data/, 'a post without an https source stops the bundle');
  assert.throws(() => checkChannelData([{ ...first, points: first.points.slice(0, 2) }, ...POSTS.slice(1)]), /Invalid channel data/);
  assert.throws(() => checkChannelData([first, first]), /Invalid channel data/, 'duplicate post ids stop the bundle');
  // 손 글이 공개판에 없는 예시 과정을 가리키면 묶음을 만들지 않는다(카본 A1).
  const { PROGRAMS } = await import('../experiences/path-app/study-data.mjs');
  const example = PROGRAMS.find((p) => p.example);
  assert.ok(example, 'there is an example program to point at');
  const toExample = { ...first, id: 'points-at-example', forYou: 'program', programId: example.id, dates: [] };
  assert.throws(() => checkChannelData([toExample, ...POSTS]), /Invalid channel data: post program/);
});

test('docs data for 「내 길」 is checked before any public bundle is made', async () => {
  const { checkDocsData } = await import('../tools/prepare-path-app-public.mjs');
  const { PROGRAM_DOCS, VISA_DOCS } = await import('../experiences/path-app/docs-data.mjs');
  assert.equal(checkDocsData(), true);
  const ug = PROGRAM_DOCS['jbnu-ug'];
  assert.throws(() => checkDocsData({ ...PROGRAM_DOCS, 'jbnu-ug': { ...ug, source: { ...ug.source, url: 'http://example.com/' } } }), /Invalid docs data/, 'a non-https source stops the bundle');
  assert.throws(() => checkDocsData({ ...PROGRAM_DOCS, 'jbnu-ug': { ...ug, checkedAt: undefined } }), /Invalid docs data/);
  assert.throws(() => checkDocsData({ ...PROGRAM_DOCS, 'not-shipped': ug }), /Invalid docs data: unknown program/, 'docs for a program the bundle does not carry');
  assert.throws(() => checkDocsData({ ...PROGRAM_DOCS, 'jbnu-ug': { ...ug, docs: [...ug.docs, ug.docs[0]] } }), /Invalid docs data/, 'duplicate doc ids');
  assert.throws(() => checkDocsData(PROGRAM_DOCS, { ...VISA_DOCS, 'D-2': { ...VISA_DOCS['D-2'], docs: [] } }), /Invalid docs data/);
});

test('뒷걸음 검사: 공개본보다 이른 확인일로 지은 묶음은 멈추고, 같거나 늦으면 통과한다(자료갱신 설계 검토 D4)', async () => {
  const { checkNoRegression } = await import('../tools/prepare-path-app-public.mjs');
  const items = [{ id: 'finance-d2-local', checkedAt: '2026-11-27' }, { id: 'work24', checkedAt: '2026-11-27' }, { id: 'new-item', checkedAt: '2026-11-27' }];
  // esbuild 묶음은 따옴표를 큰따옴표로 바꾼다
  const live = (a, b) => `const R = [{ id: "finance-d2-local", kind: "finance", checkedAt: "${a}" }];\nconst L = [{ id: "work24", url: "https://www.work24.go.kr/", checkedAt: "${b}" }];`;
  assert.deepEqual(checkNoRegression(live('2026-11-27', '2026-11-21'), items), { compared: 2 });
  assert.throws(() => checkNoRegression(live('2026-11-28', '2026-11-21'), items), /backwards.*finance-d2-local 2026-11-27 < 2026-11-28/);
  assert.deepEqual(checkNoRegression('nothing here', items), { compared: 0 }, '공개본에 없는 항목은 견주지 않는다');
  const now = checkNoRegression(live('2026-01-01', '2026-01-01'));
  assert.ok(now.compared >= 2, '기본 항목 목록은 지금 자료 전체(공식 안내 포함)');
});
