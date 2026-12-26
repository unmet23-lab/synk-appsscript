#!/usr/bin/env node
'use strict';
/**
 * 하루 세 문제 관용구 88개를 검색에 내는 영어 말 쪽과 목록 쪽을 만든다(장 261212-MARKETING-idiom-pages-search-door).
 *
 *   node tools/build-idiom-pages.js           experiences/synk-home-v2/public/en/korean/idioms/w/ 아래 목록 쪽과 말 쪽 88개를 새로 쓴다
 *   node tools/build-idiom-pages.js --check   지금 파일이 자료에서 새로 만든 것과 바이트까지 같은지만 본다(다르면 종료 코드 1)
 *   --풀이 <경로>                             영어 풀이 파일을 바꿔 읽는다(시험용). 기본은 docs/마케팅/LAB_퀴즈은행/영문풀이.json
 *
 * 한국어 자료는 experiences/idiom-daily/data.json을 읽기만 한다. 영어 풀이가 없거나 data.json의 88개 말을 다 채우지 않았으면
 * 아무것도 쓰지 않고 오류로 멈춘다. 머리(메뉴) · 바닥 · head 공용 태그와 Organization 구조화 자료는
 * public/en/guides/topik-4-study-roadmap/index.html에서 그대로 떠 온다. 그래서 가이드 쪽의 캐시 꼬리표가 바뀌면 --check가 걸린다.
 * 소리는 /korean/idioms/ 아래에 이미 공개된 파일(data.json의 example.audio.normal · .slow)을 같은 사이트 절대 경로로 부르고 복사하지 않는다.
 */
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const DATA = path.join(ROOT, 'experiences', 'idiom-daily', 'data.json');
const GLOSS = path.join(ROOT, 'docs', '마케팅', 'LAB_퀴즈은행', '영문풀이.json');
const PUBLIC = path.join(ROOT, 'experiences', 'synk-home-v2', 'public');
const GUIDE = path.join(PUBLIC, 'en', 'guides', 'topik-4-study-roadmap', 'index.html');
const LIST_ROUTE = '/en/korean/idioms/w/';
const OUT_DIR = path.join(PUBLIC, 'en', 'korean', 'idioms', 'w');
const SITE = 'https://synk.im';
const GAME = '/korean/idioms/';
const LEVEL = '/level/?lang=en';
const LICENSE_URL = 'https://creativecommons.org/licenses/by-sa/2.0/kr/';
const ATTRIBUTION = '표준국어대사전(국립국어원), CC BY-SA 2.0 KR';
const FIELDS = ['slug', 'roman', 'meaning', 'literal', 'example'];
const NEIGHBORS = 3;

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// JSON-LD 안에서 </script>가 끊지 않게 <를 풀어 쓴다
const ldJson = (o) => JSON.stringify(o).replace(/</g, '\\u003c');
const routeOf = (slug) => `${LIST_ROUTE}${slug}/`;
const unbracket = (s) => s.replace(/\[|\]/g, '');

function fail(msg) { throw new Error(msg); }

/** 두 원천을 읽어 쪽마다 쓸 말 목록을 만든다. 하나라도 모자라면 멈춘다 */
function loadEntries({ dataFile = DATA, glossFile = GLOSS } = {}) {
  const data = JSON.parse(fs.readFileSync(dataFile, 'utf8'));
  if (!Array.isArray(data.items) || !data.items.length) fail(`${path.relative(ROOT, dataFile)}에 items가 없습니다.`);
  if (!fs.existsSync(glossFile)) fail(`영어 풀이 파일이 없습니다: ${path.relative(ROOT, glossFile)}. 88개 말을 다 채운 뒤 다시 만드세요.`);
  const gloss = JSON.parse(fs.readFileSync(glossFile, 'utf8'));
  if (gloss.version !== 1 || !gloss.items || typeof gloss.items !== 'object') fail('영어 풀이 파일은 { "version": 1, "items": { … } } 꼴이어야 합니다.');
  const ids = new Set(data.items.map((x) => x.id));
  const extra = Object.keys(gloss.items).filter((k) => !ids.has(k));
  if (extra.length) fail(`영어 풀이에 data.json에 없는 말이 있습니다: ${extra.join(', ')}`);
  const missing = [], slugs = new Map();
  const entries = data.items.map((item) => {
    const g = gloss.items[item.id];
    if (!g) { missing.push(item.id); return null; }
    for (const f of FIELDS) if (typeof g[f] !== 'string' || !g[f].trim()) fail(`${item.id}: 영어 풀이의 ${f} 칸이 비었습니다.`);
    if (g.slug !== g.roman.trim().replace(/\s+/g, '-')) fail(`${item.id}: slug ${g.slug}가 roman 「${g.roman}」의 띄어쓰기를 붙임표로 바꾼 것과 다릅니다.`);
    if (!/^[a-z]+(?:-[a-z]+)*$/.test(g.slug) || g.slug.length > 59) fail(`${item.id}: slug ${g.slug}는 영문 소문자와 붙임표만, 59자 이하여야 합니다.`);
    if (slugs.has(g.slug)) fail(`${item.id}: slug ${g.slug}가 ${slugs.get(g.slug)}와 겹칩니다.`);
    slugs.set(g.slug, item.id);
    const ex = item.example || {};
    if (!ex.ko || !ex.say || !ex.audio?.normal || !ex.audio?.slow) fail(`${item.id}: data.json의 예문 또는 소리 칸이 비었습니다.`);
    if (!item.dict?.url || !item.dict?.sense || !item.dict?.headword) fail(`${item.id}: data.json의 사전 칸이 비었습니다.`);
    for (const a of [ex.audio.normal, ex.audio.slow]) if (!/^assets\/say\/[0-9a-f]+(?:-slow)?\.mp3$/.test(a)) fail(`${item.id}: 소리 경로 꼴이 낯섭니다 ${a}`);
    return {
      id: item.id, idiom: item.idiom, dict: item.dict,
      exampleKo: unbracket(ex.ko), say: ex.say,
      audio: { normal: GAME + ex.audio.normal, slow: GAME + ex.audio.slow },
      slug: g.slug, roman: g.roman.trim(), meaning: g.meaning.trim(), literal: g.literal.trim(), exampleEn: g.example.trim(),
      route: routeOf(g.slug),
    };
  });
  if (missing.length) fail(`영어 풀이가 ${data.items.length}개 가운데 ${data.items.length - missing.length}개만 찼습니다. 빠진 말: ${missing.join(', ')}`);
  return entries;
}

/** 가이드 쪽에서 공용 조각을 떠 온다 */
function loadShell(guideFile = GUIDE) {
  const g = fs.readFileSync(guideFile, 'utf8').replace(/\r\n/g, '\n');
  const pick = (re, name) => { const m = g.match(re); if (!m) fail(`가이드 쪽에서 ${name}을(를) 찾지 못했습니다.`); return m[0]; };
  const ogImage = pick(/<meta property="og:image" content="[^"]+">/, 'og:image')
    .match(/content="([^"]+)"/)[1];
  const headCommon = pick(/<meta property="og:image" [\s\S]*?"clarity","script","z67ez8kfp3"\);<\/script>/, 'head 공용 태그');
  const ld = JSON.parse(pick(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/, 'JSON-LD').replace(/^<script[^>]*>|<\/script>$/g, ''));
  const org = ld['@graph'].find((n) => n['@type'] === 'Organization') || fail('가이드 쪽에 Organization이 없습니다.');
  const header = pick(/<header class="top">[\s\S]*?<\/header>/, '머리')
    .replace(/<span class="lang">[\s\S]*?<\/span>(?=<\/nav>)/, '<span class="lang"><a href="/korean/" hreflang="ko" lang="ko">한글</a><b aria-current="true">ENG</b><a href="/reserve/?lang=mn&amp;from=synk-nav" hreflang="mn" lang="mn">MN</a></span>');
  if (!header.includes('<b aria-current="true">ENG</b>')) fail('가이드 머리의 언어 고르기를 바꾸지 못했습니다.');
  // 떠 있는 상담 단추(concierge-widget)는 싣지 않는다: 이 쪽에서 나가는 문은 하루 세 문제 하나이고, 맹검(12-13)에서 본문을 가렸다
  const footer = pick(/<footer class="foot">[\s\S]*?<\/footer>/, '바닥');
  return { ogImage, headCommon, org, header, footer };
}

// 이 쪽에만 필요한 배치. 색은 순수 흑백과 1px 헤어라인, 글꼴은 공용 스타일의 변수만 쓴다.
// 사전 항목처럼 왼쪽 정렬 한 축에 표제, 로마자, 뜻 둘을 두고(맹검 12-13: 가운데 제목과 왼쪽 뜻 줄이 꺾임), 첫 화면을 비워 두지 않게 머리판 높이를 글만큼만 쓴다.
// 영어 쪽의 영문 자리는 바닥선 라틴(Inter Tight)부터 쓰도록 이 쪽에만 있는 감싸개(.idiom-hero, .idiom-sec) 아래에서 --mix로 돌린다.
// 사이트 공용 lando.css는 건드리지 않는다. 한글은 --mix 뒤의 SUIT로 그대로 그려진다.
// SUIT에 맞춘 음수 자간을 Inter Tight에 그대로 두면 낱말 사이가 붙어 보여서(「All idioms」가 「Allidioms」처럼) 제목과 굵은 뜻 칸만 자간을 푼다.
const STYLE = `<style>
.say.page.short.idiom-hero{min-height:auto;align-items:stretch;text-align:left;padding:150px var(--pad) 72px}
.idiom-in{width:100%;max-width:1100px;margin:0 auto}
.idiom-hero .crumb{justify-content:flex-start}
.say.page.short.idiom-hero h1{font-size:min(6vw,96px);word-break:keep-all;letter-spacing:-.03em}
.say.page.short.idiom-hero h1.idiom-list-h{font-size:min(4.4vw,68px);letter-spacing:-.04em;line-height:1.1}
.say.page.short.idiom-hero h1>span{white-space:normal;text-wrap:balance}
.idiom-hero .roman{font-family:var(--mix);font-size:clamp(18px,1.7vw,26px);font-weight:300;letter-spacing:-.02em;color:#a8a8a8;margin-top:14px}
.idiom-hero .sub{margin-top:24px;max-width:36em}
.idiom-def{margin-top:clamp(28px,4.4vh,44px);border-top:1px solid rgba(255,255,255,.14)}
.idiom-def div{display:grid;grid-template-columns:8em minmax(0,1fr);gap:0 24px;padding:16px 0;border-bottom:1px solid rgba(255,255,255,.14)}
.idiom-def div:last-child{border-bottom:0;padding-bottom:0}
.idiom-def dt{font-family:var(--mix);font-size:14px;font-weight:600;letter-spacing:-.01em;color:#a8a8a8;padding-top:5px}
.idiom-def dd{font-family:var(--kr);font-size:clamp(18px,1.6vw,24px);font-weight:400;line-height:1.45;letter-spacing:-.025em;color:#fff}
.idiom-def .mean dd{font-weight:700}
.idiom-sec{border-top:1px solid var(--line);padding-top:clamp(56px,6vw,96px);padding-bottom:clamp(56px,6vw,96px)}
.idiom-sec .wrap{max-width:1100px}
.idiom-sec h2{font-size:clamp(24px,2.4vw,36px)}
.idiom-two{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);gap:0 clamp(40px,6vw,96px)}
.idiom-two>div+div{border-left:1px solid var(--line);padding-left:clamp(40px,6vw,96px)}
.idiom-two h2{font-size:clamp(22px,2vw,30px)}
.idiom-ex{font-family:var(--kr);font-size:clamp(20px,1.9vw,26px);font-weight:500;line-height:1.55;letter-spacing:-.03em;margin-top:24px;word-break:keep-all}
.idiom-ex-en{font-family:var(--kr);font-size:17px;font-weight:400;line-height:1.6;letter-spacing:-.01em;color:#555;margin-top:8px}
.idiom-say{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:14px 20px;margin-top:28px;padding:18px 0;border-top:1px solid var(--line);border-bottom:1px solid var(--line)}
.idiom-say p{font-family:var(--kr);font-size:19px;font-weight:700;letter-spacing:-.03em}
.idiom-say p small{display:block;font-family:var(--mix);font-size:13px;font-weight:500;letter-spacing:0;color:#555;margin-bottom:4px}
.idiom-say .btns{margin-top:0}
.idiom-say .btn svg{width:12px;height:12px;fill:currentColor}
.idiom-say .btn.ghost[aria-pressed=true]{background:#0b0b0b;color:#fff;border-color:#0b0b0b}
.idiom-dict-head{font-family:var(--kr);font-size:19px;font-weight:700;letter-spacing:-.03em;margin-top:24px}
.idiom-dict{font-family:var(--kr);font-size:18px;font-weight:400;line-height:1.65;letter-spacing:-.02em;margin-top:8px;word-break:keep-all}
.idiom-src{font-family:var(--kr);font-size:14px;font-weight:400;line-height:1.6;color:#555;margin-top:16px}
.idiom-src a{color:#0a0a0a}
.idiom-go{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:end;gap:20px 40px}
.idiom-go .btns{margin-top:0}
.idiom-near{margin-top:48px}
.idiom-all-t{margin:56px 0 20px}
.idiom-near h3{font-family:var(--mix);font-size:14px;font-weight:600;color:#555;padding-bottom:12px}
.idiom-list{list-style:none;padding:0;margin:0;border-top:1px solid var(--line)}
.idiom-list li{border-bottom:1px solid var(--line)}
.idiom-list a{display:grid;grid-template-columns:minmax(0,.8fr) minmax(0,1.2fr) 24px;gap:4px 24px;padding:16px 0;align-items:baseline}
.idiom-list b{font-family:var(--kr);font-size:18px;font-weight:700;letter-spacing:-.03em;word-break:keep-all}
.idiom-list span{font-family:var(--kr);font-size:16px;font-weight:400;line-height:1.5;color:#555}
.idiom-list i{font-style:normal;justify-self:end;transition:transform .3s var(--ease)}
.idiom-list a:hover i{transform:translateX(4px)}
.idiom-list a:hover b{opacity:.66}
:lang(en) .idiom-hero .crumb,:lang(en) .idiom-def dd,:lang(en) .idiom-sec h2,:lang(en) .idiom-sec .btn,:lang(en) .idiom-sec .guide-direct,:lang(en) .idiom-ex-en,:lang(en) .idiom-src,:lang(en) .idiom-list span{font-family:var(--mix)}
:lang(en) .idiom-sec h2{letter-spacing:-.02em}
:lang(en) .idiom-def dd{letter-spacing:-.01em}
@media (max-width:860px){
.say.page.short.idiom-hero{padding:112px 22px 48px}
.say.page.short.idiom-hero h1{font-size:calc((100vw - 44px) / 10)}
.say.page.short.idiom-hero h1.idiom-list-h{font-size:calc((100vw - 44px) / 11)}
.idiom-hero .roman{font-size:17px;margin-top:10px}
.idiom-def{margin-top:24px}
.idiom-def div{grid-template-columns:minmax(0,1fr);padding:10px 0}
.idiom-def dt{padding-top:0;margin-bottom:2px;font-size:13px}
.idiom-def dd{font-size:17px}
.idiom-two{grid-template-columns:minmax(0,1fr)}
.idiom-two>div+div{border-left:0;padding-left:0;padding-top:48px}
.idiom-go{grid-template-columns:minmax(0,1fr)}
.idiom-go .btn{width:100%;justify-content:center}
.idiom-list a{grid-template-columns:minmax(0,1fr) 20px}
.idiom-list span{grid-column:1}
.idiom-list i{grid-row:1;grid-column:2}
.idiom-say .btns{width:100%;flex-direction:row;flex-wrap:nowrap}
.idiom-say .btn{flex:1;justify-content:center}
}
</style>`;

// 소리는 누를 때만 받는다. 한 번에 한 소리만 낸다.
const SCRIPT = `<script>(function(){var a=null,on=null;document.querySelectorAll('button[data-say]').forEach(function(b){b.addEventListener('click',function(){if(a){a.pause();a.currentTime=0;}if(on){on.setAttribute('aria-pressed','false');}if(on===b){on=null;return;}a=new Audio(b.getAttribute('data-say'));on=b;b.setAttribute('aria-pressed','true');a.addEventListener('ended',function(){b.setAttribute('aria-pressed','false');if(on===b)on=null;});a.play().catch(function(){b.setAttribute('aria-pressed','false');if(on===b)on=null;});});});})();</script>`;

function head({ title, description, route, ogImage, headCommon, graph, ogType }) {
  const url = SITE + route;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${url}">
<link rel="alternate" hreflang="en" href="${url}"><link rel="alternate" hreflang="x-default" href="${url}">
<meta property="og:type" content="${ogType}"><meta property="og:url" content="${url}"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(description)}">
${headCommon}
<script type="application/ld+json">${ldJson({ '@context': 'https://schema.org', '@graph': graph })}</script>
${STYLE}
</head>`;
}

function crumbs(items) {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: items.map(([name, route], i) => ({ '@type': 'ListItem', position: i + 1, name, item: SITE + route })),
  };
}
const CRUMB_BASE = [['Home', '/en/'], ['Language prep', '/en/korean/'], ['Korean idioms', LIST_ROUTE]];
const crumbNav = (last) => `<nav class="crumb" aria-label="Breadcrumb"><a href="/en/">Home</a> <span aria-hidden="true">/</span> <a href="/en/korean/">Language prep</a> <span aria-hidden="true">/</span> ${last}</nav>`;
const TERM_SET = { '@type': 'DefinedTermSet', '@id': `${SITE}${LIST_ROUTE}#idioms`, name: 'Korean idioms in English', url: SITE + LIST_ROUTE, inLanguage: 'en' };

function goBlock() {
  return `<div class="idiom-go">
      <div><h2 id="go-t">Test yourself on Korean idioms</h2><p class="guide-direct">Three short questions a day with Korean audio, free and without signing up. The answers to choose from are in Korean.</p></div>
      <div class="btns l"><a class="btn" href="${GAME}" hreflang="ko">Try today's 3 idiom questions <i aria-hidden="true">→</i></a><a class="btn ghost" href="${LEVEL}">How many minutes a day to Level 4? <i aria-hidden="true">→</i></a></div>
    </div>`;
}
// 소리 단추의 재생 표시(누르면 소리가 난다는 것을 글 앞에서 알린다)
const PLAY = '<svg viewBox="0 0 12 12" aria-hidden="true" focusable="false"><path d="M2 1l9 5-9 5z"/></svg>';

function wordPage(e, entries, shell) {
  const i = entries.indexOf(e);
  const near = Array.from({ length: NEIGHBORS }, (_, k) => entries[(i + 1 + k) % entries.length]);
  const title = `${e.idiom} meaning in English: Korean idiom ${e.roman} | SYNK`;
  const description = `What does ${e.idiom} (${e.roman}) mean? ${e.meaning} Literally: ${e.literal} With an example sentence, Korean audio and the Korean dictionary definition.`;
  const graph = [
    shell.org,
    {
      '@type': 'DefinedTerm', '@id': `${SITE}${e.route}#term`, name: e.idiom, alternateName: e.roman, description: e.meaning,
      inLanguage: 'ko', url: SITE + e.route, inDefinedTermSet: TERM_SET,
    },
    crumbs([...CRUMB_BASE, [e.idiom, e.route]]),
  ];
  return `${head({ title, description, route: e.route, ogImage: shell.ogImage, headCommon: shell.headCommon, graph, ogType: 'article' })}
<body>
<main id="main">
<section class="say page short idiom-hero" aria-labelledby="idiom-t">
  ${shell.header}
  <div class="idiom-in">
  ${crumbNav(`<a href="${LIST_ROUTE}">Korean idioms</a>`)}
  <h1 id="idiom-t"><span class="l2" lang="ko">${esc(e.idiom)}</span></h1>
  <p class="roman">${esc(e.roman)}</p>
  <dl class="idiom-def">
    <div class="mean"><dt>Meaning</dt><dd>${esc(e.meaning)}</dd></div>
    <div><dt>Literally</dt><dd>${esc(e.literal)}</dd></div>
  </dl>
  </div>
</section>

<section class="guide-sec wh idiom-sec" aria-label="Example and dictionary definition">
  <div class="wrap idiom-two">
    <div>
      <h2 id="ex-t">How Koreans use it</h2>
      <p class="idiom-ex" lang="ko">${esc(e.exampleKo)}</p>
      <p class="idiom-ex-en">${esc(e.exampleEn)}</p>
      <div class="idiom-say">
        <p><small>Hear the key part</small><span lang="ko">${esc(e.say)}</span></p>
        <div class="btns l"><button class="btn ghost" type="button" aria-pressed="false" data-say="${esc(e.audio.normal)}">${PLAY}Listen</button><button class="btn ghost" type="button" aria-pressed="false" data-say="${esc(e.audio.slow)}">${PLAY}Slow</button></div>
      </div>
    </div>
    <div>
      <h2 id="dict-t">Korean dictionary definition</h2>
      <p class="idiom-dict-head" lang="ko">${esc(e.dict.headword)}</p>
      <p class="idiom-dict" lang="ko">${esc(e.dict.sense)}</p>
      <p class="idiom-src">Quoted word for word from the Standard Korean Language Dictionary. Source: <a href="${esc(e.dict.url)}" target="_blank" rel="noopener" lang="ko">${esc(e.dict.source)}(국립국어원)</a>, <a href="${LICENSE_URL}" target="_blank" rel="license noopener">CC BY-SA 2.0 KR</a></p>
    </div>
  </div>
</section>

<section class="guide-sec wh idiom-sec" aria-labelledby="go-t">
  <div class="wrap">
    ${goBlock()}
    <div class="idiom-near">
      <h3>More Korean idioms</h3>
      <ul class="idiom-list">
${near.map((n) => `        <li><a href="${n.route}"><b lang="ko">${esc(n.idiom)}</b><span>${esc(n.meaning)}</span><i aria-hidden="true">→</i></a></li>`).join('\n')}
      </ul>
    </div>
  </div>
</section>
</main>
${shell.footer}
${SCRIPT}
</body>
</html>
`;
}

function listPage(entries, shell) {
  const title = `${entries.length} Korean idioms with English meanings and Korean audio | SYNK`;
  const description = `${entries.length} everyday Korean idioms, each with its English meaning, a literal translation, an example sentence with Korean audio and the Korean dictionary definition.`;
  const graph = [
    shell.org,
    { ...TERM_SET, hasDefinedTerm: entries.map((e) => ({ '@id': `${SITE}${e.route}#term` })) },
    crumbs(CRUMB_BASE),
  ];
  return `${head({ title, description, route: LIST_ROUTE, ogImage: shell.ogImage, headCommon: shell.headCommon, graph, ogType: 'website' })}
<body>
<main id="main">
<section class="say page short idiom-hero" aria-labelledby="list-t">
  ${shell.header}
  <div class="idiom-in">
  ${crumbNav('<span aria-current="page">Korean idioms</span>')}
  <h1 id="list-t" class="idiom-list-h"><span class="l1">${entries.length} Korean idioms,</span> <span class="l2">explained in English.</span></h1>
  <p class="sub">Each one with its meaning, what the words literally say, an example sentence you can hear, and the Korean dictionary definition.</p>
  </div>
</section>

<section class="guide-sec wh idiom-sec" aria-labelledby="go-t">
  <div class="wrap">
    ${goBlock()}
    <h2 id="all-t" class="idiom-all-t">All idioms</h2>
    <ul class="idiom-list">
${entries.map((e) => `      <li><a href="${e.route}"><b lang="ko">${esc(e.idiom)}</b><span>${esc(e.meaning)}</span><i aria-hidden="true">→</i></a></li>`).join('\n')}
    </ul>
  </div>
</section>
</main>
${shell.footer}
</body>
</html>
`;
}

/** 쓸 파일 전부를 { 절대경로: 글 } 로 만든다 */
function render(opts = {}) {
  const entries = loadEntries(opts);
  const shell = loadShell(opts.guideFile);
  const out = new Map();
  out.set(path.join(OUT_DIR, 'index.html'), listPage(entries, shell));
  for (const e of entries) out.set(path.join(OUT_DIR, e.slug, 'index.html'), wordPage(e, entries, shell));
  return { entries, files: out };
}

function existingPages() {
  if (!fs.existsSync(OUT_DIR)) return [];
  const found = [];
  if (fs.existsSync(path.join(OUT_DIR, 'index.html'))) found.push(path.join(OUT_DIR, 'index.html'));
  for (const d of fs.readdirSync(OUT_DIR, { withFileTypes: true })) {
    if (d.isDirectory()) found.push(path.join(OUT_DIR, d.name, 'index.html'));
    else if (d.name !== 'index.html') found.push(path.join(OUT_DIR, d.name));
  }
  return found;
}

function main(argv) {
  const at = argv.indexOf('--풀이');
  const glossFile = at >= 0 ? path.resolve(argv[at + 1] || fail('--풀이 뒤에 경로가 필요합니다.')) : (process.env.IDIOM_GLOSS ? path.resolve(process.env.IDIOM_GLOSS) : GLOSS);
  const { entries, files } = render({ glossFile });
  if (argv.includes('--check')) {
    const bad = [];
    for (const [f, text] of files) {
      const now = fs.existsSync(f) ? fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n') : null;
      if (now !== text) bad.push(path.relative(ROOT, f) + (now === null ? ' (없음)' : ' (다름)'));
    }
    for (const f of existingPages()) if (!files.has(f)) bad.push(path.relative(ROOT, f) + ' (자료에 없는 쪽)');
    if (bad.length) {
      console.error(`관용구 말 쪽이 자료와 다릅니다 ${bad.length}건. node tools/build-idiom-pages.js로 다시 만드세요.`);
      for (const b of bad.slice(0, 20)) console.error('  ' + b);
      process.exit(1);
    }
    console.log(`관용구 말 쪽 ${entries.length}개와 목록 쪽이 자료와 같습니다.`);
    return;
  }
  for (const f of existingPages()) if (!files.has(f)) fs.rmSync(path.dirname(f) === OUT_DIR ? f : path.dirname(f), { recursive: true, force: true });
  for (const [f, text] of files) {
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, text);
  }
  console.log(`관용구 말 쪽 ${entries.length}개와 목록 쪽을 ${path.relative(ROOT, OUT_DIR)}에 썼습니다.`);
}

module.exports = { loadEntries, loadShell, render, routeOf, unbracket, esc, LIST_ROUTE, OUT_DIR, GAME, ATTRIBUTION, LICENSE_URL };

if (require.main === module) {
  try { main(process.argv.slice(2)); } catch (e) { console.error(e.message); process.exit(1); }
}
