import fs from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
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
import { FEED_VERSION, homeFeed } from '../experiences/path-app/home-feed.mjs';
import { moduleReferences } from '../experiences/path-vr-shared/node/read_code.mjs';
import 묶음명세 from './lib/묶음명세.cjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP = 'experiences/path-app';
const ACCOUNT = 'experiences/synk-account/src';
export const PATH_PUBLIC_URL = 'https://synk.im/path/app/';
const LOCAL_URLS = new Set(['http://127.0.0.1:4326/', 'http://localhost:4326/']);
const ACCOUNT_MODULES = new Set(['core.mjs', 'product-account.mjs', 'document-sync.mjs', 'platform-entry.mjs']);
const FONTS = Object.freeze({
  'assets/SUIT-Variable.woff2': 'docs/브랜드_폰트/SUIT/SUIT-Variable.woff2',
  'assets/InterTight.woff2': 'docs/브랜드_폰트/플랫폼_웹/InterTight-Regular.woff2',
  // C 겉(2026-12-16)의 숫자와 영문: 100~900 가변 한 벌. synk.im 홈이 쓰는 가벼운 라틴 판과 같은 파일이다
  'assets/InterTight-Variable.woff2': 'experiences/synk-home-v2/public/assets/v13/fonts/InterTight-Variable.woff2',
  'assets/SUIT-LICENSE.txt': 'docs/브랜드_폰트/SUIT/LICENSE_OFL.txt',
  'assets/InterTight-LICENSE.txt': 'docs/브랜드_폰트/InterTight/OFL.txt',
  'assets/InterTight-Medium.woff2': 'docs/브랜드_폰트/플랫폼_웹/InterTight-Medium.woff2',
  'assets/InterTight-SemiBold.woff2': 'docs/브랜드_폰트/플랫폼_웹/InterTight-SemiBold.woff2',
  'assets/DMMono-Medium.woff2': 'docs/브랜드_폰트/플랫폼_웹/DMMono-Medium.woff2',
  'assets/DMMono-LICENSE.txt': 'docs/브랜드_폰트/DM_Mono/OFL.txt',
});
/** 앱 히어로와 실사 체험 무대 전용 승인 실사 그림(2026-12-08 시안 A 시네마 스테이지 + 7일터 확장). 대학 과정 그림(publicImages)과 따로 둔다.
 *  출처: hotel-vr ← path-vr-expo, trade-vr ← path-trade-vr, medical-vr ← path-medical-vr, kbeauty-vr ← path-kbeauty-vr, cafe-vr ← path-cafe-vr, startup-vr ← path-startup-vr, airport-vr ← path-airport-vr, interview-study ← path-vr, campus-hero ← 승인 캠퍼스 그림.
 *  서버와 공개 묶음이 이 목록 하나를 함께 읽는다. 목록에 있는 그림은 모두 싣고, 여기에 없는 그림은 부를 수 없다(checkAssetCalls).
 *  공개본이나 되돌릴 앞 판이 아직 부르는 그림은 목록에서 지우지 않는다. 새 겉에서 빼는 것은 공개판짓기.mjs의 --빼기로 한다.
 *  path-*.webp: C 겉(2026-12-16)의 사진 무대. 연작 여덟과 실제 캠퍼스 셋, 넓은 판과 휴대폰 판(-m) 한 쌍씩. */
export const UI_IMAGES = Object.freeze([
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
/** PATH 앱 아이콘: 브라우저 탭(32), 안드로이드 홈 화면(192), 아이폰 홈 화면(180). 정본은 docs/디자인/앱아이콘_20261218이고 앱 폴더의 사본을 그대로 싣는다(2026-12-19). */
export const APP_ICONS = Object.freeze(['assets/path-icon-32.png', 'assets/path-icon-192.png', 'assets/path-icon-180.png']);
/** 자료가 과정 그림으로 이름을 댈 수 있는 파일 전부. 공개본이나 되돌릴 앞 판의 자료가 아직 부르는 이름은 승인 목록에서 지우지 않는다. 지우면 그 자료를 되살려 짓지 못한다. */
export const COURSE_IMAGES = Object.freeze(IMAGE_IDS.map(id => 'assets/' + id + '.webp'));
/** 공개판에 싣는 과정이 쓰는 그림만 싣는다. 그림 이름은 자료의 승인 목록(IMAGE_IDS)에 있어야 한다. 예시 과정은 공개판에 없으므로 그 그림도 싣지 않는다. */
export function publicImages(programs = PROGRAMS) {
  const ids = [...new Set(programsFor(programs, true).map(program => program.image).filter(image => image !== null))].sort();
  for (const id of ids) if (!IMAGE_IDS.includes(id)) throw Error(`Unapproved PATH image: ${id} (이 작업본의 승인 목록 IMAGE_IDS에 없다. 작업본이 공개본의 자료보다 옛것이면 node tools/바로올리기.js 따라가기 --실행으로 맞춘 뒤 짓는다)`);
  return ids.map(id => 'assets/' + id + '.webp');
}
/** 앱 묶음에 싣지 않고 synk.im 전체가 함께 쓰는 것을 부르는 파일. me.js는 SYNK 앱들이 함께 쓰는 상자(experiences/play-common/me)이고, 못 받아도 앱은 그대로 열린다. */
const SITE_FILES = Object.freeze(['/assets/brand/favicon.svg', '/assets/me/me.js']);
const ME_TAG = '<script defer src="/assets/me/me.js"></script>'; // 어느 앱에서나 같은 판이 돌아야 하므로 꼬리표를 붙이지 않는다
// 과정 그림을 부르는 한 자리(study-ui.mjs의 programImage). 이름은 자료의 승인 목록(IMAGE_IDS)에서만 오고, 그 파일은 publicImages가 싣는다. esc와 p 뒤의 숫자는 묶으며 이름이 겹칠 때 붙는다.
const PROGRAM_IMAGE = /^assets\/\$\{esc\d*\(p\d*\.image\)\}\.webp["'`]/;
/**
 * 코드, 스타일, 첫 쪽에 적힌 「assets/…」가 모두 이 묶음에 실린 파일인지 본다. 아는 꼴이 아니면 모두 멈춘다.
 * 부르는 꼴은 넷만 받는다: 실린 파일의 이름 그대로(뒤에 ?나 #이 붙어도 된다), 과정 그림 한 자리, 사이트 공용 파일, 다른 주소의 뒷부분.
 * 주석은 떼고 보고, 문장 속의 낱말(proof of income/assets)은 부르는 것으로 세지 않는다.
 * 글에서 보는 검사라 「assets/」라고 쓰지 않고 이어 붙인 이름까지는 못 본다. 그래서 싣는 파일은 이 검사가 아니라 승인 목록이 정하고,
 * 화면이 실제로 부르는 것은 공개 전 브라우저 시험(요청 오류 0)이 본다.
 */
export function checkAssetCalls(files) {
  const own = [...files.keys()].filter(name => name.startsWith('assets/'));
  // 이름이 거기서 끝나야 같은 파일이다(assets/a.webp와 assets/a.webp.png, assets/a.webp@2x.webp). 이름 뒤에는 주소나 글이 끝나는 글자만 올 수 있다.
  // 쉼표와 &는 따옴표 안에서 이름의 일부다. ./assets/a.webp&v=1은 묶음에 없는 다른 파일을 부른다(4차 교차 검수 GB7).
  // 따옴표 안에서는 그 따옴표가 닫힐 때까지가 주소다. 빈칸이나 )도 이름의 일부라(./assets/a.webp (1).webp) 받는 꼬리는 ?와 #으로 시작하는 것과
  // 주소를 읽을 때 떼어지는 끝의 빈칸뿐이다(5차 교차 검수 GC1). 크기 표시(1080w, 2x)와 다음 후보는 srcset의 값 안에서만 받는다.
  // 다른 곳의 './a.webp 2x'는 묶음에 없는 「a.webp 2x」를 부른다(6차 교차 검수 GA8). 크기 표시 뒤의 빈칸도 받는다(6차 교차 검수 GA3).
  // 따옴표 밖(url(...)이나 srcset의 둘째 후보)에서는 주소가 끝나는 글자에서 끝난다.
  const tail = (rest, quote, sizes) => {
    if (!quote) return /^(?:$|["'`)\s?#<>]|\\["'`])/.test(rest.slice(0, 2));
    const end = rest.indexOf(quote), inside = (end < 0 ? rest : rest.slice(0, end)).replace(/\\$/, '');
    return /^(?:[?#][\s\S]*|\s*)$/.test(inside) || sizes && /^(?:\s+\d+(?:\.\d+)?[wx])?\s*(?:,[\s\S]*)?$/.test(inside);
  };
  // srcset의 값인가: 여는 따옴표 바로 앞이 srcset=(imagesrcset=), srcset:, setAttribute('srcset', 이다. data-srcset 같은 다른 이름은 아니다.
  // esbuild는 글을 다시 적으며 안쪽 따옴표를 \"로 적으니, 따옴표 앞의 역슬래시는 건너뛴다.
  const srcsetAt = (text, at) => /(?:^|[^\w-])(?:image)?srcset\s*[=:]\s*$|setAttribute\(\s*\\?["'`](?:image)?srcset\\?["'`]\s*,\s*$/i.test(text.slice(Math.max(0, at - 60), at).replace(/\\$/, ''));
  const exact = (text, names, quote = null, sizes = false) => names.find(name => text.startsWith(name) && tail(text.slice(name.length), quote, sizes));
  const read = name => Buffer.from(files.get(name)).toString('utf8');
  const pages = [builder().transformSync(read('app.mjs'), { loader: 'js', charset: 'utf8', legalComments: 'none', minifyWhitespace: true, logLevel: 'silent' }).code,
    // 주석 속의 옛 이름은 부르는 것이 아니다. 글(content:'/*')에 든 별표는 주석이 아니다.
    read('styles.css').replace(/("(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*')|\/\*[\s\S]*?\*\//g, (all, text) => text ?? ' '),
    read('index.html').replace(/<!--[\s\S]*?-->/g, ' ')];
  let programImages = 0;
  // 「assets/」와, 폴더 이름만 따로 적은 글('./assets')을 찾는다. 낱말 속의 것(sub-assets/)은 세지 않는다.
  for (const text of pages) for (const { index } of text.matchAll(/(?<![\w-])[Aa]ssets\/|(?<=["'`][./]*)assets(?=["'`])/g)) {
    const call = text.slice(index, index + 300), before = text.slice(Math.max(0, index - 300), index).match(/[^\s"'`(),;<>=]*$/)[0];
    const start = index - before.length, quote = /["'`]/.test(text[start - 1] || '') ? text[start - 1] : null;
    const sizes = Boolean(quote) && srcsetAt(text, start - 1);
    if (['', './', PATH_PUBLIC_URL].includes(before)) {
      if (exact(call, own, quote, sizes) || PROGRAM_IMAGE.test(call) && (programImages += 1) === 1) continue;
    } else if (before === '/') {
      if (exact('/' + call, SITE_FILES, quote, sizes)) continue;
    } else if (/^(?:https?:)?\/\//i.test(before) && elsewhere(before + call.match(/^[^\s"'`()<>\\]*/)[0], own)) continue;
    const word = before + call.match(/^[^\s"'`(),;<>]*/)[0];
    // 문장 속의 낱말: 빈칸 뒤에 오거나 대문자로 시작하고, 파일 이름 꼴도 이름을 이어 붙이는 앞머리 꼴도 아니다.
    if ((/\s/.test(text[start - 1] || '') || /^[A-Z]/.test(word)) && !/\$\{|\.[a-z0-9]{2,5}(?:[?#]|$)|[/_-]$/i.test(word)
      && !/^["'`]\s*(?:\+|\.concat\b)/.test(text.slice(start + word.length, start + word.length + 20))) continue;
    throw Error('PATH calls a file that is not in this bundle: ' + word + ' (a sentence must not begin with this word)');
  }
}
/** 우리 사이트(synk.im, www.synk.im)의 주소인가. 풀 수 없는 주소는 우리 것으로 보고 따진다. */
const ourSite = address => { try { return /^(?:www\.)?synk\.im$/i.test(new URL(address, 'https://synk.im/').hostname); } catch { return true; } };
/**
 * 다른 주소의 뒷부분으로 받는가. 다른 곳의 주소는 받는다. 우리 사이트의 주소는 https://synk.im/으로 시작하는 바른 꼴(포트, ./, 대문자 없이)이어야 하고,
 * 이 묶음 자리(/path/app/)면 실린 파일 이름 그대로여야 한다. 꼴을 풀어 보지 않으면 synk.im:443이나 /path/./app/이 다른 곳처럼 지나간다(5차 교차 검수 GC2).
 */
function elsewhere(address, own) {
  if (!ourSite(address)) return true;
  try {
    const url = new URL(address);
    if (url.origin !== 'https://synk.im' || decodeURI(address.split(/[?#]/)[0]) !== decodeURI(url.origin + url.pathname)) return false;
    return !url.pathname.startsWith('/path/app/') || own.includes(decodeURIComponent(url.pathname.slice('/path/app/'.length)));
  } catch { return false; }
}
/**
 * ?v= 꼬리표 바로 앞의 주소. 넓게 잡은 글을 뒤에서부터 읽어, 닫히지 않은 여는 괄호나 다음 주소가 이어지는 쉼표 뒤부터를 주소로 본다.
 * 주소 안에서 짝이 맞는 괄호(guide(2026).pdf)와 주소 꼴이 아닌 것이 뒤따르는 쉼표(a,b.pdf)는 주소의 일부다.
 * 앞에 다른 곳의 주소가 있어도(url(https://cdn.example/a.png),url(./assets/a.webp?v=1)) 꼬리표가 붙은 뒤의 주소를 본다(6차 교차 검수 GA2).
 */
export function tokenUrl(run) {
  let depth = 0;
  for (let i = run.length - 1; i >= 0; i -= 1) {
    if (run[i] === ')') depth += 1;
    else if (run[i] === '(') { if (depth === 0) return run.slice(i + 1); depth -= 1; }
    else if (run[i] === ',' && depth === 0 && /^(?:\.{0,2}\/|assets\/|https?:\/\/)/i.test(run.slice(i + 1))) return run.slice(i + 1);
  }
  return run;
}
/**
 * 우리 사이트의 파일을 ?v= 꼬리표로 부르는 것은 첫 쪽이 이 묶음의 app.mjs와 styles.css를 부를 때뿐이다. 누가 다른 파일을 새로 올리면 공개.js가
 * 그 파일을 부르는 꼬리표를 모두 갈아 끼우므로, 여기에 하나라도 적혀 있으면 명세를 새로 적지 않은 채 이 묶음이 바뀐다.
 */
function checkNoTokens(files) {
  // 꼬리표 앞의 주소에는 괄호나 쉼표가 들 수 있다(https://example.org/guide(2026).pdf?v=2). 넓게 잡은 뒤 꼬리표 바로 앞의 주소만 떼어(tokenUrl)
  // 주소를 풀어 우리 사이트 것인지 가린다(5차 교차 검수 GC4, 6차 GA2).
  for (const name of PATH_OUTPUT_FILES) for (const [, run] of Buffer.from(files.get(name)).toString('utf8').matchAll(/([^\s"'`<>?#={}[\]\\;|]+)\?v=[\w.-]+/g)) {
    const url = tokenUrl(run);
    if (/^(?:https?:)?\/\//i.test(url) && !ourSite(url)) continue;
    if (name === 'index.html' && ['./app.mjs', './styles.css'].includes(url)) continue;
    throw Error(`PATH ${name} must not pin a synk.im file with ?v=: ${url}`);
  }
}
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const slash = value => value.replaceAll('\\', '/');
// 글 파일은 줄 끝을 LF 하나로 싣는다. 작업본마다 줄 끝이 달라도 실리는 파일(명세의 files)은 같고, 줄 끝 때문에 공개본과 어긋나지 않는다(공개.js는 줄 끝만 다른 파일을 올리지 않는다).
// 명세의 원본 목록(sourceFiles)과 도구 해시(builder)는 그 작업본이 읽은 바이트 그대로라 줄 끝에 따라 다르다. 다음 회차가 보관과 git 기록에서 그 바이트를 되살리는 데 쓴다(5차 교차 검수 카본 C1).
const lfText = bytes => bytes.toString('utf8').replace(/\r\n/g, '\n');
// 이 도구와 홈 자료 함수의 해시는 불러온 때에 잡는다. 짓는 동안 작업본이 바뀌어도 명세에는 실제로 돌린 판이 남는다.
// 공개판짓기는 이 값으로 같은 프로세스에서 먼저 불러온 판인지 본다(6차 교차 검수 GA6).
export const LOADED = Object.freeze({ tool: sha(readFileSync(fileURLToPath(import.meta.url))), homeFeed: sha(readFileSync(path.join(ROOT, APP, 'home-feed.mjs'))) });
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

/** workspace: 회사 서버 주소(그 묶음의 화면이 부르는 것). true면 이 저장소의 ask-flow.mjs가 적은 주소고, false면 열지 않는다. */
export function pathContentSecurityPolicy(config, { workspace = true } = {}) {
  // Workspace(회사 서버)는 「사람에게 연결」 · 「내 상담」의 학생 경로다(AI상담_설계.md 「구조와 보안」). 계정이 있는 판에만 연다.
  // 물어보기 모듈이 묶음에 들지 않은 판(tools/path자료/공개판짓기.mjs로 지은 자료 회차)은 Workspace를 열지 않는다(2026-11-28).
  const connections = config ? `'self' ${[...new Set([new URL(config.supabaseUrl).origin, new URL(config.accountApiUrl).origin, ...(workspace ? [new URL(workspace === true ? WORKSPACE_ORIGIN : workspace).origin] : [])])].join(' ')}` : "'none'";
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
        const contents = lfText(await readCanonical(args.path, workspace, sources));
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
// 검색 문구를 바꿀 때는 index.html의 JSON-LD 태그 전문을 함께 검토하고 그 해시를 더한다. 앞의 해시는 그 첫 쪽으로 되돌릴 수 있게 남겨 둔다.
const SEARCH_TAG_SHA256 = Object.freeze(['b70543e2676c7bb41661273bb1d0951f2a8897e544cfdb6fc103cb97fb70912b']);

function publicHtml(html, files, config, { workspace = true, publishedPage = false } = {}) {
  if (!html.includes('<meta charset="utf-8">') || /<(?:base|style|iframe|object)\b|\b(?:style|on[a-z]+)\s*=|http-equiv=["']Content-Security-Policy/i.test(html)) throw Error('Unexpected inline HTML or public policy.');
  // 주석 처리한 태그를 아래 검사가 있는 것으로 세지 않도록 첫 쪽에는 주석을 두지 않는다.
  if (html.includes('<!--')) throw Error('PATH index.html must not contain HTML comments.');
  const blocks = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
  const searchData = blocks.filter(([, attrs]) => attrs === ' type="application/ld+json"'), me = blocks.filter(([tag]) => tag === ME_TAG), scripts = blocks.filter(block => !searchData.includes(block) && !me.includes(block));
  // 둘 다 꼭 하나다. 12월 10일 앞의 첫 쪽에는 없었으므로, 이미 공개했던 첫 쪽을 그대로 다시 실을 때만 없는 것을 받는다.
  const one = (found, approved) => found.length === 1 ? approved(found[0]) : publishedPage && !found.length;
  if (!one(searchData, ([tag]) => SEARCH_TAG_SHA256.includes(sha(tag)))) throw Error('PATH search data must be one schema.org block about synk.im.');
  if (!one(html.match(/<link\b[^>]*\bcanonical\b[^>]*>/gi) || [], tag => tag === CANONICAL_LINK)) throw Error('PATH canonical link must be its one public address.');
  if (scripts.length !== 1 || scripts[0][2].trim() || !/\btype="module"/.test(scripts[0][1]) || !/\bsrc="(?:\.\/)?app\.mjs"/.test(scripts[0][1])) throw Error('PATH must have one app.mjs module entry.');
  if (me.length > 1 || (me.length && me[0].index > scripts[0].index)) throw Error('PATH must load the shared box once, before app.mjs.');
  html = html.replace(/<([a-z][a-z0-9:-]*)\b([^>]*)>/gi, (tag, tagName, attrs) => {
    if (tag === CANONICAL_LINK || `${tag}</script>` === ME_TAG) return tag;
    return tag.replace(/\b(src|href)=(['"])(.*?)\2/gi, (attribute, name, quote, value) => {
      if (value.startsWith('#')) return attribute;
      if (tagName.toLowerCase() === 'link' && /\brel=['"]icon['"]/i.test(attrs) && (value.startsWith('data:image/svg+xml,') || SITE_FILES.includes(value))) return attribute;
      const file = assetName(value, files), token = /\.(?:mjs|css)$/.test(file) ? '?v=' + sha(files.get(file)) : '';
      return `${name}="./${file}${token}"`;
    });
  });
  // 묶음 밖의 공유 그림에 붙은 ?v= 꼬리표는 뗀다. 그 그림을 새로 올릴 때 공개.js가 이 첫 쪽까지 고쳐 명세와 어긋나지 않게 한다. 공유 그림을 바꿀 때는 새 이름을 쓴다.
  html = html.replace(/(https:\/\/synk\.im\/[^\s"'?#]*)\?v=[\w.-]+(?=["'])/g, '$1');
  return html.replace('<meta charset="utf-8">', `<meta charset="utf-8">\n<meta name="synk-path-runtime" content="public-web">\n<meta name="referrer" content="no-referrer">\n<meta http-equiv="Content-Security-Policy" content="${pathContentSecurityPolicy(config, { workspace })}">`);
}

/** 공개본 대조용 핵심 출력 파일. build-manifest.json과 함께 올라가야 하는 화면 셋이다. */
export const PATH_OUTPUT_FILES = Object.freeze(['app.mjs', 'index.html', 'styles.css']);

/** files 지도에서 핵심 출력 파일의 SHA-256을 이름 순으로 낸다. */
export function pathOutputFiles(files) {
  return PATH_OUTPUT_FILES.filter(name => files.has(name)).sort().map(file => ({ file, sha256: sha(files.get(file)) }));
}

/** 이 묶음의 화면이 부르는 회사 서버 주소. 앞 판을 되살려 지을 때는 이 저장소의 주소와 다를 수 있으므로 묶음에 든 ask-flow.mjs에서 읽는다. 그 모듈이 없는 판이면 false. */
function bundledWorkspace(modules) {
  const source = modules.get('snapshot:///' + APP + '/ask-flow.mjs');
  if (source === undefined) return false;
  // 주석을 뗀 글에서 찾는다. 주석에 남은 옛 선언을 고르면 첫 쪽이 옛 서버만 열어 둔다(5차 교차 검수 GC3).
  let code;
  try { code = builder().transformSync(source, { loader: 'js', charset: 'utf8', legalComments: 'none', logLevel: 'silent' }).code; }
  catch (error) { throw Error('PATH workspace address must be one https literal in ask-flow.mjs: ' + String(error.message).split('\n')[0]); }
  const found = [...code.matchAll(/^export const WORKSPACE_ORIGIN = (["'`])(https:\/\/[^"'`\\$]+)\1;$/gm)];
  // 이 모듈에서 이 이름은 선언 한 번만 나온다. 여러 줄 글 안에 선언처럼 적힌 줄이 있으면 어느 것이 실제 선언인지 가리지 못하니 멈춘다(6차 교차 검수 GA4, GA9).
  if (found.length !== 1 || code.match(/\bWORKSPACE_ORIGIN\b/g).length !== 1) throw Error('PATH workspace address must be one https literal in ask-flow.mjs.');
  return found[0][2];
}

/** Produce a new isolated candidate only. Registration and deployment are separate.
 *  builtOn: 지을 때 본 공개본을 올린 커밋. 명세에 적혀 공개.js가 그 위에만 올린다(tools/lib/묶음명세.cjs). 잠금과 자료를 함께 보는 공개판짓기.mjs만 준다. 없으면 검수용 묶음이라 올라가지 않는다.
 *  restored: 공개본의 원본만 되살린 자리에서 짓는다(tools/path자료/공개판짓기.mjs). 승인 목록에는 그 판에 없는 새 화면의 그림과 글꼴도 있으므로,
 *  파일이 없는 것은 싣지 않는다(부르는데 없으면 checkAssetCalls가 멈춘다). 저장소에서 바로 지을 때는 목록의 파일이 하나라도 없으면 멈춘다.
 *  publishedPage: 첫 쪽(index.html)도 이미 공개했던 판 그대로다. 새로 얹은 첫 쪽이면 거짓이라 대표 주소와 구조화 자료가 꼭 있어야 한다. */
export async function preparePathAppPublic({ out, config, targetUrl = PATH_PUBLIC_URL, root = ROOT, publicApp, restored = false, publishedPage = false, builtOn = null } = {}) {
  if (builtOn !== null && !/^[0-9a-f]{40}$/.test(builtOn)) throw Error('builtOn must be the full public commit this bundle was built on.');
  const publicConfig = validatePathConfig(config, { targetUrl });
  const workspace = await fs.realpath(root), output = await destination(out, workspace);
  const moduleSnapshot = new Map();
  const compiled = await bundlePathApp({ root: workspace }, moduleSnapshot), sources = compiled.sources, files = new Map([['app.mjs', compiled.bytes]]);
  const tables = await candidateTables(moduleSnapshot);
  const programs = tables.PROGRAMS;
  const regression = typeof publicApp === 'string' ? checkNoRegression(publicApp, 항목목록(tables)) : null;
  const css = lfText(await readCanonical(path.join(workspace, APP, 'styles.css'), workspace, sources));
  const html = lfText(await readCanonical(path.join(workspace, APP, 'index.html'), workspace, sources));
  const add = async (name, source) => {
    const bytes = await readCanonical(path.join(workspace, source), workspace, sources);
    files.set(name, name.endsWith('.txt') ? lfText(bytes) : bytes);
  };
  const present = source => !restored || existsSync(path.join(workspace, source));
  for (const [name, source] of Object.entries(FONTS)) if (present(source)) await add(name, source);
  for (const name of publicImages(programs)) await add(name, `${APP}/${name}`); // 자료가 이름을 댄 그림이라 되살린 자리에도 있어야 한다.
  for (const name of UI_IMAGES) if (present(`${APP}/${name}`)) await add(name, `${APP}/${name}`);
  for (const name of APP_ICONS) if (present(`${APP}/${name}`)) await add(name, `${APP}/${name}`);
  files.set('styles.css', publicCss(css, files));
  files.set('config.json', JSON.stringify(publicConfig, null, 2) + '\n');
  // 유학 안내 홈이 읽는 과정 자료. 앱에 실은 것과 같은 후보 자료로 짓는다.
  files.set('home-feed.json', JSON.stringify(homeFeed(programsFor(programs, true))) + '\n');
  files.set('index.html', publicHtml(html, files, publicConfig, { workspace: bundledWorkspace(moduleSnapshot), publishedPage }));
  checkAssetCalls(files); checkNoTokens(files);
  for (const [name, hash] of sources) if (sha(await fs.readFile(path.join(workspace, name))) !== hash) throw Error('Source changed during build: ' + name);
  const manifest = { version: 1, product: 'path-app', targetUrl, builtOn, configFile: 'config.json',
    builder: { file: 'tools/prepare-path-app-public.mjs', sha256: LOADED.tool, esbuildVersion: compiled.esbuildVersion,
      // 홈 자료를 짓는 함수는 되살린 원본이 아니라 이 저장소의 판이다. 어느 판인지 남긴다.
      homeFeed: { file: APP + '/home-feed.mjs', version: FEED_VERSION, sha256: LOADED.homeFeed } },
    sourceFiles: [...sources].sort(([a], [b]) => a.localeCompare(b)).map(([file, sha256]) => ({ file, sha256 })),
    files: [...files].map(([name, bytes]) => ({ name, bytes: Buffer.byteLength(bytes), sha256: sha(bytes) })),
    // 공개본과 명세가 같은 판인지 대조하는 핵심 출력 해시(2026-12-06: 화면 셋만 올리고 명세를 빠뜨린 장애 재발 방지).
    outputFiles: pathOutputFiles(files),
    transformations: ['bundle complete PATH and canonical account module graph', 'relative approved font assets', 'self-only script and style CSP, configured account origins', 'entry cache tokens'],
    regression: regression ? { checkedAgainst: PATH_PUBLIC_URL + 'app.mjs', compared: regression.compared } : { skipped: process.env.SYNK_PATH_REGRESSION_SKIP || 'not requested' },
    limitations: { registrationVerified: false, realLoginVerified: false, browserVerified: false, deployed: false } };
  manifest.seal = 묶음명세.봉인(manifest); // 공개.js가 다시 세어, 지은 뒤 손으로 고친 명세를 가린다.
  files.set('build-manifest.json', JSON.stringify(manifest, null, 2) + '\n');
  await destination(output, workspace); await fs.mkdir(path.dirname(output), { recursive: true });
  await destination(output, workspace); await fs.mkdir(output);
  for (const [name, bytes] of files) { const file = path.join(output, name); await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, bytes, { flag: 'wx' }); }
  return { output, product: 'path-app', targetUrl, fileCount: files.size, manifest };
}

/** 실사 일터 일곱 곳: synk.im/path/<주소>/ → experiences/<폴더>. 앱 묶음(/path/app/)과 따로 짓는다(--일터). */
export const JOB_SITES = Object.freeze({ workday: 'path-vr-expo', trade: 'path-trade-vr', medical: 'path-medical-vr', kbeauty: 'path-kbeauty-vr',
  cafe: 'path-cafe-vr', startup: 'path-startup-vr', airport: 'path-airport-vr' });
const JOB_SHARED = 'experiences/path-vr-shared';
// Only whole dot segments are special. Spaces and repeated dots inside a name are literal.
const JOB_NAME = String.raw`(?!\.{1,2}(?:/|$))[^/\p{Cc}\\'"?#]+`;
const JOB_ASSET = String.raw`assets/(?:${JOB_NAME}/)*${JOB_NAME}`;
const JOB_DATA = String.raw`data/${JOB_NAME}\.json`;
const JOB_FILE = new RegExp(String.raw`^(?:index\.html|style\.css|src/[a-z0-9_]+\.mjs|vendor/${JOB_NAME}\.(?:js|txt)|${JOB_DATA}|${JOB_ASSET}\.(?:webp|svg|woff2|mp4|mp3|txt))$`, 'u');
const JOB_TEXT = /\.(?:html|css|mjs|js|json|txt|svg)$/;
const JOB_RESOURCE = /^(?:\.{1,2}\/)*(?:assets|data)\//;
const SHARED_IMPORT = '../../path-vr-shared/';
const SHARED_MODULE = /^shared\/[a-z0-9_]+\.mjs$/;

function urlResources(text, resource) {
  for (const [match, quote, value] of text.matchAll(/\burl\(\s*(['"]?)([^'")\r\n]+)(?:\1\s*\)|$)/gi)) {
    // A template head can end inside url() only after this URL's path is fixed.
    if (!match.endsWith(')') && !/[?#]/.test(value)) continue;
    resource(quote ? value : value.trimEnd());
  }
}

function textResources(text, resource) {
  urlResources(text, resource);
  // Plain quoted paths can include spaces and also occur outside url().
  for (const [, double, single] of text.matchAll(/"((?:\\.|[^"\\\r\n])*)"|'((?:\\.|[^'\\\r\n])*)'/g)) {
    resource(double ?? single);
  }
}

function replaceRanges(text, edits) {
  let result = '', offset = 0;
  for (const { start, end, value } of edits.sort((a, b) => a.start - b.start)) {
    result += text.slice(offset, start) + value;
    offset = end;
  }
  return result + text.slice(offset);
}

// Count active entry tags only. Keep the rest of the page, including attribute spelling, intact.
function jobPage(html, slug, version, resource) {
  const { parse, html: { NS } } = createRequire(import.meta.url)('parse5');
  const edits = [];
  let appCount = 0, cssCount = 0;
  function visit(node) {
    for (const { name, value } of node.attrs || []) {
      if (name === 'srcset') {
        for (const candidate of value.split(',')) resource(candidate.trim().split(/\s+/, 1)[0]);
      } else if (name === 'style') textResources(value, resource);
      else resource(value);
    }
    if (node.tagName === 'style' || node.tagName === 'script') {
      for (const child of node.childNodes) if (child.nodeName === '#text') textResources(child.value, resource);
    }
    if (node.namespaceURI === NS.HTML && (node.tagName === 'link' || node.tagName === 'script')) {
      const attrs = Object.fromEntries(node.attrs.map(({ name, value }) => [name, value]));
      const rel = attrs.rel?.toLowerCase().split(/[\t\n\f\r ]+/) ?? [];
      let attr, file;
      if (node.tagName === 'link' && rel.includes('stylesheet') && !rel.includes('alternate') && !('disabled' in attrs)
        && /^style\.css(?:\?v=[^\s?#&]+)?$/.test(attrs.href)) {
        attr = 'href';
        file = 'style.css';
        cssCount++;
      } else if (node.tagName === 'script' && attrs.type?.toLowerCase() === 'module'
        && /^src\/app\.mjs(?:\?v=[^\s?#&]+)?$/.test(attrs.src)) {
        attr = 'src';
        file = 'src/app.mjs';
        appCount++;
      }
      if (attr) {
        const { startOffset, endOffset } = node.sourceCodeLocation.attrs[attr];
        const raw = html.slice(startOffset, endOffset);
        const prefix = raw.match(/^[^=]+=\s*/)[0];
        const quote = raw[prefix.length] === "'" ? "'" : '"';
        edits.push({ start: startOffset + prefix.length, end: endOffset, value: quote + file + '?v=' + version + quote });
      }
    }
    for (const child of node.childNodes || []) visit(child);
  }
  visit(parse(html, { sourceCodeLocationInfo: true }));
  if (appCount !== 1 || cssCount !== 1) throw Error('The workplace page must load src/app.mjs and style.css once: ' + slug);
  return replaceRanges(html, edits);
}

async function readJobShared(root, name) {
  let file = root;
  for (const part of [...JOB_SHARED.split('/'), name]) {
    file = path.join(file, part);
    if ((await fs.lstat(file)).isSymbolicLink()) throw Error('Shared workplace modules must not contain links: ' + file);
  }
  const shared = await fs.realpath(path.join(root, JOB_SHARED));
  const resolved = await fs.realpath(file);
  if (!resolved.startsWith(shared + path.sep)) throw Error('Module outside the shared workplace folder: ' + name);
  return lfText(await fs.readFile(resolved));
}

async function filesUnder(dir, base = '') {
  const names = [];
  for (const entry of await fs.readdir(path.join(dir, base), { withFileTypes: true })) {
    const name = base + entry.name;
    if (entry.isSymbolicLink()) throw Error('A workplace must not contain links: ' + name);
    if (entry.isDirectory()) names.push(...await filesUnder(dir, name + '/')); else names.push(name);
  }
  return names.sort();
}

/** 일터 한 곳의 공개 파일 묶음. 공용 엔진(path-vr-shared)은 shared/로 함께 넣어 폴더 하나만 올려도 돈다.
 *  모듈과 스타일의 ?v=는 이 묶음 내용으로 만든 값 하나로 바꾼다(옛 캐시의 모듈과 새 모듈이 섞이지 않는다).
 *  missing: 화면과 자료가 부르는데 이 PC에 없는 파일. 영상(mp4)은 git에 없으므로 새 사본에서 지으면 여기에 나온다. */
export async function jobSiteFiles(slug, { root = ROOT } = {}) {
  if (!Object.hasOwn(JOB_SITES, slug)) throw Error('Unknown workplace: ' + slug);
  const folder = path.join(root, 'experiences', JOB_SITES[slug]), files = new Map();
  for (const name of await filesUnder(folder)) {
    if (JOB_FILE.test(name)) { const bytes = await fs.readFile(path.join(folder, name)); files.set(name, JOB_TEXT.test(name) ? lfText(bytes) : bytes); }
  }
  for (const name of ['index.html', 'style.css', 'src/app.mjs']) if (!files.has(name)) throw Error('Missing workplace file: ' + slug + '/' + name);
  const called = new Set();
  function resource(value, base = '.') {
    if (base === '.' && !JOB_RESOURCE.test(value)) return;
    const [relative] = value.split(/[?#]/, 1);
    if (!relative || /^(?:\/|[a-z][a-z\d+.-]*:)/i.test(relative)) return;
    // Keep paths that escape the bundle in missing, even if the same basename exists inside.
    called.add(path.posix.join(base, relative));
  }
  for (const [name, text] of files) {
    if (/\.(?:css|json)$/.test(name)) textResources(text, resource);
  }
  const modules = new Map();
  const queue = [...files.keys()].filter(name => /\.m?js$/.test(name));
  for (const name of queue) {
    const dir = path.posix.dirname(name), source = files.get(name);
    const refs = moduleReferences(source, (value, moduleUrl) => {
      resource(value, moduleUrl ? dir : '.');
      urlResources(value, resource);
    });
    for (const ref of refs) {
      const shared = dir !== 'shared' && ref.spec.startsWith(SHARED_IMPORT);
      const local = shared ? '../shared/' + ref.spec.slice(SHARED_IMPORT.length) : ref.spec;
      const target = path.posix.join(dir, local);
      const bundled = files.has(target);
      if (!/\.m?js$/.test(local) || /[\\\p{Cc}]/u.test(local) || ((shared || !bundled) && !SHARED_MODULE.test(target))) {
        throw Error('Module outside the workplace: ' + slug + '/' + name + ' → ' + ref.spec);
      }
      ref.spec = local;
      if (bundled) continue;
      files.set(target, await readJobShared(root, target.slice('shared/'.length)));
      queue.push(target);
    }
    // Use the same source offsets for the content hash and the final versioned imports.
    const render = suffix => replaceRanges(source, refs.map(({ start, end, spec }) => ({ start, end, value: spec + suffix })));
    modules.set(name, render);
    files.set(name, render(''));
  }
  const stamp = createHash('sha256');
  for (const name of [...files.keys()].filter(name => /\.(?:m?js|css)$/.test(name)).sort()) stamp.update(name + '\0' + files.get(name) + '\0');
  const version = stamp.digest('hex').slice(0, 12);
  for (const [name, render] of modules) files.set(name, render('?v=' + version));
  files.set('index.html', jobPage(files.get('index.html'), slug, version, resource));
  return { version, files, missing: [...called].filter(name => !files.has(name)).sort() };
}

/** 일터 일곱 곳을 <out>/<주소>/에 짓는다. 폴더마다 synk.im/path/<주소>/에 그대로 놓는 정적 파일이다. 올리지는 않는다. */
export async function prepareJobSitesPublic({ out, root = ROOT } = {}) {
  const workspace = await fs.realpath(root), output = await destination(out, workspace), sites = [];
  const built = await Promise.all(Object.keys(JOB_SITES).map(async slug => ({ slug, ...await jobSiteFiles(slug, { root: workspace }) })));
  await destination(output, workspace); await fs.mkdir(path.dirname(output), { recursive: true }); await fs.mkdir(output);
  for (const { slug, version, files, missing } of built) {
    for (const [name, bytes] of files) { const file = path.join(output, slug, name); await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, bytes, { flag: 'wx' }); }
    sites.push({ slug, targetUrl: `https://synk.im/path/${slug}/`, version, fileCount: files.size, missing });
  }
  return { output, product: 'path-jobs', sites };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [out, configFile, ...extra] = process.argv.slice(2);
  if (out === '--일터') {
    // 일터 일곱 곳만 짓는 별도 길: node tools/prepare-path-app-public.mjs --일터 <new-workspace-.tmp-output>
    if (!configFile || extra.length) throw Error('Usage: node tools/prepare-path-app-public.mjs --일터 <new-workspace-.tmp-output>');
    const result = await prepareJobSitesPublic({ out: configFile });
    console.log(JSON.stringify(result, null, 2));
    const missing = result.sites.reduce((sum, site) => sum + site.missing.length, 0);
    if (missing) { console.error(`화면이 부르는 파일 ${missing}개가 이 PC에 없다(위 missing). 영상은 git에 없으니, 채우기 전에는 올리지 않는다.`); process.exitCode = 2; }
    process.exit();
  }
  if (!out || !configFile || extra.length) throw Error('Usage: node tools/prepare-path-app-public.mjs <new-workspace-.tmp-output> <explicit-public-config.json>');
  // 뒷걸음 검사는 지금 공개본을 받아 한다. 받지 못하면 멈춘다. 일부러 되돌릴 때만 SYNK_PATH_REGRESSION_SKIP=<까닭>.
  const skip = process.env.SYNK_PATH_REGRESSION_SKIP;
  const publicApp = skip ? undefined : await 공개본글();
  const { manifest, ...result } = await preparePathAppPublic({ out, config: JSON.parse(await fs.readFile(configFile, 'utf8')), publicApp });
  console.log(JSON.stringify(result, null, 2));
  console.error('검수용 묶음이다. 올릴 묶음은 tools/path자료/공개판짓기.mjs로 짓는다(새 겉은 --자료그대로와 --얹기, 저장소의 판을 통째로 올리는 복구는 --모두)');
}
