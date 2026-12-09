#!/usr/bin/env node
'use strict';
/**
 * SYNK PULSE 브랜드 맞춤 전속 제작 1장 제안서(한·영 웹판 + 오프라인 자립 HTML + A4 1페이지 PDF) 빌더.
 *
 * 사용:
 *   node docs/마케팅/PULSE_브랜드맞춤_제안서_20261209/build-proposal.mjs
 *   node docs/마케팅/PULSE_브랜드맞춤_제안서_20261209/build-proposal.mjs --pdf --archive "C:/Users/q1212/Documents/SYNK-보관함/홍보/PULSE_브랜드맞춤_제안서_20261209"
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const HERE = import.meta.dirname;
const ROOT = path.resolve(HERE, '../../..');
const SHARED_MEDIA_ROOT = fs.existsSync(path.join(ROOT, 'docs/마케팅/PULSE_AI모델_캐스팅_20260930/site/media/ip-hero.webp'))
  ? path.join(ROOT, 'docs/마케팅/PULSE_AI모델_캐스팅_20260930/site')
  : 'C:/Users/q1212/Documents/SYNK-appsscript/docs/마케팅/PULSE_AI모델_캐스팅_20260930/site';

const { renderQrSvg } = require(path.join(ROOT, 'desktop/src/solio-qr-svg.cjs'));
const brandFont = require(path.join(ROOT, 'tools/lib/브랜드폰트.js'));
const COPY = JSON.parse(fs.readFileSync(path.join(HERE, 'copy.json'), 'utf8'));

const LOGO_WHITE_SVG = fs.readFileSync(
  path.join(ROOT, 'docs/디자인/브랜드로고_정본_20261209/svg/synk-pulse-white.svg'),
  'utf8',
).trim().replace(/^<svg\b/, '<svg class="brand-logo" role="img" aria-label="SYNK PULSE"');

const LEAK_RE = /claude|chat ?gpt|\bgpt|codex|openai|gemini|typecast|타입캐스트|higgsfield|힉스필드|fable|페이블|아르곤|\bargon|comfy|minimax|seedance|\bkling|nano ?banana|지피티|클로드|제미나이|synk-vendor|\.tmp\/|SYNK-LoRA|[A-Z]:[\\/]Users/i;

const esc = (s) => String(s ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

function imgSrcFor(rel, offline) {
  if (!offline) return `/pulse/casting/${rel}`;
  const full = path.join(SHARED_MEDIA_ROOT, rel);
  if (!fs.existsSync(full)) throw new Error(`제안서 시안 그림을 찾을 수 없습니다: ${full}`);
  return 'data:image/webp;base64,' + fs.readFileSync(full).toString('base64');
}

// 시안 폴더의 Inter Tight는 굵은 한 벌(Bold) 라틴 부분 글꼴이라 번호, 라벨, 워드마크에만 쓴다.
const INTER_TIGHT_PATH = path.join(ROOT, 'docs/디자인/synk.im_두줄기_리디자인_20261208/시안/fonts/InterTight.woff2');

function fontCssFor(offline) {
  if (offline) {
    const b64 = brandFont.woff2().toString('base64');
    const rules = [`@font-face{font-family:'SUIT Variable';font-weight:100 900;font-display:swap;src:url(data:font/woff2;base64,${b64}) format('woff2');}`];
    if (fs.existsSync(INTER_TIGHT_PATH)) {
      const inter = fs.readFileSync(INTER_TIGHT_PATH).toString('base64');
      rules.push(`@font-face{font-family:'Inter Tight';font-weight:700;font-display:swap;src:url(data:font/woff2;base64,${inter}) format('woff2');}`);
    }
    return rules.join('\n');
  }
  return [
    `@font-face{font-family:'SUIT Variable';font-weight:100 900;font-display:swap;src:url(/pulse/casting/assets/fonts/SUIT-Variable.woff2) format('woff2');}`,
    `@font-face{font-family:'SYNK Latin';font-weight:400;font-display:swap;src:url(/pulse/casting/assets/fonts/SYNKLatin-Regular.woff2) format('woff2');}`,
    `@font-face{font-family:'SYNK Latin';font-weight:600;font-display:swap;src:url(/pulse/casting/assets/fonts/SYNKLatin-SemiBold.woff2) format('woff2');}`,
    `@font-face{font-family:'SYNK Latin';font-weight:700;font-display:swap;src:url(/pulse/casting/assets/fonts/SYNKLatin-Bold.woff2) format('woff2');}`,
  ].join('\n');
}

function renderHtml(c, { offline = false } = {}) {
  const ko = c.lang === 'ko';
  const qr = renderQrSvg(c.demoUrlFull, { dark: '#0a0a0a', light: '#ffffff', label: c.qrLabel, px: 120 });
  if (!qr.ok) throw new Error('QR SVG 생성 실패');
  const koUrl = 'https://synk.im/pulse/casting/proposal/';
  const enUrl = 'https://synk.im/en/pulse/casting/proposal/';
  const hreflang = `<link rel="canonical" href="${esc(c.canonical)}"><link rel="alternate" hreflang="ko" href="${koUrl}"><link rel="alternate" hreflang="en" href="${enUrl}"><link rel="alternate" hreflang="x-default" href="${koUrl}">`;
  const ogMeta = `<meta property="og:type" content="website"><meta property="og:url" content="${esc(c.canonical)}"><meta property="og:title" content="${esc(c.docTitle)}"><meta property="og:description" content="${esc(c.metaDesc)}"><meta property="og:image" content="https://synk.im/pulse/casting/assets/og.jpg"><meta name="twitter:card" content="summary_large_image">`;
  const favicon = offline ? '' : `<link rel="icon" href="/pulse/casting/assets/favicon-32.png">\n  <link rel="icon" type="image/svg+xml" href="/assets/v13/img/favicon.svg">`;

  const tracksHtml = c.tracks.map((t) => `
        <figure class="track">
          <div class="track-pic"><img src="${esc(imgSrcFor(t.img, offline))}" alt="${esc(t.alt)}" style="object-position:${esc(t.pos)}"></div>
          <figcaption>
            <span class="track-no">${esc(t.no)}</span>
            <h3>${esc(t.title)}</h3>
            <p>${esc(t.desc)}</p>
          </figcaption>
        </figure>`).join('');

  const handoverHtml = c.handover.map((h) => `
        <div class="ho-item">
          <span class="ho-code">${esc(h.code)}</span>
          <h3>${esc(h.title)}</h3>
          <p>${esc(h.desc)}</p>
        </div>`).join('');

  const perksHtml = c.perks.map((p) => `
        <li class="perk">
          <span class="perk-no">${esc(p.no)}</span>
          <div class="perk-t"><b>${esc(p.title)}</b><span>${esc(p.desc)}</span></div>
        </li>`).join('');

  const stepsHtml = c.steps.map((s) => `
        <li>
          <span class="st-no">${esc(s.no)}</span>
          <b>${esc(s.title)}</b>
          <span>${esc(s.desc)}</span>
        </li>`).join('');

  const toolbarHtml = offline ? '' : `
  <nav class="screen-bar" aria-label="${ko ? '제안서 도구 막대' : 'Proposal toolbar'}">
    <div class="sb-left">
      <a class="sb-link" href="${esc(c.toolbar.backHref)}">← ${esc(c.toolbar.back)}</a>
      <a class="sb-link" href="${esc(c.toolbar.demoHref)}">${esc(c.toolbar.demo)}</a>
    </div>
    <div class="sb-right">
      <a class="sb-lang" href="${esc(c.altHref)}" lang="${ko ? 'en' : 'ko'}" aria-label="${esc(c.altAria)}">${esc(c.altLabel)}</a>
      <a class="sb-btn line" href="${esc(c.toolbar.inqHref)}">${esc(c.toolbar.inq)}</a>
      <button type="button" class="sb-btn ink" id="btn-print">${esc(c.toolbar.print)}</button>
    </div>
  </nav>`;

  const printScript = offline ? '' : `<script>document.getElementById('btn-print')?.addEventListener('click',()=>window.print());</script>`;

  const html = `<!doctype html>
<html lang="${esc(c.lang)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="synk-visit-scope" content="excluded">
<title>${esc(c.docTitle)}</title>
<meta name="description" content="${esc(c.metaDesc)}">
${offline ? '' : hreflang + ogMeta}
${favicon}
<style>
${fontCssFor(offline)}
/* 새 홈 두 줄기 리디자인(나 판 검정 무대 + 라 판 흰 지면)의 순수 흑백 에디토리얼 결 */
:root{
  --ink:#0a0a0a;
  --stage:#0b0b0b;
  --paper:#ffffff;
  --line:rgba(10,10,10,.14);
  --line-dark:rgba(255,255,255,.14);
  --soft:#6b6b6b;
  --muted-dark:#a8a8a8;
  --kr:'SUIT Variable','SYNK Latin',-apple-system,BlinkMacSystemFont,'Apple SD Gothic Neo','Malgun Gothic',sans-serif;
  --lat:'SYNK Latin','Inter Tight','SUIT Variable',sans-serif;
  --sans:var(--kr);
}
*{box-sizing:border-box;margin:0;padding:0}
html{-webkit-print-color-adjust:exact;print-color-adjust:exact;-webkit-text-size-adjust:100%}
body{
  font-family:var(--sans);
  color:var(--ink);
  background:${offline ? 'var(--paper)' : '#f2f2f2'};
  line-height:1.45;
  -webkit-font-smoothing:antialiased;
  ${ko ? 'word-break:keep-all;overflow-wrap:break-word;' : ''}
}
a{color:inherit;text-decoration:none}
img{display:block;max-width:100%}
ul,ol{list-style:none}
:focus-visible{outline:2px solid currentColor;outline-offset:3px}

/* 화면 도구 막대: 새 홈 .stack .go 결의 흑백 단추 */
.screen-bar{
  position:sticky;top:12px;z-index:20;
  display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;
  max-width:210mm;margin:16px auto 14px;padding:8px 8px 8px 14px;
  background:rgba(255,255,255,.92);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);
  border:1px solid var(--line);border-radius:12px;
}
.sb-left,.sb-right{display:flex;flex-wrap:wrap;align-items:center;gap:6px}
.sb-link{font-size:13px;font-weight:600;letter-spacing:-.01em;color:var(--ink);padding:6px 8px;border-radius:8px;transition:opacity .2s}
.sb-link:hover{opacity:.55}
.sb-lang{
  display:inline-flex;align-items:center;justify-content:center;
  min-width:38px;height:36px;padding:0 10px;border-radius:8px;
  font:700 12px/1 var(--lat);letter-spacing:.06em;color:var(--ink);
  transition:opacity .2s;
}
.sb-lang:hover{opacity:.55}
.sb-btn{
  display:inline-flex;align-items:center;justify-content:center;
  height:36px;padding:0 16px;border-radius:8px;border:1px solid var(--ink);
  font:700 13px/1 var(--sans);letter-spacing:-.01em;white-space:nowrap;cursor:pointer;
  background:transparent;color:var(--ink);transition:background .25s,color .25s;
}
.sb-btn.ink{background:var(--stage);border-color:var(--stage);color:#fff}
.sb-btn.ink:hover{background:#2a2a2a;border-color:#2a2a2a}
.sb-btn.line:hover{background:var(--ink);color:#fff}

/* 한 장 */
.sheet{
  position:relative;
  width:210mm;
  min-height:297mm;
  margin:${offline ? '0 auto' : '0 auto 40px'};
  background:var(--paper);
  ${offline ? '' : 'box-shadow:0 18px 50px rgba(10,10,10,.10);'}
  display:flex;
  flex-direction:column;
  overflow:hidden;
}

/* 검정 무대(홈 나 판 .say) */
.mast{
  background:var(--stage);
  color:#fff;
  padding:5mm 10mm 0;
  text-align:center;
}
.mast-top{
  display:flex;align-items:center;justify-content:space-between;gap:12px;
  text-align:left;
}
.brand-logo{height:13px;width:auto;display:block}
.mast-meta{
  font:600 6.6pt/1 var(--lat);
  letter-spacing:.16em;
  color:var(--muted-dark);
  text-transform:uppercase;
}
.mast h1{
  margin-top:${ko ? '5.4mm' : '5.2mm'};
  font-size:${ko ? '19.5pt' : '18.4pt'};
  line-height:1.16;
  letter-spacing:-0.045em;
  color:#fff;
}
.mast h1>span{display:block}
.mast h1 .l1{font-weight:300}
.mast h1 .l2{font-weight:700;letter-spacing:-0.045em}
.mast-sub{
  max-width:${ko ? '158mm' : '172mm'};
  margin:2.6mm auto 0;
  font-size:${ko ? '8pt' : '7.9pt'};
  font-weight:400;
  line-height:1.5;
  letter-spacing:-0.01em;
  color:var(--muted-dark);
  text-wrap:balance;
}

/* 세 가지 전속 제작 방식: 홈 .reel 둥근 사진 띠 */
.reel-head{
  display:flex;align-items:baseline;justify-content:space-between;gap:6mm;
  margin-top:4.2mm;
  text-align:left;
}
.reel-head .k{
  font:600 6.4pt/1.2 var(--lat);letter-spacing:.14em;color:var(--muted-dark);white-space:nowrap;
}
.reel-head h2{
  font-size:8.4pt;font-weight:600;letter-spacing:-0.02em;color:#fff;text-align:right;
}
.reel{
  display:grid;
  grid-template-columns:repeat(3,minmax(0,1fr));
  gap:3mm;
  margin-top:2mm;
  text-align:left;
}
.track-pic{
  aspect-ratio:16 / 9;
  border-radius:6px;
  outline:1px solid rgba(255,255,255,.12);
  outline-offset:-1px;
  overflow:hidden;
  background:#161616;
}
.track-pic img{width:100%;height:100%;object-fit:cover}
.track figcaption{padding-top:1.8mm}
.track-no{
  display:block;
  font:600 6.4pt/1 var(--lat);letter-spacing:.1em;color:var(--muted-dark);
  margin-bottom:.9mm;
}
.track h3{
  font-size:8.7pt;font-weight:700;line-height:1.25;letter-spacing:-0.025em;color:#fff;
  margin-bottom:.9mm;
}
.track p{
  font-size:${ko ? '7.1pt' : '7pt'};line-height:1.44;color:var(--muted-dark);
  word-break:keep-all;
}

.trust-row{
  display:flex;flex-wrap:wrap;justify-content:center;align-items:center;
  margin-top:3.4mm;padding:2.5mm 0 2.7mm;
  border-top:1px solid var(--line-dark);
}
.trust-row li{
  font-size:7.2pt;font-weight:500;letter-spacing:-0.01em;color:#f2f2f2;
  padding:0 4.2mm;
}
.trust-row li+li{border-left:1px solid rgba(255,255,255,.22)}

/* 흰 지면(엔터테인먼트 라 판) */
.body{
  padding:4.2mm 10mm 0;
  display:flex;
  flex-direction:column;
  gap:3.4mm;
  flex:1;
}
.sec-k{
  font:600 6.4pt/1.2 var(--lat);
  letter-spacing:.14em;
  color:var(--soft);
  margin-bottom:.8mm;
}
.sec-h{
  font-size:10.2pt;
  font-weight:700;
  line-height:1.3;
  letter-spacing:-0.03em;
  color:var(--ink);
  margin-bottom:1.9mm;
}

/* 02 원본 자산 인도: ent.html .row.on 반전 검정 띠 */
.handover{
  background:var(--ink);
  color:#fff;
  padding:3.2mm 5mm 3.4mm;
}
.handover .sec-k{color:var(--muted-dark)}
.handover .sec-h{color:#fff;font-size:9.6pt;margin-bottom:2.4mm}
.ho-grid{
  display:grid;
  grid-template-columns:repeat(3,minmax(0,1fr));
  gap:5mm;
  border-top:1px solid var(--line-dark);
  padding-top:2.4mm;
}
.ho-code{
  display:block;
  font:700 11.5pt/1 var(--lat);
  letter-spacing:-0.02em;
  color:#fff;
  margin-bottom:1.2mm;
}
.ho-item h3{
  font-size:8.4pt;font-weight:700;letter-spacing:-0.025em;color:#fff;margin-bottom:.9mm;
}
.ho-item p{
  font-size:${ko ? '7.05pt' : '6.95pt'};line-height:1.42;color:#b8b8b8;
}

/* 03 10가지 브랜드 팩: 스위스 헤어라인 2열 */
.perks-grid{
  display:grid;
  grid-template-columns:repeat(2,minmax(0,1fr));
  column-gap:7mm;
  border-bottom:1px solid var(--line);
}
.perk{
  display:flex;align-items:baseline;gap:2.4mm;
  padding:.9mm 0 .95mm;
  border-top:1px solid var(--line);
}
.perk-no{
  flex:none;width:6mm;
  font:700 7.6pt/1.2 var(--lat);
  letter-spacing:-0.01em;
  color:var(--ink);
}
.perk-t{min-width:0}
.perk-t b{
  display:block;
  font-size:8.2pt;font-weight:700;line-height:1.3;letter-spacing:-0.025em;color:var(--ink);
}
.perk-t span{
  display:block;
  margin-top:0;
  font-size:${ko ? '6.95pt' : '6.85pt'};line-height:1.38;color:#555555;
}

/* 04 진행 절차 */
.steps{
  display:grid;
  grid-template-columns:repeat(4,minmax(0,1fr));
  gap:4mm;
  margin-top:.6mm;
}
.steps li{
  border-top:1.5px solid var(--ink);
  padding-top:1.6mm;
}
.st-no{
  display:block;
  font:700 9pt/1 var(--lat);
  letter-spacing:-0.01em;
  color:var(--ink);
  margin-bottom:1mm;
}
.steps b{
  display:block;
  font-size:8.2pt;font-weight:700;line-height:1.3;letter-spacing:-0.025em;margin-bottom:.6mm;
}
.steps span{
  display:block;
  font-size:${ko ? '6.95pt' : '6.85pt'};line-height:1.42;color:#555555;
}

/* 바닥: base.css .foot 결 */
.foot{
  margin-top:auto;
  padding-top:3.4mm;
  border-top:1px solid var(--line);
  display:flex;
  align-items:flex-start;
  justify-content:space-between;
  gap:8mm;
}
.foot-l{min-width:0;flex:1}
.foot .ask{
  font-size:12.5pt;font-weight:700;line-height:1.25;letter-spacing:-0.02em;color:var(--ink);
}
.foot .ask a{font-weight:500;margin-left:2.4mm}
.foot-sub{
  margin-top:1.2mm;
  font-size:7.3pt;line-height:1.45;color:#444444;
}
.foot-links{
  display:flex;flex-wrap:wrap;gap:1mm 5mm;
  margin-top:1.6mm;
  font-size:7.3pt;font-weight:600;color:var(--ink);
}
.foot-links a{border-bottom:1px solid var(--line);padding-bottom:.3mm;transition:border-color .2s}
.foot-links a:hover{border-bottom-color:var(--ink)}
.foot-copy{
  margin-top:1.6mm;
  font:500 6.6pt/1.2 var(--lat);letter-spacing:.02em;color:var(--soft);
}
.qr-card{
  display:flex;align-items:center;gap:3mm;flex:none;
  padding:1.6mm 3.2mm 1.6mm 1.6mm;
  border:1px solid var(--line);
  background:var(--paper);
}
.qr-card svg{width:17mm;height:17mm;display:block;flex:none}
.qr-cap{
  font-size:7pt;font-weight:600;line-height:1.45;letter-spacing:-0.01em;color:var(--ink);
  white-space:pre-line;max-width:30mm;
}

/* 하단 시그니처 워드마크: 글자 잘림 없이 온전히 보이게 마감 */
.word-band{
  display:flex;
  align-items:baseline;
  justify-content:space-between;
  gap:6mm;
  margin:1.8mm 10mm 4.2mm;
  flex:none;
}
.word{
  font-family:var(--lat);
  font-weight:700;
  font-size:15.5mm;
  line-height:.95;
  letter-spacing:-0.055em;
  white-space:nowrap;
  color:var(--ink);
}
.word-loc{
  font:600 7pt/1 var(--lat);
  letter-spacing:.12em;
  color:var(--soft);
  text-transform:uppercase;
  white-space:nowrap;
}

@page{
  size:A4 portrait;
  margin:0;
}
@media print{
  html,body{background:#ffffff!important}
  .screen-bar{display:none!important}
  .sheet{
    width:210mm;
    height:297mm;
    min-height:297mm;
    margin:0;
    box-shadow:none;
    page-break-after:avoid;
  }
}
@media screen and (max-width:780px){
  body{background:var(--paper)}
  .screen-bar{top:0;margin:0;border-radius:0;border-left:0;border-right:0;border-top:0}
  .sheet{width:100%;min-height:auto;margin:0;box-shadow:none}
  .mast{padding:24px 20px 0}
  .mast h1{margin-top:44px;font-size:clamp(22px,6.6vw,34px)}
  .mast-sub{font-size:14px;margin-top:18px}
  .reel-head{flex-direction:column;align-items:flex-start;gap:6px;margin-top:40px}
  .reel-head h2{text-align:left;font-size:15px}
  .reel{grid-template-columns:1fr;gap:24px;margin-top:16px}
  .track h3{font-size:16px}
  .track p{font-size:13.5px}
  .trust-row{flex-direction:column;align-items:flex-start;gap:8px;margin-top:32px;padding:18px 0 22px}
  .trust-row li{padding:0;font-size:13px}
  .trust-row li+li{border-left:0}
  .body{padding:32px 20px 0;gap:36px}
  .sec-h{font-size:18px}
  .handover{margin:0 -20px;padding:28px 20px}
  .handover .sec-h{font-size:17px}
  .ho-grid,.perks-grid,.steps{grid-template-columns:1fr;gap:18px}
  .perks-grid{gap:0}
  .perk{padding:12px 0}
  .perk-no{width:28px;font-size:13px}
  .perk-t b,.steps b,.ho-item h3{font-size:15px}
  .perk-t span,.steps span,.ho-item p{font-size:13px}
  .foot{flex-direction:column;gap:20px;padding-top:28px}
  .foot .ask{font-size:19px}
  .foot .ask a{display:block;margin:6px 0 0}
  .foot-sub,.foot-links{font-size:13px}
  .word-band{margin:24px 20px 28px}
  .word{font-size:46px}
  .word-loc{font-size:11px}
}
</style>
</head>
<body>
${toolbarHtml}
<main class="sheet">
  <header class="mast">
    <div class="mast-top">
      ${LOGO_WHITE_SVG}
      <p class="mast-meta">${esc(c.eyebrow)}</p>
    </div>
    <h1><span class="l1">${esc(c.headlineLight)}</span> <span class="l2">${esc(c.headlineBold)}</span></h1>
    <p class="mast-sub">${esc(c.sub)}</p>

    <section aria-labelledby="sec-tracks">
      <div class="reel-head">
        <p class="k">${esc(c.tracksK)}</p>
        <h2 id="sec-tracks">${esc(c.tracksH)}</h2>
      </div>
      <div class="reel">${tracksHtml}
      </div>
    </section>

    <ul class="trust-row">
      ${c.trust.map((x) => `<li>${esc(x)}</li>`).join('')}
    </ul>
  </header>

  <div class="body">
    <section class="handover" aria-labelledby="sec-handover">
      <p class="sec-k">${esc(c.handoverK)}</p>
      <h2 class="sec-h" id="sec-handover">${esc(c.handoverH)}</h2>
      <div class="ho-grid">${handoverHtml}
      </div>
    </section>

    <section aria-labelledby="sec-perks">
      <p class="sec-k">${esc(c.perksK)}</p>
      <h2 class="sec-h" id="sec-perks">${esc(c.perksH)}</h2>
      <ul class="perks-grid">${perksHtml}
      </ul>
    </section>

    <section aria-labelledby="sec-steps">
      <p class="sec-k" id="sec-steps">${esc(c.stepsK)}</p>
      <ol class="steps">${stepsHtml}
      </ol>
    </section>

    <footer class="foot">
      <div class="foot-l">
        <p class="ask"><strong>${esc(c.footerAsk)}</strong><a href="mailto:${esc(c.contactEmail)}">${esc(c.contactEmail)}</a></p>
        <p class="foot-sub">${esc(c.footerSub)}</p>
        <div class="foot-links">
          <a href="${esc(c.demoUrlFull)}">${esc(c.demoUrlText)}</a>
          <a href="${esc(c.studioUrlFull)}">${esc(c.studioUrlText)}</a>
        </div>
        <p class="foot-copy">${esc(c.footerCopy)}</p>
      </div>
      <div class="qr-card">
        ${qr.svg}
        <p class="qr-cap">${esc(c.qrCaption)}</p>
      </div>
    </footer>
  </div>
  <div class="word-band" aria-hidden="true"><div class="word">synk</div><p class="word-loc">${esc(c.location)}</p></div>
</main>
${printScript}
</body>
</html>
`;


  const leak = html.replace(/data:[^;]+;base64,[A-Za-z0-9+/=]+/g, 'data:inline').match(LEAK_RE);
  if (leak) throw new Error(`제안서(${c.lang})에 금지된 도구 이름 또는 로컬 경로가 포함되었습니다: ${leak[0]}`);
  return html.replace(/\r\n/g, '\n');
}

async function generatePdfsAndPreviews(archiveDir, previewDir) {
  const { chromium } = require('playwright');
  fs.mkdirSync(archiveDir, { recursive: true });
  if (previewDir) fs.mkdirSync(previewDir, { recursive: true });
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const targets = [
      { lang: 'ko', pdfName: 'SYNK_PULSE_브랜드전속제작_제안서_KO.pdf', htmlName: 'SYNK_PULSE_브랜드전속제작_제안서_KO.html' },
      { lang: 'en', pdfName: 'SYNK_PULSE_Bespoke_Production_Proposal_EN.pdf', htmlName: 'SYNK_PULSE_Bespoke_Production_Proposal_EN.html' },
    ];
    for (const t of targets) {
      const offlineHtml = renderHtml(COPY[t.lang], { offline: true });
      const htmlPath = path.join(archiveDir, t.htmlName);
      fs.writeFileSync(htmlPath, offlineHtml, 'utf8');

      const page = await browser.newPage({ viewport: { width: 794, height: 1123 }, deviceScaleFactor: 2 });
      await page.setContent(offlineHtml, { waitUntil: 'load' });
      await page.evaluate(() => document.fonts.ready);
      const metrics = await page.evaluate(() => {
        const sheet = document.querySelector('.sheet');
        const r = sheet.getBoundingClientRect();
        const broken = [...document.images].filter((i) => !i.complete || i.naturalWidth === 0).length;
        return { width: Math.round(r.width), height: Math.round(r.height), scrollH: Math.round(sheet.scrollHeight), broken };
      });
      console.log(`[PDF ${t.lang.toUpperCase()}] metrics:`, metrics);
      if (metrics.broken > 0) throw new Error(`${t.lang} 오프라인 제안서에 깨진 그림이 있습니다`);
      if (metrics.scrollH > 1124) throw new Error(`${t.lang} 제안서 높이가 A4 1페이지(1123px)를 넘습니다: ${metrics.scrollH}px`);

      const pdfPath = path.join(archiveDir, t.pdfName);
      await page.pdf({
        path: pdfPath,
        format: 'A4',
        printBackground: true,
        margin: { top: '0mm', right: '0mm', bottom: '0mm', left: '0mm' },
      });
      const pdfBytes = fs.readFileSync(pdfPath);
      const pageCount = (pdfBytes.toString('latin1').match(/\/Type\s*\/Page\b/g) || []).length;
      console.log(`[PDF ${t.lang.toUpperCase()}] saved: ${pdfPath} (${(pdfBytes.length / 1024).toFixed(1)} KB, pages=${pageCount})`);
      if (pageCount !== 1) throw new Error(`${t.lang} PDF가 1페이지가 아닙니다: ${pageCount}페이지`);

      if (previewDir) {
        const pngPath = path.join(previewDir, `proposal-${t.lang}.png`);
        await page.locator('.sheet').screenshot({ path: pngPath });
        console.log(`[PREVIEW ${t.lang.toUpperCase()}] ${pngPath}`);
      }
      await page.close();
    }
  } finally {
    await browser.close();
  }
}

async function main() {
  const args = process.argv.slice(2);
  const wantPdf = args.includes('--pdf');
  const archiveIdx = args.indexOf('--archive');
  const archiveDir = archiveIdx >= 0 ? args[archiveIdx + 1] : path.join(ROOT, '.tmp/proposal-archive');
  const previewIdx = args.indexOf('--preview');
  const previewDir = previewIdx >= 0 ? args[previewIdx + 1] : '';

  const koWeb = renderHtml(COPY.ko, { offline: false });
  const enWeb = renderHtml(COPY.en, { offline: false });
  const distDir = path.join(HERE, 'dist');
  fs.mkdirSync(distDir, { recursive: true });
  fs.writeFileSync(path.join(distDir, 'proposal-ko.html'), koWeb, 'utf8');
  fs.writeFileSync(path.join(distDir, 'proposal-en.html'), enWeb, 'utf8');
  console.log(`Built web proposals: dist/proposal-ko.html (${koWeb.length}B), dist/proposal-en.html (${enWeb.length}B)`);

  if (wantPdf) {
    await generatePdfsAndPreviews(archiveDir, previewDir);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
