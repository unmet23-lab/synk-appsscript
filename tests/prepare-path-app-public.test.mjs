import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import manifestGate from '../tools/lib/묶음명세.cjs';
import { preparePathAppPublic, validatePathConfig, bundlePathApp, checkAssetCalls, jobSiteFiles, PATH_PUBLIC_URL, UI_IMAGES, APP_ICONS } from '../tools/prepare-path-app-public.mjs';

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
const FIXTURE_CSS = ['SUIT-Variable', 'InterTight', 'InterTight-Medium', 'InterTight-SemiBold', 'DMMono-Medium']
  .map((name, i) => `@font-face{font-family:F${i};src:url('/assets/${name}.woff2')}`).join('') + ' body{color:#123}';

const selectPrograms = 'export const programsFor = (programs, publicWeb) => publicWeb ? programs.filter(p => !p.example) : programs;';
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
  await fs.writeFile(path.join(app, 'app.mjs'), tableImports() + "\nimport { start } from './account.mjs'; import { marker } from './future-ui.mjs'; globalThis.fixture = marker; globalThis.scenes = " + JSON.stringify(UI_IMAGES) + "; start();");
  await fs.writeFile(path.join(app, 'account.mjs'), "export { start } from '../synk-account/src/product-account.mjs';");
  await fs.writeFile(path.join(app, 'future-ui.mjs'), "export const marker = 'NEW_DEPENDENCY_INCLUDED';");
  await fs.writeFile(path.join(account, 'product-account.mjs'), "export async function start(){ const core = await import('./core.mjs'); return core.value; }");
  await fs.writeFile(path.join(account, 'core.mjs'), "export const value = 'DYNAMIC_CORE_INCLUDED';");
  const seo = (await fs.readFile(path.join(ROOT, 'experiences/path-app/index.html'), 'utf8'))
    .match(/<link rel="canonical".*?>|<script type="application\/ld\+json">.*?<\/script>/gs).join('\n');
  await fs.writeFile(path.join(app, 'index.html'), '<!doctype html><html><head><meta charset="utf-8">' + seo + '<link rel="stylesheet" href="styles.css"><script type="module" src="app.mjs"></script></head><body><div id="app"></div></body></html>');
  await fs.writeFile(path.join(app, 'styles.css'), FIXTURE_CSS);
  await fs.writeFile(path.join(app, '.env'), 'DO_NOT_SHIP_SECRET_FIXTURE');
  await fs.writeFile(path.join(app, 'server.mjs'), 'DO_NOT_SHIP_SERVER_FIXTURE');
  for (const name of ['SUIT/SUIT-Variable.woff2', '플랫폼_웹/InterTight-Regular.woff2', 'SUIT/LICENSE_OFL.txt', 'InterTight/OFL.txt', '플랫폼_웹/InterTight-Medium.woff2', '플랫폼_웹/InterTight-SemiBold.woff2', '플랫폼_웹/DMMono-Medium.woff2', 'DM_Mono/OFL.txt']) {
    const target = path.join(fixture, 'docs/브랜드_폰트', name);
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.copyFile(path.join(ROOT, 'docs/브랜드_폰트', name), target);
  }
  // C 겉의 가변 Inter Tight는 synk.im 홈이 쓰는 가벼운 라틴 판을 그대로 싣는다
  const homeFont = 'experiences/synk-home-v2/public/assets/v13/fonts/InterTight-Variable.woff2';
  await fs.mkdir(path.dirname(path.join(fixture, homeFont)), { recursive: true });
  await fs.copyFile(path.join(ROOT, homeFont), path.join(fixture, homeFont));
  // 화면 꾸밈 그림(UI_IMAGES)은 앱 폴더의 승인된 파일을 그대로 싣는다.
  await fs.mkdir(path.join(app, 'assets'), { recursive: true });
  for (const name of UI_IMAGES) await fs.copyFile(path.join(ROOT, 'experiences/path-app', name), path.join(app, name));
  // 앱 아이콘(APP_ICONS)도 같다.
  for (const name of APP_ICONS) await fs.copyFile(path.join(ROOT, 'experiences/path-app', name), path.join(app, name));
  built = await preparePathAppPublic({ root: fixture, out: output(), config: config() });
});

after(async () => {
  const actual = await fs.realpath(TEMP), workspace = await fs.realpath(ROOT);
  assert.ok(actual.startsWith(path.join(workspace, '.tmp') + path.sep));
  assert.match(path.basename(actual), /^path-public-test-/);
  await fs.rm(actual, { recursive: true, force: true });
});

const jobStyle = '<link rel="stylesheet" href="style.css">';
const jobScript = '<script type="module" src="src/app.mjs"></script>';

async function workplaceFixture(source) {
  const root = path.join(TEMP, randomUUID());
  const folder = path.join(root, 'experiences/path-cafe-vr');
  const shared = path.join(root, 'experiences/path-vr-shared');
  await fs.mkdir(path.join(folder, 'src'), { recursive: true });
  await fs.mkdir(shared);
  await fs.writeFile(path.join(folder, 'index.html'), jobStyle + jobScript);
  await fs.writeFile(path.join(folder, 'style.css'), '');
  await fs.writeFile(path.join(folder, 'src/app.mjs'), source);
  return { folder, shared, build: () => jobSiteFiles('cafe', { root }) };
}

test('일터에서 참조하는 JSON과 ./assets 영상이 빠지면 묶음 기준 경로로 보고한다', async () => {
  const { folder, build } = await workplaceFixture(`
    const job = { pilotUrl: 'data/pilot.json', intro: './assets/intro.mp4?v=1', image: 'assets/cover.webp' };
    const elsewhere = ['https://example.org/assets/remote.mp4', 'other/data/extra.json'];
  `);
  assert.deepEqual((await build()).missing, ['assets/cover.webp', 'assets/intro.mp4', 'data/pilot.json']);
  await fs.mkdir(path.join(folder, 'data'));
  await fs.mkdir(path.join(folder, 'assets'));
  await fs.writeFile(path.join(folder, 'data/pilot.json'), '{"intro":"assets/intro.mp4"}');
  await fs.writeFile(path.join(folder, 'assets/intro.mp4'), '');
  await fs.writeFile(path.join(folder, 'assets/cover.webp'), '');
  assert.deepEqual((await build()).missing, []);
});

test('일터 srcset은 쿼리와 크기 표시를 떼고 모든 후보를 따로 검사한다', async () => {
  const { folder, build } = await workplaceFixture('export {};');
  await fs.appendFile(path.join(folder, 'index.html'), `
    <img srcset="assets/a.webp?v=1 1x, assets/b.png 2x">
    <source srcset="./assets/c.webp#wide 640w, assets/d.webp">
  `);
  await fs.mkdir(path.join(folder, 'assets'));
  await fs.writeFile(path.join(folder, 'assets/a.webp'), '');
  assert.deepEqual((await build()).missing, ['assets/b.png', 'assets/c.webp', 'assets/d.webp']);
});

test('일터의 JS 문자열과 스타일에서 url() 안의 자산을 모두 찾는다', async () => {
  const { folder, build } = await workplaceFixture(`
    document.body.style.backgroundImage = 'url("./assets/b.png")';
    const layers = "url(assets/base.webp?v=1), url( './assets/윗 장.webp#top' )";
  `);
  await fs.writeFile(path.join(folder, 'style.css'), 'a{background:url(assets/css.webp),url("assets/other.webp")}');
  await fs.appendFile(path.join(folder, 'index.html'), `<div style="background:url('assets/inline.webp'),url( data/mask.json?v=1 )"></div>`);
  assert.deepEqual((await build()).missing, [
    'assets/b.png', 'assets/base.webp', 'assets/css.webp', 'assets/inline.webp',
    'assets/other.webp', 'assets/윗 장.webp', 'data/mask.json'
  ]);
});

test('일터 JS의 url() 템플릿에서 쿼리만 동적이면 고정된 파일을 검사한다', async () => {
  const { build } = await workplaceFixture(
    'const rev = 1; document.body.style.backgroundImage = `url("./assets/b.png?v=${rev}")`;'
  );
  assert.deepEqual((await build()).missing, ['assets/b.png']);
});

test('일터 JS의 url() 템플릿에서 여러 배경의 고정 경로를 각각 검사한다', async () => {
  const { build } = await workplaceFixture([
    'const layers = `background: url("assets/a.webp"), url("./assets/b.png?v=${rev}")`;',
    "const mask = `url('./assets/빈 칸..svg#${part}')`;",
    'const image = `url(./assets/c.png?${query})`;',
    'const dynamic = `url(assets/base.webp?v=1), url("./assets/icon-${name}.png")`;'
  ].join('\n'));
  assert.deepEqual((await build()).missing, [
    'assets/a.webp', 'assets/b.png', 'assets/base.webp', 'assets/c.png', 'assets/빈 칸..svg'
  ]);
});

test('일터에서 큰따옴표로 가져온 공용 모듈과 재내보내기, 동적 import에 같은 버전을 붙인다', async () => {
  const { shared, build } = await workplaceFixture(`import { start } from "../../path-vr-shared/workplace_app.mjs?v=123";`);
  await fs.writeFile(path.join(shared, 'workplace_app.mjs'), `export { start } from "./start.mjs";`);
  await fs.writeFile(path.join(shared, 'start.mjs'), `export const start = () => [import("./voice.mjs"), import('./hint.mjs')];`);
  for (const name of ['voice.mjs', 'hint.mjs']) await fs.writeFile(path.join(shared, name), 'export {};');
  const { files, version } = await build();
  assert.equal(files.get('src/app.mjs'), `import { start } from "../shared/workplace_app.mjs?v=${version}";`);
  assert.equal(files.get('shared/workplace_app.mjs'), `export { start } from "./start.mjs?v=${version}";`);
  assert.equal(files.get('shared/start.mjs'), `export const start = () => [import("./voice.mjs?v=${version}"), import('./hint.mjs?v=${version}')];`);
  for (const name of ['voice.mjs', 'hint.mjs']) assert.ok(files.has('shared/' + name));
});

test('일터 모듈의 기존 해시와 영숫자 버전을 따라가서 공용 의존성을 모두 다시 묶는다', async () => {
  const { shared, build } = await workplaceFixture('import "../../path-vr-shared/start.mjs?v=ab1234567890";');
  await fs.writeFile(path.join(shared, 'start.mjs'), "export const load = () => import('./nested.mjs?v=A_b-2');");
  await fs.writeFile(path.join(shared, 'nested.mjs'), 'export {};');
  const { files, version } = await build();
  assert.ok(files.has('shared/nested.mjs'));
  assert.equal(files.get('src/app.mjs'), `import "../shared/start.mjs?v=${version}";`);
  assert.equal(files.get('shared/start.mjs'), `export const load = () => import('./nested.mjs?v=${version}');`);
});

test('공용 모듈의 점이 든 버전과 주석 뒤의 동적 참조를 따라가며 쿼리와 해시를 교체한다', async () => {
  const { shared, build } = await workplaceFixture('import "../../path-vr-shared/start.mjs?v=1.2.3";');
  const source = `export * from /* entry */ './hint.mjs?lang=ko&v=1.2#tab';
    import(/* audio */ "./voice.mjs?v=2");
    import(// audio
      './voice.mjs#part');
    // import './ignored.msj';
    const example = "import('./ignored.msj')";`;
  await fs.writeFile(path.join(shared, 'start.mjs'), source);
  await fs.writeFile(path.join(shared, 'hint.mjs'), 'export {};');
  await assert.rejects(build(), /voice\.mjs/);
  await fs.writeFile(path.join(shared, 'voice.mjs'), 'export {};');
  const { files, version } = await build();
  assert.equal(files.get('src/app.mjs'), `import "../shared/start.mjs?v=${version}";`);
  assert.equal(files.get('shared/start.mjs'), source.replace(/\?lang=ko&v=1\.2#tab|\?v=2|#part/g, `?v=${version}`));
  for (const name of ['hint.mjs', 'voice.mjs']) assert.ok(files.has('shared/' + name));
});

test('잘못된 확장자와 없는 모듈은 쿼리나 주석이 있어도 거부한다', async () => {
  const { folder, build } = await workplaceFixture("export * from './missing.msj?v=1';");
  await assert.rejects(build(), /missing\.msj/);
  await fs.writeFile(path.join(folder, 'src/missing.msj'), 'export {};');
  await assert.rejects(build(), /missing\.msj/);
  for (const code of [
    'import(/* audio */ "./voice.mjs?v=2")',
    'export * from // no module\n "./gone.mjs?debug=true#x";',
    'import "../../path-vr-shared/../src/app.mjs?v=1.2.3";',
    'import "../style.css?v=1.2.3";',
    'import "./unknown";'
  ]) {
    await fs.writeFile(path.join(folder, 'src/app.mjs'), code);
    await assert.rejects(build(), /Module outside the workplace/, code);
  }
});

test('모듈 기준 상위 폴더의 자산과 자료를 찾아 복사하고 묶음 밖 경로는 누락으로 남긴다', async () => {
  const { folder, build } = await workplaceFixture(`
    new URL('../data/pilot.json', import.meta.url);
    new URL("../assets/start.svg?v=2", import.meta.url);
    new URL('./../assets/end.svg', import.meta.url);
    new URL('../../assets/outside.svg', import.meta.url);
    new URL('../../data/outside.json', import.meta.url);
  `);
  const outside = ['../assets/outside.svg', '../data/outside.json'];
  assert.deepEqual((await build()).missing, [...outside, 'assets/end.svg', 'assets/start.svg', 'data/pilot.json']);
  await fs.mkdir(path.join(folder, 'data'));
  await fs.mkdir(path.join(folder, 'assets'));
  await fs.writeFile(path.join(folder, 'data/pilot.json'), '{}');
  await fs.writeFile(path.join(folder, 'assets/start.svg'), '<svg/>');
  await fs.writeFile(path.join(folder, 'assets/end.svg'), '<svg/>');
  assert.deepEqual((await build()).missing, outside);
});

test('같은 경로라도 import.meta.url은 모듈 폴더에서, fetch는 페이지에서 찾는다', async () => {
  const { folder, build } = await workplaceFixture(`
    new URL('./data/pilot.json', import.meta.url);
    new URL('../data/pilot.json', import.meta.url);
    new URL( /* clip */ '../assets/other.mp4', import.meta.url );
    fetch('./data/pilot.json');
    fetch('../assets/other.mp4');
  `);
  await fs.mkdir(path.join(folder, 'data'));
  await fs.mkdir(path.join(folder, 'assets'));
  await fs.writeFile(path.join(folder, 'data/pilot.json'), '{}');
  await fs.writeFile(path.join(folder, 'assets/other.mp4'), 'film');
  assert.deepEqual((await build()).missing, ['../assets/other.mp4', 'src/data/pilot.json']);
  await fs.writeFile(path.join(folder, 'src/app.mjs'), "new URL('../data/pilot.json', import.meta.url);");
  assert.deepEqual((await build()).missing, []);
});

test('쿼리나 해시만 동적인 템플릿도 페이지와 모듈 기준으로 고정된 경로를 검사한다', async () => {
  const { build } = await workplaceFixture([
    'fetch(`./data/pilot.json?v=${rev}`);',
    'new URL(`./data/pilot.json?v=${rev}`, import.meta.url);',
    'new URL(`../assets/start.svg#${part}`, import.meta.url);',
    'fetch(`./data/${name}.json?v=${rev}`);'
  ].join('\n'));
  assert.deepEqual((await build()).missing, ['assets/start.svg', 'data/pilot.json', 'src/data/pilot.json']);
});

test('한글 폴더와 파일은 누락 목록과 복사 목록에 같은 경로로 담는다', async () => {
  const { folder, build } = await workplaceFixture(`
    const video = './assets/인사.mp4', label = 'assets/안내/첫.출근.txt', data = 'data/장면.json';
  `);
  const names = ['assets/안내/첫.출근.txt', 'assets/인사.mp4', 'data/장면.json'];
  assert.deepEqual((await build()).missing, names);
  for (const name of names) {
    await fs.mkdir(path.dirname(path.join(folder, name)), { recursive: true });
    await fs.writeFile(path.join(folder, name), 'fixture');
  }
  const { files, missing } = await build();
  assert.deepEqual(missing, []);
  for (const name of names) assert.equal(files.get(name).toString(), 'fixture');
  assert.deepEqual([...files.keys()].filter((name) => name.startsWith('assets/')), names.slice(0, 2));
});

test('점이 이어지거나 공백이 든 자산은 참조한 이름 전체로 보고하고 복사한다', async () => {
  const { folder, build } = await workplaceFixture(`
    const intro = "assets/intro..mp4?v=1.2", clip = './assets/빈 칸.mp4';
  `);
  await fs.mkdir(path.join(folder, 'data'));
  await fs.writeFile(path.join(folder, 'data/pilot.json'), '{"clip":"./assets/영상 모음/끝..mp4#end","path":"../data/out.json"}');
  await fs.writeFile(path.join(folder, 'style.css'), 'a{background:url("assets/표지 그림.webp")} b{background:url(./assets/icon.svg)}');
  await fs.appendFile(path.join(folder, 'index.html'), '<video title="" src="./assets/첫 장.mp4"></video><!-- <img src="assets/old.webp"> -->');
  const names = ['assets/intro..mp4', 'assets/빈 칸.mp4', 'assets/영상 모음/끝..mp4', 'assets/표지 그림.webp', 'assets/icon.svg', 'assets/첫 장.mp4'];
  assert.deepEqual((await build()).missing, ['../data/out.json', ...names].sort());
  for (const name of names) {
    await fs.mkdir(path.dirname(path.join(folder, name)), { recursive: true });
    await fs.writeFile(path.join(folder, name), name);
  }
  const { files, missing } = await build();
  assert.deepEqual(missing, ['../data/out.json']);
  for (const name of names) assert.equal(files.get(name).toString(), name);
});

test('일터에 복사하지 않는 자산도 누락 목록에 남긴다', async () => {
  const { folder, build } = await workplaceFixture("fetch('./assets/보류.. 영상.bin?raw#one')");
  await fs.mkdir(path.join(folder, 'assets'));
  const name = 'assets/보류.. 영상.bin';
  await fs.writeFile(path.join(folder, name), 'excluded');
  const { files, missing } = await build();
  assert.ok(!files.has(name));
  assert.deepEqual(missing, [name]);
});

test('일터 첫 쪽에서 실제 스타일시트와 모듈을 각각 한 번만 허용한다', async () => {
  const { folder, build } = await workplaceFixture('export {};');
  const preload = '<link rel="preload" as="style" href="style.css">';
  const alternate = '<link rel="alternate stylesheet" href="style.css">';
  const disabled = '<link rel="stylesheet" disabled href="style.css">';
  const inert = '<script type="module" data-src="src/app.mjs"></script>';
  const index = path.join(folder, 'index.html');
  for (const html of [
    preload + inert, preload + jobScript, jobStyle + inert,
    jobStyle + '<script src="src/app.mjs"></script>',
    '<link rel="notstylesheet" href="style.css">' + jobScript,
    alternate + jobScript, disabled + jobScript,
    '<link rel="Stylesheet ALTERNATE" href="style.css">' + jobScript,
    '<link rel="stylesheet" disabled="false" href="style.css">' + jobScript,
    jobStyle.repeat(2) + jobScript, jobStyle + jobScript.repeat(2),
    jobStyle + '<svg>' + jobScript + '</svg>',
    jobStyle + '<template>' + jobScript + '</template>',
    `<!--${jobStyle}-->${jobScript}`,
    `${jobStyle}<script>const demo = '<script type="module" src="src/app.mjs">';</script>`
  ]) {
    await fs.writeFile(index, html);
    await assert.rejects(build(), /must load src\/app\.mjs and style\.css once/, html);
  }
  const entries = `<LINK href = 'style.css?v=1.2' REL="  Stylesheet ">
    <script data-src="src/app.mjs" SRC="src/app.mjs?v=old" type="MODULE"></script>`;
  const ignored = preload + alternate + disabled + inert;
  await fs.writeFile(index, ignored + entries);
  const { files, version } = await build();
  assert.equal(files.get('index.html'), ignored + entries.replace(/\?v=1\.2|\?v=old/g, `?v=${version}`));
});

test('공용 모듈 폴더를 가리키는 링크는 따라가지 않는다', async () => {
  const { shared, build } = await workplaceFixture('import "../../path-vr-shared/start.mjs";');
  const outside = path.join(TEMP, randomUUID());
  await fs.mkdir(outside);
  await fs.writeFile(path.join(outside, 'start.mjs'), 'export {};');
  await fs.rmdir(shared);
  await fs.symlink(outside, shared, 'junction');
  await assert.rejects(build(), /must not contain links/);
});

test('공용 모듈 파일의 링크와 공용 폴더 밖 실제 경로를 모두 거절한다', async (t) => {
  const { shared, build } = await workplaceFixture('import "../../path-vr-shared/start.mjs";');
  const target = path.join(shared, 'start.mjs'), outside = path.join(TEMP, randomUUID() + '.mjs');
  await fs.writeFile(outside, 'export {};');
  try {
    await fs.symlink(outside, target, 'file');
    await assert.rejects(build(), /must not contain links/);
    await fs.unlink(target);
  } catch (err) {
    if (err.code !== 'EPERM' || process.platform !== 'win32') throw err;
    // Windows can allow directory junctions but deny file symlinks to this account.
    const lstat = fs.lstat;
    const hook = t.mock.method(fs, 'lstat', (file) => file === target ? { isSymbolicLink: () => true } : lstat(file));
    await assert.rejects(build(), /must not contain links/);
    hook.mock.restore();
  }
  await fs.writeFile(target, 'export {};');
  const realpath = fs.realpath;
  t.mock.method(fs, 'realpath', (file) => file === target ? outside : realpath(file));
  await assert.rejects(build(), /outside the shared workplace folder/);
});

test('vendor JS를 다시 불러올 때도 묶음 버전을 붙이고 내용이 바뀌면 버전을 올린다', async () => {
  const { folder, build } = await workplaceFixture("import '../vendor/lib.js?v=1';");
  await fs.mkdir(path.join(folder, 'vendor'));
  await fs.writeFile(path.join(folder, 'vendor/lib.js'), 'import "./dep.js?v=ab1234567890";');
  const dep = path.join(folder, 'vendor/dep.js');
  await fs.writeFile(dep, 'export const value = 1;');
  const { files, version } = await build();
  assert.equal(files.get('src/app.mjs'), `import '../vendor/lib.js?v=${version}';`);
  assert.equal(files.get('vendor/lib.js'), `import "./dep.js?v=${version}";`);
  await fs.writeFile(dep, 'export const value = 2;');
  const next = await build();
  assert.notEqual(next.version, version);
  assert.equal(next.files.get('src/app.mjs'), `import '../vendor/lib.js?v=${next.version}';`);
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

test('검색 정보가 없던 12월 10일 앞의 첫 쪽은 공개했던 그대로 다시 실을 때만 받고, 다른 검색 정보나 스크립트는 그때도 막는다(2026-12-15)', async () => {
  const file = path.join(app, 'index.html'), saved = await fs.readFile(file, 'utf8');
  const canonical = saved.match(/<link rel="canonical".*?>/)[0], data = saved.match(/<script type="application\/ld\+json">.*?<\/script>/s)[0];
  const build = async (html, publishedPage) => { await fs.writeFile(file, html); return preparePathAppPublic({ root: fixture, out: output(), config: config(), restored: true, publishedPage }); };
  const without = saved.replace(canonical, '').replace(data, ''), script = '<script type="application/ld+json" src="https://elsewhere.example/x.js"></script>';
  try {
    const old = await build(without, true);
    assert.doesNotMatch(await fs.readFile(path.join(old.output, 'index.html'), 'utf8'), /canonical|ld\+json/);
    await assert.rejects(build(without, false), /search data/, '새로 얹은 첫 쪽에는 꼭 있어야 한다');
    await assert.rejects(build(saved.replace(canonical, ''), false), /canonical link/);
    for (const [bad, expected] of [
      [saved.replace(canonical, canonical + canonical), /canonical link/],
      [saved.replace(canonical, canonical.replace(PATH_PUBLIC_URL, 'https://elsewhere.example/')), /canonical link/],
      [saved.replace(canonical, '<link rel="alternate canonical" href="https://elsewhere.example/">'), /canonical link/],
      [saved.replace(data, data + data), /search data/],
      [saved.replace(data, data.replace('SYNK', 'SYNX')), /search data/],
      [without.replace('<link', script + '<link'), /one app\.mjs module entry/],
      [without.replace('<link', '<script>alert(1)</script><link'), /one app\.mjs module entry/],
      [saved.replace(canonical, canonical + `<link rel="alternate" href="${PATH_PUBLIC_URL}">`), /Unknown or non-local PATH asset/],
      // 주석 처리한 태그는 있는 것이 아니다
      [saved.replace(canonical, `<!--${canonical}-->`), /must not contain HTML comments/],
      [saved.replace(data, `<!-- ${data} -->`), /must not contain HTML comments/],
    ]) { assert.notEqual(bad, saved); await assert.rejects(build(bad, true), expected, bad); }
  } finally { await fs.writeFile(file, saved); }
});

test('승인 목록의 그림과 글꼴을 모두 싣는다: 되살린 원본 자리(restored)에서만 없는 파일을 건너뛰고, 부르는 것이 빠지거나 목록에 없으면 멈춘다', async () => {
  const { root, candidateApp, build } = await createCandidate('restored-assets');
  const entry = code => fs.writeFile(path.join(candidateApp, 'app.mjs'), tableImports() + '\n' + code);
  const shipped = result => result.manifest.files.map(file => file.name).filter(name => name.startsWith('assets/'));
  const restored = name => build(name, undefined, { restored: true });
  // 저장소에서 바로 지을 때: 아무도 부르지 않아도 목록의 파일이 하나라도 없으면 멈춘다
  await fs.writeFile(path.join(candidateApp, 'styles.css'), "/* 예전에 쓰던 assets/DMMono-Medium.woff2 */ @font-face{font-family:SUIT;src:url('/assets/SUIT-Variable.woff2')} .a{content:'/*'}");
  await entry(`window.scene = './${UI_IMAGES[0]}#top';`);
  assert.equal(shipped(await build('all')).length, 9 + UI_IMAGES.length + APP_ICONS.length);
  // 공개본의 원본만 되살린 자리처럼, 그 판에 없는 그림과 글꼴은 파일이 아예 없다
  for (const name of [...UI_IMAGES.slice(2), ...APP_ICONS]) await fs.rm(path.join(candidateApp, name));
  await fs.rm(path.join(root, 'docs/브랜드_폰트/플랫폼_웹'), { recursive: true });
  await assert.rejects(build('missing'), { code: 'ENOENT' });
  const old = await restored('old-look');
  // 있는 것은 코드가 어떻게 부르든(이름 뒤에 #top을 붙이든, 아예 부르지 않든) 싣는다. 싣는 목록을 글에서 고르지 않는다
  assert.deepEqual(shipped(old), ['assets/SUIT-Variable.woff2', 'assets/InterTight-Variable.woff2', 'assets/SUIT-LICENSE.txt', 'assets/InterTight-LICENSE.txt', 'assets/DMMono-LICENSE.txt', ...UI_IMAGES.slice(0, 2)]);
  assert.ok(old.manifest.sourceFiles.every(file => !/플랫폼_웹/.test(file.file)));
  await entry(`window.scene = './${UI_IMAGES[2]}';`);
  await assert.rejects(restored('called-but-missing'), error => error.message.includes('not in this bundle: ./' + UI_IMAGES[2]), '되살린 자리에 없는 그림을 부르면 멈춘다');
  await fs.writeFile(path.join(candidateApp, 'assets/not-approved.webp'), '파일은 있어도 목록에 없는 그림');
  await entry("window.scene = './assets/not-approved.webp';");
  await assert.rejects(restored('unapproved'), /not in this bundle: \.\/assets\/not-approved\.webp/);
  await entry('');
  await fs.writeFile(path.join(candidateApp, 'styles.css'), "@font-face{font-family:X;src:url('/assets/InterTight.woff2')}");
  await assert.rejects(restored('missing-font'), /Unknown or non-local PATH asset: \/?assets\/InterTight\.woff2/);
});

test('줄 끝: 같은 원본이면 작업본의 줄 끝이 CRLF든 LF든 글자까지 같은 묶음이 나온다(명세의 원본 해시만 다르다)', async () => {
  const built = [];
  for (const [name, eol] of [['eol-lf', '\n'], ['eol-crlf', '\r\n']]) {
    const { root, candidateApp, build } = await createCandidate(name);
    const sources = ['app.mjs', 'styles.css', 'index.html'].map(file => path.join(candidateApp, file));
    await fs.appendFile(sources[0], '\nwindow.poem = `첫 줄\n둘째 줄`;\n');
    await fs.appendFile(sources[1], '\n.poem{color:#123}\n');
    await fs.writeFile(sources[2], (await fs.readFile(sources[2], 'utf8')).replaceAll('><', '>\n<'));
    for (const folder of ['SUIT', 'InterTight', 'DM_Mono']) for (const file of await fs.readdir(path.join(root, 'docs/브랜드_폰트', folder))) if (file.endsWith('.txt')) sources.push(path.join(root, 'docs/브랜드_폰트', folder, file));
    assert.equal(sources.length, 6);
    for (const file of sources) await fs.writeFile(file, (await fs.readFile(file, 'utf8')).replace(/\r?\n/g, eol));
    built.push(await build('out'));
  }
  const [lf, crlf] = built.map(result => new Map(result.manifest.files.map(file => [file.name, file.sha256])));
  assert.deepEqual(crlf, lf);
  for (const { name } of built[1].manifest.files) if (/\.(mjs|css|html|json|txt)$/.test(name)) assert.ok(!(await fs.readFile(path.join(built[1].output, name), 'utf8')).includes('\r'), name);
  const source = result => result.manifest.sourceFiles.find(file => file.file.endsWith('/styles.css')).sha256;
  assert.notEqual(source(built[0]), source(built[1]), '다음 회차가 원본을 되살릴 때는 읽은 그대로의 해시를 쓴다');
});

test('부르는 이름 검사: 실린 파일의 이름 그대로가 아니면 모두 멈추고, 과정 그림 한 자리와 사이트 공용 파일과 다른 주소의 뒷부분만 받는다', () => {
  const [image, other] = UI_IMAGES, shipped = [image, other, 'assets/SUIT-Variable.woff2'];
  const check = (js, css = '', html = '') => checkAssetCalls(new Map([...shipped.map(name => [name, '파일']), ['app.mjs', js], ['styles.css', css], ['index.html', html]]));
  const courseImage = '`<img src="./assets/${esc17(p.image)}.webp" alt="">`';
  for (const js of [`'${image}'`, `"./${image}"`, `\`<img src="${image}">\``, `\`<img srcset="${image} 1080w, ./${other} 1536w">\``, `'url(${image})'`, `'./${image}?v=1'`, `'${image}#top'`, `"<img src=\\"./${image}\\">"`,
    `'https://synk.im/path/app/${image}'`, courseImage, courseImage.replace('esc17', 'esc').replace('p.image', 'p2.image'), "'/assets/brand/favicon.svg'", "'https://example.ac.kr/site/assets/poster.webp'", "'https://synk.im/assets/v13/og/path-app.jpg?v=1'", "'/sub-assets/banner.webp'",
    `'http://example.ac.kr/${image}'`, "'proof of financial assets'", "'your assets, income and savings'", 'const assets = x/2;',
    // 문장 속의 낱말과 주석은 부르는 것이 아니다
    "'proof of assets/income'", "'Income/assets/debt'", "'Assets'", "'Assets/savings'", "'see assets/income, then apply'", 'const scene = { /* 예전 assets/univ-a.webp */ name: 1 }; // assets/old.webp',
    // 주소 끝의 빈칸은 떼어지고, srcset의 값 안에서는 크기 표시 뒤의 빈칸도 받는다(6차 교차 검수 GA3)
    `'./${image} '`, `\`<img srcset="${image} 2x ">\``, `"<img srcset='./${image} 1x, ./${other} 2x '>"`, `"el.setAttribute('srcset', './${image} 2x')"`, `'el.setAttribute("srcset", "./${image} 2x")'`, `'el.srcset = "./${image} 1080w"'`])
    assert.doesNotThrow(() => check(js), js);
  for (const js of ["'assets/not-approved.webp'", "'assets/photo.v2.webp'", "'assets/photo.v2.webp?v=1'", "'assets/campus/photo.webp'", "'assets/photo.png'", "'assets/_x.woff2'", `'../${image}'`, `'.././${image}'`, `'img/${image}'`, `'/${image}'`, `'//synk.im/${image}'`, `'https://synk.im/path/app/./${image}'`, `'http://synk.im/${image}'`,
    `'/path/app/${image}'`, "'https://synk.im/path/app/assets/not-approved.webp'", `'${image}.png'`, `'${image}/x'`, `'${image}%20'`, `'${image}@2x.webp'`, `'${image}+1'`, `'${image};v=1'`, `'./${image}&v=1'`, `"./${image}&v=1"`, `'${image},x'`, `'${image}사본'`, `'${image.slice(0, -5)}'`, `'A${image.slice(1)}'`, "'assets/campus hero.webp'", "'/assets/brand/favicon.svg2'", "'/assets/other.svg'",
    // 따옴표 안의 빈칸과 )는 이름의 일부이고, 우리 사이트의 주소는 풀어서 본다(5차 교차 검수 GC1, GC2)
    `'./${image} (1).webp'`, `'${image})'`, `"<img src='./${image} copy.webp'>"`, "'https://synk.im:443/path/app/assets/missing.webp'", "'https://synk.im/path/./app/assets/missing.webp'",
    `'https://synk.im/path/app/../app/${image.replace('.webp', '-x.webp')}'`, "'https://www.synk.im/path/app/assets/missing.webp'", "'HTTPS://SYNK.IM/path/app/assets/missing.webp'", "'https://synk.im/path/app/assets/missing.webp'",
    "'assets/path-' + key + '.webp'", "'./assets/' + key", "'assets/'.concat(key)", '`assets/path-${key}.webp`', '`./assets/${key}-m.webp`', '`./assets/${window.theme}.webp`', '`./assets/${esc(window.theme)}.webp`', '`./assets/${theme.image}.webp`', `\`${image}\${key}\``,
    "`${base}/assets/x.webp`", "['assets', key].join('/')", "'./assets' + '/' + key", '"/assets"', courseImage + ' + ' + courseImage,
    // 빈칸이나 대문자로 시작해도 파일 이름 꼴이거나 이름을 이어 붙이는 앞머리면 부르는 것이다
    "'1x, assets/old.webp 2x'", "' assets/path-' + key", "' assets/' + key", "' assets/scene'.concat(key)", '` assets/${key}`', "'Assets/old.webp'", "'Assets/path-' + key", "' assets/old.webp?x=1'",
    // 크기 표시는 srcset의 값 안에서만 받는다. 다른 곳의 './a.webp 2x'는 묶음에 없는 「a.webp 2x」를 부른다(6차 교차 검수 GA8)
    `'./${image} 2x'`, `\`<img src="${image} 2x">\``, `\`<img data-srcset="${image} 2x">\``, `'${image}2x'`, `\`<img srcset="${image}2x">\``])
    assert.throws(() => check(js), /not in this bundle/, js);
  // 스타일: 글 속의 별표가 글꼴 선언을 주석으로 삼키지 않고, 진짜 주석 속 이름은 세지 않는다
  assert.doesNotThrow(() => check('', `.a{content:'/*'} .b{background:url(${other})} /* 예전 assets/DMMono-Medium.woff2 */`));
  assert.doesNotThrow(() => check('', `/* don't assets/old.webp */ .b{background:url('./${other}')} /* it's */`));
  assert.throws(() => check('', ".a{content:'/*'} .b{background:image-set('assets/old.webp' 1x)} /* 끝 */"), /not in this bundle: assets\/old\.webp/);
  // 첫 쪽: 주석 속 이름은 세지 않고, 미리 받는 그림은 본다
  const head = names => `<!-- 옛 assets/old.webp --><link rel="preload" as="image" imagesrcset="${names}"><link rel="icon" href="/assets/brand/favicon.svg"><meta content="https://synk.im/assets/v13/og/path-app.jpg?v=1">`;
  assert.doesNotThrow(() => check('', '', head(`${image} 1080w, ${other} 1536w`)));
  assert.throws(() => check('', '', head(`${image} 1080w, assets/old.webp 1536w`)), /not in this bundle: assets\/old\.webp/);
});

test('묶음 밖 파일의 ?v= 꼬리표: 첫 쪽의 것은 떼고 싣고, 코드와 스타일에 적혀 있으면 멈춘다(2026-12-15)', async () => {
  const { candidateApp, build } = await createCandidate('outside-tokens');
  const file = name => path.join(candidateApp, name), original = await fs.readFile(file('index.html'), 'utf8'), js = await fs.readFile(file('app.mjs'), 'utf8');
  const share = url => fs.writeFile(file('index.html'), original.replace('<link rel="stylesheet"', `<meta property="og:image" content="${url}"><meta name="twitter:image" content='${url}'><link rel="stylesheet"`));
  // 공유 그림을 누가 새로 올려도 공개.js가 이 첫 쪽을 고치지 않게 한다
  await share('https://synk.im/assets/v13/og/path-app.jpg?v=6f5c4cbd03');
  const html = await fs.readFile(path.join((await build('kept')).output, 'index.html'), 'utf8');
  assert.equal(html.split('https://synk.im/assets/v13/og/path-app.jpg').length, 3);
  assert.deepEqual([...html.matchAll(/([^"']+)\?v=/g)].map(([, name]) => name).sort(), ['./app.mjs', './styles.css'], '꼬리표는 이 묶음의 두 파일에만 남는다');
  await share('https://synk.im/assets/v13/og/path-app.jpg?v=6f5c4cbd03&w=2');
  await assert.rejects(build('odd-token'), /index\.html must not pin a synk\.im file with \?v=: https:\/\/synk\.im\/assets\/v13\/og\/path-app\.jpg/);
  await fs.writeFile(file('index.html'), original);
  for (const [code, url] of [["'https://synk.im/assets/v13/site.js?v=93a84e512b97'", 'https://synk.im/assets/v13/site.js'], [`'./${UI_IMAGES[0]}?v=1'`, './' + UI_IMAGES[0]], ["'//synk.im/assets/v13/site.js?v=1'".replace('assets/', 'a/'), '//synk.im/a/v13/site.js']]) {
    await fs.writeFile(file('app.mjs'), js + `\nwindow.pinned = ${code};`);
    await assert.rejects(build('pinned'), error => error.message === 'PATH app.mjs must not pin a synk.im file with ?v=: ' + url, code);
  }
  for (const [code, url] of [["'https://www.synk.im/a/v13/site.js?v=1'", 'https://www.synk.im/a/v13/site.js'], ["'https://synk.im:443/a.js?v=1'", 'https://synk.im:443/a.js'], ["'(https://synk.im/a.css?v=1)'", 'https://synk.im/a.css']]) {
    await fs.writeFile(file('app.mjs'), js + `\nwindow.pinned = ${code};`);
    await assert.rejects(build('pinned'), error => error.message === 'PATH app.mjs must not pin a synk.im file with ?v=: ' + url, code);
  }
  // 다른 곳의 주소에 괄호나 쉼표가 들어도 그 주소 전체로 가린다(5차 교차 검수 GC4)
  // 앞에 다른 곳의 주소가 있어도 꼬리표가 붙은 뒤의 주소를 본다(6차 교차 검수 GA2). 스타일 파일의 url()은 묶음 안의 파일만 받으니 코드 속 스타일 글로 본다
  for (const [style, url] of [[`url(https://cdn.example/a.png),url(./${UI_IMAGES[0]}?v=1)`, './' + UI_IMAGES[0]], ['url(https://cdn.example/a.png),url(https://synk.im/a/b.css?v=1)', 'https://synk.im/a/b.css'], ['url(//cdn.example/a(1).png),url(/a/b.css?v=1)', '/a/b.css'], [`https://cdn.example/a.png,./${UI_IMAGES[0]}?v=1`, './' + UI_IMAGES[0]]]) {
    await fs.writeFile(file('app.mjs'), js + `\nwindow.bg = '${style}';`);
    await assert.rejects(build('pinned-after-other'), error => error.message === 'PATH app.mjs must not pin a synk.im file with ?v=: ' + url, style);
  }
  await fs.writeFile(file('app.mjs'), js + "\nwindow.bg = 'url(https://cdn.example/a.png?v=1),url(https://example.org/b(2).png?v=2)';");
  await build('other-sites-in-style');
  await fs.writeFile(file('app.mjs'), js + "\nwindow.links = ['https://www.youtube.com/watch?v=abc-123', '//cdn.example/a.js?v=2', `./x?v=${window.key}`, 'a?b=v', 'https://example.org/guide(2026).pdf?v=2', 'https://example.org/a,b.pdf?v=3'];");
  await fs.appendFile(file('styles.css'), '\n/* assets/v13/site.css?v=1 */');
  await assert.rejects(build('pinned-style'), /styles\.css must not pin/);
  await fs.writeFile(file('styles.css'), FIXTURE_CSS);
  await build('other-sites');
});

test('올릴 바탕: 지을 때 본 공개 커밋을 명세에 적고, 주지 않으면 비운다(2026-12-15)', async () => {
  const { build } = await createCandidate('built-on');
  assert.equal(built.manifest.builtOn, null, '검수용 묶음은 어느 공개본 위인지 적지 않는다');
  const commit = '0123456789abcdef0123456789abcdef01234567';
  const result = await build('on-commit', undefined, { builtOn: commit });
  assert.equal(JSON.parse(await fs.readFile(path.join(result.output, 'build-manifest.json'), 'utf8')).builtOn, commit);
  for (const bad of ['', commit.slice(0, 8), 'main', commit + '0']) await assert.rejects(build('bad-commit', undefined, { builtOn: bad }), /full public commit/, bad);
  // 지은 그대로면 공개 관문(tools/lib/묶음명세.cjs)이 받고, 명세를 손으로 고치면 막는다
  const names = result.manifest.files.map(file => file.name).concat('build-manifest.json'), shipped = new Map();
  for (const name of names) shipped.set('path/app/' + name, await fs.readFile(path.join(result.output, name)));
  const gate = () => manifestGate.checkCandidate({ changed: new Map([...shipped.keys()].map(file => [file, { 경로: file, 종류: '새' }])), read: file => shipped.get(file) ?? null, previous: () => null, lastCommit: () => commit });
  assert.deepEqual(gate(), []);
  const { sourceFiles, ...edited } = JSON.parse(shipped.get('path/app/build-manifest.json'));
  shipped.set('path/app/build-manifest.json', Buffer.from(JSON.stringify({ ...edited, sourceFiles: sourceFiles.slice(1) })));
  assert.equal(gate().length, 1);
});

test('바로 짓기 명령은 검수용만 짓는다: 올릴 바탕은 잠금과 자료를 함께 보는 공개판짓기만 적는다(2026-12-15)', async () => {
  const run = (...args) => new Promise(done => execFile(process.execPath, [path.join(ROOT, 'tools/prepare-path-app-public.mjs'), ...args], { windowsHide: true }, (error, _stdout, stderr) => done([error?.code ?? 0, stderr])));
  for (const extra of [['--기준', '0123456789abcdef0123456789abcdef01234567'], ['--기준']]) {
    const target = output(), [code, message] = await run(target, path.join(fixture, 'no-config.json'), ...extra);
    assert.equal(code, 1);
    assert.match(message, /Usage: node tools\/prepare-path-app-public\.mjs <new-workspace-\.tmp-output> <explicit-public-config\.json>$/m);
    await assert.rejects(fs.access(target));
  }
});

test('첫 쪽이 여는 회사 서버 주소는 그 묶음에 든 물어보기 모듈의 것이다(앞 판을 되살려 지어도 맞는다)', async () => {
  const { candidateApp, build } = await createCandidate('workspace-origin');
  const policy = async result => (await fs.readFile(path.join(result.output, 'index.html'), 'utf8')).match(/connect-src ([^;]+);/)[1];
  const base = "'self' https://synthetic-auth.example https://synthetic-account.example";
  assert.equal(await policy(await build('without')), base, '물어보기 모듈이 없는 판은 열지 않는다');
  await fs.appendFile(path.join(candidateApp, 'app.mjs'), "\nimport { WORKSPACE_ORIGIN } from './ask-flow.mjs'; window.ask = WORKSPACE_ORIGIN;");
  const flow = text => fs.writeFile(path.join(candidateApp, 'ask-flow.mjs'), text);
  await flow("// 옛 판\r\nexport const WORKSPACE_ORIGIN = 'https://old-workspace.example';\r\n");
  assert.equal(await policy(await build('old')), base + ' https://old-workspace.example');
  for (const text of ["export const WORKSPACE_ORIGIN = ['https://', 'x.example'].join('');", "export const WORKSPACE_ORIGIN = 'http://old-workspace.example';"]) {
    await flow(text);
    await assert.rejects(build('unreadable'), /one https literal/, text);
  }
  // 주석에 남은 옛 선언은 고르지 않는다(5차 교차 검수 GC3)
  await flow("/*\nexport const WORKSPACE_ORIGIN = 'https://commented-workspace.example';\n*/\nexport const WORKSPACE_ORIGIN = 'https://new-workspace.example';\n");
  assert.equal(await policy(await build('commented')), base + ' https://new-workspace.example');
  // 여러 줄 글 안에 선언처럼 적힌 줄이 있으면 어느 것이 실제 선언인지 가리지 못하니 멈춘다(6차 교차 검수 GA4, GA9)
  for (const [name, real] of [['template', "['https://', 'new.example'].join('')"], ['template-and-literal', "'https://new-workspace.example'"]]) {
    await flow("export const GUIDE = `\nexport const WORKSPACE_ORIGIN = \"https://old-workspace.example\";\n`;\nexport const WORKSPACE_ORIGIN = " + real + ";\n");
    await assert.rejects(build(name), /one https literal/, name);
  }
});

test('홈이 읽는 과정 자료(home-feed.json)를 앱과 같은 후보 자료로 지어 명세에 넣는다', async () => {
  const { FEED_VERSION, homeFeed } = await import('../experiences/path-app/home-feed.mjs');
  const { PROGRAMS, RULES } = await import('../experiences/path-app/study-data.mjs');
  assert.deepEqual(JSON.parse(await fs.readFile(path.join(built.output, 'home-feed.json'), 'utf8')), { version: FEED_VERSION, oldest: null, same: false, programs: [] }, '고정 자료에는 과정이 없다');
  const { candidateApp, build } = await createCandidate('home-feed');
  const program = { ...structuredClone(PROGRAMS.find(p => p.id === 'jj-ug')), id: 'candidate-ug', checkedAt: '2027-01-12' };
  delete program.applyRounds; delete program.afterApply;
  const example = { ...structuredClone(PROGRAMS.find(p => p.example)), id: 'example-only' };
  const rule = RULES.find(r => r.kind === 'finance' && r.visa === program.visa && r.region === program.region);
  await fs.writeFile(path.join(candidateApp, 'study-data.mjs'), `export const PROGRAMS = [${rowLiteral(program)}, ${rowLiteral(example)}];\nexport const RULES = [${rowLiteral(rule)}];\n${selectPrograms}`);
  const result = await build('feed');
  const bytes = await fs.readFile(path.join(result.output, 'home-feed.json'));
  assert.deepEqual(JSON.parse(bytes.toString('utf8')), JSON.parse(JSON.stringify(homeFeed([program]))), '예시 과정은 홈 자료에도 없다');
  // 같은 함수로 지은 것끼리만 견주면 함수가 칸을 빠뜨려도 모른다. 홈이 꼭 받아야 하는 칸은 원자료와 바로 견준다(5차 교차 검수 GA4)
  const [line] = JSON.parse(bytes.toString('utf8')).programs;
  assert.deepEqual([line.id, line.korean, line.term, line.checkedAt, line.source.url], [program.id, program.requires.topik, { ko: program.term.ko, en: program.term.en }, '2027-01-12', program.source.url]);
  assert.ok(program.requires.topik > 0 && Number.isInteger(line.fee) && line.fee > 0, '급수와 첫 학기 금액이 있는 과정으로 본다');
  assert.equal(result.manifest.files.find(file => file.name === 'home-feed.json').sha256, sha(bytes));
  // 되살린 원본에 이 모듈이 없어도 지어지고, 어느 판의 함수로 지었는지 명세에 남는다
  assert.ok(result.manifest.sourceFiles.every(file => !file.file.endsWith('/home-feed.mjs')));
  assert.deepEqual(result.manifest.builder.homeFeed, { file: 'experiences/path-app/home-feed.mjs', version: FEED_VERSION, sha256: sha(await fs.readFile(path.join(ROOT, 'experiences/path-app/home-feed.mjs'))) });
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
  const real = PROGRAMS.map(program => ({ ...program, example: false }));
  assert.deepEqual(publicImages(real), ['assets/univ-a.webp', 'assets/univ-b.webp', 'assets/univ-c.webp']);
  assert.deepEqual(publicImages([real[0], real[0]]), ['assets/univ-a.webp']);
  assert.throws(() => publicImages([{ ...real[0], image: '../secret' }]), /Unapproved PATH image: \.\.\/secret \(.*따라가기 --실행/);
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
  await fs.writeFile(path.join(candidateApp, 'app.mjs'), tableImports() + '\nwindow.scenes = ' + JSON.stringify(UI_IMAGES) + ';');
  const build = (out, publicApp, more) => preparePathAppPublic({ root, config: config(), out: path.join(root, '.tmp', out), publicApp, ...more });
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
  await fs.writeFile(path.join(candidateApp, 'content.mjs'), "export { OFFICIAL_LINKS } from './notice-rows.mjs?part=1#published';");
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
    // SYNK 앱들이 함께 쓰는 상자는 묶음에 담지 않고 synk.im의 한 벌을 그대로 부른다. app.mjs보다 앞에 한 번만 둔다.
    const me = '<script defer src="/assets/me/me.js"></script>', app = '<script type="module" src="app.mjs"></script>';
    assert.ok(html.includes(me) && html.indexOf(me) < html.indexOf(app) && bytes.includes(me));
    await assert.rejects(build(html.replace(me, me + me)), /shared box/);
    await assert.rejects(build(html.replace(me, '').replace(app, app + me)), /shared box/);
    await assert.rejects(build(html.replace(me, me.replace('/assets/me/', '/assets/other/'))), /module entry/);
  } finally { await fs.writeFile(file, saved); }
});
