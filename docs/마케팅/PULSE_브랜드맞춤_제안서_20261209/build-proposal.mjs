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

function fontCssFor(offline) {
  if (offline) {
    const b64 = brandFont.woff2().toString('base64');
    return `@font-face{font-family:'SUIT Variable';font-weight:100 900;font-display:swap;src:url(data:font/woff2;base64,${b64}) format('woff2');}`;
  }
  return [
    `@font-face{font-family:'SUIT Variable';font-weight:100 900;font-display:swap;src:url(/pulse/casting/assets/fonts/SUIT-Variable.woff2) format('woff2');}`,
    `@font-face{font-family:'SYNK Latin';font-weight:400 700;font-display:swap;src:url(/pulse/casting/assets/fonts/SYNKLatin-Regular.woff2) format('woff2');}`,
  ].join('\n');
}

function renderHtml(c, { offline = false } = {}) {
  const qr = renderQrSvg(c.demoUrlFull, { dark: '#0D0E12', light: '#FFFFFF', label: c.qrLabel, px: 120 });
  if (!qr.ok) throw new Error('QR SVG 생성 실패');
  const koUrl = 'https://synk.im/pulse/casting/proposal/';
  const enUrl = 'https://synk.im/en/pulse/casting/proposal/';
  const hreflang = `<link rel="canonical" href="${esc(c.canonical)}"><link rel="alternate" hreflang="ko" href="${koUrl}"><link rel="alternate" hreflang="en" href="${enUrl}"><link rel="alternate" hreflang="x-default" href="${koUrl}">`;
  const ogMeta = `<meta property="og:type" content="website"><meta property="og:url" content="${esc(c.canonical)}"><meta property="og:title" content="${esc(c.docTitle)}"><meta property="og:description" content="${esc(c.metaDesc)}"><meta property="og:image" content="https://synk.im/pulse/casting/assets/og.jpg"><meta name="twitter:card" content="summary_large_image">`;
  const favicon = offline ? '' : `<link rel="icon" href="/pulse/casting/assets/favicon-32.png">`;

  const tracksHtml = c.tracks.map((t) => `
      <article class="track">
        <div class="track-pic"><img src="${esc(imgSrcFor(t.img, offline))}" alt="${esc(t.alt)}" style="object-position:${esc(t.pos)}"></div>
        <div class="track-body">
          <p class="track-no">${esc(t.no)}</p>
          <h3>${esc(t.title)}</h3>
          <p>${esc(t.desc)}</p>
        </div>
      </article>`).join('');

  const handoverHtml = c.handover.map((h) => `
      <div class="ho-item">
        <span class="ho-code">${esc(h.code)}</span>
        <div>
          <h3>${esc(h.title)}</h3>
          <p>${esc(h.desc)}</p>
        </div>
      </div>`).join('');

  const perksHtml = c.perks.map((p) => `
      <div class="perk">
        <span class="perk-no">${esc(p.no)}</span>
        <div class="perk-t"><b>${esc(p.title)}</b><span>${esc(p.desc)}</span></div>
      </div>`).join('');

  const stepsHtml = c.steps.map((s) => `
      <li>
        <span class="st-no">${esc(s.no)}</span>
        <b>${esc(s.title)}</b>
        <span>${esc(s.desc)}</span>
      </li>`).join('');

  const toolbarHtml = offline ? '' : `
  <nav class="screen-bar" aria-label="${c.lang === 'ko' ? '제안서 도구 막대' : 'Proposal toolbar'}">
    <div class="sb-left">
      <a class="sb-link" href="${esc(c.toolbar.backHref)}">← ${esc(c.toolbar.back)}</a>
      <a class="sb-link" href="${esc(c.toolbar.demoHref)}">${esc(c.toolbar.demo)}</a>
    </div>
    <div class="sb-right">
      <a class="sb-lang" href="${esc(c.altHref)}" lang="${c.lang === 'ko' ? 'en' : 'ko'}" aria-label="${esc(c.altAria)}">${esc(c.altLabel)}</a>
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
:root{
  --ink:#0D0E12;
  --ink-2:#3C3E44;
  --ink-3:#5E616B;
  --paper:#FFFFFF;
  --desk:#EAEAE4;
  --surface:#F5F5F1;
  --hair:#DFDFD9;
  --hair-strong:#1A1C22;
  --accent:#B8324F;
  --sans:'SUIT Variable','SYNK Latin',-apple-system,BlinkMacSystemFont,'Apple SD Gothic Neo','Malgun Gothic',sans-serif;
  --lat:'SYNK Latin','SUIT Variable',sans-serif;
}
*{box-sizing:border-box;margin:0;padding:0}
html{-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{
  font-family:var(--sans);
  color:var(--ink);
  background:${offline ? '#FFFFFF' : 'var(--desk)'};
  line-height:1.45;
  -webkit-font-smoothing:antialiased;
  ${c.lang === 'ko' ? 'word-break:keep-all;overflow-wrap:break-word;' : ''}
}
a{color:inherit;text-decoration:none}
.screen-bar{
  position:sticky;top:0;z-index:20;
  display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;
  max-width:210mm;margin:14px auto 12px;padding:10px 16px;
  background:rgba(255,255,255,.94);backdrop-filter:blur(8px);
  border:1px solid #D5D5CE;box-shadow:0 4px 18px rgba(13,14,18,.06);
}
.sb-left,.sb-right{display:flex;flex-wrap:wrap;align-items:center;gap:10px}
.sb-link{font-size:13px;font-weight:600;color:var(--ink-2);padding:4px 6px}
.sb-link:hover{color:var(--ink);text-decoration:underline}
.sb-lang{
  display:inline-flex;align-items:center;justify-content:center;
  min-width:34px;height:32px;padding:0 8px;
  border:1px solid var(--hair);font-size:12px;font-weight:700;letter-spacing:.06em;
}
.sb-lang:hover{border-color:var(--ink)}
.sb-btn{
  display:inline-flex;align-items:center;justify-content:center;
  height:34px;padding:0 14px;border:1px solid var(--ink);
  font:600 12.5px/1 var(--sans);cursor:pointer;background:transparent;color:var(--ink);
}
.sb-btn.ink{background:var(--ink);color:#FFFFFF}
.sb-btn.ink:hover{background:#23252E}
.sb-btn.line:hover{background:var(--surface)}

.sheet{
  width:210mm;
  min-height:297mm;
  margin:${offline ? '0 auto' : '0 auto 36px'};
  background:var(--paper);
  ${offline ? '' : 'box-shadow:0 14px 44px rgba(13,14,18,.12);'}
  display:flex;
  flex-direction:column;
  overflow:hidden;
}

/* Masthead */
.mast{
  background:var(--ink);
  color:#FFFFFF;
  padding:6mm 10mm 5.2mm;
}
.mast-top{
  display:flex;align-items:center;justify-content:space-between;gap:12px;
  margin-bottom:3mm;
}
.brand-logo{height:15px;width:auto;display:block}
.mast-meta{
  font:600 8px/1.2 var(--lat);
  letter-spacing:.14em;
  color:#B7B9C0;
  text-transform:uppercase;
}
.mast h1{
  font-size:${c.lang === 'ko' ? '16pt' : '15.2pt'};
  font-weight:700;
  line-height:1.25;
  letter-spacing:-0.03em;
  white-space:pre-line;
  margin-bottom:2mm;
}
.mast-sub{
  font-size:${c.lang === 'ko' ? '8.2pt' : '8pt'};
  line-height:1.46;
  color:#D2D4DA;
  max-width:186mm;
}
.trust-row{
  display:flex;flex-wrap:wrap;gap:4px 14px;
  margin-top:3mm;padding-top:2.4mm;
  border-top:1px solid rgba(255,255,255,.16);
  list-style:none;
}
.trust-row li{
  display:inline-flex;align-items:center;gap:5px;
  font-size:7.6pt;font-weight:600;color:#F2F2EE;
}
.trust-row li::before{
  content:"";width:4.5px;height:4.5px;background:#E65C78;flex:none;
}

/* Body container */
.body{
  padding:4.8mm 10mm 5mm;
  display:flex;
  flex-direction:column;
  gap:3.6mm;
  flex:1;
}
.sec-k{
  font:700 6.9pt/1.15 var(--lat);
  letter-spacing:.13em;
  color:var(--ink-3);
  margin-bottom:.8mm;
}
.sec-h{
  font-size:10pt;
  font-weight:700;
  letter-spacing:-0.02em;
  color:var(--ink);
  margin-bottom:2mm;
}

/* 01 Tracks */
.tracks{
  display:grid;
  grid-template-columns:repeat(3,minmax(0,1fr));
  gap:2.8mm;
}
.track{
  border:1px solid var(--hair);
  background:var(--paper);
  display:flex;
  flex-direction:column;
}
.track-pic{
  width:100%;
  aspect-ratio:2 / 1;
  overflow:hidden;
  background:#141519;
}
.track-pic img{
  width:100%;height:100%;object-fit:cover;display:block;
}
.track-body{
  padding:2mm 2.5mm 2.2mm;
}
.track-no{
  font:700 7pt/1 var(--lat);
  letter-spacing:.1em;
  color:var(--accent);
  margin-bottom:.7mm;
}
.track-body h3{
  font-size:8.6pt;font-weight:700;letter-spacing:-0.02em;margin-bottom:.8mm;
}
.track-body p{
  font-size:7.2pt;line-height:1.38;color:var(--ink-2);
}

/* 02 Core Asset Handover */
.handover-box{
  background:var(--surface);
  border:1px solid var(--hair);
  border-left:3px solid var(--ink);
  padding:2.8mm 3.8mm 3mm;
}
.handover-box .sec-h{
  margin-bottom:1.8mm;
  font-size:9.5pt;
}
.ho-grid{
  display:grid;
  grid-template-columns:repeat(3,minmax(0,1fr));
  gap:3mm;
}
.ho-item{
  display:flex;align-items:flex-start;gap:2mm;
}
.ho-code{
  display:inline-flex;align-items:center;justify-content:center;
  width:16px;height:16px;flex:none;
  background:var(--ink);color:#FFFFFF;
  font:700 7.4pt/1 var(--lat);
  margin-top:1px;
}
.ho-item h3{
  font-size:8.1pt;font-weight:700;letter-spacing:-0.02em;margin-bottom:.6mm;
}
.ho-item p{
  font-size:7.1pt;line-height:1.35;color:var(--ink-2);
}

/* 03 10 Perks */
.perks-grid{
  display:grid;
  grid-template-columns:repeat(2,minmax(0,1fr));
  gap:.8mm 3.6mm;
}
.perk{
  display:flex;align-items:flex-start;gap:2mm;
  padding:1.15mm 0;
  border-bottom:1px solid #EAEAE4;
}
.perk-no{
  font:700 7.2pt/1.3 var(--lat);
  color:var(--ink-3);
  min-width:15px;
}
.perk-t{min-width:0}
.perk-t b{
  display:block;
  font-size:8pt;font-weight:700;letter-spacing:-0.015em;color:var(--ink);
  margin-bottom:.25mm;
}
.perk-t span{
  display:block;
  font-size:7.05pt;line-height:1.32;color:var(--ink-2);
}

/* 04 Process */
.steps{
  display:grid;
  grid-template-columns:repeat(4,minmax(0,1fr));
  gap:2.4mm;
  list-style:none;
}
.steps li{
  border-top:1.5px solid var(--ink);
  padding-top:1.4mm;
}
.st-no{
  display:inline-block;
  font:700 7pt/1 var(--lat);
  color:var(--accent);
  letter-spacing:.08em;
  margin-bottom:.5mm;
}
.steps b{
  display:block;
  font-size:8pt;font-weight:700;letter-spacing:-0.02em;margin-bottom:.4mm;
}
.steps span{
  display:block;
  font-size:6.9pt;line-height:1.32;color:var(--ink-2);
}

/* Footer + QR */
.foot{
  margin-top:auto;
  padding-top:2.8mm;
  border-top:1.5px solid var(--ink);
  display:flex;
  align-items:center;
  justify-content:space-between;
  gap:5mm;
}
.foot-l{min-width:0;flex:1}
.foot-h{
  font-size:9.4pt;font-weight:700;letter-spacing:-0.02em;margin-bottom:.8mm;
}
.foot-sub{
  font-size:7.4pt;color:var(--ink-2);margin-bottom:2mm;
}
.foot-links{
  display:flex;flex-wrap:wrap;gap:4px 12px;
  font-size:7.7pt;font-weight:600;color:var(--ink);
}
.foot-links a{border-bottom:1px solid #C8C8C0;padding-bottom:1px}
.foot-links a:hover{border-bottom-color:var(--ink)}
.qr-card{
  display:flex;align-items:center;gap:2.4mm;flex:none;
  padding:1.6mm 2.4mm 1.6mm 1.6mm;
  border:1px solid var(--hair);
  background:var(--surface);
}
.qr-card svg{
  width:18mm;height:18mm;display:block;flex:none;
  border:1px solid #E2E2DC;
}
.qr-cap{
  font-size:7pt;font-weight:700;line-height:1.34;color:var(--ink);
  white-space:pre-line;max-width:26mm;
}

@page{
  size:A4 portrait;
  margin:0;
}
@media print{
  html,body{background:#FFFFFF!important}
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
  body{background:#FFFFFF}
  .screen-bar{margin:0;border-left:0;border-right:0;border-top:0;box-shadow:none}
  .sheet{width:100%;min-height:auto;margin:0;box-shadow:none}
  .mast{padding:24px 18px 20px}
  .body{padding:20px 18px 24px;gap:22px}
  .tracks,.ho-grid,.perks-grid,.steps{grid-template-columns:1fr;gap:12px}
  .foot{flex-direction:column;align-items:flex-start}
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
    <h1>${esc(c.headline)}</h1>
    <p class="mast-sub">${esc(c.sub)}</p>
    <ul class="trust-row">
      ${c.trust.map((x) => `<li>${esc(x)}</li>`).join('')}
    </ul>
  </header>

  <div class="body">
    <section aria-labelledby="sec-tracks">
      <p class="sec-k">${esc(c.tracksK)}</p>
      <h2 class="sec-h" id="sec-tracks">${esc(c.tracksH)}</h2>
      <div class="tracks">${tracksHtml}</div>
    </section>

    <section class="handover-box" aria-labelledby="sec-handover">
      <p class="sec-k">${esc(c.handoverK)}</p>
      <h2 class="sec-h" id="sec-handover">${esc(c.handoverH)}</h2>
      <div class="ho-grid">${handoverHtml}</div>
    </section>

    <section aria-labelledby="sec-perks">
      <p class="sec-k">${esc(c.perksK)}</p>
      <h2 class="sec-h" id="sec-perks">${esc(c.perksH)}</h2>
      <div class="perks-grid">${perksHtml}</div>
    </section>

    <section aria-labelledby="sec-steps">
      <p class="sec-k">${esc(c.stepsK)}</p>
      <ol class="steps" id="sec-steps">${stepsHtml}</ol>
    </section>

    <footer class="foot">
      <div class="foot-l">
        <p class="foot-h">${esc(c.footerTitle)}</p>
        <p class="foot-sub">${esc(c.footerSub)}</p>
        <div class="foot-links">
          <a href="mailto:${esc(c.contactEmail)}">${esc(c.contactEmail)}</a>
          <a href="${esc(c.demoUrlFull)}">${esc(c.demoUrlText)}</a>
          <a href="${esc(c.studioUrlFull)}">${esc(c.studioUrlText)}</a>
        </div>
      </div>
      <div class="qr-card">
        ${qr.svg}
        <p class="qr-cap">${esc(c.qrCaption)}</p>
      </div>
    </footer>
  </div>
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
