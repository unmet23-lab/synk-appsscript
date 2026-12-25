// synk.im SYNK 2.0 전수 점검. node experiences/synk-home-v2/qa.mjs
// 1단계(정적, 항상): 43쪽(한국어 23, 영어 20)과 공용 자산의 금지 문자, tools/공개.js의 AI 이름과 표현, 내부 경로, 거둔 말, 외부 글꼴,
//   필수 머리 태그와 스크립트, 방문 측정 태그(tools/lib/사이트방문범위.js의 counterInstallation), 바닥 기준일,
//   내부 링크와 앵커, 확정문구표 문구, 구조화 데이터와 보이는 FAQ 1:1, llms.txt와 sitemap.xml, publish-platform-release.cjs planSite 실증(0.5.47 → 0.5.99 모의 매니페스트)
//   experiences/ 원본으로 여는 영문 광고 견적 진단(/en/studio/fit/)의 파일, <h1>, 공개사본.mjs 실빌드 산출물, 라이브 200(--offline이면 건너뜀)
// 2단계(실제 Chrome/Chromium, playwright가 있으면 끝까지): 43쪽과 /en/studio/fit/ × 1440×900, 390×844 + 홈 둘과 전용 짜임 다섯 쪽 320×568, 390×664, 1366×657, 844×390, 667×375, 1024×768, 820×1180에서
//   콘솔 오류, 페이지 오류, 깨진 그림, 가로 넘침, 홈의 큰 글자와 칸마다 이어지는 링크, 멈춤 단추와 전체 보기 창, 전용 짜임 다섯 쪽의 동작과 자리표, 휴대폰 메뉴, /ai/ 커리큘럼과 #ask, 6단계 투어. 캡처는 .tmp/v2-qa-shots/
// 선택: --offline(라이브 링크 확인 건너뜀), --static(1단계만), --only=/,/en/(2단계에서 이 쪽들만 열어 봄. 올리기 전에는 빼고 돌린다)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import Module, { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { start, localFile, PUBLIC, LIVE } from './serve.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const require = createRequire(import.meta.url);
const ARGS = new Set(process.argv.slice(2));
const ONLY = [...ARGS].filter((a) => a.startsWith('--only=')).flatMap((a) => a.slice(7).split(','));
const pick = (r, list) => (!ONLY.length || ONLY.includes(r) ? list : []);
const SHOT_DIR = path.join(REPO, '.tmp/v2-qa-shots');

// /classroom/, /en/classroom/은 2026-12-12 몽골 오프라인 학원 미노출로 /korean/, /en/korean/ 넘김 쪽이 되어 뺐다.
// /entertainment/academy/, /en/entertainment/academy/도 2026-12-12 아카데미를 SHIFT로 옮기며 검색 제외 안내 쪽이 되어 뺐다
// (방문 측정 제외, 사이트맵 제외. handoff.test.mjs 「옛 아카데미 주소」가 지킨다).
const ROUTES = [
  '/', '/entertainment/', '/entertainment/artist/', '/entertainment/contents/', '/entertainment/life/',
  '/entertainment/marketing/', '/ai/', '/korean/', '/study-abroad/', '/job/', '/community/', '/studio/',
  '/shift/', '/shift/solio/', '/shift/shortform/', '/shift/motif/', '/founder/',
  '/guides/', '/guides/ai-video-ad-cost/', '/guides/company-ai-training/', '/guides/solo-ai-automation/', '/guides/korea-study-cost-checklist/', '/guides/topik-4-study-roadmap/',
  '/en/', '/en/entertainment/', '/en/shift/', '/en/founder/', '/en/studio/', '/en/ai/',
  '/en/korean/', '/en/study-abroad/', '/en/job/', '/en/community/',
  '/en/entertainment/artist/', '/en/entertainment/contents/', '/en/entertainment/life/', '/en/entertainment/marketing/',
  '/en/guides/', '/en/guides/ai-video-ad-cost/', '/en/guides/company-ai-training/', '/en/guides/solo-ai-automation/', '/en/guides/korea-study-cost-checklist/', '/en/guides/topik-4-study-roadmap/',
];
const PAIRS = {
  '/': '/en/', '/entertainment/': '/en/entertainment/', '/shift/': '/en/shift/', '/founder/': '/en/founder/',
  '/studio/': '/en/studio/', '/ai/': '/en/ai/', '/korean/': '/en/korean/',
  '/study-abroad/': '/en/study-abroad/', '/job/': '/en/job/', '/community/': '/en/community/',
  '/entertainment/artist/': '/en/entertainment/artist/', '/entertainment/contents/': '/en/entertainment/contents/',
  '/entertainment/life/': '/en/entertainment/life/',
  '/entertainment/marketing/': '/en/entertainment/marketing/',
  '/guides/': '/en/guides/', '/guides/ai-video-ad-cost/': '/en/guides/ai-video-ad-cost/',
  '/guides/company-ai-training/': '/en/guides/company-ai-training/', '/guides/solo-ai-automation/': '/en/guides/solo-ai-automation/',
  '/guides/korea-study-cost-checklist/': '/en/guides/korea-study-cost-checklist/',
  '/guides/topik-4-study-roadmap/': '/en/guides/topik-4-study-roadmap/',
};
const fileOf = (route) => path.join(PUBLIC, route.replace(/^\//, ''), 'index.html');

const fails = [], warns = [];
const fail = (m) => { fails.push(m); console.log('  ✗ ' + m); };
const warn = (m) => { if (warns.includes(m)) return; warns.push(m); console.log('  ! ' + m); };
const ok = (m) => console.log('  ✓ ' + m);

const decode = (s) => s.replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
  .replace(/&middot;/g, '\u00b7').replace(/&mdash;/g, '\u2014').replace(/&ndash;/g, '\u2013').replace(/&copy;/g, '©')
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([\da-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&amp;/g, '&');
const strip = (html, sep) => decode(html.replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style)[\s\S]*?<\/\1>/gi, '').replace(/<head[\s\S]*?<\/head>/i, '').replace(/<[^>]+>/g, sep)).replace(/\s+/g, ' ').trim();

/* ───────── tools/공개.js 의 검사 꼴을 그대로 읽는다 ───────── */
function publicRules() {
  const src = fs.readFileSync(path.join(REPO, 'tools/공개.js'), 'utf8');
  const lit = (name) => {
    const m = src.match(new RegExp('^const ' + name + ' = (\\/.*\\/[a-z]*);$', 'm'));
    if (!m) throw new Error('tools/공개.js에서 ' + name + ' 꼴을 찾지 못함');
    return new Function('return ' + m[1])();
  };
  const 덩어리 = src.match(/^const 덩어리빼기 = (.*);$/m);
  const 거둔 = JSON.parse(fs.readFileSync(path.join(REPO, 'tools/lib/거둔말.json'), 'utf8')).말.map((x) => ({ 꼴: new RegExp(x.꼴), 까닭: x.까닭 }));
  return { AI이름: lit('AI이름'), AI한글이름: lit('AI한글이름'), AI표현: lit('AI표현'), 내부경로: lit('내부경로'), 거둔, 덩어리빼기: new Function('return ' + 덩어리[1])() };
}
/* tools/lib/사이트방문범위.js 의 counterInstallation(내보내지 않은 함수)을 같은 원문으로 불러온다 */
function loadCounterInstallation() {
  const file = path.join(REPO, 'tools/lib/사이트방문범위.js');
  const m = new Module(file);
  m.filename = file;
  m.paths = Module._nodeModulePaths(path.dirname(file));
  m._compile(fs.readFileSync(file, 'utf8') + '\nmodule.exports.counterInstallation = counterInstallation;', file);
  return m.exports.counterInstallation;
}

/* ───────── 1단계 ───────── */
console.log('1단계 정적 검사');
const html = {};
for (const r of ROUTES) {
  if (!fs.existsSync(fileOf(r))) { fail(`${r} 파일 없음 (${path.relative(REPO, fileOf(r))})`); continue; }
  html[r] = fs.readFileSync(fileOf(r), 'utf8');
}
if (Object.keys(html).length === ROUTES.length) ok(`한국어 ${ROUTES.filter((r) => !r.startsWith('/en/')).length}쪽과 영어 ${ROUTES.filter((r) => r.startsWith('/en/')).length}쪽, 모두 ${ROUTES.length}쪽 있음`);

// 1-1. 금지 문자, AI 이름과 표현, 내부 경로, 거둔 말: 43쪽과 public/ 안 모든 글 파일(css, js, svg, json…)
const rules = publicRules();
const textFiles = [];
(function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (/\.(html?|css|m?js|json|txt|xml|svg|webmanifest|md)$/i.test(e.name)) textFiles.push(p);
  }
})(PUBLIC);
let banHits = 0;
for (const f of textFiles) {
  const rel = path.relative(PUBLIC, f);
  const lines = fs.readFileSync(f, 'utf8').split('\n');
  lines.forEach((raw, i) => {
    const line = decode(raw);
    for (const c of ['\u00b7', '\u2014', '\u2013']) if (line.includes(c)) { banHits++; fail(`${rel}:${i + 1} 금지 문자 「${c}」 ${line.trim().slice(0, 80)}`); }
    const t = rules.덩어리빼기(raw);
    const m = t.match(rules.AI이름) || t.match(rules.AI한글이름) || t.match(rules.AI표현);
    if (m) { banHits++; fail(`${rel}:${i + 1} 공개.js AI 이름 또는 표현 「${m[0]}」`); }
    const p = t.match(rules.내부경로);
    if (p) { banHits++; fail(`${rel}:${i + 1} 공개.js 내부 경로 「${p[0]}」`); }
    for (const g of rules.거둔) { const x = t.match(g.꼴); if (x) { banHits++; fail(`${rel}:${i + 1} 거둔 말 「${x[0]}」(${g.까닭})`); } }
  });
}
if (!banHits) ok(`글 파일 ${textFiles.length}개: 가운뎃점, 줄표, AI 이름과 표현, 내부 경로, 거둔 말 0건(tools/공개.js 꼴 그대로)`);

// 1-2. 외부 글꼴과 CDN
let cdn = 0;
for (const f of textFiles) {
  const s = fs.readFileSync(f, 'utf8');
  if (/fonts\.googleapis|fonts\.gstatic|use\.typekit|cdn\.jsdelivr\.net|unpkg\.com|cdnjs\.|fonts\.cdnfonts|@import\s/i.test(s)) { cdn++; fail(`${path.relative(PUBLIC, f)}: 외부 글꼴 또는 CDN 호출`); }
}
// 2026-12-23부터 두 사업부(한영)와 솔리오 쪽은, 2026-12-25부터 한국어 광고 제작 쪽과 AI 활용 강의 쪽도 홈처럼 한 화면에 하나씩 크게 보이는 전용 짜임(pages.css)을 쓴다
const STAGE = new Set(['/entertainment/', '/en/entertainment/', '/shift/', '/en/shift/', '/shift/solio/', '/studio/', '/ai/']);
// 전용 짜임 가운데 광고와 강의 쪽은 값과 일정을 묻는 첫 답을 펼쳐 둔다
const FIRST_OPEN = new Set(['/studio/', '/ai/']);
const SHEETS = ['lando.css', 'home-daynight.css', 'pages.css', 'studio.css', 'ai.css', 'solio-story.css'].map((name) => [name, fs.readFileSync(path.join(PUBLIC, 'assets/v13', name), 'utf8')]);
for (const [name, css] of SHEETS) for (const [, u] of css.matchAll(/url\(([^)]+)\)/g)) {
  const p = u.replace(/['"]/g, '');
  if (!p.startsWith('/assets/v13/fonts/')) { cdn++; fail(`${name}: 글꼴 주소가 /assets/v13/fonts/ 밖 ${p}`); }
  else if (!fs.existsSync(path.join(PUBLIC, p))) { cdn++; fail(`${name}: 글꼴 파일 없음 ${p}`); }
}
if (!cdn) ok('외부 글꼴과 CDN 호출 0건, 글꼴 5종 /assets/v13/fonts/ 절대 경로');
// 굵기 범위(예: 100 900)로 선언한 글꼴은 가변 축(fvar)이 든 파일이어야 한다. 한 굵기 파일이면 브라우저가 범위 안의 모든 굵기에
// 그 파일을 그대로 써서, 300이나 500으로 짠 글도 굵게 나온다(2026-12-09 Inter Tight Bold 한 벌, 현장 노트 시험_화면확인).
const WOFF2_TAGS = ['cmap', 'head', 'hhea', 'hmtx', 'maxp', 'name', 'OS/2', 'post', 'cvt ', 'fpgm', 'glyf', 'loca', 'prep', 'CFF ', 'VORG', 'EBDT', 'EBLC', 'gasp', 'hdmx', 'kern', 'LTSH', 'PCLT', 'VDMX', 'vhea', 'vmtx', 'BASE', 'GDEF', 'GPOS', 'GSUB', 'EBSC', 'JSTF', 'MATH', 'CBDT', 'CBLC', 'COLR', 'CPAL', 'SVG ', 'sbix', 'acnt', 'avar', 'bdat', 'bloc', 'bsln', 'cvar', 'fdsc', 'feat', 'fmtx', 'fvar', 'gvar', 'hsty', 'just', 'lcar', 'mort', 'morx', 'opbd', 'prop', 'trak', 'Zapf', 'Silf', 'Glat', 'Gloc', 'Feat', 'Sill'];
function woff2Tables(buf) { // 압축을 풀지 않고 WOFF2 표 목록만 읽는다
  if (buf.toString('latin1', 0, 4) !== 'wOF2') return null;
  const tags = []; let p = 48;
  const base128 = () => { let v = 0; for (let i = 0; i < 5; i++) { const b = buf[p++]; v = v * 128 + (b & 0x7f); if (!(b & 0x80)) return v; } throw new Error('UIntBase128'); };
  for (let i = 0, n = buf.readUInt16BE(12); i < n; i++) {
    const flags = buf[p++], idx = flags & 0x3f, ver = flags >> 6;
    const tag = idx === 63 ? buf.toString('latin1', p, (p += 4)) : WOFF2_TAGS[idx];
    base128();
    if (tag === 'glyf' || tag === 'loca' ? ver === 0 : ver !== 0) base128();
    tags.push(tag);
  }
  return tags;
}
let staticRange = 0;
for (const [name, css] of SHEETS) for (const [face] of css.matchAll(/@font-face\s*\{[^}]*\}/g)) {
  const range = face.match(/font-weight:\s*(\d+)\s+(\d+)/), src = face.match(/url\(['"]?([^'")]+)/);
  if (!range || !src || range[1] === range[2] || !fs.existsSync(path.join(PUBLIC, src[1]))) continue;
  const tags = woff2Tables(fs.readFileSync(path.join(PUBLIC, src[1])));
  if (!tags?.includes('fvar')) { staticRange++; fail(`${name}: ${src[1]}을 굵기 ${range[1]}~${range[2]}로 선언했는데 가변 축(fvar)이 없는 파일이다, 모든 굵기가 한 굵기로 나온다`); }
}
if (!staticRange) ok('굵기 범위로 선언한 글꼴은 모두 가변 축(fvar)이 든 파일');
for (const gone of ['shift-office.webp', 'mkt-omitok.webp']) if (fs.existsSync(path.join(PUBLIC, 'assets/v13/img', gone))) fail(`쓰지 않기로 한 그림이 남음 ${gone}`);
if (fs.existsSync(path.join(HERE, 'assets'))) fail('옛 experiences/synk-home-v2/assets/ 폴더가 남아 public/assets/와 겹침');

// 1-3. 필수 머리 태그와 스크립트, 바닥 기준일
const counterInstallation = loadCounterInstallation();
const CLARITY = 'if(c.location.hostname!=="synk.im"||c.navigator.webdriver)return;';
const taeoHash = crypto.createHash('sha256').update(fs.readFileSync(path.join(PUBLIC, 'assets/v11/d/senior-taeo.webp'))).digest('hex').slice(0, 12);
let tagBad = 0;
const need = (r, cond, msg) => { if (!cond) { tagBad++; fail(`${r}: ${msg}`); } };
const count = (s, re) => (s.match(re) || []).length;
for (const [r, s] of Object.entries(html)) {
  const head = (s.match(/<head>([\s\S]*?)<\/head>/) || [, ''])[1];
  need(r, counterInstallation(s) === 'installed', `방문 측정 태그 판정 ${counterInstallation(s)}(정확히 1회, type="module"만)`);
  need(r, count(s, /<script type="module" src="\/assets\/v10\/visit-count\.js\?v=37cff7e301e4"><\/script>/g) === 1, 'visit-count.js 태그 꼴');
  need(r, count(s, /<script type="module" src="\/social-conversion\.js\?v=07c3d1bb5c11"><\/script>/g) === 1, 'social-conversion.js');
  need(r, count(s, /<script type="module" src="\/assets\/v12\/concierge-widget\.js\?v=20261208-solio"><\/script>/g) === (STAGE.has(r) ? 0 : 1), 'concierge-widget.js(전용 짜임에는 없음)');
  need(r, s.includes(CLARITY) && s.includes('"clarity","script","z67ez8kfp3"'), 'Clarity 스니펫');
  need(r, /<link rel="icon" href="\/assets\/v13\/img\/favicon\.svg" type="image\/svg\+xml">/.test(head) && head.includes('href="/assets/favicon-synk-20260919-32.png"'), '파비콘 둘');
  need(r, head.includes(`<link rel="canonical" href="https://synk.im${r}">`), 'canonical');
  need(r, head.includes(`<meta property="og:url" content="https://synk.im${r}">`), 'og:url');
  for (const p of ['og:title', 'og:description', 'og:image']) need(r, new RegExp(`<meta property="${p}" content="[^"]+">`).test(head), p);
  need(r, head.includes('<meta name="twitter:card" content="summary_large_image">'), 'twitter:card');
  need(r, /<title>[^<]+<\/title>/.test(head) && /<meta name="description" content="[^"]+">/.test(head), 'title과 description');
  need(r, s.includes(`<html lang="${r.startsWith('/en/') ? 'en' : 'ko'}">`), 'html lang');
  const ko = r.startsWith('/en/') ? Object.keys(PAIRS).find((k) => PAIRS[k] === r) : r;
  if (PAIRS[ko]) need(r, head.includes(`hreflang="ko" href="https://synk.im${ko}"`) && head.includes(`hreflang="en" href="https://synk.im${PAIRS[ko]}"`) && head.includes('hreflang="x-default"'), 'hreflang ko, en, x-default');
  // 쪽을 고친 날로 바뀌므로 날짜를 못 박지 않고, 속성과 보이는 글이 같은지와 2026-12-09 이후인지만 본다(12-15 아티스트 쪽)
  const footDate = s.match(/<footer (?:id="about" )?class="(?:foot(?: foot--home)?|end)">[\s\S]*<div class="foot-bottom"><span>[^<]*<time class="mono" datetime="(\d{4}-\d{2}-\d{2})">(\d{4}\.\d{2}\.\d{2})<\/time><\/span>/);
  const isHome = r === '/' || r === '/en/';      // 2026-12-22 홈은 만든 것만 크게 보여 주고, 기준일 줄과 접는 메뉴 단추를 두지 않는다
  need(r, isHome ? !s.includes('class="foot-bottom"') : footDate && footDate[1].replace(/-/g, '.') === footDate[2] && footDate[1] >= '2026-12-09', '바닥 foot-bottom 기준일');
  // 전용 짜임은 두 로고를 함께 두고 바탕에 맞춰 하나만 보인다. 첫 장면이 밝은 쪽은 어두운 로고가 앞에 온다
  const logo = /^\/(?:shift\/motif|(?:en\/)?entertainment|shift\/solio|studio)\/$/.test(r) ? 'dark' : 'white';
  need(r, /<a class="logo" href="\/(en\/)?"><img [^>]*src="\/assets\/v13\/img\/synk-master-(white|dark)\.svg" alt="SYNK"/.exec(s)?.[2] === logo, '상단 로고');
  need(r, /<button class="menu" type="button" aria-expanded="false" aria-controls="gnb">/.test(s) !== (isHome || STAGE.has(r)) && s.includes('href="/reserve/?lang=mn&amp;from=synk-nav"'), '휴대폰 메뉴 단추(홈과 전용 짜임은 메뉴를 펼쳐 둔다)와 MN');
  const gnb = (s.match(/<nav id="gnb"[^>]*>[\s\S]*?<\/nav>/) || [''])[0];
  need(r, gnb && !/href="\/(?:en\/)?diagnosis\/"/.test(gnb), '상단 메뉴(gnb)에는 60초 진단 링크가 없어야 함');
  if (r === '/korean/' || r === '/en/korean/') need(r, s.includes(`src="/assets/v11/d/senior-taeo.webp?v=${taeoHash}"`), `권태오 사진 캐시 버전 ?v=${taeoHash}`);
  if (isHome) {
    need(r, s.includes("'#atlas':a+'/founder/#atlas'") && s.includes("'#drama':a+'/korean/'") && s.includes("'#founder':a+'/founder/'"), '해시 넘김 스크립트');
    need(r, s.includes("'#platform':a?'/en/shift/#platform':'/shift/solio/#platform'") && s.includes("'#platform-get':a?'/en/shift/#platform':'/shift/solio/#platform'"), "해시 넘김 '#platform', '#platform-get'");
    need(r, !s.includes('/desktop/releases/client.js'), '홈에는 client.js가 없어야 함');
  }
  if (r === '/shift/solio/' || r === '/en/shift/') need(r, /<script defer src="\/desktop\/releases\/client\.js\?v=b41a73f06e57"><\/script>\r?\n<\/body>/.test(s), '</body> 바로 앞 client.js');
  if (r === '/') {
    need(r, head.includes('name="google-site-verification" content="0BvUf-mqDD6w2BHWJ4mze6k56M66_DqZ9Yf35URKfP8"') && head.includes('name="msvalidate.01" content="B5727CE80B8FBF3097822DE56E930BEB"') && head.includes('name="naver-site-verification" content="38e5ac6390392115cfbb04aa9860a59f798a5294"'), '검색 인증 메타 3종');
  }
}
if (!tagBad) ok(`${ROUTES.length}쪽 필수 태그: 방문 측정 1회(counterInstallation installed), 전환, 컨시어지, Clarity, 파비콘, canonical, hreflang, OG, twitter, 바닥 기준일, 홈 인증 메타와 해시 넘김, 내려받기 쪽 client.js`);

// 1-4. 홈 둘의 구역, 내려받기 쪽(/shift/solio/, /en/shift/) 계약
// 2026-12-22에 홈을 한 화면에 하나씩 크게 보이는 짜임으로 바꿨다: 첫 화면(NOCTIN과 RIVET), 솔리오, 수상작 두 편, 캐릭터, 끝 네 칸(광고 제작, AI 활용 강의, 문의, 수상).
// 2026-12-24에 한 화면씩 쓰던 수상작 둘(다리가 기억하는 것, 잠깐)을 솔리오 아래 낮은 한 띠로 모았다. 두 편이 홈의 3분의 1을 차지하던 것을 줄이려는 것이니 다시 키우지 않는다
// 2026-12-19에 걷은 앱 소개서(#apps), 새 소식(#news), SYNK ID(#synk-id) 칸은 되살리지 않는다
// 판 번호는 배포 도구(publish-platform-release.cjs)가 판을 낼 때마다 라이브에서 바꾸므로 고정하지 않고 /en/shift/의 data-platform-version을 기준으로 삼는다
const PV = ((html['/en/shift/'] || '').match(/id="platform" data-platform-version="(\d+\.\d+\.\d+)"/) || [, '?'])[1];
const REL = `https://github.com/unmet23-lab/synk-policy/releases/download/platform-preview-${PV}/SYNK-Platform-Preview-${PV}-Signal-`;
for (const [r, pre] of [['/', ''], ['/en/', '/en']]) {
  const s = html[r] || '';
  let bad = 0;
  const chk = (c, m) => { if (!c) { bad++; fail(`${r}: ${m}`); } };
  for (const gone of ['platform', 'apps', 'news', 'now', 'synk-id', 'gate']) chk(!new RegExp(`id="${gone}"`).test(s), `홈에서 걷은 #${gone}이 남음`);
  const order = [...s.matchAll(/<(?:section|a|footer)\b[^>]*?\sclass="(duo|office|prize|pals|end)\b[^>]*>/g)];
  chk(order.map((m) => m[1]).join() === 'duo,office,prize,pals,end', `구역 차례 ${order.map((m) => m[1]).join()}`);
  const open = Object.fromEntries(order.map((m) => [m[1], m[0]]));
  const href = (t) => (t || '').match(/href="([^"]+)"/)?.[1];
  const prize = (s.match(/<section id="works" class="prize"[\s\S]*?<\/section>/) || [''])[0];
  chk([...prize.matchAll(/<a class="(?:cine k|tall)"[^>]*>/g)].map((m) => href(m[0])).join() === `${pre}/studio/#work-bridge,${pre}/studio/#work-jamkkan`, '수상작 두 칸의 링크');
  chk(href(open.office) === (pre ? '/en/shift/#platform' : '/shift/solio/'), '솔리오 칸의 링크');
  chk(href(open.pals) === `${pre}/entertainment/artist/#characters`, '캐릭터 칸의 링크');
  const halves = [...s.matchAll(/<a class="half (night|day)"[^>]*>/g)];
  chk(halves.map((m) => m[1] + href(m[0])).join() === `night${pre}/studio/#work-noctin,day${pre}/studio/#work-rivet`, '첫 화면 두 그룹의 링크');
  chk(count(s, /<h1\b/g) === 1 && /<h1 class="say">/.test(s), '첫 화면 철학 문구 h1');
  const loops = [...s.matchAll(/<video data-src="([^"]+)"(?: data-src-m="([^"]+)")?/g)].flatMap((m) => m.slice(1).filter(Boolean));
  chk(loops.length === 9 && loops.every((u) => /^https:\/\/cdn\.synk\.im\/site\/v1\/home\/[0-9a-f]{16}\/home-[a-z-]+-\d{8}\.mp4$/.test(u)), `되풀이 영상 주소 ${loops.length}개(PC 다섯, 휴대폰 넷)`);
  // 글자 색이 바뀌는 때는 0초에서 시작해 차례대로 놓인다
  for (const [, raw] of s.matchAll(/data-cues='([^']+)'/g)) { const at = JSON.parse(raw).map((c) => c[0]); chk(at[0] === 0 && at.every((t, i) => !i || t > at[i - 1]), `글자 색 바뀌는 때 ${raw}`); }
  const end = (s.match(/<footer class="end">[\s\S]*?<\/footer>/) || [''])[0];
  chk([...end.matchAll(/<a class="[kw] service" href="([^"]+)"/g)].map((m) => m[1]).join() === `${pre}/studio/,${pre}/ai/`, '끝 칸의 광고 제작과 AI 활용 강의 링크');
  chk(count(end, /<li><b>[^<]+<\/b><span><b>[^<]+<\/b> [^<]+<\/span><\/li>/g) === 2, '작품 칸이 없는 수상과 선정 두 줄');
  chk(count(s, /<dialog class="player"/g) === 1 && /<button class="pause" type="button" hidden /.test(s), '전체 보기 창과 멈춤 단추');
  if (!bad) ok(`${r}: 여섯 구역 차례와 링크, 되풀이 영상 ${loops.length}개, 글자 색 차례, 끝 네 칸`);
}
for (const r of ['/shift/solio/', '/en/shift/']) {
  const s = html[r] || '';
  let bad = 0;
  const chk = (c, m) => { if (!c) { bad++; fail(`${r}: ${m}`); } };
  chk(s.includes(`id="platform" data-platform-version="${PV}"`) && /<section [^>]*id="platform" data-platform-version=/.test(s), `section#platform data-platform-version="${PV}"`);
  chk(s.includes('<span id="platform-get" class="anchor" aria-hidden="true"></span>'), 'span#platform-get');
  for (const f of ['win-x64.exe', 'mac-arm64.dmg', 'mac-x64.dmg']) chk(s.includes(REL + f), `${PV} ${f}`);
  chk(s.includes(`https://github.com/unmet23-lab/synk-policy/releases/tag/platform-preview-${PV}`), `releases/tag/platform-preview-${PV}`);
  chk(/<details class="pf-help"(?: id="install")?><summary>/.test(s), 'details.pf-help');
  if (!bad) ok(`${r}: #platform ${PV} 세 주소와 SHA-256, #platform-get, 설치 안내`);
}

// 1-5. planSite 실증(0.5.47 → 0.5.99)
{
  const pub = require(path.join(REPO, 'desktop/tools/publish-platform-release.cjs'));
  const v = '0.5.99', id = 'platform-preview-' + v;
  const art = (platform, arch, file) => ({ platform, arch, url: `https://github.com/unmet23-lab/synk-policy/releases/download/${id}/SYNK-Platform-Preview-${v}-Signal-${file}`, bytes: 1000, sha256: 'a'.repeat(64), asarSHA256: 'b'.repeat(64) });
  const manifest = { schemaVersion: 1, product: 'platform', channel: 'preview', version: v, releaseId: id, buildId: 'qa', publishedAt: '2026-12-29T03:00:00Z',
    artifacts: [art('win32', 'x64', 'win-x64.exe'), art('darwin', 'arm64', 'mac-arm64.dmg'), art('darwin', 'x64', 'mac-x64.dmg')] };
  const clientDir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-qa-'));
  const clientFile = path.join(clientDir, 'client.js');
  fs.writeFileSync(clientFile, '// qa 모의 client.js\n');
  const hash = crypto.createHash('sha256').update('// qa 모의 client.js\n').digest('hex').slice(0, 12);
  let writes = [];
  try { writes = pub.planSite({ publicDir: PUBLIC, manifest, clientFile }); } catch (e) { fail('planSite 실행 실패: ' + e.message); }
  const pages = ['index.html', 'en/index.html', 'shift/index.html', 'en/shift/index.html', 'shift/solio/index.html', 'founder/index.html', 'en/founder/index.html'];
  const homes = ['index.html', 'en/index.html'];
  const downloads = ['shift/solio/index.html', 'en/shift/index.html'];
  let bad = 0;
  const chk = (c, m) => { if (!c) { bad++; fail('planSite ' + m); } };
  for (const rel of pages) {
    const w = writes.find((x) => x.relative === rel);
    chk(w, `${rel}: 치환 결과 없음`);
    if (!w) continue;
    const before = fs.readFileSync(path.join(PUBLIC, rel), 'utf8');
    chk(!w.value.includes('0.5.47') && !w.value.includes('0.5.44'), `${rel}: 구판 번호가 남음`);
    if (!homes.includes(rel)) chk(/<div class="foot-bottom"><span>[^<]*<time class="mono" datetime="2026-12-29">2026\.12\.29<\/time>/.test(w.value), `${rel}: 바닥 기준일이 모의 판의 날(2026-12-29)로 바뀌지 않음`);
    chk(counterInstallation(w.value) === 'installed', `${rel}: 치환 뒤 방문 측정 태그 ${counterInstallation(w.value)}`);
    if (homes.includes(rel)) {
      // 홈에는 판 번호 줄도 기준일 줄도 없으므로 한 글자도 바뀌지 않는다
      chk(w.value === before.replace(/\r\n/g, '\n'), `${rel}: 판을 낼 때 홈이 바뀜`);
    } else if (downloads.includes(rel)) {
      for (const a of manifest.artifacts) chk(w.value.includes(a.url), `${rel}: 새 ${a.platform}-${a.arch} 주소 없음`);
      chk(w.value.includes('releases/tag/' + id), `${rel}: 새 tag 주소 없음`);
      chk(/id="platform" data-platform-version="0\.5\.99"/.test(w.value), `${rel}: data-platform-version 0.5.99 아님`);
      chk((w.value.match(/Preview 0\.5\.99/g) || []).length >= 3, `${rel}: Preview 0.5.99 글자 부족`);
      chk(count(w.value, /client\.js/g) === 1 && w.value.includes(`<script defer src="/desktop/releases/client.js?v=${hash}"></script>\n</body>`), `${rel}: client.js가 하나로 </body> 앞에 다시 붙지 않음`);
    } else chk(w.value.length - before.length < 200, `${rel}: 기준일 말고도 크게 바뀜`);
  }
  // llms.txt도 planSite 대상이다: 다음 데스크톱 판에서 Preview 판 번호와 세 내려받기 주소가 같이 바뀌어야 한다
  {
    const w = writes.find((x) => x.relative === 'llms.txt');
    chk(w, 'llms.txt: 치환 결과 없음');
    if (w) {
      const before = fs.readFileSync(path.join(PUBLIC, 'llms.txt'), 'utf8');
      const old = (before.match(/Preview (0\.5\.\d+)/) || [])[1];
      chk(old && old !== v, `llms.txt: 원본에 Preview 0.5.xx 글자가 없음`);
      if (old) chk(!w.value.includes(old), `llms.txt: 구판 ${old}가 남음`);
      chk((w.value.match(/Preview 0\.5\.99/g) || []).length >= 2, 'llms.txt: Preview 0.5.99 글자 부족');
      for (const a of manifest.artifacts) chk(w.value.includes(`(${a.url})`), `llms.txt: 새 ${a.platform}-${a.arch} 내려받기 주소 없음`);
    }
  }
  fs.rmSync(clientDir, { recursive: true, force: true });
  if (!bad && writes.length) ok(`planSite 실증: 7쪽(index, en/index, shift, en/shift, shift/solio, founder, en/founder) 0.5.47 → 0.5.99 치환 오류 0건, 홈은 그대로, 나머지 쪽의 기준일, 내려받기 쪽 client.js 다시 붙음, llms.txt 판 번호와 세 내려받기 주소 교체`);
}

// 1-6. 내부 링크와 앵커
const ids = (s) => new Set([...s.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
const liveCache = new Map();
let offline = ARGS.has('--offline');
async function live(p) {
  if (liveCache.has(p)) return liveCache.get(p);
  const job = (async () => {
    for (let i = 0; i < 2; i++) {
      try {
        const res = await fetch(LIVE + p, { redirect: 'follow', signal: AbortSignal.timeout(20000), headers: { 'User-Agent': 'synk-home-v2-qa' } });
        const body = /text\/html/.test(res.headers.get('content-type') || '') ? await res.text() : (res.body?.cancel(), '');
        return { status: res.status, body };
      } catch (e) { if (i) return { status: 0, error: e.message }; }
    }
  })();
  liveCache.set(p, job);
  return job;
}
{
  let links = 0, broken = 0;
  const pending = [];
  for (const [r, s] of Object.entries(html)) {
    const own = ids(s);
    const refs = [...s.matchAll(/<(a|link|script|img|source|video)\b[^>]*?\s(href|src|srcset|poster)="([^"]+)"/g)].map((m) => m[3]);
    for (const raw of refs) {
      const ref = decode(raw);
      if (/^(mailto:|tel:|data:)/.test(ref)) continue;
      if (/^https?:/.test(ref) && !/^https:\/\/synk\.im\//.test(ref)) continue;
      links++;
      const u = new URL(ref, 'https://synk.im' + r);
      const hash = decodeURIComponent(u.hash.slice(1));
      if (ref.startsWith('#') || ref.startsWith('?') || u.pathname === r) {
        if (hash && !own.has(hash)) { broken++; fail(`${r}: 같은 쪽 앵커 #${hash} 없음`); }
        continue;
      }
      const hit = localFile(decodeURIComponent(u.pathname));
      // experiences/ 원본으로 서빙하는 입구는 라이브에 이미 있는지 따로 본다(없으면 이 판과 함께 올려야 한다)
      if (hit && hit.mounted && !offline) pending.push(live(u.pathname).then((res) => { if (res.status !== 200) warn(`${u.pathname}: 로컬 experiences/ 원본으로 열리지만 라이브 synk.im에는 아직 없음(${res.status || res.error}). 이 판과 함께 공개해야 링크가 살아 있음`); }));
      if (hit && hit.file) {
        if (hash && hit.file.endsWith('.html')) {
          const other = fs.readFileSync(hit.file, 'utf8');
          if (!ids(other).has(hash)) { broken++; fail(`${r}: ${ref}의 #${hash} 앵커 없음`); }
        }
        continue;
      }
      if (hit && hit.redirect) continue;
      if (offline) continue;
      pending.push(live(u.pathname + u.search).then((res) => {
        if (!res.status) { warn(`${r}: ${ref} 라이브 확인 못함(${res.error})`); return; }
        if (res.status >= 400) { broken++; fail(`${r}: ${ref} 라이브 ${res.status}`); return; }
        if (hash && res.body && !new RegExp(`id=["']${hash.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}["']`).test(res.body)) warn(`${u.pathname}#${hash}: 라이브 쪽 원문에 이 앵커가 없음(쪽 스크립트가 만들거나 해시로 화면을 고르는 주소)`);
      }));
    }
  }
  await Promise.all(pending);
  if (offline) warn('라이브 synk.im 주소 확인 건너뜀(--offline)');
  if (!broken) ok(`내부 링크 ${links}건: public/ 파일과 앵커, experiences/ 세 입구, 라이브 synk.im 주소${offline ? '(건너뜀)' : ` ${liveCache.size}곳`} 깨짐 0건`);
}

// 1-7. 확정문구표 문구가 화면 글에 그대로 있는지
function copyTargets(md, routeOf) {
  const want = new Map();
  let cur = null;
  for (const line of md.split('\n')) {
    if (/^## /.test(line)) cur = routeOf(line);
    if (!cur || /^>/.test(line) || /^#/.test(line)) continue;
    for (const [, t] of line.matchAll(/`([^`]+)`/g)) {
      if (/[<>=]|\.(webp|html|svg|cjs|js|jpg|png|pdf|mp4|exe|dmg)\b|^[#/]|^https?:|^mailto:|^\?|→|^#[0-9a-f]{3,6}$|^(dk2?|band|of|wh)\b|^[0-9.]+$|^gemini-|^(Claude|GPT|Gemini)/.test(t)) continue;
      if (t.length < 2 || /^[a-z][A-Za-z0-9-]*$/.test(t)) continue;
      for (const r of cur) { if (!want.has(r)) want.set(r, new Set()); want.get(r).add(t); }
    }
  }
  return want;
}
const KO_ROUTES = ROUTES.filter((r) => !r.startsWith('/en/'));
const EN_ROUTES = ROUTES.filter((r) => r.startsWith('/en/'));
// 확정문구표와 일부러 다르게 둔 곳(까닭을 남긴다)
const DEVIATE = new Map([
  ['/shift/:Claude, GPT, Gemini', '공개.js AI 이름 검사 치환표(0절)'],
  // 홈은 공통 바닥 대신 끝 네 칸을 쓴다(2026-12-22)
  ...['/:무엇이든 물어보세요', '/:문의할 때의 개인정보 처리', '/en/:Ask us anything', '/en/:Privacy when you contact us'].map((k) => [k, '홈에는 공통 바닥이 없음']),
  // 두 사업부와 솔리오 쪽도 홈과 같은 끝 칸을 쓴다(2026-12-23). 진단은 첫 줄 링크로, 사전예약은 앱마다 따로 잇는다
  ...[...STAGE].flatMap((r) => (r.startsWith('/en/') ? ['Ask us anything', 'Pre-order'] : ['무엇이든 물어보세요', '문의할 때의 개인정보 처리']).map((t) => [r + ':' + t, '전용 짜임에는 공통 바닥이 없음'])),
  ['/shift/solio/:60초 맞춤 진단', '진단에서 넘어오는 쪽이라 되돌려 보내지 않는다'],
]);
{
  const ko = fs.readFileSync(path.join(HERE, '확정문구표_공개정본.md'), 'utf8');
  const en = fs.readFileSync(path.join(HERE, '확정문구표_영문정본.md'), 'utf8');
  const koWant = copyTargets(ko, (line) => {
    if (/^## [01]\./.test(line)) return /^## 1\./.test(line) ? KO_ROUTES : null;
    const m = line.match(/\(`(\/[^`]*)`/);
    return m && KO_ROUTES.includes(m[1]) ? [m[1]] : (/홈 \(`\/`/.test(line) ? ['/'] : null);
  });
  const enWant = copyTargets(en, (line) => {
    if (/^## 0\./.test(line)) return EN_ROUTES;
    const m = line.match(/\(`\/en\/([a-z-]+(?:\/[a-z-]+)*)?\/?index\.html`\)/);
    return m ? ['/en/' + (m[1] ? m[1] + '/' : '')] : null;
  });
  let total = 0, miss = 0;
  for (const [want, label] of [[koWant, '한국어'], [enWant, '영어']]) {
    for (const [r, set] of want) {
      if (!html[r]) continue;
      const a = strip(html[r], ''), b = strip(html[r], ' ');
      const title = decode((html[r].match(/<title>([\s\S]*?)<\/title>/) || [, ''])[1]);
      const desc = decode((html[r].match(/<meta name="description" content="([^"]*)">/) || [, ''])[1]);
      // data-f는 줄을 고르면 그 아래에 나타나는 한마디다(SHIFT의 첫 화면과 교육 칸)
      const alts = [...html[r].matchAll(/\s(?:alt|aria-label|data-f|placeholder)="([^"]*)"/g)].map((m) => decode(m[1]));
      // 누르거나 적은 뒤에 나타나는 글은 그 쪽 폴더의 스크립트에 있다(솔리오의 업종 예시와 상담 칸의 안내)
      const own = r.length > 4 ? [...html[r].matchAll(/<script\b[^>]*\ssrc="(\/[^"?]+\.mjs)/g)].filter((m) => m[1].startsWith(r)).map((m) => fs.readFileSync(path.join(PUBLIC, m[1]), 'utf8')) : [];
      const all = [a, b, title, desc, ...alts, ...own].join('\n');
      for (const t of set) {
        total++;
        if (all.includes(t)) continue;
        if (DEVIATE.has(r + ':' + t)) continue;
        miss++;
        fail(`${r}: ${label} 확정 문구 빠짐 「${t}」`);
      }
    }
  }
  if (!miss) ok(`확정문구표(한국어, 영어) 문구 ${total}건이 쪽마다 글자 그대로 들어 있음`);
}

// 1-8. 구조화 데이터와 보이는 FAQ, llms.txt, sitemap.xml
{
  let bad = 0, faqs = 0;
  const chk = (c, m) => { if (!c) { bad++; fail(m); } };
  let org = '';
  for (const [r, s] of Object.entries(html)) {
    let graph = [];
    try { graph = [...s.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].flatMap((m) => JSON.parse(m[1])['@graph']); } catch (e) { chk(false, `${r}: JSON-LD 해석 실패 ${e.message}`); }
    for (const o of graph.filter((n) => n['@type'] === 'Organization')) {
      // founder는 언어마다 이름이 달라(양유호, Yuho Yang) 빼고 견주고, 아래에서 따로 본다
      const { founder, ...rest } = o;
      const t = JSON.stringify(rest);
      if (!org) org = t;
      chk(o['@id'] === 'https://synk.im/#org' && o.sameAs?.length === 27 && t === org, `${r}: Organization(#org)이 다른 쪽과 다름`);
      // 창업자 쪽은 같은 @graph에 Person 전체가 있어 참조만, 나머지 쪽은 단독 파서에서도 비지 않게 종류와 이름을 함께 싣는다
      const fullPerson = graph.some((n) => n['@type'] === 'Person' && n['@id'] === 'https://synk.im/#founder' && n.sameAs);
      const name = r.startsWith('/en/') ? 'Yuho Yang' : '양유호';
      chk(founder?.['@id'] === 'https://synk.im/#founder' && (fullPerson || (founder['@type'] === 'Person' && founder.name === name)),
        `${r}: Organization.founder가 #founder Person(${name})이 아님`);
    }
    const page = graph.filter((n) => n['@type'] === 'FAQPage');
    const seen = [...s.matchAll(/<details class="faq-item"( open)?><summary>([\s\S]*?)<\/summary><div class="faq-a"><p>([\s\S]*?)<\/p><\/div><\/details>/g)];
    chk(page.length <= 1 && (page.length === 1) === (seen.length > 0), `${r}: FAQPage ${page.length}개인데 보이는 FAQ ${seen.length}건`);
    if (!page.length) continue;
    faqs++;
    const plain = (t) => decode(t.replace(/<[^>]+>/g, ''));
    chk(JSON.stringify(seen.map((m) => [plain(m[2]), plain(m[3])])) === JSON.stringify(page[0].mainEntity.map((q) => [q.name, q.acceptedAnswer.text])), `${r}: 보이는 FAQ와 FAQPage JSON-LD 글자가 다름`);
    if (STAGE.has(r) && !FIRST_OPEN.has(r)) chk(seen.length && seen.every((m) => !m[1]), `${r}: 전용 짜임의 FAQ는 모두 접어 둔다`);
    else chk(seen.length && seen[0][1] && seen.slice(1).every((m) => !m[1]), `${r}: FAQ는 첫 항목만 펼쳐 둔다`);
  }
  // 2026-12-12 영문 아카데미 쪽이 안내 쪽이 되어 FAQ가 있는 쪽이 24곳에서 23곳이 되었다.
  chk(faqs === 23, `FAQPage가 있는 쪽 ${faqs}곳(23곳이어야 함)`);
  const raw = (f) => fs.readFileSync(path.join(PUBLIC, f), 'utf8');
  const llms = raw('llms.txt'), map = raw('sitemap.xml');
  chk(llms.startsWith('# SYNK') && !map.startsWith('\ufeff'), 'llms.txt, sitemap.xml 첫머리 또는 BOM');
  const locs = [...map.matchAll(/<url><loc>(https:\/\/synk\.im\/[^<]*)<\/loc><lastmod>\d{4}-\d\d-\d\d<\/lastmod><\/url>/g)].map((m) => m[1]);
  chk(locs.length === (map.match(/<url>/g) || []).length && new Set(locs).size === locs.length, 'sitemap.xml 항목 꼴 또는 겹친 주소');
  for (const r of ROUTES) chk(locs.includes('https://synk.im' + r), `sitemap.xml에 ${r} 없음`);
  if (!bad) ok(`구조화 데이터 해석, Organization(#org) 한 벌, 보이는 FAQ ${faqs}쪽 1:1 일치, sitemap.xml ${locs.length}곳, llms.txt`);
}

// 1-끝. 영문 광고 견적 진단(/en/studio/fit/): public/ 밖 experiences/ 원본이라 따로 본다
const FIT_EN = '/en/studio/fit/';
const FIT_EN_H1 = '60-Second Ad Quote Check';
{
  const before = fails.length;
  const file = path.join(REPO, 'experiences/studio-fit-en/index.html');
  if (!fs.existsSync(file)) fail(`${FIT_EN} 파일 없음 (${path.relative(REPO, file)})`);
  else {
    const h1s = [...fs.readFileSync(file, 'utf8').matchAll(/<h1[^>]*>([\s\S]*?)<\/h1>/g)].map((m) => strip(m[1], ''));
    if (h1s.length !== 1 || h1s[0] !== FIT_EN_H1) fail(`${FIT_EN}: <h1>이 「${FIT_EN_H1}」 하나가 아님 ${JSON.stringify(h1s)}`);
    if (localFile(FIT_EN)?.file !== file) fail(`${FIT_EN}: serve.mjs가 experiences/studio-fit-en을 열지 않음`);
  }
  // 등록만 보지 않고 공개사본.mjs의 실제 빌드 함수로 .tmp 아래 임시 자리에 공개 사본을 만들어 산출물을 본 뒤 지운다
  let 자리 = '';
  try {
    const { 화면규칙, 공개사본 } = await import('../../tools/사이트방문/공개사본.mjs');
    const 규칙 = 화면규칙.get(FIT_EN);
    if (!규칙) fail(`${FIT_EN}: 공개사본.mjs 공개 대상에 없음`);
    else {
      fs.mkdirSync(path.join(REPO, '.tmp'), { recursive: true });
      자리 = fs.mkdtempSync(path.join(REPO, '.tmp', 'qa-fit-en-'));
      const 출력 = 공개사본({ 원본: path.join(REPO, 'experiences/studio-fit-en'), 기준: path.join(PUBLIC, 'site-visit-scope.json'), 경로: FIT_EN, 출력: path.join(자리, '후보') });
      const 화면 = path.join(출력, FIT_EN.slice(1));
      const 읽기 = (f) => (fs.existsSync(path.join(화면, f)) ? fs.readFileSync(path.join(화면, f), 'utf8') : '');
      const 없는파일 = [...규칙.필수파일, 'core-action.mjs'].filter((f) => !fs.existsSync(path.join(화면, f)));
      if (없는파일.length) fail(`${FIT_EN}: 공개 사본 산출물에 없는 파일 ${없는파일.join(', ')}`);
      const 쪽 = 읽기('index.html');
      const 사본h1 = [...쪽.matchAll(/<h1[^>]*>([\s\S]*?)<\/h1>/g)].map((m) => strip(m[1], ''));
      if (사본h1.length !== 1 || 사본h1[0] !== FIT_EN_H1) fail(`${FIT_EN}: 공개 사본 index.html의 정적 <h1>이 「${FIT_EN_H1}」 하나가 아님 ${JSON.stringify(사본h1)}`);
      if (!/<script type="module" src="\/assets\/v10\/visit-count\.js\?v=[0-9a-f]+"><\/script>/.test(쪽)) fail(`${FIT_EN}: 공개 사본 index.html에 방문 측정 스크립트가 없음`);
      if (!읽기('app.js').includes("import('./core-action.mjs')")) fail(`${FIT_EN}: 공개 사본 app.js에 전환(핵심 행동) 송신 주입이 없음`);
      const 송신 = 읽기('core-action.mjs');
      if (!송신.includes(FIT_EN) || !송신.includes(규칙.행동)) fail(`${FIT_EN}: 공개 사본 core-action.mjs가 이 화면의 행동(${규칙.행동})을 보내지 않음`);
      const 범위 = JSON.parse(fs.readFileSync(path.join(출력, 'site-visit-scope.json'), 'utf8'));
      if (!범위.measured?.includes(FIT_EN)) fail(`${FIT_EN}: 공개 사본 site-visit-scope.json 측정 목록에 없음`);
    }
  } catch (e) { fail(`${FIT_EN}: 공개 사본을 만들지 못함 ${e.message}`); }
  finally { if (자리) fs.rmSync(자리, { recursive: true, force: true }); }
  if (자리 && fs.existsSync(자리)) fail(`${FIT_EN}: 공개 사본 임시 자리를 지우지 못함 ${path.relative(REPO, 자리)}`);
  if (offline) warn(`${FIT_EN}: 라이브 synk.im 200 확인 건너뜀(--offline)`);
  else {
    const res = await live(FIT_EN);
    if (res.status !== 200) fail(`${FIT_EN}: 라이브 synk.im 응답 ${res.status || res.error} (200이어야 함)`);
  }
  if (fails.length === before) ok(`${FIT_EN}: 원본 파일, <h1>, 미리보기 연결, 공개 사본 실빌드(정적 <h1>, 방문 측정, 전환 송신, 필수 자산) 후 임시 자리 정리${offline ? '' : ', 라이브 200'}`);
}

// 1-관용구. 검색에 내는 관용구 말 쪽 88개와 목록 쪽(/en/korean/idioms/w/). ROUTES, PAIRS, 확정문구표에는 넣지 않고 따로 본다.
// 경로는 영문풀이.json에서 tools/build-idiom-pages.js가 정하는 그대로 읽는다(장 261212-MARKETING-idiom-pages-search-door).
const IDIOM = { routes: [], shots: [] };
{
  const before = fails.length;
  try {
    const { loadEntries, LIST_ROUTE } = require(path.join(REPO, 'tools/build-idiom-pages.js'));
    const entries = loadEntries();
    IDIOM.routes = [LIST_ROUTE, ...entries.map((e) => e.route)];
    // 캡처는 가장 긴 말 둘, 가장 짧은 말, 따옴표 든 예문(국수를 먹다), 첫 말과 목록 쪽
    const bySize = [...entries].sort((a, b) => b.idiom.length - a.idiom.length);
    const pickIds = [bySize[0].id, '하늘이 무너져도 솟아날 구멍이 있다', bySize[bySize.length - 1].id, '국수를 먹다', entries[0].id];
    IDIOM.shots = [...new Set(pickIds)].map((id) => entries.find((e) => e.id === id)?.route).filter(Boolean);
    while (IDIOM.shots.length < 5) IDIOM.shots.push(entries.find((e) => !IDIOM.shots.includes(e.route)).route);
    IDIOM.shots.push(LIST_ROUTE);
    const scope = JSON.parse(fs.readFileSync(path.join(PUBLIC, 'site-visit-scope.json'), 'utf8'));
    const locs = new Set([...fs.readFileSync(path.join(PUBLIC, 'sitemap.xml'), 'utf8').matchAll(/<loc>https:\/\/synk\.im([^<]*)<\/loc>/g)].map((m) => m[1]));
    for (const r of IDIOM.routes) {
      const s = fs.existsSync(fileOf(r)) ? fs.readFileSync(fileOf(r), 'utf8') : '';
      if (!s) { fail(`${r} 파일 없음`); continue; }
      const head = (s.match(/<head>([\s\S]*?)<\/head>/) || [, ''])[1];
      const url = 'https://synk.im' + r;
      const bad = [];
      if (counterInstallation(s) !== 'installed') bad.push(`방문 측정 태그 판정 ${counterInstallation(s)}`);
      if (!head.includes(`<link rel="canonical" href="${url}">`)) bad.push('canonical');
      const alts = [...head.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)">/g)].map((m) => `${m[1]} ${m[2]}`).join('|');
      if (alts !== `en ${url}|x-default ${url}`) bad.push('hreflang은 자기 주소의 en과 x-default 둘 ' + alts);
      if (!head.includes(`<meta property="og:url" content="${url}">`)) bad.push('og:url');
      for (const p of ['og:title', 'og:description', 'og:image']) if (!new RegExp(`<meta property="${p}" content="[^"]+">`).test(head)) bad.push(p);
      if (!s.includes('<html lang="en">')) bad.push('html lang');
      if (!locs.has(r)) bad.push('sitemap.xml에 없음');
      if (!scope.measured.includes(r)) bad.push('site-visit-scope.json measured에 없음');
      bad.forEach((b) => fail(`${r}: ${b}`));
    }
  } catch (e) { fail(`관용구 말 쪽: ${e.message}`); }
  if (fails.length === before) ok(`관용구 말 쪽 ${IDIOM.routes.length}쪽: 방문 측정 1회, canonical, hreflang(en, x-default), OG, html lang, 사이트맵과 measured 등재`);
}

const staticFails = fails.length;
console.log(staticFails ? `1단계 실패 ${staticFails}건` : `1단계 통과${warns.length ? `(알림 ${warns.length}건)` : ''}`);
if (ARGS.has('--static')) process.exit(staticFails ? 1 : 0);

/* ───────── 2단계 ───────── */
let chromium = null;
try { chromium = require('playwright').chromium; } catch {
  try { chromium = (await import('playwright')).chromium; } catch { /* 없음 */ }
}
if (!chromium) {
  console.log('2단계 건너뜀: playwright 모듈이 없습니다(npm i -D playwright 뒤 다시 실행). 1단계 결과만 반영합니다.');
  process.exit(staticFails ? 1 : 0);
}
// 작업 폴더 경로가 길면 Chromium의 소켓 경로가 넘쳐 시작하지 못한다
if (os.tmpdir().length > 60 && fs.existsSync('/tmp')) process.env.TMPDIR = '/tmp';
const CANDIDATES = process.platform === 'win32'
  ? ['C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe']
  : process.platform === 'darwin'
    ? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium']
    : ['/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/snap/bin/chromium'];
let browser = null, browserName = '';
for (const exe of CANDIDATES.filter((f) => fs.existsSync(f))) {
  try { browser = await chromium.launch({ executablePath: exe }); browserName = exe; break; } catch { /* 다음 후보 */ }
}
if (!browser) { try { browser = await chromium.launch(); browserName = 'playwright 내장 Chromium'; } catch { /* 없음 */ } }
if (!browser) {
  console.log('2단계 건너뜀: 이 컴퓨터에서 Chrome/Chromium을 찾지 못했습니다(npx playwright install chromium 뒤 다시 실행). 1단계 결과만 반영합니다.');
  process.exit(staticFails ? 1 : 0);
}
console.log(`2단계 실제 브라우저 점검 (${browserName}, ${browser.version()})`);
fs.mkdirSync(SHOT_DIR, { recursive: true });
let server;
try {
  server = await start(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  const slug = (r) => (r === '/' ? 'home' : r.replace(/^\/|\/$/g, '').replace(/\//g, '-'));

  async function open(r, w, h) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
    const page = await ctx.newPage();
    const errs = [];
    page.on('console', (m) => { if (m.type() === 'error') errs.push('콘솔 ' + m.text().slice(0, 200)); });
    page.on('pageerror', (e) => errs.push('페이지 ' + e.message.slice(0, 200)));
    page.on('requestfailed', (q) => { if (q.url().startsWith(base) && !/net::ERR_ABORTED/.test(q.failure()?.errorText || '')) errs.push('요청 실패 ' + q.url().slice(base.length)); });
    page.on('response', (q) => { if (q.url().startsWith(base) && q.status() >= 400) errs.push(`응답 ${q.status()} ${q.url().slice(base.length)}`); });
    await page.goto(base + r, { waitUntil: 'load' });
    await page.evaluate(async () => {
      for (const i of document.images) i.loading = 'eager';
      for (let y = 0; y < document.body.scrollHeight; y += innerHeight * 0.8) { scrollTo(0, y); await new Promise((ok) => setTimeout(ok, 25)); }
      scrollTo(0, 0);
      await Promise.all([...document.images].map((i) => (i.complete ? 0 : new Promise((ok) => { i.onload = i.onerror = ok; setTimeout(ok, 8000); }))));
      await Promise.all([...document.images].map((i) => (typeof i.decode === 'function' ? i.decode().catch(() => {}) : 0)));
      await document.fonts.ready;
    });
    await page.waitForTimeout(150);
    return { ctx, page, errs };
  }
  const measure = (page) => page.evaluate(() => {
    const de = document.documentElement;
    const shown = (el) => !!(el.offsetParent || el.getClientRects().length);
    // 아직 부르지 않은 그림(src 없음)은 고르면 그때 받는다
    const broken = [...document.images].filter((i) => i.hasAttribute('src') && shown(i) && (!i.complete || !i.naturalWidth)).map((i) => i.getAttribute('src'));
    const lines = (el) => { if (!el) return -1; const lh = parseFloat(getComputedStyle(el).lineHeight); return Math.round(el.getBoundingClientRect().height / lh); };
    // .crowd: 휴대폰의 단체 사진은 양 끝 사람이 화면 가장자리에서 잘리는 구도다
    // 넘침을 가린 칸 안에 화면보다 크게 깐 그림은 그 구도다. 그 안에서는 글이 화면 밖으로 나갔는지만 본다
    const framed = (el) => { for (let n = el.parentElement; n && n !== document.body; n = n.parentElement) if (/hidden|clip/.test(getComputedStyle(n).overflowX)) return n.getBoundingClientRect().right <= de.clientWidth + 1; return false; };
    const words = (el) => [...el.childNodes].some((n) => { if (n.nodeType !== 3 || !n.textContent.trim()) return false; const g = document.createRange(); g.selectNodeContents(n); return g.getBoundingClientRect().right > de.clientWidth + 1; });
    const wide = [...document.querySelectorAll('body *')].filter((el) => {
      const b = el.getBoundingClientRect();
      return b.width && !(framed(el) && !words(el)) && b.right > de.clientWidth + 1 && !el.closest('.reel,.crowd,.foot .word,.end .mark,.side.r,nav#gnb,.tour-tabs,.guide-table-wrap,.ps-works,[data-scroll-x],[aria-hidden="true"]') && getComputedStyle(el).visibility !== 'hidden';
    }).slice(0, 4).map((el) => el.tagName.toLowerCase() + (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).join('.') : ''));
    const overlap = [...document.querySelectorAll('.hof-head')].flatMap((head) => {
      const h2 = head.querySelector('h2'), side = head.querySelector('.hof-side');
      if (!h2 || !side) return [];
      const hb = h2.getBoundingClientRect(), sb = side.getBoundingClientRect();
      const sameRow = hb.bottom > sb.top + 4 && sb.bottom > hb.top + 4;
      // 줄바꿈 없는 span은 블록이라 상자는 제 칸에 머물고 글자만 옆 칸으로 넘는다. 상자 대신 글자 끝을 잰다(2026-12-09 /en/classroom/).
      const textRight = (el) => { const rg = document.createRange(); rg.selectNodeContents(el); return rg.getBoundingClientRect().right; };
      const spanMax = Math.max(hb.right, ...[...h2.querySelectorAll('span')].map(textRight));
      return sameRow && spanMax > sb.left - 8 ? [`hof-head(${Math.round(spanMax - sb.left)}px)`] : [];
    });
    const h1 = document.querySelector('main h1');
    const links = (selector) => [...document.querySelectorAll(selector)].map((a) => {
      const box = a.getBoundingClientRect();
      const ranges = [];
      const walker = document.createTreeWalker(a, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        if (!walker.currentNode.textContent.trim()) continue;
        const range = document.createRange();
        range.selectNodeContents(walker.currentNode);
        ranges.push(...range.getClientRects());
      }
      return {
        text: a.innerText, textTop: Math.min(...ranges.map(r => r.top)), textEnd: Math.max(...ranges.map(r => r.bottom)),
        href: a.getAttribute('href'), photos: [...a.querySelectorAll('img[src], video[poster]')].map(el => el.getAttribute(el.tagName === 'VIDEO' ? 'poster' : 'src')).filter(Boolean),
        visible: box.width > 0 && box.height > 0 && shown(a) && !!a.innerText.trim(),
        left: box.left, top: box.top, bottom: box.bottom, right: box.right,
      };
    });
    return { sw: de.scrollWidth, cw: de.clientWidth, bsw: document.body.scrollWidth, broken, wide: [...wide, ...overlap],
      h1: lines(h1), h1fs: h1 && getComputedStyle(h1).fontSize, motto: h1?.innerText.replace(/\s/g, ''),
      services: links('.end a.service'),
      titleTop: h1?.getBoundingClientRect().top, menuEnd: document.querySelector('.top')?.getBoundingClientRect().bottom,
      titleEnd: h1?.getBoundingClientRect().bottom, viewHeight: innerHeight };
  });

  const runs = [];
  for (const r of ROUTES) for (const [w, h] of [[1440, 900], [390, 844]]) runs.push([r, w, h]);
  for (const r of ['/', '/en/', ...STAGE]) runs.push([r, 320, 568], [r, 390, 664], [r, 1366, 657], [r, 844, 390], [r, 667, 375], [r, 1024, 768], [r, 820, 1180]);
  for (const [r, w, h] of runs.filter(([r]) => pick(r, [r]).length)) {
    const tag = `${r} ${w}×${h}`;
    const { ctx, page, errs } = await open(r, w, h);
    const m = await measure(page);
    const bad = [...errs];
    if (m.broken.length) bad.push('깨진 그림 ' + m.broken.join(', '));
    if (m.sw > m.cw || m.bsw > m.cw) bad.push(`가로 넘침 scrollWidth ${Math.max(m.sw, m.bsw)} > ${m.cw}`);
    if (m.wide.length) bad.push('화면 밖으로 나간 요소 ' + m.wide.join(', '));
    const home = r === '/' || r === '/en/';
    if (home) {
      const ko = r === '/';
      const targets = (links, paths) => links.length === paths.length && links.every((item, i) => item.visible && item.href === paths[i]);
      if (!targets(m.services, [r + 'studio/', r + 'ai/'])) bad.push('끝 칸의 광고 제작, AI 활용 강의 링크 오류');
      const slogan = ko ? '즐거울때,가장빠르게흡수됩니다.' : "Whenit’sfun,itsinksinfastest.";
      if (m.motto !== slogan || parseFloat(m.h1fs) < Math.min(w * 0.063, 40)) bad.push('첫 화면 철학 문구와 크기 ' + [m.motto, m.h1fs].join('/'));
      // 큰 글자가 제 칸과 화면 안에 다 보이고, 첫 화면의 글과 단추가 서로 겹치지 않는다. 움직임 줄이기를 켠 손님은 영상을 받지 않고 그림만 본다
      const show = await page.evaluate(() => {
        const box = (el) => { const g = document.createRange(); g.selectNodeContents(el); const b = g.getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top, b: b.bottom, w: b.width }; };
        const seen = (el) => !!el && el.getClientRects().length > 0;
        const out = [], q = (sel) => [...document.querySelectorAll(sel)].filter(seen);
        for (const el of q('.say b, .say i, .prize h2, .pals h2, .end .big, .end .mail, .fact, .wonh, .won li, .legal, .top a, .top .what')) {
          const b = box(el), p = el.closest('.half,.office,.cine,.tall .t,.pals,.end > *,.duo').getBoundingClientRect();
          // 큰 제목은 글꼴 상자가 줄보다 커서 아래로 재면 멀쩡한 글도 걸린다. 큰 제목은 가로만, 나머지는 아래도 잰다
          const big = el.matches('.say b,.say i,h2:not(.fact):not(.wonh),.mail');
          if (b.w && (b.l < -1 || b.r > innerWidth + 1 || b.r > p.right + 1 || (!big && b.b > p.bottom + 1))) out.push(`${(el.className || el.tagName)} 「${el.textContent.trim().slice(0, 16)}」 ${Math.round(b.l)}~${Math.round(b.r)}`);
        }
        // 큰 문장은 글꼴 상자가 잉크보다 크므로 위아래를 잉크 높이로 줄여 견준다
        const ink = (el) => { const b = box(el), f = parseFloat(getComputedStyle(el).fontSize); return el.closest('.say') ? { ...b, t: b.t + f * 0.14, b: b.b - f * 0.16 } : b; };
        const first = q('.top .logo img, .top .what, .top nav > a, .top .lang a, .say b, .say i, .tags .fact, .duo .pause').map((el) => ({ el, b: el.matches('img,.pause') ? (({ left: l, right: r, top: t, bottom: b }) => ({ l, r, t, b }))(el.getBoundingClientRect()) : ink(el) }));
        const hit = [];
        first.forEach((x, i) => first.slice(i + 1).forEach((y) => {
          if (x.el.closest('.say') && y.el.closest('.say')) return;
          if (Math.min(x.b.r, y.b.r) - Math.max(x.b.l, y.b.l) > 1 && Math.min(x.b.b, y.b.b) - Math.max(x.b.t, y.b.t) > 1) hit.push(`${x.el.textContent.trim().slice(0, 10) || x.el.className}/${y.el.textContent.trim().slice(0, 10) || y.el.className}`);
        }));
        const fold = first.filter((x) => x.b.b > innerHeight + 1 && document.querySelector('.duo').getBoundingClientRect().height <= innerHeight + 1).map((x) => x.el.textContent.trim().slice(0, 12));
        const pause = document.querySelector('.duo .pause');
        return { out, hit, fold, idle: [...document.querySelectorAll('video[data-src]')].every((v) => !v.src), toggle: !!pause && !pause.hidden && pause.getAttribute('aria-label') === pause.dataset.play };
      });
      if (show.out.length) bad.push('제 칸을 벗어난 글 ' + show.out.slice(0, 5).join(', '));
      if (show.hit.length) bad.push('첫 화면에서 겹친 글 ' + show.hit.slice(0, 5).join(', '));
      if (show.fold.length) bad.push('첫 화면 아래로 밀린 글 ' + show.fold.join(', '));
      if (!show.idle) bad.push('움직임 줄이기에서 영상을 받음');
      if (!show.toggle) bad.push('멈춤 단추가 재생으로 시작하지 않음(움직임 줄이기)');
    }
    if (w <= 860 && !home && !STAGE.has(r)) {
      const menu = await page.evaluate(async () => {
        const b = document.querySelector('.top .menu'), nav = document.querySelector('#gnb');
        if (!b || !nav) return 'no-button';
        const tb = b.getBoundingClientRect(), lg = document.querySelector('.top .logo').getBoundingClientRect();
        if (tb.left < lg.right || tb.right > innerWidth || tb.height > 48) return 'overlap';
        const wait = () => new Promise((ok) => setTimeout(ok, 80));
        b.click(); await wait();
        const opened = b.getAttribute('aria-expanded') === 'true' && getComputedStyle(nav).visibility === 'visible' && document.documentElement.classList.contains('nav-open');
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); await new Promise((ok) => setTimeout(ok, 400));
        const closed = b.getAttribute('aria-expanded') === 'false' && getComputedStyle(nav).visibility === 'hidden';
        b.click(); await wait();
        return opened && closed && b.getAttribute('aria-expanded') === 'true' ? 'ok' : `toggle-broken(open ${opened}, esc ${closed})`;
      });
      if (menu !== 'ok') bad.push('휴대폰 메뉴 ' + menu);
      else {
        await page.setViewportSize({ width: 1440, height: 900 });
        await page.waitForTimeout(120);
        const reset = await page.evaluate(() => document.querySelector('.top .menu').getAttribute('aria-expanded') === 'false' && !document.documentElement.classList.contains('nav-open'));
        if (!reset) bad.push('휴대폰 메뉴: 넓은 화면으로 바뀌어도 닫히지 않음');
        await page.setViewportSize({ width: w, height: h });
      }
    }
    if (bad.length) bad.forEach((b) => fail(`${tag}: ${b}`));
    else ok(`${tag}${home ? ` (큰 글자와 첫 화면 글 자리, 끝 칸 링크, 철학 ${m.h1fs})` : ` (h1 ${m.h1}줄)${w <= 860 && !STAGE.has(r) ? ', 메뉴 열고 닫힘' : ''}`}`);
    const name = `${slug(r)}-${w}`;
    if (h < 600) await page.screenshot({ path: path.join(SHOT_DIR, `${name}-first.png`) });
    else {
      await page.screenshot({ path: path.join(SHOT_DIR, `${name}-first.png`) });
      await page.screenshot({ path: path.join(SHOT_DIR, `${name}-full.png`), fullPage: true });
    }
    await ctx.close();
  }

  // 홈: 보일 때만 도는 영상, 멈춤 단추, 컷에 맞춘 글자 색, 전체 보기 창. H.264를 못 트는 브라우저에서는 건너뛴다
  for (const [r, w, h] of [['/', 1440, 900], ['/en/', 390, 844]].filter(([r]) => pick(r, [r]).length)) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
    const page = await ctx.newPage(), bad = [];
    page.on('pageerror', (e) => bad.push('페이지 ' + e.message.slice(0, 200)));
    await page.goto(base + r, { waitUntil: 'load' });
    if (offline || !(await page.evaluate(() => document.createElement('video').canPlayType('video/mp4; codecs="avc1.640028"')))) { warn(`${r} ${w}: 영상 재생 점검 건너뜀(${offline ? '--offline' : 'H.264 없음'})`); await ctx.close(); continue; }
    const playing = () => page.evaluate(() => [...document.querySelectorAll('video[data-src]')].filter((v) => !v.paused && v.classList.contains('on')).map((v) => v.currentSrc.match(/home-([a-z-]+)-\d/)?.[1]));
    const until = (fn, arg) => page.waitForFunction(fn, arg, { timeout: 20000 }).then(() => true, () => false);
    const m = w < 761 ? '-m' : '';
    if (!(await until(() => [...document.querySelectorAll('.duo video')].every((v) => v.classList.contains('on') && !v.paused)))) bad.push('첫 화면 두 영상이 돌지 않음');
    if ((await playing()).join() !== `night${m},day${m}`) bad.push('첫 화면에서 도는 영상 ' + (await playing()).join());
    // 내려가기 전에는 다음 칸의 영상을 받지 않고, 내려가기 시작하면 받는다
    const got = () => page.evaluate(() => [...document.querySelectorAll('video[data-src]')].filter((v) => v.src).length);
    if ((await got()) !== 2) bad.push('첫 화면에서 받은 영상 ' + (await got()) + '개');
    await page.click('.duo .pause');
    if ((await playing()).length) bad.push('멈춤 단추를 눌러도 영상이 돎');
    if (!(await page.evaluate(() => { const b = document.querySelector('.duo .pause'); return b.getAttribute('aria-label') === b.dataset.play; }))) bad.push('멈춘 뒤 단추 이름이 재생이 아님');
    await page.click('.duo .pause');
    if (!(await until(() => [...document.querySelectorAll('.duo video')].every((v) => !v.paused)))) bad.push('다시 누르면 돌아야 함');
    // 컷이 바뀌면 글자 색도 바뀐다
    const tone = await page.evaluate(async () => { const v = document.querySelector('.duo .day video'), d = document.querySelector('.duo'); const at = async (t) => { v.currentTime = t; await new Promise((ok) => v.addEventListener('seeked', ok, { once: true })); return d.className; }; return [await at(1), await at(7)]; });
    if (!/\bmk\b/.test(tone[0]) || !/\bmw\b/.test(tone[1])) bad.push('컷에 맞춘 글자 색 ' + tone.join(' / '));
    // 누르면 소리와 함께 전체가 열리고, 닫으면 있던 자리로 돌아온다
    await page.click('.half.day', { position: { x: 60, y: 200 } });
    if (!(await until(() => { const p = document.querySelector('.player'); return p.open && p.querySelector('video').currentTime > 0.2; }))) bad.push('RIVET 전체 영상이 열려 재생되지 않음');
    const shown = await page.evaluate(() => { const p = document.querySelector('.player'), v = p.querySelector('video'); const at = document.querySelector('.half.day').dataset; return { name: p.querySelector('.name').textContent, same: p.querySelector('.name').textContent === at.title, src: v.src === at.film, muted: v.muted }; });
    if (!shown.name || !shown.same || !shown.src || shown.muted) bad.push('전체 보기 창 ' + JSON.stringify(shown));
    // 재생 단추는 누를 때마다 이름이 바뀌고, 보는 동안 물러난 단추는 눌리지 않는다
    const hold = () => page.evaluate(() => { const p = document.querySelector('.player'), b = p.querySelector('.hold'); return [p.querySelector('video').paused, b.getAttribute('aria-label') === (p.querySelector('video').paused ? b.dataset.play : b.dataset.stop)].join(); });
    await page.click('.player .hold'); const held = await hold(); await page.click('.player .hold'); const went = await hold();
    if (held !== 'true,true' || went !== 'false,true') bad.push('전체 보기의 재생 단추 ' + held + ' / ' + went);
    const rest = await page.evaluate(() => { const p = document.querySelector('.player'); p.classList.add('rest'); const r = ['.close', '.hold', '.bar'].filter((q) => getComputedStyle(p.querySelector(q)).pointerEvents !== 'none'); p.classList.remove('rest'); return r; });
    if (rest.length) bad.push('물러난 단추가 눌림 ' + rest.join());
    await page.keyboard.press('Escape');
    if (!(await until(() => !document.querySelector('.player').open && document.activeElement === document.querySelector('.half.day')))) bad.push('닫은 뒤 초점이 제자리로 오지 않음');
    if (page.url() !== base + r) bad.push('전체 보기가 쪽을 옮김 ' + page.url());
    if (bad.length) bad.forEach((b) => fail(`${r} 영상 ${w}: ${b}`)); else ok(`${r} ${w}: 보이는 영상만 돎, 멈춤과 재생, 컷에 맞춘 글자 색, 전체 보기 열고 닫기`);
    await ctx.close();
  }

  // 2026-12-23 전용 짜임: 부르고, 뒤집고, 고르고, 셈하고, 펼치는 곳(움직임 줄이기를 켠 손님의 화면으로 본다). 강의 쪽은 아래에서 따로 본다
  for (const r of STAGE) if (r !== '/ai/') for (const [w, h] of pick(r, [[1440, 900], [390, 844]])) {
    const { ctx, page, errs } = await open(r, w, h);
    const bad = [], ko = !r.startsWith('/en/');
    const same = (got, want, name) => { if (got !== want) bad.push(`${name} 「${got}」, 「${want}」이어야 함`); };
    const text = (sel) => page.$eval(sel, (x) => x.textContent.trim());
    if (r.endsWith('/entertainment/')) {
      // 사람을 가리키면 그 이름 하나만 크게 뜨고, 벗어나면 처음 문장으로 돌아온다
      const who = page.locator('.cast .who').first(), name = await who.getAttribute('data-n');
      await who.hover();
      same(await page.$$eval('.cast .big.on', (xs) => xs.map((x) => x.textContent.trim()).join('/')), name, '가리킨 사람의 이름');
      same(await text('.cast .foot .fact'), await who.getAttribute('data-f'), '가리킨 사람의 한마디');
      await page.mouse.move(2, 2);
      await page.waitForTimeout(60);
      same(await page.$$eval('.cast .big.on', (xs) => xs.length), 0, '벗어난 뒤 남은 이름');
      // 작품 넷은 저마다 그 작품이 든 창을 열고, 닫으면 누른 줄로 돌아온다
      const films = await page.$$eval('.reel > a', (xs) => xs.map((x) => x.dataset.title));
      same(films.length, 4, '작품 줄');
      for (const [i, title] of films.entries()) {
        await page.locator('.reel > a').nth(i).click({ position: { x: 30, y: 20 } });
        same(await page.evaluate(() => `${document.querySelector('.player').open} ${document.querySelector('.player .name').textContent}`), `true ${title}`, '작품 창');
        await page.keyboard.press('Escape');
        await page.waitForFunction(() => !document.querySelector('.player').open, null, { timeout: 4000 }).catch(() => bad.push('작품 창이 닫히지 않음 ' + title));
        same(await page.evaluate(() => document.activeElement?.dataset?.title), title, '닫은 뒤 초점');
      }
      same(await page.evaluate(() => location.pathname), r, '작품 창을 여닫은 뒤 주소');
    } else if (r === '/studio/') {
      // 첫 화면: 보내신 사진이 아침 장면과 밤 장면이 된다
      for (const at of ['photo', 'night', 'morning']) {
        await page.click(`.one [data-go="${at}"]`);
        same(await page.evaluate(() => [document.querySelector('.one').dataset.at, ...[...document.querySelectorAll('.one .w.on')].map((x) => x.dataset.w), ...[...document.querySelectorAll('.one [aria-pressed="true"]')].map((x) => x.dataset.go)].join()), [at, at, at].join(), '첫 화면의 장면');
      }
      // 무료 초안의 칸을 누르면 그 칸의 그림이 뜬다
      for (const k of [2, 6]) {
        await page.click(`.cells [data-c="${k}"]`);
        same(await page.evaluate((k) => [...document.querySelectorAll('.pics .on')].map((x) => x.dataset.p.split(' ').includes(String(k))).join(), k), 'true', `초안 ${k + 1}번째 칸의 그림`);
      }
      // 미리 보기 세 단계와 의견 셋
      for (const k of ['2', '3', '1']) {
        await page.click(`.steps button[data-look="${k}"]`);
        same(await page.evaluate(() => document.querySelector('.steps').dataset.look + [...document.querySelectorAll('.steps [aria-pressed="true"]')].map((x) => x.dataset.look).join()), k + k, '미리 보기 단계');
      }
      for (const n of ['1', '3']) { await page.click(`.notes [data-n="${n}"]`); same(await page.$$eval('.notes .on', (xs) => xs.map((x) => x.dataset.n).join()), n, '누른 의견'); }
      same(await page.$$eval('.rowf a:not(.book)', (xs) => xs.length), 10, 'AI 모델 수');
      // 작품 넷은 저마다 그 작품이 든 창을 열고, 닫으면 누른 칸으로 돌아온다
      for (const id of ['work-jamkkan', 'work-bridge', 'work-noctin', 'work-rivet']) {
        const title = await page.getAttribute('#' + id, 'data-title');
        await page.click('#' + id);
        same(await page.evaluate(() => `${document.querySelector('.player').open} ${document.querySelector('.player .name').textContent}`), `true ${title}`, '작품 창');
        await page.keyboard.press('Escape');
        await page.waitForFunction(() => !document.querySelector('.player').open, null, { timeout: 4000 }).catch(() => bad.push('작품 창이 닫히지 않음 ' + title));
        same(await page.evaluate(() => document.activeElement?.id), id, '닫은 뒤 초점');
      }
      same(await page.$$eval('main video', (xs) => xs.filter((v) => !v.paused).length), 0, '움직임 줄이기에서 저절로 도는 영상');
    } else if (r.endsWith('/shift/')) {
      // 자판의 Shift 하나만 눌렀다 떼면 흑백이 바뀌고, 다시 누르면 돌아온다. Shift와 함께 누른 글자는 그 칸으로 간다
      const flipped = () => page.evaluate(() => document.documentElement.classList.contains('shifted'));
      await page.keyboard.press('Shift'); same(await flipped(), true, 'Shift 한 번');
      await page.keyboard.press('Shift'); same(await flipped(), false, 'Shift 두 번');
      await page.keyboard.press('Shift+KeyM');
      await page.waitForTimeout(120);
      same(await page.$eval('#labs', (x) => Math.abs(x.getBoundingClientRect().top) < 4), true, 'Shift와 M을 누르면 LABS로 감');
      same(await flipped(), false, 'Shift와 글자를 함께 누른 뒤의 흑백');
      // 두 낱말이 예시 문장의 순서를 바꾼다
      await page.locator('.motif .pick button').nth(0).click();
      same(await page.$eval('.two', (x) => x.classList.contains('swap')), false, '첫 낱말을 고른 순서');
      await page.locator('.motif .pick button').nth(1).click();
      same(await page.$eval('.two', (x) => x.classList.contains('swap')), true, '둘째 낱말을 고른 순서');
      // 교육 칸의 네 줄은 가리키면 무대와 한마디가 바뀐다
      for (const at of ['teach', 'try', 'visit', 'book']) {
        const row = page.locator(`#academy .rows a[data-at="${at}"]`);
        await row.hover();
        same(await page.$eval('#academy .stage', (x) => x.dataset.at), at, '교육 칸 무대');
        same(await text('#academy .stage .fact'), await row.getAttribute('data-f'), '교육 칸 한마디');
      }
    } else {
      // 유료 맞춤 설정 상담은 2027년 1월 4일부터 받는다. 받기 시작한 뒤의 화면에서 상담 칸까지 이어지는지 본다(그 전의 안내는 solio-consult.test.mjs가 본다)
      await page.clock.setFixedTime(new Date('2027-01-05T10:00:00+09:00'));
      await page.reload({ waitUntil: 'load' });
      // 여섯 친구의 하루: 문을 누르면 그 친구의 장면으로 가고, 답장이 펼쳐지고, 받은 돈과 부가세가 함께 세어지고, 색과 글꼴이 바뀐다
      const doors = await page.$$eval('.team .door', (xs) => xs.map((x) => x.getAttribute('href')));
      same(doors.length === 6 && (await page.evaluate((l) => l.every((d) => document.querySelector(d)), doors)), true, '친구 여섯의 링크');
      await page.click('#mongle .txt [data-letters]');
      same(await page.$eval('.mailbox', (x) => x.open), true, '답장 펼쳐 보기');
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => !document.querySelector('.mailbox').open, null, { timeout: 4000 }).catch(() => bad.push('편지 창이 닫히지 않음'));
      const money = async () => `${await text('.purse .won')} ${await text('.purse [data-vat]')}`;
      same(await money(), '138,000원 12,545원', '처음 받은 돈과 부가세');
      await page.locator('.get1').nth(0).click(); same(await money(), '160,000원 14,545원', '22,000원을 받은 뒤');
      await page.locator('.get1').nth(1).click(); same(await money(), '198,000원 18,000원', '38,000원까지 받은 뒤');
      for (const [sel, want] of [['[data-c="red"]', 'red-serif'], ['[data-f="pen"]', 'red-pen'], ['[data-c="sage"]', 'sage-pen']]) {
        await page.click('.paints ' + sel);
        await page.waitForFunction((w) => { const x = document.querySelectorAll('.tint.on'); return x.length === 1 && x[0].dataset.k === w && x[0].naturalWidth; }, want, { timeout: 8000 }).catch(() => bad.push('모루의 그림이 바뀌지 않음 ' + want));
      }
      for (const k of ['bakery', 'base', 'walnut']) {
        await page.click(`#next .doors3 button[data-r="${k}"]`);
        await page.waitForFunction((w) => [...document.querySelectorAll('.rooms picture.on')].map((x) => x.dataset.r).join() === w, k, { timeout: 8000 }).catch(() => bad.push('준비하고 있는 방이 바뀌지 않음 ' + k));
      }
      // 앱 화면: 세 낱말이 오늘, 사무실, 내 가게를 연다. 60초 진단도 이 단추들을 누른다
      for (const [id, view] of [['st-tab-2', 'office'], ['st-tab-3', 'shop'], ['st-tab-1', 'today']]) {
        await page.click('#' + id);
        same(await page.$eval('.scr', (x) => x.dataset.v), view, '앱 화면');
        same(await page.$$eval('.app .pick .w8', (xs) => xs.filter((x) => x.getAttribute('aria-pressed') === 'true').map((x) => x.id).join()), id, '고른 낱말');
      }
      // 주문 체험: 하나 더하면 두 개 값, 답장을 펼치면 마감까지 이어진다
      await page.locator('.qty button').nth(1).click();
      same(await text('.order .sum'), '86,000원', '케이크 두 개와 토퍼');
      same(await page.locator('#trial-finish').isVisible(), false, '답장을 펼치기 전 마감 단추');
      await page.click('#trial-reply');
      same(await text('#trial-quote'), '86,000원', '펼친 계산의 견적');
      await page.click('#trial-finish');
      same(await page.locator('#trial-complete').isVisible(), true, '마감한 뒤의 안내');
      // 고른 업무만 상담 칸에 적힌다. 체험에 넣은 금액은 따라가지 않는다
      await page.selectOption('#trial-topic', 'askB');
      await page.click('#trial-use');
      same(await page.inputValue('#ask-memo'), '견적 계산과 수금 확인', '상담 칸에 적힌 업무');
      // 내 상품으로 바꿔 보기: 앞 칸의 수량이 이어지고, 업종과 값을 고치면 금액이 바뀐다. 제 값을 넣은 손님에게만 견적을 함께 보낼지 묻는다
      same(await text('#my-shop .q-sum'), '86,000원', '이어진 케이크 두 개');
      await page.click('#my-shop [data-kind="nail"]');
      same(await text('#my-shop .q-sum'), '51,000원', '네일샵 예시 값');
      same(await page.locator('.q-with').isVisible(), false, '예시 값일 때 견적을 함께 보내는 줄');
      await page.fill('#my-shop [name="price"]', '50000');
      same(await text('#my-shop .q-sum'), '56,000원', '가격을 고친 금액');
      same(await page.locator('.q-with').isVisible(), true, '값을 고친 뒤 견적을 함께 보내는 줄');
    }
    bad.push(...errs);
    if (bad.length) bad.forEach((b) => fail(`${r} 동작 ${w}: ${b}`)); else ok(`${r} ${w}: ${r.endsWith('/entertainment/') ? '이름 부르기, 작품 창 넷 여닫기' : r.endsWith('/shift/') ? 'Shift로 흑백, 글자 자판, 두 문장, 교육 칸' : '앱 화면 셋, 주문 체험, 상담 칸으로 넘긴 업무, 내 상품으로 바꾼 금액'}`);
    await ctx.close();
  }
  // 손가락으로 누른 점에 그려진 사람이 불리고, 빈 자리를 누르면 모두 다시 선다(겹쳐 선 사진에서 네모 칸끼리 가리면 엉뚱한 사람이 불린다)
  for (const r of ['/entertainment/', '/en/entertainment/']) for (const [w, h] of pick(r, [[390, 844], [820, 1180]])) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, hasTouch: true, isMobile: true, reducedMotion: 'reduce' });
    const page = await ctx.newPage(), bad = [];
    page.on('pageerror', (e) => bad.push('페이지 ' + e.message.slice(0, 200)));
    await page.goto(base + r, { waitUntil: 'load' });
    const { spots, blank } = await page.evaluate(async () => {
      const pics = await Promise.all([...document.querySelectorAll('.cast .who')].map(async (a, n) => {
        const i = a.querySelector('img'); await i.decode();
        const c = Object.assign(document.createElement('canvas'), { width: i.naturalWidth, height: i.naturalHeight }), g = c.getContext('2d');
        g.drawImage(i, 0, 0);
        return { name: a.dataset.n, n, z: +getComputedStyle(a).zIndex || 0, b: i.getBoundingClientRect(), d: g.getImageData(0, 0, c.width, c.height).data, w: c.width, h: c.height };
      }));
      pics.sort((p, q) => q.z - p.z || q.n - p.n);
      const at = (x, y) => pics.find(({ b, d, w, h }) => { const u = (x - b.left) / b.width, v = (y - b.top) / b.height; return u >= 0 && v >= 0 && u < 1 && v < 1 && d[(Math.floor(v * h) * w + Math.floor(u * w)) * 4 + 3] > 127; })?.name || '';
      const seen = {}, end = document.querySelector('.cast .foot').getBoundingClientRect().top - 8; let blank = null;
      for (let y = 76; y < end; y += 4) for (let x = 6; x < innerWidth - 6; x += 4) {
        const me = at(x, y);
        if (![[-5, 0], [5, 0], [0, -5], [0, 5]].every(([i, j]) => at(x + i, y + j) === me)) continue;
        if (me) (seen[me] ||= []).push([x, y]); else if (!blank && !document.elementFromPoint(x, y)?.closest('a,button')) blank = [x, y];
      }
      // 사람마다 맨 위, 가운데, 맨 아래에 보이는 점
      return { blank, spots: Object.entries(seen).flatMap(([name, xs]) => [xs[0], xs[xs.length >> 1], xs[xs.length - 1]].map((p) => [name, ...p])) };
    });
    const called = () => page.evaluate(() => { const o = document.querySelector('.cast [data-big=one]'); return o.classList.contains('on') ? o.textContent : document.querySelector('.cast').dataset.on || ''; });
    if (new Set(spots.map((x) => x[0])).size !== 14 || !blank) bad.push(`누를 점 ${spots.length}개, 빈 자리 ${blank}`);
    else for (const [name, x, y] of spots) {
      await page.touchscreen.tap(x, y);
      const got = await called();
      if (got !== name) bad.push(`(${x},${y})에 보이는 ${name} 대신 「${got}」을 부름`);
      await page.touchscreen.tap(...blank);
      if (await called()) { bad.push(`빈 자리를 눌러도 「${await called()}」이 남음`); break; }
    }
    // 한 사람을 부른 동안 안 보이는 사람의 자리를 누르면 그 사람이 불리지 않고 모두 다시 선다
    if (!bad.length) for (const [name, x, y] of [spots[0], spots[spots.length >> 1], spots[spots.length - 1]]) {
      await page.touchscreen.tap(x, y);
      const [left, right] = await page.evaluate((n) => { const b = [...document.querySelectorAll('.cast .who')].find((a) => a.dataset.n === n).getBoundingClientRect(); return [b.left, b.right]; }, name);
      const other = spots.find((s) => s[1] < left - 8 || s[1] > right + 8);
      await page.touchscreen.tap(other[1], other[2]);
      const got = await called();
      if (got) { bad.push(`${name}을 부른 뒤 안 보이는 ${other[0]} 자리를 누르면 「${got}」이 불림`); await page.touchscreen.tap(...blank); }
    }
    if (bad.length) bad.slice(0, 6).forEach((b) => fail(`${r} 손가락 ${w}: ${b}`)); else ok(`${r} ${w}: 손가락으로 누른 열네 사람이 그대로 불리고 빈 자리로 돌아옴`);
    await ctx.close();
  }
  // 솔리오 첫 화면의 친구: 다가가면 영상이 정말 보이고 움직인다. 재생 중인지만 보면 투명하게 가려진 영상을 놓친다(2026-12-24)
  // 아이폰 흉내: 재생을 부르기 전에는 영상을 받지 않고, 투명한 자리를 검게 칠하고, 영상을 그림보다 밝게 그린다(진짜 사파리 27.2에서 잰 값).
  // 뒤가 비치는 솔리오와 노야는 그림으로 서고, 나머지는 움직이되 밝기를 그림에 맞춰야 한다. 크롬에서는 밝기를 건드리지 않는다
  // 첫 화면 영상을 옆으로 미는 규칙(.dawn video)이 친구 영상에도 걸리면 휴대폰과 태블릿 세로에서 친구가 반쪽만 보인다. 390x844에서는 9칸뿐이라 눈에 띄지 않으니 주소창이 보이는 높이(664)와 820에서 본다
  for (const [w, h, phone] of pick('/shift/solio/', [[1440, 900, false], [390, 844, false], [820, 1180, false], [390, 664, true]])) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, ...(phone ? { hasTouch: true, isMobile: true } : {}) });
    const page = await ctx.newPage(), bad = [], tag = `/shift/solio/ ${w}${phone ? ' 아이폰 흉내' : ''}`;
    page.on('pageerror', (e) => bad.push('페이지 ' + e.message.slice(0, 200)));
    if (phone) await page.addInitScript(() => {
      const M = HTMLMediaElement.prototype, src = Object.getOwnPropertyDescriptor(M, 'src'), play = M.play;
      Object.defineProperty(M, 'src', { configurable: true, get() { return this.wait || src.get.call(this); }, set(u) { if (/\.webm$/.test(u) && !this.asked) this.wait = u; else src.set.call(this, u); } });
      M.play = function () { if (this.wait) { const u = this.wait; this.asked = true; this.wait = ''; src.set.call(this, u); } return play.call(this); };
      const C = CanvasRenderingContext2D.prototype;
      C.drawImage = function (s) { (this.drew ||= []).push(s.tagName); };
      C.getImageData = function () { return { data: new Uint8ClampedArray(this.drew[0] === 'IMG' ? [160, 148, 134, 255, 171, 158, 144, 255] : [0, 0, 0, 255, 0, 0, 0, 255]) }; };
    });
    await page.goto(base + '/shift/solio/', { waitUntil: 'load' });
    if (!(await page.evaluate(() => fetch(document.querySelector('.dawn').dataset.office + 'solio_joy.webm', { method: 'HEAD' }).then((x) => x.ok, () => false)))) {
      warn(`${tag}: 친구 영상 점검 건너뜀(영상 원본은 desktop/assets/office3d/에 있고 공개 폴더의 것은 git에 넣지 않음)`); await ctx.close(); continue;
    }
    if (!(await page.waitForSelector('.dawn.alive', { timeout: 60000 }).then(() => true, () => false))) bad.push('친구를 누르라는 안내가 뜨지 않음');
    else for (const [name, key] of [['솔리오', 'solio'], ['노야', 'noya'], ['몽글', 'mongle']]) {
      const near = await page.$('.dawn.near');
      await page.locator(near ? `.lv-names button[data-w="${name}"]` : `.lv-hits button[aria-label^="${name}"]`).click();
      await page.waitForTimeout(2600);
      const clip = await page.evaluate((k) => { const b = document.querySelector(`.lv-who[data-c=${k}]`).getBoundingClientRect(), d = document.querySelector('.dawn').getBoundingClientRect(), l = Math.max(8, b.left + b.width * .2), t = Math.max(110, b.top + b.height * .15); return { x: Math.round(l), y: Math.round(t), width: Math.round(Math.min(d.right - 8, b.right - b.width * .2) - l), height: Math.round(Math.min(d.bottom - 150, b.bottom - b.height * .2) - t) }; }, key);
      const one = await page.screenshot({ clip }); await page.waitForTimeout(700); const two = await page.screenshot({ clip });
      const moved = await page.evaluate(async (xs) => {
        const [p, q] = await Promise.all(xs.map(async (x) => { const i = new Image(); i.src = 'data:image/png;base64,' + x; await i.decode(); const c = new OffscreenCanvas(i.width, i.height), g = c.getContext('2d'); g.drawImage(i, 0, 0); return g.getImageData(0, 0, i.width, i.height).data; }));
        let n = 0; for (let k = 0; k < p.length; k += 4) if (Math.max(Math.abs(p[k] - q[k]), Math.abs(p[k + 1] - q[k + 1]), Math.abs(p[k + 2] - q[k + 2])) > 20) n++;
        return +(n / (p.length / 4) * 100).toFixed(1);
      }, [one, two].map((x) => x.toString('base64')));
      const films = await page.$$eval(`.lv-who[data-c=${key}] video`, (xs) => xs.length), glass = phone && key !== 'mongle';
      if (glass ? films : films !== 1 || moved < 1) bad.push(`${name}에게 다가간 화면: 영상 ${films}개, 0.7초 사이 달라진 점 ${moved}%${glass ? '(투명도를 못 읽으면 그림이어야 함)' : ''}`);
      const slid = films ? await page.$eval(`.lv-who[data-c=${key}] video`, (v) => getComputedStyle(v).objectPosition.split(' ').filter((x) => /px$/.test(x) && Math.abs(parseFloat(x)) > .5).join(' ')) : '';
      if (slid) bad.push(`${name} 영상이 제자리에서 밀려(${slid}) 다가간 친구가 잘려 보임`);
      const tone = key === 'mongle' && films ? await page.$eval('.lv-who[data-c=mongle] video', (v) => getComputedStyle(v).filter) : '';
      if (tone && (tone !== 'none') !== phone) bad.push(`${name} 영상의 밝기 맞춤이 ${phone ? '빠짐' : '필요 없는 곳에 붙음'}(${tone})`);
    }
    if (bad.length) bad.forEach((b) => fail(`${tag}: ${b}`)); else ok(`${tag}: 다가간 친구가 ${phone ? '비치는 둘은 그림으로 서고 나머지는 그림과 같은 밝기로 움직임' : '셋 모두 보이고 움직임'}`);
    await ctx.close();
  }
  // 바쁜 PC 흉내: 새 영상의 첫 장이 0.9초 늦게 그려져도 친구가 한순간도 사라지지 않는다. 앞 영상은 화면에서 뺀 뒤에 파일을 놓아야 하얗게 번쩍이지 않는다(2026-12-24)
  for (const [w, h] of pick('/shift/solio/', [[1440, 900], [390, 844]])) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1 }), page = await ctx.newPage(), bad = [], tag = `/shift/solio/ ${w} 첫 장이 늦을 때`;
    page.on('pageerror', (e) => bad.push('페이지 ' + e.message.slice(0, 200)));
    await page.addInitScript(() => {
      const M = HTMLVideoElement.prototype, real = M.requestVideoFrameCallback;
      M.requestVideoFrameCallback = function (f) { if (this.late) return real.call(this, f); this.late = true; return setTimeout(() => real.call(this, (...a) => { this.shown = true; f(...a); }), 900); };
    });
    await page.goto(base + '/shift/solio/', { waitUntil: 'load' });
    if (!(await page.evaluate(() => fetch(document.querySelector('.dawn').dataset.office + 'solio_joy.webm', { method: 'HEAD' }).then((x) => x.ok, () => false)))) { warn(`${tag}: 건너뜀(친구 영상은 git에 넣지 않음)`); await ctx.close(); continue; }
    if (!(await page.waitForSelector('.dawn.alive', { timeout: 60000 }).then(() => true, () => false))) bad.push('친구를 누르라는 안내가 뜨지 않음');
    else {
      await page.waitForTimeout(2500);
      for (const [name, key, calm] of [['솔리오', 'solio'], ['비토', 'bito', 2.4], ['모루', 'moru', 2.6]]) {
        await page.evaluate((k) => {
          const el = document.querySelector(`.lv-who[data-c=${k}]`), log = window.__gone = { ms: 0, early: 0, swaps: 0, fade: 0, back: [] }; let was = performance.now();
          new MutationObserver((list) => { for (const m of list) for (const v of m.removedNodes) if (v.tagName === 'VIDEO') { log.swaps++; if (!v.hasAttribute('src')) log.early++; } }).observe(el, { childList: true });
          new MutationObserver((list) => { for (const m of list) if (m.target.classList.contains('out') && !m.target.src.endsWith('_work.webm')) { const v = el.querySelector('video:not(.out)'); if (v?.src.endsWith('_work.webm')) log.back.push(v.currentTime); } }).observe(el, { subtree: true, attributes: true, attributeFilter: ['class'] });
          el.addEventListener('transitionend', (e) => { if (e.target.tagName === 'VIDEO') log.fade = Math.max(log.fade, e.elapsedTime); });
          const look = () => {
            if (window.__gone !== log) return;
            const now = performance.now(), here = !el.classList.contains('film') || [...el.querySelectorAll('video')].some((v) => v.shown && +getComputedStyle(v).opacity > .3);
            if (!here) log.ms += now - was; was = now; requestAnimationFrame(look);
          };
          requestAnimationFrame(look);
        }, key);
        const near = await page.$('.dawn.near');
        await page.locator(near ? `.lv-names button[data-w="${name}"]` : `.lv-hits button[aria-label^="${name}"]`).click();
        await page.waitForTimeout(5200);
        const g = await page.evaluate(() => window.__gone);
        if (g.ms > 60) bad.push(`${name}가 ${Math.round(g.ms)}밀리초 동안 화면에 없음`);
        if (g.fade > .15) bad.push(`${name}의 앞뒤 얼굴이 ${g.fade}초 동안 겹쳐 눈이 넷으로 보임`);
        if (calm && !g.back.some((t) => t > calm)) bad.push(`${name}가 일로 돌아갈 때 앞을 보는 장이 아니라 ${g.back.map((t) => t.toFixed(1)).join()}초 자리부터 이어져 고개가 툭 떨어짐`);
        if (g.early) bad.push(`${name}의 앞 영상을 화면에서 빼기 전에 파일부터 놓음(${g.early}번)`);
        if (!g.swaps) bad.push(`${name}의 몸짓이 바뀌지 않음`);
      }
      const far = () => page.locator('.lv-names .far').last().click({ timeout: 4000 }).catch(() => bad.push('다가간 채가 아니어서 「전체 보기」를 누를 수 없음')), shut = () => page.waitForFunction(() => !document.querySelector('.live.on'), null, { timeout: 15000 }).catch(() => bad.push('물러난 뒤 방이 닫히지 않음'));
      const left = async () => { if (await page.$$eval('.lv-who', (all) => all.some((x) => x.classList.contains('film') || x.querySelector('video')))) bad.push('방을 닫은 뒤에도 몸짓을 하다 만 친구가 남아 있음'); };
      const rolls = () => page.waitForFunction(() => [...document.querySelectorAll('.lv-who[data-c=solio] video:not(.in)')].some((v) => v.src.endsWith('solio_work.webm') && v.currentTime > .4 && v.currentTime < 1.2), null, { timeout: 20000, polling: 30 }).catch(() => bad.push('솔리오가 구르지 않음'));
      if (w < 560) {
        // 휴대폰은 물러나면 방을 닫고 모두를 처음 모습으로 돌려놓는다. 구르다 만 솔리오가 남으면, 다시 누를 때 깔아 둔 그림과 영상이 둘로 겹친다
        await page.locator('.lv-names button[data-w="솔리오"]').click();
        await rolls(); await far(); await shut(); await left();
        await page.evaluate(() => {
          const live = document.querySelector('.live'), el = document.querySelector('.lv-who[data-c=solio]'), log = window.__two = { ms: 0, bare: null }; let was = performance.now();
          const look = () => {
            const now = performance.now(), bare = !el.classList.contains('film');
            if (live.classList.contains('on')) { log.bare ??= bare; if (bare && [...el.querySelectorAll('video')].some((v) => v.readyState > 1 && +getComputedStyle(v).opacity > .1)) log.ms += now - was; }
            was = now; requestAnimationFrame(look);
          };
          requestAnimationFrame(look);
        });
        await page.locator('.lv-hits button[aria-label^="솔리오"]').click();
        await page.waitForFunction(() => { const x = document.querySelector('.lv-who[data-c=solio]'); return x.classList.contains('film') && x.querySelectorAll('video').length === 1; }, null, { timeout: 8000 }).catch(() => bad.push('솔리오를 다시 누른 뒤 영상이 서지 않음'));
        const two = await page.evaluate(() => window.__two);
        if (two.bare !== true) bad.push('솔리오를 다시 누른 순간 깔아 둔 그림이 걷혀 있음');
        if (two.ms > 60) bad.push(`솔리오를 다시 누를 때 그림과 영상이 ${Math.round(two.ms)}밀리초 동안 둘로 겹침`);
        // 구르던 솔리오를 두고 이름 줄로 다른 친구에게 넘어가면, 솔리오는 바퀴를 마치고 제자리에 선 뒤에 바뀐다. 도중에 바꾸면 공이 툭 튄다
        await rolls();
        await page.evaluate(() => new MutationObserver((list) => { for (const m of list) for (const v of m.removedNodes) if (v.tagName === 'VIDEO' && v.src.endsWith('solio_work.webm')) window.__home = { at: v.currentTime, end: v.ended }; }).observe(document.querySelector('.lv-who[data-c=solio]'), { childList: true }));
        await page.locator('.lv-names button[data-w="모루"]').click();
        const home = await page.waitForFunction(() => window.__home, null, { timeout: 9000 }).then((x) => x.jsonValue(), () => null);
        if (!home) bad.push('구르던 솔리오를 두고 넘어간 뒤 솔리오가 구르다 만 채 남아 있음'); else if (!home.end) bad.push(`구르던 솔리오가 제자리에 오기 전에 바뀜(${home.at.toFixed(2)}초)`);
      } else {
        // 새 몸짓을 받지 못한 친구는 멈춰 서지 않고 제 할 일로 돌아간다
        await page.route('**/noya_work.webm', (r) => r.abort());
        await far(); await page.locator('.lv-hits button[aria-label^="노야"]').click(); await page.waitForTimeout(6500);
        if (await page.$eval('.lv-who[data-c=noya]', (x) => { const v = x.querySelector('video:not(.in)'); return !v || v.paused || v.ended; })) bad.push('새 몸짓을 받지 못한 노야가 멈춰 서 있음');
        await page.unroute('**/noya_work.webm');
        // 구르던 솔리오를 멈춤으로 세우고 다른 친구에게 가거나 물러나도, 방은 그대로 서 있고 솔리오는 선 자리에서 튀지 않는다. 멈춤을 풀면 마저 구르고 제자리에서 바뀐다
        const hold = () => page.$eval('.dawn .pause', (x) => x.click()), ball = () => page.$$eval('.live.on .lv-who.film[data-c=solio] video:not(.in)', (all) => all.map((v) => [/solio_(\w+)\./.exec(v.src)[1], v.currentTime.toFixed(2), v.paused ? '멈춤' : '돎'].join(' '))[0] || '방이 닫힘');
        await far(); await page.locator('.lv-hits button[aria-label^="솔리오"]').click(); await rolls(); await hold();
        const at = await ball(); if (!/^work .* 멈춤$/.test(at)) bad.push(`멈춤을 눌러도 구르던 솔리오가 서지 않음(${at})`);
        for (const [what, go] of [['다른 친구에게 가면', () => page.locator('.lv-names button[data-w="모루"]').click()], ['물러나면', far]]) { await go(); await page.waitForTimeout(1500); const now = await ball(); if (now !== at) { bad.push(`멈춤을 누른 채 ${what} 구르다 선 솔리오가 튐(${at} → ${now})`); break; } }
        await hold(); if (!(await page.waitForFunction(() => { const v = document.querySelector('.lv-who[data-c=solio] video:not(.in)'); return v && v.src.endsWith('solio_idle.webm') && !v.paused; }, null, { timeout: 9000 }).then(() => true, () => false))) bad.push('멈춤을 푼 뒤 솔리오가 제 할 일로 돌아오지 않음');
        // 차례가 와서 한 번만 도는 몸짓을 하던 친구가 있을 때 멈춤을 누르고, 한 친구를 보고 물러난 뒤 멈춤을 푼다. 여섯이 모두 움직이고, 한 바퀴를 돈 뒤에도 멈추지 않는다
        const moves = () => [...document.querySelectorAll('.live.on .lv-who')].filter((x) => { const v = x.querySelectorAll('video'); return x.classList.contains('film') && v.length && [...v].some((y) => !y.paused && !y.ended); }).length;
        await page.waitForFunction(() => [...document.querySelectorAll('.lv-who video:not(.in)')].some((v) => !v.loop && !v.paused && v.currentTime > .2 && /(mongle|bito|yuzu|moru)_work/.test(v.src)), null, { timeout: 40000, polling: 50 }).catch(() => {});
        await hold(); await page.locator('.lv-hits button[aria-label^="솔리오"]').click(); await page.waitForTimeout(1800); await far(); await page.waitForTimeout(300); await hold();
        for (const ms of [1200, 3300]) { await page.waitForTimeout(ms); const n = await page.evaluate(moves); if (n < 6) { bad.push(`멈춤을 푼 뒤 움직이는 친구가 여섯이 아니라 ${n}명임(${ms}밀리초)`); break; } }
      }
      // 두 번 연달아 누르는 손님도 그 친구에게 다가간 채로 남는다. 누르면 화면이 곧바로 움직여, 두 번째가 빈 바닥이나 다른 친구를 누른 것이 되곤 했다
      if (await page.$('.dawn.near')) { await far(); await page.waitForTimeout(w < 560 ? 4200 : 1500); }
      const spot = await page.locator('.lv-hits button[aria-label^="솔리오"]').boundingBox();
      const [px, py] = [spot.x + spot.width / 2, spot.y + spot.height / 2];
      await page.mouse.dblclick(px, py, { delay: 60 }); await page.waitForTimeout(1300);
      if (!(await page.$('.lv-names button[data-w="솔리오"][aria-pressed=true]')) || !(await page.$('.dawn.near'))) bad.push('솔리오를 두 번 연달아 누르면 다가갔다가 도로 물러남');
      // 세지 않은 누름이 그다음 누름까지 삼키면 안 된다. 처음 누른 때에서 0.5초가 지나면 같은 자리라도 새로 누른 것이다
      await far(); await page.waitForTimeout(w < 560 ? 4200 : 1500);
      await page.mouse.dblclick(px, py, { delay: 100 }); await page.waitForTimeout(340); await page.mouse.click(px, py); await page.waitForTimeout(900);
      if (await page.$('.dawn.near')) bad.push('두 번 연달아 누른 뒤 0.6초쯤에 다시 누른 것을 받지 않음');
    }
    if (bad.length) bad.forEach((b) => fail(`${tag}: ${b}`)); else ok(`${tag}: 솔리오, 비토, 모루가 사라지거나 겹치지 않고 몸짓을 바꿈`);
    await ctx.close();
  }
  // 첫 장 신호가 없는 브라우저는 0.4초를 기다렸다가 바꾼다. 그사이 흘러간 만큼 되감지 않으면 솔리오가 뛰던 자리에서 툭 나타난다
  for (const [w, h] of pick('/shift/solio/', [[390, 844]])) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1 }), page = await ctx.newPage(), tag = `/shift/solio/ ${w} 첫 장 신호가 없는 브라우저`;
    await page.addInitScript(() => { delete HTMLVideoElement.prototype.requestVideoFrameCallback; });
    await page.route('**/solio_idle.webm', (r) => r.abort());
    await page.route('**/office3d/plate.webp*', async (r) => { await new Promise((go) => setTimeout(go, 1500)); await r.continue().catch(() => {}); });      // 느린 통신
    await page.goto(base + '/shift/solio/', { waitUntil: 'load' });
    if (!(await page.evaluate(() => fetch(document.querySelector('.dawn').dataset.office + 'solio_joy.webm', { method: 'HEAD' }).then((x) => x.ok, () => false)))) { warn(`${tag}: 건너뜀(친구 영상은 git에 넣지 않음)`); await ctx.close(); continue; }
    await page.waitForSelector('.dawn.alive', { timeout: 60000 }).catch(() => {});
    await page.evaluate(() => { const f = () => { const v = document.querySelector('.lv-who[data-c=solio] video:not(.in)'); if (v) window.__first = v.currentTime; else requestAnimationFrame(f); }; requestAnimationFrame(f); });
    // 휴대폰은 처음 누를 때 방 그림을 받는다. 그동안에도 누른 친구가 곧바로 대답해야 눌린 줄 안다. 차례가 와서 말하던 것과 섞이지 않게 다른 친구가 말할 때 누르고, 마우스를 올리면 뜨는 이름만으로는 대답으로 치지 않는다
    await page.waitForFunction(() => { const s = document.querySelector('.lv-say.on'); return s && !s.textContent.startsWith('솔리오'); }, null, { timeout: 20000 }).catch(() => {});
    await page.locator('.lv-hits button[aria-label^="솔리오"]').click(); await page.waitForTimeout(300);
    const heard = await page.evaluate(() => [document.querySelector('.lv-say.on')?.textContent || '', !!document.querySelector('.dawn.near')]);
    if (heard[1]) warn(`${tag}: 방 그림이 먼저 와서 첫 대답을 보지 못함`); else if (!/^솔리오./.test(heard[0])) fail(`${tag}: 방 그림을 받는 동안 처음 누른 솔리오가 대답하지 않음(말풍선 「${heard[0]}」)`); else ok(`${tag}: 처음 누른 솔리오가 방 그림을 받는 동안에도 곧바로 대답함`);
    const first = await page.waitForFunction(() => window.__first >= 0, null, { timeout: 9000 }).then(() => page.evaluate(() => window.__first), () => null);
    if (first === null) fail(`${tag}: 솔리오를 눌러도 몸짓이 보이지 않음`); else if (first > .2) fail(`${tag}: 솔리오의 몸짓이 첫 장이 아니라 ${first.toFixed(2)}초 자리에서 나타남`); else ok(`${tag}: 솔리오의 몸짓이 첫 장부터 보임`);
    // 구르던 솔리오를 두고 다른 친구들에게 갔는데 「쉬기」 영상을 받지 못해도, 솔리오는 구르다 만 채 서지 않고 바퀴를 마치고 제자리에 선다
    await page.waitForFunction(() => { const v = document.querySelector('.lv-who[data-c=solio] video:not(.in)'); return v && v.src.endsWith('solio_work.webm') && v.currentTime > .4 && v.currentTime < 1.2; }, null, { timeout: 20000, polling: 30 }).catch(() => {});
    for (const [n, ms] of [['모루', 600], ['몽글', 3600]]) { await page.locator(`.lv-names button[data-w="${n}"]`).click(); await page.waitForTimeout(ms); }
    const rest = await page.$$eval('.lv-who[data-c=solio] video:not(.in)', (all) => all.map((v) => [/solio_(\w+)\./.exec(v.src)[1], v.currentTime, v.ended])[0]);
    if (!rest || rest[0] !== 'work') warn(`${tag}: 「쉬기」를 막지 못해 못 받을 때를 보지 못함(${rest})`); else if (!rest[2]) fail(`${tag}: 「쉬기」를 받지 못한 솔리오가 구르다 만 채 ${rest[1].toFixed(2)}초 자리에 서 있음`); else ok(`${tag}: 「쉬기」를 받지 못해도 솔리오가 제자리에 섬`);
    await ctx.close();
  }
  // 접힌 줄 안을 가리키는 자리표로 들어오면 그 줄이 펼쳐져 화면에 보인다(SNS와 블로그, 앱이 이 주소들을 쓴다)
  for (const [r, list] of Object.entries({
    '/shift/solio/': ['solio-cake', 'solio-ledger', 'solio-practice', 'sf-solio', 'solio-workshop', 'solio-inquiry', 'solio-fit', 'solio-quote', 'quote-flower', 'install', 'gmail-setup', 'synk-id', 'platform-get', 'faq'],
    '/en/shift/': ['sf-solio', 'install', 'platform-get', 'platform', 'solio-consult', 'academy', 'faq'],
  })) for (const [w, h] of pick(r, [[1440, 900], [390, 844]])) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
    const page = await ctx.newPage(), bad = [];
    page.on('pageerror', (e) => bad.push('페이지 ' + e.message.slice(0, 200)));
    for (const id of list) {
      await page.goto('about:blank');
      await page.goto(`${base}${r}#${id}`, { waitUntil: 'load' });
      const seen = () => page.evaluate((x) => {
        const el = document.getElementById(x), to = el && el.tagName === 'A' && /^#./.test(el.getAttribute('href') || '') ? document.getElementById(el.getAttribute('href').slice(1)) : el;
        if (!to) return '자리 없음';
        for (let n = to.parentElement; n; n = n.parentElement) if (n.tagName === 'DETAILS' && !n.open && !to.matches('summary')) return '접혀 있음';
        const b = to.getBoundingClientRect();
        return to.hidden ? '숨어 있음' : b.top < -2 || b.top > innerHeight * 0.6 ? `자리 ${Math.round(b.top)}` : '';
      }, id.startsWith('quote-') ? 'my-shop' : id); // 옛 견적 계산기의 업종 주소는 새 구역이 그 업종을 골라 놓으며 받는다
      let why = await seen();
      for (let i = 0; why && i < 12; i++) { await page.waitForTimeout(250); why = await seen(); }
      const kind = id.startsWith('quote-') && id.slice(6);
      if (kind && !why && !(await page.$(`#my-shop [data-kind="${kind}"][aria-pressed="true"]`))) why = '업종이 골라지지 않음';
      if (why) bad.push(`#${id} ${why}`);
    }
    if (bad.length) bad.forEach((b) => fail(`${r} 자리표 ${w}: ${b}`)); else ok(`${r} ${w}: 자리표 ${list.length}곳이 펼쳐진 채 보임`);
    await ctx.close();
  }

  // /ai/ 커리큘럼 필터와 상세, #ask 문의 연동
  for (const [w, h] of pick('/ai/', [[1440, 900], [390, 844]])) {
    const { ctx, page, errs } = await open('/ai/', w, h);
    const bad = [];
    const visible = () => page.$$eval('.cur-row', (rs) => rs.filter((r) => !r.parentNode.hidden).map((r) => r.dataset.id));
    const title = () => page.$eval('#curStageTitle', (e) => e.textContent);
    // 2026-12-12 학교 과정 둘(리터러시, 중고등 워크숍)과 학교 탭을 내려 6개 과정, 탭은 전체, 기업, 기관, 1인 사장님이다.
    if ((await visible()).length !== 6) bad.push('처음 과정 6개가 다 보이지 않음');
    if (await page.$('#cur-tab-school')) bad.push('내린 학교 탭이 남아 있음');
    // 2026-12-25 강의실 스크린 세 장, 하루의 자동화 여섯, 콘텐츠 한 편을 나눠 만드는 여섯 역할
    for (const k of ['2', '3', '1']) { await page.click(`.hall [data-go="${k}"]`); if ((await page.getAttribute('.hall', 'data-at')) !== k) bad.push('강의실 스크린이 바뀌지 않음 ' + k); }
    for (const k of ['1', '4', '6']) {
      await page.click(`.six button[data-k="${k}"]`);
      const st = await page.evaluate((n) => { const b = document.querySelector(`.six button[data-k="${n}"]`); return [document.querySelector('.stage').dataset.k, b.getAttribute('aria-pressed'), document.querySelector('.stage time').textContent === b.querySelector('time').textContent].join(); }, k);
      if (st !== `${k},true,true`) bad.push(`자동화 ${k} ${st}`);
    }
    await page.click('.stage .back');
    if ((await page.getAttribute('.stage', 'data-k')) !== '0') bad.push('현재 시각으로 돌아오지 않음');
    if ((await page.$$eval('#automation li time', (xs) => xs.length)) < 39) bad.push('하루 일정 목록이 줄어듦');
    for (const k of ['3', '6', '1']) { await page.click(`#agents [data-go="${k}"]`); if ((await page.getAttribute('#agents', 'data-at')) !== k) bad.push('여섯 역할이 바뀌지 않음 ' + k); }
    await page.click('#cur-tab-shop');
    const shop = await visible();
    if (shop.join() !== 'automation,maker,video,promo') bad.push('1인 사장님 거르기 결과 ' + shop.join());
    if ((await title()) !== 'AI 업무 자동화 입문') bad.push('1인 사장님 거르기 뒤 상세가 첫 과정으로 안 바뀜');
    if ((await page.getAttribute('#cur-tab-shop', 'aria-selected')) !== 'true') bad.push('aria-selected 안 바뀜');
    await page.click('#cur-tab-public');
    if ((await visible()).join() !== 'talk,report,promo') bad.push('기관 거르기 결과 ' + (await visible()).join());
    await page.click('#cur-tab-all');
    await page.click('.cur-row[data-id="promo"]');
    if ((await title()) !== '소상공인 AI 마케팅 콘텐츠 제작') bad.push('과정 고르기 뒤 상세가 안 바뀜');
    await page.click('#curStage .cur-more summary');
    if (!(await page.$eval('#curStage .cur-more', (d) => d.open))) bad.push('세부 진행 순서가 안 펼쳐짐');
    await page.click('#curStage .cur-go');
    await page.waitForTimeout(250);
    const c1 = await page.evaluate(() => ({ hidden: document.querySelector('#mailCtx').hidden, text: document.querySelector('#mailCtxText').textContent, href: document.querySelector('#mailBtn').href, q: location.search, inView: document.querySelector('#ask').getBoundingClientRect().top < innerHeight }));
    if (c1.hidden || c1.text !== '선택한 과정: 소상공인 AI 마케팅 콘텐츠 제작') bad.push('#ask 선택 바 ' + JSON.stringify(c1.text));
    if (!c1.href.includes(encodeURIComponent('AI 출강 문의: 소상공인 AI 마케팅 콘텐츠 제작'))) bad.push('메일 제목에 과정이 안 들어감');
    if (!c1.q.includes('askKind=')) bad.push('주소에 askKind가 안 남음');
    if (!c1.inView) bad.push('#ask로 이동하지 않음');
    await page.click('#mailCtxClear');
    const c2 = await page.evaluate(() => ({ hidden: document.querySelector('#mailCtx').hidden, href: document.querySelector('#mailBtn').getAttribute('href') }));
    if (!c2.hidden || c2.href.includes(encodeURIComponent('마케팅 콘텐츠'))) bad.push('선택 해제가 안 됨');
    await page.click('#formats [data-ask-label="실무 집중 워크숍"]');
    await page.waitForTimeout(250);
    if ((await page.textContent('#mailCtxText')) !== '선택한 출강 과정: 실무 집중 워크숍') bad.push('출강 과정 단추가 #ask에 안 이어짐');
    await page.reload({ waitUntil: 'load' });
    if ((await page.textContent('#mailCtxText')) !== '선택한 출강 과정: 실무 집중 워크숍') bad.push('새로 고친 뒤 주소에서 선택을 되살리지 못함');
    await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base }).catch(() => {});
    await page.click('#copyBtn');
    await page.waitForFunction(() => /복사했습니다|직접 복사/.test(document.querySelector('#copyBtn').textContent), null, { timeout: 4000 }).catch(() => {});
    const copied = await page.textContent('#copyBtn');
    if (!/복사했습니다|직접 복사/.test(copied)) bad.push('메일 주소 복사 단추 반응 없음');
    if (w === 1440) await page.screenshot({ path: path.join(SHOT_DIR, 'ai-ask-selected-1440.png') });
    bad.push(...errs);
    if (bad.length) bad.forEach((b) => fail(`/ai/ ${w}: ${b}`)); else ok(`/ai/ ${w}: 대상 거르기(1인 사장님 4, 기관 3, 전체 6), 상세 전환, 세부 펼침, #ask 선택 바와 메일 제목, 선택 해제, 출강 과정 단추, 새로 고침 복원, 주소 복사`);
    await ctx.close();
  }

  // /en/ai/ 영문 커리큘럼 필터와 상세, #ask 문의 연동
  for (const [w, h] of pick('/en/ai/', [[1440, 900], [390, 844]])) {
    const { ctx, page, errs } = await open('/en/ai/', w, h);
    const bad = [];
    const visible = () => page.$$eval('.cur-row', (rs) => rs.filter((r) => !r.parentNode.hidden).map((r) => r.dataset.id));
    const title = () => page.$eval('#curStageTitle', (e) => e.textContent);
    if ((await visible()).length !== 6) bad.push('처음 과정 6개가 다 보이지 않음');
    if (await page.$('#cur-tab-school')) bad.push('내린 학교 탭이 남아 있음');
    await page.click('#cur-tab-shop');
    if ((await visible()).join() !== 'automation,maker,video,promo') bad.push('1인 사장님 거르기 결과 ' + (await visible()).join());
    if ((await title()) !== 'Intro to AI Work Automation') bad.push('1인 사장님 거르기 뒤 상세가 안 바뀜');
    await page.click('#cur-tab-all');
    await page.click('.cur-row[data-id="promo"]');
    await page.click('#curStage .cur-go');
    await page.waitForTimeout(200);
    const c1 = await page.evaluate(() => ({ hidden: document.querySelector('#mailCtx').hidden, text: document.querySelector('#mailCtxText').textContent, href: document.querySelector('#mailBtn').href }));
    if (c1.hidden || !c1.text.includes('Small Business AI Marketing Content')) bad.push('#ask 선택 바 ' + JSON.stringify(c1.text));
    if (!c1.href.includes('AI%20Lecture%20Inquiry')) bad.push('영문 메일 제목 누락');
    bad.push(...errs);
    if (bad.length) bad.forEach((b) => fail(`/en/ai/ ${w}: ${b}`)); else ok(`/en/ai/ ${w}: 영문 커리큘럼 거르기, 상세 전환, #ask 문의 연동`);
    await ctx.close();
  }

  // /en/studio/ 6단계 투어
  for (const [r, prefix] of [['/en/studio/', 'pt']]) {
    for (const [w, h] of pick(r, [[1440, 900], [390, 844]])) {
      const { ctx, page, errs } = await open(r, w, h);
      const bad = [];
      const state = () => page.evaluate((p) => [...document.querySelectorAll(`[id^="${p}-panel-"]`)].map((x) => (x.hidden ? 0 : 1)).join('') + '|' + [...document.querySelectorAll(`[id^="${p}-tab-"]`)].map((t) => (t.getAttribute('aria-selected') === 'true' ? 1 : 0)).join(''), prefix);
      if ((await state()) !== '100000|100000') bad.push('처음 상태 ' + (await state()));
      await page.click(`#${prefix}-tab-4`);
      if ((await state()) !== '000100|000100') bad.push('4단계 누른 뒤 ' + (await state()));
      await page.focus(`#${prefix}-tab-4`);
      await page.keyboard.press('ArrowRight');
      if ((await state()) !== '000010|000010') bad.push('오른쪽 화살표 뒤 ' + (await state()));
      await page.keyboard.press('End');
      if ((await state()) !== '000001|000001') bad.push('End 뒤 ' + (await state()));
      const img = await page.$eval(`#${prefix}-panel-6 img`, (i) => ({ ok: i.complete && i.naturalWidth > 0, src: i.currentSrc }));
      if (!img.ok) bad.push('6단계 화면 그림이 안 뜸 ' + img.src);
      {
        const v = await page.$eval('#work-bridge video', (x) => ({ poster: x.poster, src: x.currentSrc || x.src, controls: x.controls }));
        if (!v.controls || !/pulse-film-seoullo-169(?:-ko)?-20261215\.mp4$/.test(v.src)) bad.push('대표작 영상 플레이어');
      }
      await page.$eval(`#${prefix}-tab-1`, (t) => t.scrollIntoView({ block: 'center' }));
      if (w === 1440) await page.screenshot({ path: path.join(SHOT_DIR, `tour-${slug(r)}-1440.png`) });
      bad.push(...errs);
      if (bad.length) bad.forEach((b) => fail(`${r} 투어 ${w}: ${b}`)); else ok(`${r} ${w}: 6단계 투어 누름, 화살표, End 전환과 화면 그림`);
      await ctx.close();
    }
  }
  // /en/studio/fit/ 영문 광고 견적 진단: 정적 <h1>(스크립트 없이), 고르기 첫 화면
  for (const [w, h] of pick(FIT_EN, [[1440, 900], [390, 844]])) {
    const bad = [];
    const plain = await browser.newContext({ viewport: { width: w, height: h }, javaScriptEnabled: false });
    const raw = await plain.newPage();
    const res = await raw.goto(base + FIT_EN, { waitUntil: 'load' });
    if (res.status() !== 200) bad.push(`HTTP ${res.status()}`);
    const h1 = raw.locator('h1');
    if ((await h1.count()) !== 1 || !(await h1.isVisible()) || (await h1.textContent()).trim() !== FIT_EN_H1) bad.push('스크립트 없는 화면의 정적 <h1>이 안 보임');
    await plain.close();

    const { ctx, page, errs } = await open(FIT_EN, w, h);
    const m = await measure(page);
    if (m.broken.length) bad.push('깨진 그림 ' + m.broken.join(', '));
    if (m.sw > m.cw || m.bsw > m.cw) bad.push(`가로 넘침 scrollWidth ${Math.max(m.sw, m.bsw)} > ${m.cw}`);
    if (m.wide.length) bad.push('화면 밖으로 나간 요소 ' + m.wide.join(', '));
    const first = await page.evaluate(() => {
      const shown = (el) => { const b = el.getBoundingClientRect(); return b.width > 0 && b.height > 0 && getComputedStyle(el).visibility === 'visible'; };
      const opts = [...document.querySelectorAll('.g-cat [role="radio"]')];
      return { h1: [...document.querySelectorAll('h1')].filter(shown).map((e) => e.textContent.trim()), questions: document.querySelectorAll('.questions > .q').length, cats: opts.filter(shown).length, all: opts.length };
    });
    if (first.h1.join('|') !== FIT_EN_H1) bad.push('화면 <h1> ' + JSON.stringify(first.h1));
    if (first.questions !== 4 || first.cats !== 4 || first.all !== 4) bad.push('첫 화면 물음과 선택지 ' + JSON.stringify(first));
    await page.screenshot({ path: path.join(SHOT_DIR, `${slug(FIT_EN)}-${w}-first.png`) });
    await page.screenshot({ path: path.join(SHOT_DIR, `${slug(FIT_EN)}-${w}-full.png`), fullPage: true });
    bad.push(...errs);
    if (bad.length) bad.forEach((b) => fail(`${FIT_EN} ${w}×${h}: ${b}`)); else ok(`${FIT_EN} ${w}×${h}: HTTP 200, 오류 0건, 가로 넘침 0건, 정적 <h1>, 첫 물음 선택지 4개`);
    await ctx.close();
  }
  // 관용구 말 쪽 다섯과 목록 쪽: 넘침, 오류, 390 첫 화면에 표제, 로마자, 뜻, 글자 그대로
  for (const r of IDIOM.shots) for (const [w, h] of pick(r, [[1440, 900], [390, 844]])) {
    const { ctx, page, errs } = await open(r, w, h);
    const bad = [];
    const m = await measure(page);
    if (m.broken.length) bad.push('깨진 그림 ' + m.broken.join(', '));
    if (m.sw > m.cw || m.bsw > m.cw) bad.push(`가로 넘침 scrollWidth ${Math.max(m.sw, m.bsw)} > ${m.cw}`);
    if (m.wide.length) bad.push('화면 밖으로 나간 요소 ' + m.wide.join(', '));
    if (w === 390 && r !== IDIOM.routes[0]) {
      const off = await page.evaluate(() => ['h1', '.roman', '.idiom-def .mean dd', '.idiom-def div:not(.mean) dd']
        .filter((q) => { const el = document.querySelector(q); const b = el && el.getBoundingClientRect(); return !b || b.height === 0 || b.bottom > innerHeight; }));
      if (off.length) bad.push('첫 화면 밖 ' + off.join(', '));
    }
    const name = `idiom-${r.split('/').filter(Boolean).pop()}-${w}`;
    await page.screenshot({ path: path.join(SHOT_DIR, `${name}-first.png`) });
    await page.screenshot({ path: path.join(SHOT_DIR, `${name}-full.png`), fullPage: true });
    bad.push(...errs);
    if (bad.length) bad.forEach((b) => fail(`${r} ${w}: ${b}`)); else ok(`${r} ${w}: 오류 0건, 가로 넘침 0건${w === 390 && r !== IDIOM.routes[0] ? ', 첫 화면에 표제와 로마자와 뜻 둘' : ''}`);
    await ctx.close();
  }
  console.log(fails.length ? `2단계 포함 실패 ${fails.length}건` : `2단계 통과, 캡처 ${path.relative(REPO, SHOT_DIR)}/`);
} finally {
  await browser.close();
  if (server) server.close();
}
if (warns.length) console.log(`알림 ${warns.length}건(실패 아님)`);
process.exit(fails.length ? 1 : 0);
