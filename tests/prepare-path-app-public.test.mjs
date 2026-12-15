import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash, randomUUID } from 'node:crypto';
import { preparePathAppPublic, validatePathConfig, bundlePathApp, PATH_PUBLIC_URL, UI_IMAGES } from '../tools/prepare-path-app-public.mjs';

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

const selectPrograms = 'export const programsFor = programs => programs.filter(p => !p.example);';
const tableModules = {
  'study-data.mjs': 'export const PROGRAMS = [], RULES = []; ' + selectPrograms,
  'docs-data.mjs': `export const PROGRAM_DOCS = Object.create(null), VISA_DOCS = {}, TRANSLATE_DOCS = {};
    if (typeof window === 'undefined' && ![Object.prototype, Array.prototype].every(Object.isFrozen))
      throw Error('Candidate evaluation requires stable record prototypes');`,
  'channel-data.mjs': 'export const CHANNELS = [], POSTS = []; export const allPosts = (_programs, posts = POSTS) => posts;',
  'content.mjs': 'export const OFFICIAL_LINKS = [];'
};

function tableImports(exclude) {
  const files = Object.keys(tableModules).filter(name => name !== exclude);
  const imports = files.map((name, i) => `import * as table${i} from './${name}';`);
  return [...imports, `window.fixtureTables = [${files.map((_, i) => 'table' + i).join(', ')}];`].join('\n');
}

before(async () => {
  await fs.mkdir(app, { recursive: true }); await fs.mkdir(account, { recursive: true });
  for (const [name, source] of Object.entries(tableModules)) await fs.writeFile(path.join(app, name), source);
  await fs.writeFile(path.join(app, 'app.mjs'), tableImports() + "\nimport { start } from './account.mjs'; import { marker } from './future-ui.mjs'; globalThis.fixture = marker; start();");
  await fs.writeFile(path.join(app, 'account.mjs'), "export { start } from '../synk-account/src/product-account.mjs';");
  await fs.writeFile(path.join(app, 'future-ui.mjs'), "export const marker = 'NEW_DEPENDENCY_INCLUDED';");
  await fs.writeFile(path.join(account, 'product-account.mjs'), "export async function start(){ const core = await import('./core.mjs'); return core.value; }");
  await fs.writeFile(path.join(account, 'core.mjs'), "export const value = 'DYNAMIC_CORE_INCLUDED';");
  const seo = (await fs.readFile(path.join(ROOT, 'experiences/path-app/index.html'), 'utf8'))
    .match(/<link rel="canonical".*?>|<script type="application\/ld\+json">.*?<\/script>/gs).join('\n');
  await fs.writeFile(path.join(app, 'index.html'), '<!doctype html><html><head><meta charset="utf-8">' + seo + '<link rel="stylesheet" href="styles.css"><script type="module" src="app.mjs"></script></head><body><div id="app"></div></body></html>');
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
  for (const name of UI_IMAGES) await fs.copyFile(path.join(ROOT, 'experiences/path-app', name), path.join(app, name));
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
  assert.equal([...html.matchAll(/<script\b/g)].length, 2);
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
  assert.deepEqual(built.manifest.files.filter(file => file.name.endsWith('.webp')).map(file => file.name), [...UI_IMAGES], 'the current all-example data adds no university image; only the approved UI hero scenes ship');
  assert.deepEqual([...UI_IMAGES], [
    'assets/airport-vr.webp',
    'assets/cafe-vr.webp',
    'assets/campus-hero.webp',
    'assets/hotel-vr.webp',
    'assets/interview-study.webp',
    'assets/kbeauty-vr.webp',
    'assets/medical-vr.webp',
    'assets/startup-vr.webp',
    'assets/trade-vr.webp',
  ]);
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

async function createCandidate(name) {
  const root = path.join(TEMP, name);
  const candidateApp = path.join(root, 'experiences/path-app');
  await fs.cp(path.join(fixture, 'experiences'), path.join(root, 'experiences'), { recursive: true });
  await fs.cp(path.join(fixture, 'docs'), path.join(root, 'docs'), { recursive: true });
  await fs.writeFile(path.join(candidateApp, 'app.mjs'), tableImports());
  const build = (out, publicApp) => preparePathAppPublic({ root, config: config(), out: path.join(root, '.tmp', out), publicApp });
  return { root, candidateApp, build };
}

// 공개본의 날짜 판독기가 읽는 실제 원본 꼴(id: '…', checkedAt: '…')이다.
function rowLiteral({ id, checkedAt, ...fields }) {
  const checked = checkedAt === undefined ? '' : `checkedAt: ${JSON.stringify(checkedAt)}, `;
  return `{ id: ${JSON.stringify(id)}, ${checked}...${JSON.stringify(fields)} }`;
}

test('후보 진입점이 읽는 비용 표를 매번 검사하고 그 자료로 확인일과 대학 그림을 정한다', async () => {
  const { PROGRAMS, RULES } = await import('../experiences/path-app/study-data.mjs');
  const { root, candidateApp, build } = await createCandidate('candidate-workspace');
  const program = { ...structuredClone(PROGRAMS.find(p => p.id === 'jbnu-ug')),
    id: 'candidate-ug', name: { ko: '시험 과정', en: 'Candidate program' }, checkedAt: '2027-01-12', image: 'univ-a' };
  const rounds = program.applyRounds;
  delete program.applyRounds;
  delete program.afterApply; // 원서를 낸 뒤의 일정은 접수 차수에 매달려 있다.
  const rule = RULES.find(r => r.kind === 'finance' && r.visa === program.visa && r.region === program.region);
  const rowsFile = path.join(candidateApp, 'candidate-rows.mjs');
  const writeRow = p => fs.writeFile(rowsFile, `export const PROGRAMS = [${rowLiteral(p)}];\n`);
  await fs.copyFile(path.join(ROOT, 'experiences/path-app/assets/univ-a.webp'), path.join(candidateApp, 'assets/univ-a.webp'));
  // 표 원본만 바꾼다. 진입점과 재수출 모듈은 모든 빌드에서 바이트까지 같다.
  await fs.writeFile(path.join(candidateApp, 'study-data.mjs'), `export { PROGRAMS } from './candidate-rows.mjs';\nexport const RULES = [${rowLiteral(rule)}];\n${selectPrograms}`);
  await writeRow(program);
  const first = await build('first');
  const live = await fs.readFile(path.join(first.output, 'app.mjs'), 'utf8');
  assert.match(live, /candidate-ug/);
  assert.ok(first.manifest.files.some(f => f.name === 'assets/univ-a.webp'));
  const sourceName = 'experiences/path-app/candidate-rows.mjs';
  assert.equal(first.manifest.sourceFiles.find(f => f.file === sourceName).sha256, sha(await fs.readFile(rowsFile)));

  for (const [remove, expected] of [
    [p => delete p.periods.tuition, /annual cost period/],
    [p => delete p.periods.won, /period/i],
    [p => delete p.source, /source/],
    [p => delete p.checkedAt, /source/],
  ]) {
    const invalid = structuredClone(program);
    remove(invalid);
    await writeRow(invalid);
    await assert.rejects(build('rebuilt', live), expected);
    await assert.rejects(fs.access(path.join(root, '.tmp/rebuilt')), { code: 'ENOENT' });
  }

  await writeRow({ ...program, checkedAt: '2027-01-11' });
  await assert.rejects(build('rebuilt', live), /backwards.*candidate-ug 2027-01-11 < 2027-01-12/);
  await writeRow({ ...program, checkedAt: '2027-01-13', image: null });
  const rebuilt = await build('rebuilt', live);
  assert.equal(rebuilt.manifest.regression.compared, 2);
  assert.deepEqual(rebuilt.manifest.files.filter(f => f.name.endsWith('.webp')).map(f => f.name), [...UI_IMAGES]);
  assert.equal(rebuilt.manifest.sourceFiles.find(f => f.file === sourceName).sha256, sha(await fs.readFile(rowsFile)));
  assert.match(await fs.readFile(path.join(rebuilt.output, 'app.mjs'), 'utf8'), /2027-01-13/);
  await writeRow({ ...program, applyRounds: rounds });
  await assert.rejects(build('missing-round-post'), /Missing or changed public post: univ-candidate-ug/);
  await writeRow(program);
  await fs.writeFile(path.join(candidateApp, 'study-data.mjs'), `export { PROGRAMS } from './candidate-rows.mjs';
    export const RULES = [${rowLiteral(rule)}]; export const programsFor = () => [];`);
  await fs.writeFile(path.join(candidateApp, 'channel-data.mjs'), `import { PROGRAMS } from './study-data.mjs';
    export const CHANNELS = [], POSTS = [];
    export function allPosts(selected) { selected.push(PROGRAMS[0]); return POSTS; }`);
  await assert.rejects(build('changed-selection'), /Candidate projection changed PATH source data/);
  await fs.writeFile(path.join(candidateApp, 'study-data.mjs'), `export { PROGRAMS } from './candidate-rows.mjs';
    export const RULES = [${rowLiteral(rule)}]; ${selectPrograms}`);
  await fs.writeFile(path.join(candidateApp, 'channel-data.mjs'), `export const CHANNELS = [], POSTS = [];
    export function allPosts(selected) { Object.setPrototypeOf(selected[0], { applyRounds: ${JSON.stringify(rounds)} }); return POSTS; }`);
  await assert.rejects(build('inherited-rounds'), error =>
    error.stderr?.toString().split(/\r?\n/).includes('Error: Candidate data must contain plain records'));
});

test('후보의 서류와 채널 자료만 잘못된 경우에도 공개를 막는다', async () => {
  const { root, candidateApp, build } = await createCandidate('bad-public-tables');
  const { CHANNELS, POSTS } = await import('../experiences/path-app/channel-data.mjs');
  const validPost = POSTS.find(post => post.forYou === null);
  assert.ok(validPost);
  for (const [file, invalid, expected] of [
    ['docs-data.mjs', "export const PROGRAM_DOCS = { 'candidate-only': {} }, VISA_DOCS = {}, TRANSLATE_DOCS = {};", /Invalid docs data/],
    ['docs-data.mjs', "export const PROGRAM_DOCS = {}, VISA_DOCS = {}, TRANSLATE_DOCS = { missing: 'grad' };", /translate doc missing/],
    ['channel-data.mjs', "export const CHANNELS = [], POSTS = [{ id: 'candidate-only' }]; export const allPosts = (_programs, posts = POSTS) => posts;", /Invalid channel data/],
    ['channel-data.mjs', `export const CHANNELS = ${JSON.stringify(CHANNELS)}, POSTS = ${JSON.stringify([validPost])};
      export const allPosts = (_programs, posts = POSTS) => posts.map(({ id }) => ({ id }));`, /Invalid channel data: post text/],
    ['channel-data.mjs', `export const CHANNELS = ${JSON.stringify(CHANNELS)}, POSTS = ${JSON.stringify([validPost])};
      export const allPosts = () => [];`, /Missing or changed public post/],
    ['channel-data.mjs', `export const CHANNELS = ${JSON.stringify(CHANNELS)}, POSTS = ${JSON.stringify([validPost])};
      export const allPosts = () => { POSTS[0].checkedAt = '2027-01-01'; return POSTS; };`, /Candidate projection changed PATH source data/],
  ]) {
    await fs.writeFile(path.join(candidateApp, file), invalid);
    await assert.rejects(build('invalid'), expected);
    await assert.rejects(fs.access(path.join(root, '.tmp/invalid')), { code: 'ENOENT' });
    await fs.writeFile(path.join(candidateApp, file), tableModules[file]);
  }
});

test('allPosts가 원래 게시글의 출처를 제자리에서 고쳐도 후보 원자료 오류로 거부한다', async () => {
  const { root, candidateApp, build } = await createCandidate('mutated-channel-post');
  const { CHANNELS, POSTS, validateChannelData } = await import('../experiences/path-app/channel-data.mjs');
  const valid = POSTS.find(post => post.forYou === null);
  assert.ok(valid);
  const post = { ...valid, id: 'candidate-source-post', source: { ...valid.source, url: '' } };
  const expected = /Invalid channel data: post source candidate-source-post/;
  assert.throws(() => validateChannelData(CHANNELS, [post]), expected);
  assert.equal(validateChannelData(CHANNELS, [{ ...post, source: valid.source }]), true);

  await fs.writeFile(path.join(candidateApp, 'channel-data.mjs'), `
    export const CHANNELS = ${JSON.stringify(CHANNELS)}, POSTS = ${JSON.stringify([post])};
    export function allPosts(_programs, posts = POSTS) {
      Object.assign(posts[0].source, { url: ${JSON.stringify(valid.source.url)} });
      return posts;
    }`);
  await assert.rejects(build('invalid-source'), expected);
  await assert.rejects(fs.access(path.join(root, '.tmp/invalid-source')), { code: 'ENOENT' });
});

test('필수 표가 디스크에 있어도 후보 진입점이 그중 하나를 읽지 않으면 거부한다', async () => {
  const { root, candidateApp, build } = await createCandidate('missing-table-import');
  for (const name of Object.keys(tableModules)) {
    await fs.writeFile(path.join(candidateApp, 'app.mjs'), tableImports(name));
    const expected = 'Error: Missing PATH candidate module: snapshot:///experiences/path-app/' + name;
    await assert.rejects(build('missing'), error => error.stderr?.toString().split(/\r?\n/).includes(expected));
    await assert.rejects(fs.access(path.join(root, '.tmp/missing')), { code: 'ENOENT' });
  }
});

test('공식 안내가 디스크에서 잠시 새 판으로 바뀌어도 이미 번들에 들어간 확인일 퇴행을 막는다', async t => {
  const { root, candidateApp, build } = await createCandidate('swapped-source');
  const { OFFICIAL_LINKS } = await import('../experiences/path-app/content.mjs');
  const rows = path.join(candidateApp, 'notice-rows.mjs');
  await fs.writeFile(path.join(candidateApp, 'content.mjs'), "export { OFFICIAL_LINKS } from './notice-rows.mjs?v=1#published';");
  const source = checkedAt => `export const OFFICIAL_LINKS = [${rowLiteral({ ...OFFICIAL_LINKS[0], id: 'candidate-notice', checkedAt })}];`;
  await fs.writeFile(rows, source('2027-01-12'));
  const first = await build('published');
  const published = await fs.readFile(path.join(first.output, 'app.mjs'), 'utf8');
  assert.match(published, /candidate-notice/);

  const older = source('2027-01-11'), newer = source('2027-01-13');
  await fs.writeFile(rows, older);
  await assert.rejects(build('older', published), /backwards.*candidate-notice 2027-01-11 < 2027-01-12/);
  // 번들 입력(첫 읽기)과 그 해시 확인(둘째 읽기)은 A를 받는다. 검증 중 디스크만 B이고,
  // 출력 직전의 해시 확인(셋째 읽기)에는 A가 돌아와 있다. 읽기 횟수 대신 시간에 기대지 않는다.
  const read = fs.readFile.bind(fs);
  let reads = 0, swapped = false, restored = false;
  const hook = t.mock.method(fs, 'readFile', async (file, ...args) => {
    if (file !== rows) return read(file, ...args);
    reads++;
    if (reads === 3) {
      assert.equal(await read(rows, 'utf8'), newer);
      await fs.writeFile(rows, older);
      restored = true;
    }
    const bytes = await read(file, ...args);
    if (reads === 2) {
      assert.equal(bytes.toString(), older);
      await fs.writeFile(rows, newer);
      swapped = true;
    }
    return bytes;
  });
  let error, accepted;
  try {
    accepted = await build('raced', published);
  } catch (cause) {
    error = cause;
  } finally {
    hook.mock.restore();
    await fs.writeFile(rows, older);
  }
  assert.ok(swapped, 'A 바이트로 번들을 만든 직후 디스크에 B를 놓았다');
  if (accepted) {
    assert.ok(restored, '기존 빌더의 최종 디스크 해시 검사 전 A로 되돌아왔다');
    const js = await read(path.join(accepted.output, 'app.mjs'), 'utf8');
    assert.match(js, /2027-01-11/);
    assert.fail('검사는 B를 읽어 통과했고 공개 후보에는 A의 2027-01-11이 남았다');
  }
  assert.match(error.message, /backwards.*candidate-notice 2027-01-11 < 2027-01-12/);
  await assert.rejects(fs.access(path.join(root, '.tmp/raced')), { code: 'ENOENT' });
});

test('outputFiles: 핵심 화면 셋(app.mjs · index.html · styles.css)의 SHA-256을 이름 순으로 남기고, UTF-8 글로 받아도 같은 해시다(12-06 옛 manifest 장애)', async () => {
  const out = built.manifest.outputFiles;
  assert.deepEqual(out.map(x => x.file), ['app.mjs', 'index.html', 'styles.css']);
  for (const { file, sha256 } of out) {
    const bytes = await fs.readFile(path.join(built.output, file));
    assert.equal(sha(bytes), sha256);
    assert.equal(built.manifest.files.find(f => f.name === file).sha256, sha256, 'files 목록과 같은 해시');
    // 공개본글()은 fetch().text()로 UTF-8 글을 준다. 그 글을 다시 UTF-8 바이트로 바꿔도 해시가 같아야 대조가 성립한다.
    assert.equal(sha(Buffer.from(bytes.toString('utf8'), 'utf8')), sha256);
  }
  const written = JSON.parse(await fs.readFile(path.join(built.output, 'build-manifest.json'), 'utf8'));
  assert.deepEqual(written.outputFiles, out, '디스크의 명세에도 같은 outputFiles');
  assert.ok(Array.isArray(written.sourceFiles) && written.sourceFiles.length, 'sourceFiles는 그대로 남는다');
});

test('PATH 자료 갱신은 공개 첫 쪽의 검색 정보를 보존하고 실제 출력과 명세를 함께 바꾼다', async () => {
  const file = path.join(app, 'index.html');
  const saved = await fs.readFile(file);
  const html = await fs.readFile(path.join(ROOT, 'experiences/path-app/index.html'), 'utf8');
  const canonical = '<link rel="canonical" href="' + PATH_PUBLIC_URL + '">';
  const jsonLd = html.match(/<script type="application\/ld\+json">.*?<\/script>/s)?.[0];
  assert.ok(html.includes(canonical) && jsonLd);
  const build = async text => {
    await fs.writeFile(file, text);
    return preparePathAppPublic({ root: fixture, out: output(), config: config() });
  };
  try {
    const res = await build(html);
    const bytes = await fs.readFile(path.join(res.output, 'index.html'));
    assert.ok(bytes.includes(canonical) && bytes.includes(jsonLd));
    assert.equal(res.manifest.outputFiles.find(x => x.file === 'index.html').sha256, sha(bytes));
    assert.equal(res.manifest.files.find(x => x.name === 'index.html').sha256, sha(bytes));
    await assert.rejects(build(html.replace(canonical, '')), /canonical/);
    await assert.rejects(build(html.replace(jsonLd, '')), /search data/);
    await assert.rejects(build(html.replace(jsonLd, jsonLd.replace('SYNK', 'SYNX'))), /search data/);
    await assert.rejects(build(html.replace(jsonLd, jsonLd.replace('"url":', '"url":"https://other.example/","url":'))), /search data/);
    await assert.rejects(build(html.replace(canonical, canonical + canonical)), /canonical/);
    await assert.rejects(build(html.replace(canonical, '<link rel="canonical" href="https://other.example/">')), /canonical/);
    await assert.rejects(build(html.replace(jsonLd, jsonLd + jsonLd)), /search data/);
    for (const text of ['{', '{"@context":"other"}', '{"@context":"https://schema.org","url":"http:/other.example/"}',
      '{"@context":"https://schema.org","publisher":{"@id":"https:\\u002f\\u002fother.example/"}}',
      '{"@context":"https://schema.org","description":"https://synk.im/,https://other.example/"}',
      '{"@context":"https://schema.org","url":"https://synk.im/https://other.example/"}',
      '{"@context":"https://schema.org","description":"참고(ftp:other.example)"}',
      '{"@context":"https://schema.org","sameAs":["//other.example/"]}']) {
      await assert.rejects(build(html.replace(jsonLd, '<script type="application/ld+json">' + text + '</script>')), /search data/);
    }
    await assert.rejects(build(html.replace(jsonLd, '<script type="application/ld+json">{"@context":"https://schema.org","url":"https://other.example/"}</script>')), /search data/);
    await assert.rejects(build(html.replace(jsonLd, jsonLd + '<script>alert(1)</script>')), /module entry/);
  } finally { await fs.writeFile(file, saved); }
});
