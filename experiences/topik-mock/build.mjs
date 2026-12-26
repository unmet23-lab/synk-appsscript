#!/usr/bin/env node
// TOPIK 실전 모의시험 빌드: 화면과 시험지, 그림, 소리를 experiences/topik-mock/dist/에 모은다.
//   node experiences/topik-mock/build.mjs
// 하는 일
//   1. 문항 묶음(data/parts)에서 두 시험지를 짓는다. 문항 검사와 이중 검수를 모두 통과해야 한다.
//   2. src를 옮기고, writing.mjs가 부르는 WORLD 앱 글 검사기를 vendor/로 옮겨 경로를 바꾼다(WORLD 앱은 읽기만).
//      링크 미리 보기 그림(src/og.png)은 크기를 확인하고, 로고와 파비콘은 브랜드 정본의 지문을 확인한 뒤 brand/에 옮긴다.
//   3. 글꼴: SUIT는 tools/lib/브랜드폰트.js의 지문으로, Inter Tight 가변 woff2는 지문만 확인해 그대로, DM Mono는 정본 TTF의 지문을 확인한 뒤 woff2로 바꾼다.
//   4. 시험지가 부르는 그림 · 소리 파일을 옮기고, 없는 파일이 있거나 그림이 글과 다르면 멈춘다.
//   5. 엄격한 CSP 검사: innerHTML류, style 속성, 인라인 스크립트, 바깥 주소를 막는다. 바깥 주소는 공개 알림(og · canonical · JSON-LD)의 synk.im 주소만 받는다.
//   6. 다 만든 뒤에 dist를 한 번에 바꾼다. 도중에 멈추면 앞 dist가 그대로 남는다.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import * as acorn from 'acorn';
import { SaxesParser } from 'saxes';
import { parse } from 'parse5';
import { EXAMS } from './blueprint.mjs';
import { pictureProblems } from './tools/그림만들기.mjs';
import { checkPart } from './tools/문항검사.mjs';
import { moveOver, withLock } from './tools/잠금.mjs';
import { mockOutcome } from './tools/지문.mjs';
import { buildForm, readParts } from './tools/합치기.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const OUT = path.join(HERE, 'dist');
const WORK = path.join(HERE, '.dist-new'); // 만드는 중인 결과물
const require = createRequire(import.meta.url);

const SRC_FILES = ['index.html', 'app.css', 'fonts.css', 'app.mjs', 'exam.mjs', 'copy.mjs', 'chart.mjs', 'writing.mjs', 'card.mjs', 'embed.mjs'];
// 글이 아닌 화면 원천: 바이트 그대로 옮기고 크기를 확인한다. og.png는 tools/공유그림.cjs가 card.mjs의 배치로 그린다.
const SRC_PNG = [{ name: 'og.png', width: 1200, height: 630 }];
const WORLD_CHECK = path.join(ROOT, 'experiences', 'synk-world-app', 'world-writing-check.mjs');
const WORLD_IMPORT = '../../synk-world-app/world-writing-check.mjs';
// 앱 안 모드(?embed=level)가 SYNK LEVEL 앱의 월드 틀과 함께 쓰는 약속 모듈. 검사기처럼 dist/vendor로 옮기고 embed.mjs의 경로를 바꾼다.
const CONTRACT = path.join(ROOT, 'experiences', 'play-common', 'level-full-mock.mjs');
const CONTRACT_IMPORT = '../../play-common/level-full-mock.mjs';

// 정본 TTF의 지문(docs/브랜드_폰트, 2026-12-04에 잰 값). 바뀌면 조용히 다른 글꼴을 싣지 않고 멈춘다.
const TTF = [
  { file: 'DM_Mono/DMMono-Regular.ttf', out: 'DMMono-Regular.woff2', sha: '55b4c98f123daebb3ed27947ba47b2af00554fc6284d639a540bcef5e6258ad2' },
  { file: 'DM_Mono/DMMono-Medium.ttf', out: 'DMMono-Medium.woff2', sha: 'fd327daf461db87b44a87def475d251bf03b997f7c07d9680592d75dbbfaad0b' },
];
// 이미 woff2인 정본은 지문만 확인하고 그대로 옮긴다. Inter Tight는 굵기 가변(wght 100~900)이라 300과 800이 제 굵기로 나온다(12-09 잰 값).
const WOFF2 = [
  { file: 'InterTight/InterTight-Variable.woff2', out: 'InterTight-Variable.woff2', sha: '1dcfd7cf59c0d8f20fbadc6326dd1bc2389dddfc42082978490d8c818206a743' },
];
// 브랜드 로고 정본(docs/디자인/브랜드로고_정본_20261209, 12-09 유호님 확정)의 지문. brand/에 옮긴다.
const BRAND_DIR = path.join(ROOT, 'docs', '디자인', '브랜드로고_정본_20261209');
const BRAND = [
  { file: 'svg/synk-master-white.svg', out: 'synk-master-white.svg', sha: '93fda4452fe066e2c6f5860a762ebbca53f1cddb883eb954a7b8422ed8490c22' },
  { file: 'svg/favicon.svg', out: 'favicon.svg', sha: '97ba5bb6e0c7036515a819ca5c71bae24b41a09eecf24fc66ded64abdf66bedf' },
  { file: 'favicon-synk-im/assets/favicon-synk-20260919-32.png', out: 'favicon-32.png', sha: '8cef0725e9ec04b412ad007dc25332f193b3b79d54eefb4461d72a26f974b53a' },
  { file: 'png/apple-touch-icon.png', out: 'apple-touch-icon.png', sha: '9945db030b6a44171788be259372dbe19a75e1b1d156145855c53e9961919adc' },
];
const LICENSES = [
  ['SUIT/LICENSE_OFL.txt', 'SUIT-OFL.txt'],
  ['InterTight/OFL.txt', 'InterTight-OFL.txt'],
  ['DM_Mono/OFL.txt', 'DMMono-OFL.txt'],
];
const FONT_DIR = path.join(ROOT, 'docs', '브랜드_폰트');

const sha256 = buf => crypto.createHash('sha256').update(buf).digest('hex');
const rel = file => path.relative(ROOT, file).replace(/\\/g, '/');

function fail(message) {
  const error = new Error(message);
  error.build = true;
  throw error;
}

// ── 1. 시험지 ── 문항 검사와 이중 검수를 지금 내용으로 모두 통과한 문항만 낸다(설계 8절).
function readForms() {
  const parts = readParts(), problems = parts.flatMap(({ name, data }) => checkPart(data, name));
  if (problems.length) fail(`문항 검사 문제 ${problems.length}개\n  - ${problems.slice(0, 12).join('\n  - ')}`);
  const open = parts.flatMap(({ data }) => data.items).map(item => [item.id, mockOutcome(item)]).filter(([, outcome]) => outcome !== 'pass');
  if (open.length) fail(`지금 내용으로 이중 검수를 통과하지 않은 문항 ${open.length}개(tools/검수.mjs 현황): ${open.slice(0, 12).map(([id, outcome]) => `${id}(${outcome})`).join(' ')}`);
  return Object.keys(EXAMS).map(exam => buildForm(exam, parts));
}

// 문항이 부르는 파일(그림 · 소리) 경로를 모두 모은다.
function filesOf(value, found = new Set()) {
  if (Array.isArray(value)) for (const v of value) filesOf(v, found);
  else if (value && typeof value === 'object') {
    for (const [key, v] of Object.entries(value)) {
      if (key === 'file' && typeof v === 'string' && v) found.add(v);
      else filesOf(v, found);
    }
  }
  return found;
}

// ── 3. 글꼴 ──
function buildFonts(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const brand = require(path.join(ROOT, 'tools', 'lib', '브랜드폰트.js'));
  fs.writeFileSync(path.join(dir, 'SUIT-Variable.woff2'), brand.woff2());
  const jobs = [];
  for (const font of TTF) {
    const source = path.join(FONT_DIR, font.file);
    if (!fs.existsSync(source)) fail(`글꼴 정본이 없다: ${rel(source)}`);
    const bytes = fs.readFileSync(source), got = sha256(bytes);
    if (got !== font.sha) fail(`글꼴 정본의 지문이 다르다: ${rel(source)}\n  못박은 것 ${font.sha}\n  지금 파일 ${got}`);
    jobs.push({ out: path.join(dir, font.out), bytes });
  }
  // 지문을 확인한 바이트를 그대로 건넨다(정본 파일을 다시 읽지 않는다).
  const script = [
    'import base64, io, sys',
    'from fontTools.ttLib import TTFont',
    'for out, line in zip(sys.argv[1:], sys.stdin):',
    '    font = TTFont(io.BytesIO(base64.b64decode(line)))',
    "    font.flavor = 'woff2'",
    '    font.save(out)',
  ].join('\n');
  const run = spawnSync(process.env.PYTHON || 'python', ['-c', script, ...jobs.map(job => job.out)], { input: jobs.map(job => `${job.bytes.toString('base64')}\n`).join(''), encoding: 'utf8', env: { ...process.env, PYTHONIOENCODING: 'utf-8' } });
  if (run.error || run.status !== 0) fail(`woff2 변환 실패(Python fontTools · brotli 필요): ${run.error?.message || run.stderr}`);
  for (const font of WOFF2) fs.writeFileSync(path.join(dir, font.out), pinned(path.join(FONT_DIR, font.file), font.sha, '글꼴 정본'));
  for (const font of [...TTF, ...WOFF2]) {
    const out = path.join(dir, font.out);
    const head = fs.readFileSync(out).subarray(0, 4).toString('latin1');
    if (head !== 'wOF2') fail(`woff2가 아니다: ${font.out}`);
  }
  for (const [source, name] of LICENSES) fs.copyFileSync(path.join(FONT_DIR, source), path.join(dir, name));
}

// 지문이 못박은 값과 같을 때만 바이트를 돌려준다.
function pinned(source, sha, what) {
  if (!fs.existsSync(source)) fail(`${what}이 없다: ${rel(source)}`);
  const bytes = fs.readFileSync(source), got = sha256(bytes);
  if (got !== sha) fail(`${what}의 지문이 다르다: ${rel(source)}\n  못박은 것 ${sha}\n  지금 파일 ${got}`);
  return bytes;
}

/** PNG의 가로 · 세로(IHDR). PNG가 아니면 null. */
export function pngSize(bytes) {
  if (bytes.length < 24 || bytes.readUInt32BE(0) !== 0x89504e47 || bytes.subarray(12, 16).toString('latin1') !== 'IHDR') return null;
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

// ── 브랜드 로고 · 파비콘 ──
function buildBrand(dir) {
  fs.mkdirSync(dir, { recursive: true });
  for (const asset of BRAND) fs.writeFileSync(path.join(dir, asset.out), pinned(path.join(BRAND_DIR, asset.file), asset.sha, '브랜드 정본'));
}

// ── 5. CSP 검사 ──
const JS_BANNED = [
  [/\.innerHTML\b/, 'innerHTML'], [/\.outerHTML\b/, 'outerHTML'], [/insertAdjacentHTML/, 'insertAdjacentHTML'],
  [/document\.write\s*\(/, 'document.write'], [/\beval\s*\(/, 'eval'], [/new\s+Function\s*\(/, 'new Function'],
  [/setAttribute\(\s*['"`]style['"`]/, "setAttribute('style')"], [/\.style\.cssText/, 'style.cssText'],
  [/\.style\.(?!setProperty\()[a-zA-Z]+\s*=(?!=)/, 'style.<속성> ='], [/\.style\.setProperty\(\s*['"`](?!--)/, '사용자 속성이 아닌 setProperty'],
  [/https?:\/\/(?!www\.w3\.org\/)/, '바깥 주소'],
];
const HTML_BANNED = [[/https?:\/\/(?!www\.w3\.org\/)/, '바깥 주소']];
const CSS_BANNED = [[/@import/i, '@import'], [/image-set\s*\(/i, 'image-set()(주소는 url()로만 부른다)'], [/expression\s*\(/i, 'expression()']];
// 그림 안의 꾸밈도 CSP(style-src 'self')를 따른다: <style> 요소와 style 속성을 두지 않고 채움과 선은 SVG 속성으로 적는다.
const SVG_BANNED = [[/<script[\s>]/i, '<script>'], [/\son[a-z]+\s*=/i, 'on* 속성'], [/<foreignObject/i, 'foreignObject'], [/(?:xlink:)?href\s*=\s*['"](?!#)/i, '바깥 참조'],
  // 이름공간 접두어에는 XML 이름의 어떤 글자든 올 수 있다(s.v:style 같은 것도 style이다).
  [/<(?:[^\s<>/:!?'"=]+:)?style[\s>/]/i, '<style> 요소'], [/\s(?:[^\s<>/:'"=]+:)?style\s*=/i, 'style 속성']];

// 그림은 XML로도 읽어 요소와 속성의 이름(접두어를 뗀 이름)으로 본다. 위 글자 꼴 규칙은 접두어에 XML 이름에는 되지만 정규식의 \s에 드는 글자
// (U+1680 같은)를 넣으면 비켜 갈 수 있다. 이 검사가 기준이고, 읽지 못하는 그림은 통과시키지 않는다.
const SVG_TAGS = new Set(['style', 'script', 'foreignObject']);
export function svgTreeProblems(text) {
  const out = [], parser = new SaxesParser({ xmlns: true, position: true });
  const at = label => out.push([parser.line, label]);
  parser.on('opentag', node => {
    if (SVG_TAGS.has(node.local)) at(`<${node.local}> 요소`);
    for (const a of Object.values(node.attributes)) {
      if (a.prefix === 'xmlns' || a.name === 'xmlns') continue;
      if (a.local === 'style') at('style 속성');
      else if (/^on/i.test(a.local)) at('on* 속성');
      else if (a.local === 'href' && !a.value.startsWith('#')) at('바깥 참조');
      // 움직임(set · animate)으로 꾸밈 · 사건 · 참조 속성을 바꾸는 것도 같다.
      else if (a.local === 'attributeName' && /^(?:[^:]*:)?(?:style|on|href)/i.test(a.value.trim())) at(`움직임이 바꾸는 ${a.value.trim()} 속성`);
    }
  });
  parser.on('processinginstruction', pi => at(`처리 지시 <?${pi.target}?>`));
  parser.on('doctype', () => at('DOCTYPE'));
  try { parser.write(text).close(); } catch (error) { at(`XML로 읽지 못함(${String(error.message).split('\n')[0].slice(0, 80)})`); }
  return out;
}

// 시험장의 CSP. 바꿀 때는 이 값과 src/index.html을 함께 고친다.
export const CSP = "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self'; media-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'";

// 주석은 빼고 본다(설명 글에 innerHTML이라는 낱말이 나온다). 줄바꿈은 남겨야 걸린 줄 번호가 맞는다.
const blank = found => found.replace(/[^\n]+/g, '');
const stripBlockComments = code => code.replace(/\/\*[\s\S]*?\*\//g, blank);
const stripJsComments = code => stripBlockComments(code).replace(/(^|[^:\\])\/\/.*$/gm, '$1');

/** 옮겨 싣는 검사기가 다른 파일을 부르는가(import, 동적 import(), export … from). 글자 맞추기가 아니라 문법을 읽어 찾으므로
 *  문자열 · 주석 속의 낱말은 걸리지 않고 한글 이름의 다시 내보내기도 놓치지 않는다. 부르는 글을 돌려주고, 없으면 null, 읽지 못하면 그 까닭을 돌려준다. */
export function vendorLoads(code) {
  let tree;
  try { tree = acorn.parse(code, { ecmaVersion: 'latest', sourceType: 'module' }); } catch (error) { return `문법을 읽지 못함(${error.message})`; }
  const LOADS = ['ImportDeclaration', 'ExportAllDeclaration', 'ImportExpression'];
  const found = [];
  const visit = node => {
    if (LOADS.includes(node.type) || (node.type === 'ExportNamedDeclaration' && node.source)) found.push(code.slice(node.start, node.end));
    for (const value of Object.values(node)) for (const child of Array.isArray(value) ? value : [value]) if (typeof child?.type === 'string') visit(child);
  };
  visit(tree);
  return found.length ? found[0].replace(/\s+/g, ' ').slice(0, 80) : null;
}

// name 파일에서 부른 주소가 빌드 결과물 안인가(브라우저처럼 푼다).
const HOME = 'https://build.invalid/1/2/3/4/5/build-output/';
const inside = (url, name) => Boolean(URL.parse(url, HOME + name)?.href.startsWith(HOME));
// CSS의 url() 가운데 빌드 결과물 밖을 부르는 것의 자리. 값은 줄바꿈과 따옴표를 지나 통째로 읽는다. 못 읽는 꼴(\ 이스케이프)도 걸린다.
const strayUrls = (code, name) => [...code.matchAll(/url\(/gi)].map(hit => hit.index).filter(index => {
  const value = /^url\(\s*(?:"([^"\\]*)"|'([^'\\]*)'|([^\s"'()\\]*))\s*\)/i.exec(code.slice(index));
  return !value || !inside(value[1] ?? value[2] ?? value[3], name);
});

// 결과물 밖에서 부르는 단 하나: SYNK 앱들이 함께 쓰는 상자(experiences/play-common/me). 같은 사이트에 한 벌만 놓인다.
export const SHARED = '/assets/me/me.js';
const nodesOf = node => [node, ...(node.childNodes || []).flatMap(nodesOf), ...(node.content ? nodesOf(node.content) : [])];
const attr = (node, name) => node.attrs.find(a => a.name === name)?.value;

// ── 공개 쪽 알림(링크 미리 보기 · 대표 주소 · 구조화 자료) ──
// 링크 미리 보기(og:url · og:image · twitter:image)와 대표 주소(canonical)는 바깥에서 읽으므로 절대 주소여야 한다.
// 그래서 이 자리만, 그리고 공개할 자리인 https://synk.im/ 아래 주소만 받는다. 구조화 자료(JSON-LD)는 실행되지 않는 자료 블록이라
// CSP(script-src 'self')와 부딪치지 않지만, JSON으로 읽히고 < >가 없고 주소는 synk.im과 schema.org 이름공간뿐일 때만 받는다.
export const PUBLIC_URL = /^https:\/\/synk\.im\/[A-Za-z0-9._~/#-]*$/;
const SCHEMA = 'https://schema.org';
const URL_META = new Set(['og:url', 'og:image', 'og:image:url', 'og:image:secure_url', 'twitter:image']);
// 주소처럼 보이는 글: // 이 있거나(프로토콜 상대 주소 포함) 글 어디에든 스킴(mailto: 같은)이 있다. 키와 값을 모두 본다.
const URLISH = /\/\/|(?:^|[^\w+.-])[a-z][\w+.-]*:/i;
const urlsIn = value => (Array.isArray(value) ? value.flatMap(urlsIn)
  : value && typeof value === 'object' ? Object.entries(value).flatMap(([key, inner]) => [...urlsIn(key), ...urlsIn(inner)])
    : typeof value === 'string' && URLISH.test(value) ? [value] : []);
// 받아 준 구조화 자료 안에서 빈칸으로 지울 주소(검사를 이미 통과한 것만 이 꼴이다).
const KNOWN_URL = /https:\/\/synk\.im\/[A-Za-z0-9._~/#-]*|https:\/\/schema\.org/g;
/** 공개 알림 요소면 { ok, span(빈칸으로 둘 자리), allow(속성 검사에서 뺄 속성), body(본문 검사를 대신했는가), label }, 아니면 null.
 *  예외는 그 한 자리(meta의 content, canonical의 href, JSON-LD 본문)뿐이고, 같은 요소의 다른 속성은 보통 검사를 그대로 거친다. */
function publicNode(node) {
  const loc = node.sourceCodeLocation;
  if (node.tagName === 'meta') {
    const key = attr(node, 'property') ?? attr(node, 'name');
    if (!URL_META.has(key)) return null;
    const ok = PUBLIC_URL.test(attr(node, 'content') ?? '');
    return { ok, span: loc?.attrs?.content, allow: 'content', label: `${key}는 https://synk.im/ 아래 절대 주소만 쓴다` };
  }
  if (node.tagName === 'link' && /^canonical$/i.test(attr(node, 'rel') ?? '')) {
    return { ok: PUBLIC_URL.test(attr(node, 'href') ?? ''), span: loc?.attrs?.href, allow: 'href', label: 'canonical은 https://synk.im/ 아래 절대 주소만 쓴다' };
  }
  if (node.tagName === 'script' && (attr(node, 'type') ?? '').trim().toLowerCase() === 'application/ld+json') {
    const text = node.childNodes.length === 1 && node.childNodes[0].nodeName === '#text' ? node.childNodes[0] : null;
    const raw = text?.value ?? '';
    const fail = label => ({ ok: false, span: null, body: true, label });
    if (attr(node, 'src') !== undefined) return fail('구조화 자료는 src 없이 쪽 안에 둔다');
    if (/[<>]/.test(raw)) return fail('구조화 자료에 < >를 쓰지 않는다');
    let data;
    try { data = JSON.parse(raw); } catch { return fail('구조화 자료가 JSON으로 읽히지 않는다'); }
    const stray = urlsIn(data).filter(url => url !== SCHEMA && !PUBLIC_URL.test(url));
    if (stray.length) return fail(`구조화 자료의 주소는 https://synk.im/ 아래와 schema.org 이름공간만 쓴다: ${stray[0].slice(0, 60)}`);
    return { ok: true, span: text.sourceCodeLocation, body: true, urls: true, label: '' };
  }
  return null;
}

// HTML이 실제로 만드는 요소와 속성에서 CSP가 막을 것을 찾는다. [줄, 까닭]
function htmlProblems(html, name) {
  return nodesOf(parse(html, { sourceCodeLocationInfo: true })).filter(node => node.tagName).flatMap(node => {
    const known = publicNode(node);
    const found = known && !known.ok ? [known.label] : [];
    found.push(...node.attrs.flatMap(({ name: key, value }) => {
      if (key === known?.allow) return [];
      if (key === 'style') return ['style 속성'];
      if (/^on/.test(key)) return ['on* 속성'];
      if (key === 'srcset') return ['srcset(주소는 src로만 부른다)'];
      if (node.tagName === 'script' && key === 'src' && value === SHARED) return [];
      return ['src', 'href', 'poster', 'data', 'action', 'formaction', 'background'].includes(key) && !inside(value, name) ? ['빌드 결과물 밖 주소'] : [];
    }));
    if (node.tagName === 'style') found.push('<style>');
    if (node.tagName === 'script' && attr(node, 'src') === undefined && !known?.body) found.push('인라인 스크립트');
    return found.map(label => [node.sourceCodeLocation?.startLine ?? 1, label]);
  });
}

// 받아 준 공개 알림의 주소 자리를 같은 길이의 빈칸으로 바꾼다(줄 번호는 그대로). 바깥 주소 글자 검사는 그 밖에서만 한다.
function withoutPublic(html) {
  const spans = nodesOf(parse(html, { sourceCodeLocationInfo: true })).filter(node => node.tagName).map(publicNode).filter(found => found?.ok && found.span);
  // 구조화 자료는 본문 전체가 아니라 검사를 통과한 synk.im · schema.org 주소 글자만 지운다.
  let out = html;
  const space = text => text.replace(/[^\n]/g, ' ');
  for (const { span, urls } of spans) {
    const part = out.slice(span.startOffset, span.endOffset);
    out = out.slice(0, span.startOffset) + (urls ? part.replace(KNOWN_URL, space) : space(part)) + out.slice(span.endOffset);
  }
  return out;
}

// 앱 안 모드 입구(12-18). SYNK LEVEL 앱의 월드 틀은 index.html이 아니라 embed.html?embed=level을 연다. 공개 사본(tools/사이트방문/공개사본.mjs)은
// 방문 셈(visit-count.js)을 index.html에만 넣으므로, 앱 안에서 푼 회는 웹 시험장의 방문과 완주로 세지 않는다(앱은 /world/에서 따로 센다).
// index.html에 검색 제외와 측정 제외 표시 두 줄을 CSP 메타 바로 뒤에 더하고, 앱 안에서는 쓰지 않는 공용 상자(SHARED) 한 줄을 뺀다. 나머지는 바이트까지 같다.
export const EMBED_PAGE_META = ['<meta name="robots" content="noindex">', '<meta name="synk-visit-scope" content="excluded">'];
export function embedPage(html) {
  const csp = /(<meta http-equiv="Content-Security-Policy"[^>]*>)(\r?\n)/g;
  const hits = [...html.matchAll(csp)];
  if (hits.length !== 1) fail(`index.html의 CSP 메타 줄이 ${hits.length}개다(1개여야 앱 안 입구를 짓는다)`);
  if (/synk-visit-scope|visit-count|name="robots"/i.test(html)) fail('index.html에 이미 측정 · 검색 표시가 있다: 앱 안 입구(embed.html)를 지을 자리를 다시 본다');
  const [whole, meta, nl] = hits[0];
  return (html.slice(0, hits[0].index) + meta + nl + EMBED_PAGE_META.join(nl) + nl + html.slice(hits[0].index + whole.length)).replace(`<script defer src="${SHARED}"></script>${nl}`, '');
}

// 브라우저가 실제로 받는 CSP인가: 주석이 아닌 CSP 메타가 하나뿐이고, <head>에서 다른 자원보다 먼저 나오고, 정한 값과 같다.
function cspApplied(html) {
  const metas = nodesOf(parse(html)).filter(node => node.tagName === 'meta' && /^content-security-policy$/i.test(attr(node, 'http-equiv')));
  if (metas.length !== 1 || metas[0].parentNode.tagName !== 'head' || attr(metas[0], 'content') !== CSP) return false;
  const head = metas[0].parentNode.childNodes.filter(node => node.tagName);
  return head.slice(0, head.indexOf(metas[0])).every(node => node.tagName === 'meta' || node.tagName === 'title');
}

export function cspCheck(dir) {
  const problems = [];
  const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
  for (const file of walk(dir)) {
    const ext = path.extname(file);
    const name = path.relative(dir, file).replace(/\\/g, '/');
    if (!['.mjs', '.js', '.html', '.css', '.svg'].includes(ext)) continue;
    const raw = fs.readFileSync(file, 'utf8');
    const [code, rules] = ext === '.mjs' || ext === '.js' ? [stripJsComments(raw), JS_BANNED]
      : ext === '.html' ? [withoutPublic(raw).replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/i, blank), HTML_BANNED]
        : ext === '.css' ? [stripBlockComments(raw), CSS_BANNED] : [raw.replace(/xmlns(:\w+)?="[^"]*"/g, blank), SVG_BANNED];
    const report = (line, label) => problems.push(`${name}:${line} ${label} — ${code.split('\n')[line - 1].trim().slice(0, 100)}`);
    const found = (index, label) => report(code.slice(0, index).split('\n').length, label);
    for (const [re, label] of rules) {
      const hit = re.exec(code);
      if (hit) found(hit.index + hit[0].search(/\S/), label);
    }
    if (ext === '.html') for (const [line, label] of htmlProblems(raw, name)) report(line, label);
    if (ext === '.svg') for (const [line, label] of svgTreeProblems(raw)) report(line, label);
    if (ext === '.css') for (const index of strayUrls(code, name)) found(index, '빌드 결과물 안의 상대 경로가 아닌 url()');
  }
  if (!cspApplied(fs.readFileSync(path.join(dir, 'index.html'), 'utf8'))) problems.push(`index.html: CSP 메타는 <head>에서 다른 자원보다 먼저 하나만 있어야 하고 값은 이것이다: ${CSP}`);
  if (fs.existsSync(path.join(dir, 'embed.html'))) {
    const page = fs.readFileSync(path.join(dir, 'embed.html'), 'utf8'), index = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
    if (!cspApplied(page)) problems.push(`embed.html: CSP 메타는 <head>에서 다른 자원보다 먼저 하나만 있어야 하고 값은 이것이다: ${CSP}`);
    let same = false;
    try { same = embedPage(index) === page; } catch { same = false; }
    if (!same) problems.push('embed.html: index.html에 검색 제외와 측정 제외 두 줄을 더하고 공용 상자 한 줄을 뺀 꼴이어야 한다(build.mjs embedPage)');
  }
  return problems;
}

/** 다 만든 폴더(fresh)를 제자리(place)에 넣는다. 못 바꾸면 있던 폴더를 되돌린다. */
export function replaceDist(fresh, place, { move = moveOver } = {}) {
  const old = `${fresh}.old`;
  fs.rmSync(old, { recursive: true, force: true });
  if (fs.existsSync(place)) move(place, old);
  try { move(fresh, place); } catch (error) { if (fs.existsSync(old)) moveOver(old, place); throw error; }
  try { fs.rmSync(old, { recursive: true, force: true }); } catch { /* 누가 열고 있으면 다음 빌드가 치운다 */ }
}

// ── 빌드 ── 문항을 읽을 때부터 dist를 바꿀 때까지 한 번에 한 빌드만 돈다(먼저 읽은 빌드가 나중에 끝나 옛 문항으로 덮지 않게).
export function build() {
  fs.mkdirSync(WORK, { recursive: true });
  return withLock(path.join(WORK, '빌드.lock'), () => {
    const fresh = path.join(WORK, 'dist'), forms = readForms();
    fs.rmSync(fresh, { recursive: true, force: true });
    const info = fill(fresh, forms);
    replaceDist(fresh, OUT);
    return info;
  }, { waitMs: 180_000, what: '다른 빌드' });
}

function fill(out, forms) {
  fs.mkdirSync(path.join(out, 'data'), { recursive: true });

  // 2. 화면 원천
  for (const name of SRC_FILES) {
    const source = path.join(HERE, 'src', name);
    if (!fs.existsSync(source)) fail(`src/${name}이 없다`);
    let text = fs.readFileSync(source, 'utf8');
    if (name === 'writing.mjs') {
      const uses = text.split(WORLD_IMPORT).length - 1;
      if (uses !== 1) fail(`writing.mjs가 WORLD 글 검사기를 부르는 줄이 ${uses}개다(1개여야 한다)`);
      text = text.replace(WORLD_IMPORT, './vendor/world-writing-check.mjs');
    }
    if (name === 'embed.mjs') {
      const uses = text.split(CONTRACT_IMPORT).length - 1;
      if (uses !== 1) fail(`embed.mjs가 앱 안 모드 약속 모듈을 부르는 줄이 ${uses}개다(1개여야 한다)`);
      text = text.replace(CONTRACT_IMPORT, './vendor/level-full-mock.mjs');
    }
    fs.writeFileSync(path.join(out, name), text);
  }
  fs.writeFileSync(path.join(out, 'embed.html'), embedPage(fs.readFileSync(path.join(out, 'index.html'), 'utf8')));
  for (const { name, width, height } of SRC_PNG) {
    const source = path.join(HERE, 'src', name);
    if (!fs.existsSync(source)) fail(`src/${name}이 없다(node experiences/topik-mock/tools/공유그림.cjs로 그린다)`);
    const bytes = fs.readFileSync(source), size = pngSize(bytes);
    if (!size || size.width !== width || size.height !== height) fail(`src/${name}은 ${width}x${height} PNG여야 한다(지금 ${size ? `${size.width}x${size.height}` : 'PNG 아님'})`);
    fs.writeFileSync(path.join(out, name), bytes);
  }
  buildBrand(path.join(out, 'brand'));
  fs.mkdirSync(path.join(out, 'vendor'), { recursive: true });
  const vendor = fs.readFileSync(WORLD_CHECK, 'utf8');
  // 검사기는 이 파일 하나만 옮긴다. 다른 모듈을 부르거나 다시 내보내면 브라우저가 그 파일을 못 찾는다.
  const loads = vendorLoads(vendor);
  if (loads) fail(`world-writing-check.mjs가 다른 파일을 부른다(${loads}): vendor에 함께 옮겨야 한다`);
  fs.writeFileSync(path.join(out, 'vendor', 'world-writing-check.mjs'), `// 원본: experiences/synk-world-app/world-writing-check.mjs (build.mjs가 그대로 옮긴다. 여기서 고치지 않는다)\n${vendor}`);
  const contract = fs.readFileSync(CONTRACT, 'utf8');
  const contractLoads = vendorLoads(contract);
  if (contractLoads) fail(`level-full-mock.mjs가 다른 파일을 부른다(${contractLoads}): vendor에 함께 옮겨야 한다`);
  fs.writeFileSync(path.join(out, 'vendor', 'level-full-mock.mjs'), `// 원본: experiences/play-common/level-full-mock.mjs (build.mjs가 그대로 옮긴다. 여기서 고치지 않는다)\n${contract}`);

  // 3. 글꼴
  buildFonts(path.join(out, 'fonts'));

  // 1 · 4. 시험지와 파일
  const media = new Set();
  for (const form of forms) {
    fs.writeFileSync(path.join(out, 'data', `${form.exam}-${form.round}.json`), JSON.stringify(form));
    for (const item of form.items) {
      for (const ref of filesOf({ media: item.media, audio: item.audio?.status === 'ready' ? item.audio : null })) media.add(ref);
    }
  }
  const missing = [];
  for (const ref of media) {
    if (!/^(img|audio)\/[\w.-]+$/.test(ref)) { missing.push(`${ref} (img/ · audio/ 아래 이름만 쓴다)`); continue; }
    const source = path.join(HERE, ref);
    if (!fs.existsSync(source)) { missing.push(ref); continue; }
    fs.mkdirSync(path.dirname(path.join(out, ref)), { recursive: true });
    fs.copyFileSync(source, path.join(out, ref));
  }
  if (missing.length) fail(`시험지가 부르는 파일이 없다 ${missing.length}개\n  - ${missing.slice(0, 12).join('\n  - ')}`);
  // 그림은 방금 옮긴 파일로 검사한다(검사한 뒤 원본이 바뀌어도 내보내는 것은 검사한 그 파일이다).
  const pictures = pictureProblems(forms.flatMap(form => form.items), { root: out });
  if (pictures.length) fail(`그림 검사 문제 ${pictures.length}개(tools/그림만들기.mjs --검사)\n  - ${pictures.join('\n  - ')}`);

  // 5. CSP
  const csp = cspCheck(out);
  if (csp.length) fail(`CSP 검사 문제 ${csp.length}개\n  - ${csp.join('\n  - ')}`);

  const info = { builtAt: new Date().toISOString(), forms: Object.fromEntries(forms.map(form => [form.exam, { formHash: form.formHash, items: form.items.length }])), media: media.size };
  fs.writeFileSync(path.join(out, 'build.json'), `${JSON.stringify(info, null, 2)}\n`);
  return info;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const info = build();
    const size = dir => fs.readdirSync(dir, { withFileTypes: true }).reduce((sum, e) => sum + (e.isDirectory() ? size(path.join(dir, e.name)) : fs.statSync(path.join(dir, e.name)).size), 0);
    console.log(`빌드 끝: ${rel(OUT)} · ${(size(OUT) / 1024).toFixed(0)}KB · ${Object.entries(info.forms).map(([exam, f]) => `${exam} ${f.items}문항`).join(' · ')} · 그림 · 소리 ${info.media}개`);
  } catch (error) {
    console.error(error.build ? `빌드 멈춤: ${error.message}` : error.stack);
    process.exitCode = 1;
  }
}
