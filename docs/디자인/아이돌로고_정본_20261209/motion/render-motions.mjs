#!/usr/bin/env node
// SYNK ENTERTAINMENT NOCTIN(N7) · RIVET(R5) 3초 공식 투명 알파 로고 엔딩 모션 생성기 (48fps · 9:16 & 16:9)
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CANON = path.resolve(HERE, '..');
const REPO = path.resolve(CANON, '..', '..', '..');
const SVG_DIR = path.join(CANON, 'svg');
const OUT_LOCAL = HERE;
const OUT_ARCHIVE = path.resolve(REPO, '..', 'SYNK-보관함', '디자인', '아이돌로고_정본_20261209', 'motion');
const TMP_ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-idol-motion-'));

const require = createRequire(path.join(REPO, 'package.json'));
const { chromium } = require('playwright');

const FPS = 48;
const DURATION_SEC = 3.0;
const TOTAL_FRAMES = Math.round(FPS * DURATION_SEC);

function readSvgDataUri(filename) {
  const raw = fs.readFileSync(path.join(SVG_DIR, filename), 'utf8');
  return 'data:image/svg+xml;base64,' + Buffer.from(raw, 'utf8').toString('base64');
}

const ASSETS = {
  noctin: {
    sym: readSvgDataUri('noctin-symbol-white.svg'),
    wm: readSvgDataUri('noctin-wordmark-white.svg'),
    symRatio: 1.0,
    wmRatio: 405.01 / 128.0,
    previewBg: '#07090f',
    style: 'noctin',
  },
  rivet: {
    sym: readSvgDataUri('rivet-symbol-white.svg'),
    wm: readSvgDataUri('rivet-wordmark-white.svg'),
    symRatio: 1.0,
    wmRatio: 415.81 / 128.0,
    previewBg: '#0a0a0c',
    style: 'rivet',
  },
};

function buildHtml(teamKey, width, height, variant) {
  const a = ASSETS[teamKey];
  const isVertical = variant === '9x16';
  const symH = isVertical ? 128 : 176;
  const symW = Math.round(symH * a.symRatio);
  const wmH = isVertical ? (teamKey === 'noctin' ? 104 : 102) : (teamKey === 'noctin' ? 142 : 138);
  const wmW = Math.round(wmH * a.wmRatio);
  const gap = isVertical ? 22 : 30;
  const centerY = isVertical ? 388 : Math.round(height / 2);

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { width: ${width}px; height: ${height}px; overflow: hidden; background: transparent !important; }
  .stage { position: relative; width: ${width}px; height: ${height}px; background: transparent; }
  .lockup { position: absolute; left: 50%; top: ${centerY}px; transform: translate(-50%, -50%); display: flex; align-items: center; gap: ${gap}px; will-change: transform, opacity; }
  .sym-wrap { position: relative; width: ${symW}px; height: ${symH}px; flex: none; overflow: visible; }
  .sym-img, .wm-img { display: block; width: 100%; height: 100%; object-fit: contain; will-change: transform, opacity, clip-path; }
  .wm-wrap { position: relative; width: ${wmW}px; height: ${wmH}px; flex: none; overflow: hidden; }
  .blade-line { position: absolute; pointer-events: none; background: #ffffff; will-change: transform, opacity; }
</style>
</head>
<body>
  <div class="stage">
    <div class="lockup" id="lockup">
      <div class="sym-wrap"><img class="sym-img" id="symImg" src="${a.sym}" alt=""><div class="blade-line" id="bladeLine"></div></div>
      <div class="wm-wrap"><img class="wm-img" id="wmImg" src="${a.wm}" alt=""></div>
    </div>
  </div>
<script>
  const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
  const prog = (t, a, b) => clamp((t - a) / (b - a));
  const easeOutExpo = (x) => (x >= 1 ? 1 : 1 - Math.pow(2, -10 * x));
  const easeOutQuint = (x) => 1 - Math.pow(1 - x, 5);
  const easeInCubic = (x) => x * x * x;
  const lockup = document.getElementById('lockup');
  const symImg = document.getElementById('symImg');
  const wmImg = document.getElementById('wmImg');
  const blade = document.getElementById('bladeLine');
  const style = '${a.style}';

  window.renderFrame = function(frame) {
    const t = frame / ${FPS};
    const fadeOut = 1 - easeInCubic(prog(t, 2.56, 2.98));
    if (style === 'noctin') {
      const holdZoom = 1 + 0.015 * prog(t, 0.95, 2.95);
      lockup.style.opacity = String(fadeOut);
      lockup.style.transform = \`translate(-50%, -50%) scale(\${holdZoom.toFixed(5)})\`;
      const slitIn = easeOutExpo(prog(t, 0.00, 0.20));
      const slitOut = 1 - easeOutQuint(prog(t, 0.24, 0.52));
      blade.style.left = '50%'; blade.style.top = '-14%'; blade.style.width = '2px'; blade.style.height = '128%';
      blade.style.transformOrigin = '50% 50%';
      blade.style.transform = \`translateX(-50%) scaleY(\${slitIn.toFixed(4)})\`;
      blade.style.opacity = String((Math.min(slitIn, slitOut) * 0.95).toFixed(4));
      const symP = easeOutQuint(prog(t, 0.14, 0.72));
      const halfInset = ((1 - symP) * 50).toFixed(3);
      symImg.style.opacity = String(clamp(prog(t, 0.12, 0.26)).toFixed(4));
      symImg.style.clipPath = \`inset(0% \${halfInset}% 0% \${halfInset}%)\`;
      symImg.style.transform = \`scale(\${(1.07 - 0.07 * symP).toFixed(5)})\`;
      const wmP = easeOutQuint(prog(t, 0.38, 1.00));
      const cutX = -14 + 128 * wmP;
      wmImg.style.opacity = String(clamp(prog(t, 0.36, 0.52)).toFixed(4));
      wmImg.style.clipPath = \`polygon(0% 0%, \${clamp(cutX + 12, 0, 100).toFixed(2)}% 0%, \${clamp(cutX - 12, 0, 100).toFixed(2)}% 100%, 0% 100%)\`;
      wmImg.style.transform = \`translateX(\${(-22 * (1 - wmP)).toFixed(3)}px)\`;
    } else {
      const holdZoom = 1 + 0.016 * prog(t, 0.90, 2.95);
      lockup.style.opacity = String(fadeOut);
      lockup.style.transform = \`translate(-50%, -50%) scale(\${holdZoom.toFixed(5)})\`;
      const slashIn = easeOutExpo(prog(t, 0.00, 0.17));
      const slashOut = 1 - easeOutQuint(prog(t, 0.19, 0.44));
      blade.style.left = '-12%'; blade.style.top = '50%'; blade.style.width = '124%'; blade.style.height = '2.5px';
      blade.style.transformOrigin = '0% 50%';
      blade.style.transform = \`translateY(-50%) rotate(-26deg) scaleX(\${slashIn.toFixed(4)})\`;
      blade.style.opacity = String((Math.min(slashIn, slashOut) * 0.95).toFixed(4));
      const symP = easeOutQuint(prog(t, 0.10, 0.62));
      const sCut = -18 + 136 * symP;
      symImg.style.opacity = String(clamp(prog(t, 0.08, 0.22)).toFixed(4));
      symImg.style.clipPath = \`polygon(0% 0%, \${clamp(sCut + 18, 0, 100).toFixed(2)}% 0%, \${clamp(sCut - 18, 0, 100).toFixed(2)}% 100%, 0% 100%)\`;
      symImg.style.transform = \`translate(\${(-14 * (1 - symP)).toFixed(3)}px, \${(8 * (1 - symP)).toFixed(3)}px) scale(\${(0.91 + 0.09 * symP).toFixed(5)})\`;
      const wmP = easeOutQuint(prog(t, 0.32, 0.92));
      const cutX = -18 + 136 * wmP;
      wmImg.style.opacity = String(clamp(prog(t, 0.30, 0.46)).toFixed(4));
      wmImg.style.clipPath = \`polygon(0% 0%, \${clamp(cutX + 18, 0, 100).toFixed(2)}% 0%, \${clamp(cutX - 18, 0, 100).toFixed(2)}% 100%, 0% 100%)\`;
      wmImg.style.transform = \`translateX(\${(-28 * (1 - wmP)).toFixed(3)}px)\`;
    }
  };
  window.renderFrame(0);
</script>
</body>
</html>`;
}

function runFfmpeg(args) {
  execFileSync('ffmpeg', ['-y', '-v', 'error', ...args], { stdio: 'inherit', windowsHide: true });
}

async function renderClip(browser, teamKey, variant, width, height) {
  const slug = `${teamKey}_${variant}_3s`;
  const frameDir = path.join(TMP_ROOT, slug);
  fs.mkdirSync(frameDir, { recursive: true });
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  await page.setContent(buildHtml(teamKey, width, height, variant), { waitUntil: 'load' });
  await page.evaluate(async () => {
    await Promise.all([...document.querySelectorAll('img')].map((i) => (i.complete ? null : new Promise((r) => { i.onload = r; i.onerror = r; }))));
  });
  for (let f = 0; f < TOTAL_FRAMES; f++) {
    await page.evaluate((idx) => window.renderFrame(idx), f);
    await page.screenshot({ path: path.join(frameDir, `f_${String(f).padStart(4, '0')}.png`), omitBackground: true });
  }
  await ctx.close();
  const pat = path.join(frameDir, 'f_%04d.png');
  const webmOut = path.join(OUT_LOCAL, `${slug}_alpha.webm`);
  runFfmpeg(['-framerate', String(FPS), '-i', pat, '-c:v', 'libvpx-vp9', '-pix_fmt', 'yuva420p', '-b:v', '0', '-crf', '22', '-auto-alt-ref', '0', '-deadline', 'good', '-cpu-used', '4', '-an', webmOut]);
  fs.mkdirSync(OUT_ARCHIVE, { recursive: true });
  fs.copyFileSync(webmOut, path.join(OUT_ARCHIVE, `${slug}_alpha.webm`));
  runFfmpeg(['-framerate', String(FPS), '-i', pat, '-c:v', 'prores_ks', '-profile:v', '4444', '-pix_fmt', 'yuva444p10le', '-alpha_bits', '16', '-vendor', 'apl0', '-an', path.join(OUT_ARCHIVE, `${slug}_alpha.mov`)]);
  if (variant === '9x16') {
    const mp4Out = path.join(OUT_LOCAL, `${slug}_preview.mp4`);
    runFfmpeg(['-f', 'lavfi', '-i', `color=c=${ASSETS[teamKey].previewBg}:s=${width}x${height}:r=${FPS}:d=${DURATION_SEC}`, '-framerate', String(FPS), '-i', pat, '-filter_complex', '[0:v][1:v]overlay=0:0:shortest=1,format=yuv420p', '-c:v', 'libx264', '-crf', '18', '-preset', 'medium', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-movflags', '+faststart+write_colr', '-an', mp4Out]);
    fs.copyFileSync(mp4Out, path.join(OUT_ARCHIVE, `${slug}_preview.mp4`));
  }
  fs.rmSync(frameDir, { recursive: true, force: true });
}

async function main() {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    await renderClip(browser, 'noctin', '9x16', 1080, 1920);
    await renderClip(browser, 'rivet', '9x16', 1080, 1920);
    await renderClip(browser, 'noctin', '16x9', 1920, 1080);
    await renderClip(browser, 'rivet', '16x9', 1920, 1080);
  } finally {
    await browser.close();
    fs.rmSync(TMP_ROOT, { recursive: true, force: true });
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
