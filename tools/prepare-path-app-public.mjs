import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { execFile } from 'node:child_process';
import { isDeepStrictEqual, promisify } from 'node:util';
import { pipeline } from 'node:stream/promises';
import { deserialize, serialize } from 'node:v8';
import { fileURLToPath } from 'node:url';
import { readConfig, isLoopback } from '../experiences/synk-account/src/core.mjs';
import { PROGRAMS, RULES, IMAGE_IDS, programsFor, validateStudyData } from '../experiences/path-app/study-data.mjs';
import { CHANNELS, POSTS, allPosts, validateChannelData } from '../experiences/path-app/channel-data.mjs';
import { PROGRAM_DOCS, VISA_DOCS, validateDocsData } from '../experiences/path-app/docs-data.mjs';
import { OFFICIAL_LINKS } from '../experiences/path-app/content.mjs';
import { 글에서읽기, 공개본글 } from './path유학자료만료.mjs';
import { 항목목록 } from './path자료/원문대조.mjs';
import { WORKSPACE_ORIGIN } from '../experiences/path-app/ask-flow.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP = 'experiences/path-app';
const ACCOUNT = 'experiences/synk-account/src';
export const PATH_PUBLIC_URL = 'https://synk.im/path/app/';
const LOCAL_URLS = new Set(['http://127.0.0.1:4326/', 'http://localhost:4326/']);
const ACCOUNT_MODULES = new Set(['core.mjs', 'product-account.mjs', 'document-sync.mjs', 'platform-entry.mjs']);
const FONTS = Object.freeze({
  'assets/SUIT-Variable.woff2': 'docs/브랜드_폰트/SUIT/SUIT-Variable.woff2',
  'assets/InterTight.woff2': 'docs/브랜드_폰트/플랫폼_웹/InterTight-Regular.woff2',
  'assets/SUIT-LICENSE.txt': 'docs/브랜드_폰트/SUIT/LICENSE_OFL.txt',
  'assets/InterTight-LICENSE.txt': 'docs/브랜드_폰트/InterTight/OFL.txt',
  'assets/InterTight-Medium.woff2': 'docs/브랜드_폰트/플랫폼_웹/InterTight-Medium.woff2',
  'assets/InterTight-SemiBold.woff2': 'docs/브랜드_폰트/플랫폼_웹/InterTight-SemiBold.woff2',
  'assets/DMMono-Medium.woff2': 'docs/브랜드_폰트/플랫폼_웹/DMMono-Medium.woff2',
  'assets/DMMono-LICENSE.txt': 'docs/브랜드_폰트/DM_Mono/OFL.txt',
});
/** 앱 히어로와 실사 체험 무대 전용 승인 실사 그림(2026-12-08 시안 A 시네마 스테이지 + 7일터 확장). 대학 과정 그림(publicImages)과 따로 둔다.
 *  출처: hotel-vr ← path-vr-expo, trade-vr ← path-trade-vr, medical-vr ← path-medical-vr, kbeauty-vr ← path-kbeauty-vr, cafe-vr ← path-cafe-vr, startup-vr ← path-startup-vr, airport-vr ← path-airport-vr, interview-study ← path-vr, campus-hero ← 승인 캠퍼스 그림.
 *  서버와 공개 묶음이 이 목록 하나를 함께 읽는다. */
export const UI_IMAGES = Object.freeze([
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
/** 공개판에 싣는 과정이 쓰는 그림만 싣는다. 그림 이름은 자료의 승인 목록(IMAGE_IDS)에 있어야 한다. 예시 과정은 공개판에 없으므로 그 그림도 싣지 않는다. */
export function publicImages(programs = PROGRAMS) {
  const ids = [...new Set(programsFor(programs, true).map(program => program.image).filter(image => image !== null))].sort();
  for (const id of ids) if (!IMAGE_IDS.includes(id)) throw Error('Unapproved PATH image: ' + id);
  return ids.map(id => 'assets/' + id + '.webp');
}
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const slash = value => value.replaceAll('\\', '/');
let esbuild;
function builder() {
  if (!esbuild) { const require = createRequire(import.meta.url); esbuild = require(require.resolve('esbuild', { paths: [path.join(ROOT, 'experiences/synk-account')] })); }
  return esbuild;
}

/** Project only canonical browser-safe fields. Never copy the input file verbatim. */
/** 채널 글을 공개 전에 검사한다. 앱은 브라우저에서 검사하지 않으므로 틀린 글이면 여기서 묶음을 만들지 않는다. */
/** 「내 길」 서류 자료를 공개 전에 검사한다. 공개판에 싣는 과정의 서류만 있어야 한다. */
export function checkDocsData(programDocs = PROGRAM_DOCS, visaDocs = VISA_DOCS, programs = PROGRAMS, translations) {
  return validateDocsData(programDocs, visaDocs, programsFor(programs, true).map((p) => p.id), programs, translations);
}

export function checkChannelData(posts = POSTS, programs = PROGRAMS) {
  // 공개판에 싣는 과정만 넘긴다: 손 글이 예시 과정을 가리키면 공개판에서 빈 연결이 되므로 여기서 막는다.
  const shown = programsFor(programs, true);
  return validateChannelData(CHANNELS, allPosts(shown, posts), shown.map((p) => p.id));
}

// Node 24의 ESM 훅으로 esbuild가 실제 읽은 원문만 불러온다. 디스크와 화면 진입점에는 접근하지 않는다.
const readTableSnapshot = `
  import { registerHooks } from 'node:module';
  import { isDeepStrictEqual, types } from 'node:util';
  import { deserialize, serialize } from 'node:v8';
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  const modules = deserialize(Buffer.concat(chunks));
  const sourceKey = url => url.split(/[?#]/, 1)[0];
  // 후보 자료의 모든 사전과 배열이 공유하는 기본 동작은 모듈 평가 전 확정한다.
  Object.freeze(Object.prototype);
  Object.freeze(Array.prototype);
  registerHooks({
    resolve(specifier, { parentURL }) {
      const url = new URL(specifier, parentURL).href;
      if (!modules.has(sourceKey(url))) throw Error('Missing PATH candidate module: ' + url);
      return { url, shortCircuit: true };
    },
    load(url) { return { format: 'module', source: modules.get(sourceKey(url)), shortCircuit: true }; }
  });
  const [study, docs, channel, content] = await Promise.all(
    ['study-data.mjs', 'docs-data.mjs', 'channel-data.mjs', 'content.mjs']
      .map(file => import('snapshot:///experiences/path-app/' + file)));
  const { RULES, PROGRAMS } = study;
  const { PROGRAM_DOCS, VISA_DOCS, TRANSLATE_DOCS } = docs;
  const { CHANNELS, POSTS } = channel;
  // 원본과 화면용 변환 결과를 각각 검사한다. 변환이 입력 객체를 수정해도 원래 값을 보존한다.
  const tables = { RULES, PROGRAMS, PROGRAM_DOCS, VISA_DOCS, TRANSLATE_DOCS, CHANNELS, POSTS, OFFICIAL_LINKS: content.OFFICIAL_LINKS };
  function snapshot(data) {
    const seen = new Set();
    function visit(value) {
      if (value === null || typeof value !== 'object' || seen.has(value)) return;
      if (types.isProxy(value)) throw Error('Candidate data must contain plain records');
      const proto = Object.getPrototypeOf(value);
      if (Array.isArray(value) ? proto !== Array.prototype : proto !== null && proto !== Object.prototype)
        throw Error('Candidate data must contain plain records');
      seen.add(value);
      for (const key of Reflect.ownKeys(value)) {
        if (Array.isArray(value) && key === 'length') continue;
        const field = Object.getOwnPropertyDescriptor(value, key);
        if (typeof key !== 'string' || !field.enumerable || !Object.hasOwn(field, 'value'))
          throw Error('Candidate data must contain plain fields');
        visit(field.value);
      }
    }
    visit(data);
    return structuredClone(data);
  }
  const raw = snapshot(tables);
  const sameData = (value, saved) => isDeepStrictEqual(snapshot(value), saved);
  const selection = study.programsFor(PROGRAMS, true);
  const shown = snapshot(selection);
  const selectorChangedSource = !sameData(tables, raw);
  const publicPosts = channel.allPosts(selection);
  const changed = selectorChangedSource || !sameData(tables, raw) || !sameData(selection, shown);
  process.stdout.write(serialize({ raw, shown, publicPosts: snapshot(publicPosts), changed }));
`;
const execNode = promisify(execFile);
async function candidateTables(modules) {
  const reader = execNode(process.execPath, ['--permission', '--input-type=module', '--eval', readTableSnapshot],
    { env: {}, encoding: 'buffer', timeout: 120_000, maxBuffer: 8 * 1024 * 1024, windowsHide: true });
  const [{ stdout }] = await Promise.all([reader, pipeline([serialize(modules)], reader.child.stdin)]);
  const { raw: tables, shown, publicPosts, changed } = deserialize(stdout);
  for (const [name, value] of Object.entries(tables)) {
    if (value === null || typeof value !== 'object') throw Error('Missing candidate data: ' + name);
  }
  validateStudyData(tables.RULES, tables.PROGRAMS);
  checkDocsData(tables.PROGRAM_DOCS, tables.VISA_DOCS, tables.PROGRAMS, tables.TRANSLATE_DOCS);
  const expectedPrograms = programsFor(tables.PROGRAMS, true);
  const programIds = expectedPrograms.map(p => p.id);
  validateChannelData(tables.CHANNELS, tables.POSTS, programIds);
  if (changed) throw Error('Candidate projection changed PATH source data');
  if (!isDeepStrictEqual(shown, expectedPrograms)) throw Error('Candidate public programs disagree with the study catalog');
  validateChannelData(tables.CHANNELS, publicPosts, programIds);
  const byId = new Map(publicPosts.map(post => [post.id, post]));
  for (const post of tables.POSTS) {
    if (!isDeepStrictEqual(post, byId.get(post.id))) throw Error('Missing or changed public post: ' + post.id);
  }
  const programsWithRounds = expectedPrograms.filter(p => p.applyRounds?.length);
  for (const program of programsWithRounds) {
    const id = 'univ-' + program.id, post = byId.get(id);
    if (!post || post.checkedAt !== program.checkedAt || post.postedAt !== program.postedAt || post.source.url !== program.source.url)
      throw Error('Missing or changed public post: ' + id);
  }
  if (byId.size !== tables.POSTS.length + programsWithRounds.length) throw Error('Unexpected public posts');
  return tables;
}

/**
 * 뒷걸음 검사(2026-11-27, 자료갱신 설계 검토 D4): 자료를 하루 두 번 고치므로, 옛 작업본에서 지은 묶음이 공개본의 새 확인일을 되돌리지 않게 한다.
 * 공개본 app.mjs의 글에서 항목마다 checkedAt을 읽어(만료 감시와 같은 글 읽기), 새 자료의 값이 그보다 앞이면 멈춘다.
 * 공개본에 없는 항목(새 항목)과 공개본에서 못 읽은 항목은 견주지 않는다.
 */
export function checkNoRegression(publicAppText, items = 항목목록({ RULES, PROGRAMS, POSTS, PROGRAM_DOCS, VISA_DOCS, OFFICIAL_LINKS })) {
  const shown = 글에서읽기(publicAppText, items.map(item => item.id));
  const back = items.filter(item => { const live = shown.get(item.id)?.checkedAt; return live && item.checkedAt < live; });
  if (back.length) throw Error('PATH data would move checked dates backwards (rebuild from the latest origin): ' + back.map(item => `${item.id} ${item.checkedAt} < ${shown.get(item.id).checkedAt}`).join(', '));
  return { compared: [...shown.values()].filter(value => value.checkedAt).length };
}

export function validatePathConfig(raw, { targetUrl = PATH_PUBLIC_URL, local = false } = {}) {
  if (local ? !LOCAL_URLS.has(targetUrl) : targetUrl !== PATH_PUBLIC_URL) throw Error('PATH requires its exact registered callback URL.');
  const checked = readConfig(raw, targetUrl), client = checked.clients['path-app'];
  if (!checked.configured || typeof client?.clientId !== 'string' || !/^[a-zA-Z0-9_.-]{1,200}$/.test(client.clientId) || client.redirectUri !== targetUrl)
    throw Error('PATH needs an explicit path-app client for this exact callback.');
  for (const [name, entry] of Object.entries(raw.clients || {})) {
    if (!entry || typeof entry !== 'object' || Object.keys(entry).some(key => !['clientId', 'redirectUri'].includes(key))) throw Error('Only public OAuth client fields are allowed.');
    if (name !== 'path-app' && entry.clientId === client.clientId) throw Error('PATH requires its own client identity.');
  }
  const endpoint = (value, originOnly = false) => {
    const url = new URL(value);
    if (url.protocol !== 'https:' || isLoopback(url.hostname) || url.username || url.password || url.search || url.hash || originOnly && url.pathname !== '/')
      throw Error('Account endpoints must be public HTTPS addresses without credentials or query.');
    return originOnly ? url.origin : url.href;
  };
  const key = checked.supabasePublishableKey;
  if (!/^sb_publishable_[a-zA-Z0-9_-]+$/.test(key) && !/^[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+$/.test(key)) throw Error('A public publishable or anon key is required.');
  return { version: 1, supabaseUrl: endpoint(checked.supabaseUrl, true), supabasePublishableKey: key,
    accountApiUrl: endpoint(checked.accountApiUrl, true), portalUrl: endpoint(checked.portalUrl),
    clients: { 'path-app': { clientId: client.clientId, redirectUri: targetUrl } },
    authorizationClients: [{ product: 'platform', clientId: client.clientId, redirectUris: [targetUrl] }] };
}

export function pathContentSecurityPolicy(config, { workspace = true } = {}) {
  // Workspace(회사 서버)는 「사람에게 연결」 · 「내 상담」의 학생 경로다(AI상담_설계.md 「구조와 보안」). 계정이 있는 판에만 연다.
  // 물어보기 모듈이 묶음에 들지 않은 판(tools/path자료/공개판짓기.mjs로 지은 자료 회차)은 Workspace를 열지 않는다(2026-11-28).
  const connections = config ? `'self' ${[...new Set([new URL(config.supabaseUrl).origin, new URL(config.accountApiUrl).origin, ...(workspace ? [new URL(WORKSPACE_ORIGIN).origin] : [])])].join(' ')}` : "'none'";
  return `default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src ${connections}; object-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'none'`;
}

async function readCanonical(file, workspace, sources) {
  const resolved = await fs.realpath(file);
  if (resolved !== path.resolve(file)) throw Error('Source must not follow a file or directory link.');
  const bytes = await fs.readFile(resolved), name = slash(path.relative(workspace, resolved)), digest = sha(bytes);
  if (sources.has(name) && sources.get(name) !== digest) throw Error('Source changed during build: ' + name);
  sources.set(name, digest);
  return bytes;
}

/** Both preview and public artifacts use this fully bundled dependency graph. */
export async function bundlePathApp({ root = ROOT, appRoot = path.join(root, APP) } = {}, moduleSnapshot) {
  const workspace = await fs.realpath(root), application = await fs.realpath(appRoot), sources = new Map();
  const compiler = builder();
  const compiled = await compiler.build({ absWorkingDir: workspace, entryPoints: [path.join(application, 'app.mjs')], outfile: 'app.mjs',
    bundle: true, write: false, format: 'esm', platform: 'browser', target: 'es2022', charset: 'utf8', legalComments: 'eof', metafile: true, logLevel: 'silent',
    plugins: [{ name: 'path-public-module-boundary', setup(build) {
      build.onLoad({ filter: /.*/ }, async args => {
        const appName = path.relative(application, args.path), accountName = path.relative(path.join(workspace, ACCOUNT), args.path);
        const ownModule = /^[a-z][a-z0-9_-]*\.mjs$/i.test(appName) && !/^(?:server|.*\.test)\.mjs$/i.test(appName);
        if (!ownModule && !ACCOUNT_MODULES.has(accountName)) throw Error('Module outside the PATH source allowlist: ' + slash(path.relative(workspace, args.path)));
        const contents = (await readCanonical(args.path, workspace, sources)).toString('utf8');
        moduleSnapshot?.set('snapshot:///' + slash(path.relative(workspace, args.path)), contents);
        return { contents, loader: 'js' };
      });
    } }],
  });
  if (compiled.outputFiles.length !== 1 || Object.values(compiled.metafile.outputs).some(output => output.imports.length)
      || /\bimport\s*\(/.test(compiled.outputFiles[0].text)) throw Error('PATH entry must bundle its complete module graph.');
  for (const [name, hash] of sources) {
    // On Windows, path.relative returns an absolute path for a module on another drive.
    const file = path.resolve(workspace, name);
    if (sha(await fs.readFile(file)) !== hash) throw Error('Source changed during build: ' + name);
  }
  return { bytes: compiled.outputFiles[0].contents, sources, esbuildVersion: compiler.version };
}

async function destination(out, workspace) {
  if (!out) throw Error('Choose a new output directory inside the workspace .tmp directory.');
  const target = path.resolve(out), relative = path.relative(path.join(workspace, '.tmp'), target);
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) throw Error('Use a new output directory inside the workspace .tmp directory.');
  try { await fs.lstat(target); throw Error('Output already exists; choose a new directory.'); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  for (let parent = path.dirname(target); parent !== workspace; parent = path.dirname(parent)) {
    try { if ((await fs.lstat(parent)).isSymbolicLink()) throw Error('Output must not follow a directory link.'); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
  return target;
}

function assetName(value, files) {
  const name = value.startsWith('./') ? value.slice(2) : value;
  if (!name || /^[/.]/.test(name) || /[?#\\%]/.test(name) || name.split('/').includes('..') || !files.has(name)) throw Error('Unknown or non-local PATH asset: ' + value);
  return name;
}

function publicCss(css, files) {
  if (/@import\b/i.test(css)) throw Error('External stylesheets are not allowed.');
  const urlPattern = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^\s)]+))\s*\)/gi;
  css = css.replace(/@font-face\s*\{[^}]*\}/gi, block => block.replace(urlPattern, (match, a, b, c) => {
    const value = a ?? b ?? c;
    const name = assetName(value.startsWith('/assets/') ? value.slice(1) : value, files);
    if (!name.endsWith('.woff2')) throw Error('Only approved bundled fonts may appear in @font-face.');
    return `url('./${name}')`;
  }));
  for (const match of css.matchAll(urlPattern)) {
    const value = match[1] ?? match[2] ?? match[3];
    if (value.startsWith('data:image/svg+xml,')) continue;
    assetName(value, files);
  }
  return css;
}

// 첫 쪽에 남겨 두는 검색용 두 가지(2026-12-10): 대표 주소 한 줄과, 실행되지 않는 구조화 자료 한 덩어리.
const CANONICAL_LINK = `<link rel="canonical" href="${PATH_PUBLIC_URL}">`;
// 검색 문구를 바꿀 때는 index.html의 JSON-LD 태그 전문을 함께 검토하고 해시도 갱신한다.
const SEARCH_TAG_SHA256 = 'b70543e2676c7bb41661273bb1d0951f2a8897e544cfdb6fc103cb97fb70912b';

function publicHtml(html, files, config, { workspace = true } = {}) {
  if (!html.includes('<meta charset="utf-8">') || /<(?:base|style|iframe|object)\b|\b(?:style|on[a-z]+)\s*=|http-equiv=["']Content-Security-Policy/i.test(html)) throw Error('Unexpected inline HTML or public policy.');
  const blocks = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
  const searchData = blocks.filter(([, attrs]) => attrs === ' type="application/ld+json"'), scripts = blocks.filter(block => !searchData.includes(block));
  if (searchData.length !== 1 || sha(searchData[0][0]) !== SEARCH_TAG_SHA256) throw Error('PATH search data must be one schema.org block about synk.im.');
  const canonical = html.match(/<link\b[^>]*\bcanonical\b[^>]*>/gi) || [];
  if (canonical.length !== 1 || canonical.some(tag => tag !== CANONICAL_LINK)) throw Error('PATH canonical link must be its one public address.');
  if (scripts.length !== 1 || scripts[0][2].trim() || !/\btype="module"/.test(scripts[0][1]) || !/\bsrc="(?:\.\/)?app\.mjs"/.test(scripts[0][1])) throw Error('PATH must have one app.mjs module entry.');
  html = html.replace(/<([a-z][a-z0-9:-]*)\b([^>]*)>/gi, (tag, tagName, attrs) => {
    if (tag === CANONICAL_LINK) return tag;
    return tag.replace(/\b(src|href)=(['"])(.*?)\2/gi, (attribute, name, quote, value) => {
      if (value.startsWith('#')) return attribute;
      if (tagName.toLowerCase() === 'link' && /\brel=['"]icon['"]/i.test(attrs) && (value.startsWith('data:image/svg+xml,') || value === '/assets/brand/favicon.svg')) return attribute;
      const file = assetName(value, files), token = /\.(?:mjs|css)$/.test(file) ? '?v=' + sha(files.get(file)) : '';
      return `${name}="./${file}${token}"`;
    });
  });
  return html.replace('<meta charset="utf-8">', `<meta charset="utf-8">\n<meta name="synk-path-runtime" content="public-web">\n<meta name="referrer" content="no-referrer">\n<meta http-equiv="Content-Security-Policy" content="${pathContentSecurityPolicy(config, { workspace })}">`);
}

/** 공개본 대조용 핵심 출력 파일. build-manifest.json과 함께 올라가야 하는 화면 셋이다. */
export const PATH_OUTPUT_FILES = Object.freeze(['app.mjs', 'index.html', 'styles.css']);

/** files 지도에서 핵심 출력 파일의 SHA-256을 이름 순으로 낸다. */
export function pathOutputFiles(files) {
  return PATH_OUTPUT_FILES.filter(name => files.has(name)).sort().map(file => ({ file, sha256: sha(files.get(file)) }));
}

/** Produce a new isolated candidate only. Registration and deployment are separate. */
export async function preparePathAppPublic({ out, config, targetUrl = PATH_PUBLIC_URL, root = ROOT, publicApp } = {}) {
  const publicConfig = validatePathConfig(config, { targetUrl });
  const workspace = await fs.realpath(root), output = await destination(out, workspace);
  const moduleSnapshot = new Map();
  const compiled = await bundlePathApp({ root: workspace }, moduleSnapshot), sources = compiled.sources, files = new Map([['app.mjs', compiled.bytes]]);
  const tables = await candidateTables(moduleSnapshot);
  const programs = tables.PROGRAMS;
  const regression = typeof publicApp === 'string' ? checkNoRegression(publicApp, 항목목록(tables)) : null;
  for (const [name, source] of Object.entries(FONTS)) files.set(name, await readCanonical(path.join(workspace, source), workspace, sources));
  for (const name of publicImages(programs)) files.set(name, await readCanonical(path.join(workspace, APP, name), workspace, sources));
  for (const name of UI_IMAGES) files.set(name, await readCanonical(path.join(workspace, APP, name), workspace, sources));
  const css = (await readCanonical(path.join(workspace, APP, 'styles.css'), workspace, sources)).toString('utf8');
  files.set('styles.css', publicCss(css, files));
  files.set('config.json', JSON.stringify(publicConfig, null, 2) + '\n');
  const html = (await readCanonical(path.join(workspace, APP, 'index.html'), workspace, sources)).toString('utf8');
  files.set('index.html', publicHtml(html, files, publicConfig, { workspace: sources.has(APP + '/ask-flow.mjs') }));
  for (const [name, hash] of sources) if (sha(await fs.readFile(path.join(workspace, name))) !== hash) throw Error('Source changed during build: ' + name);
  const manifest = { version: 1, product: 'path-app', targetUrl, configFile: 'config.json',
    builder: { file: 'tools/prepare-path-app-public.mjs', sha256: sha(await fs.readFile(fileURLToPath(import.meta.url))), esbuildVersion: compiled.esbuildVersion },
    sourceFiles: [...sources].sort(([a], [b]) => a.localeCompare(b)).map(([file, sha256]) => ({ file, sha256 })),
    files: [...files].map(([name, bytes]) => ({ name, bytes: Buffer.byteLength(bytes), sha256: sha(bytes) })),
    // 공개본과 명세가 같은 판인지 대조하는 핵심 출력 해시(2026-12-06: 화면 셋만 올리고 명세를 빠뜨린 장애 재발 방지).
    outputFiles: pathOutputFiles(files),
    transformations: ['bundle complete PATH and canonical account module graph', 'relative approved font assets', 'self-only script and style CSP, configured account origins', 'entry cache tokens'],
    regression: regression ? { checkedAgainst: PATH_PUBLIC_URL + 'app.mjs', compared: regression.compared } : { skipped: process.env.SYNK_PATH_REGRESSION_SKIP || 'not requested' },
    limitations: { registrationVerified: false, realLoginVerified: false, browserVerified: false, deployed: false } };
  files.set('build-manifest.json', JSON.stringify(manifest, null, 2) + '\n');
  await destination(output, workspace); await fs.mkdir(path.dirname(output), { recursive: true });
  await destination(output, workspace); await fs.mkdir(output);
  for (const [name, bytes] of files) { const file = path.join(output, name); await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, bytes, { flag: 'wx' }); }
  return { output, product: 'path-app', targetUrl, fileCount: files.size, manifest };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [out, configFile, ...extra] = process.argv.slice(2);
  if (!out || !configFile || extra.length) throw Error('Usage: node tools/prepare-path-app-public.mjs <new-workspace-.tmp-output> <explicit-public-config.json>');
  // 뒷걸음 검사는 지금 공개본을 받아 한다. 받지 못하면 멈춘다. 일부러 되돌릴 때만 SYNK_PATH_REGRESSION_SKIP=<까닭>.
  const skip = process.env.SYNK_PATH_REGRESSION_SKIP;
  const publicApp = skip ? undefined : await 공개본글();
  const { manifest, ...result } = await preparePathAppPublic({ out, config: JSON.parse(await fs.readFile(configFile, 'utf8')), publicApp });
  console.log(JSON.stringify(result, null, 2));
}
