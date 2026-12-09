#!/usr/bin/env node
// SYNK 대표 홈페이지 디자인 바닥선 — 독립 공개면 6종(privacy · terms · data-deletion · name · name/family · listen) + 공용 assets/legal.css · assets/brand/
// 원문(법적 조항·몽골어 로직/문구)은 synk-policy origin/main에서 그대로 가져와 시각 토큰·블레이드 패싯 로고·파비콘만 대표 바닥선으로 교체한다.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../../..');
const DIST = path.join(HERE, 'dist');
const POLICY_REPO = process.env.SYNK_POLICY_REPO || path.join(os.homedir(), 'Documents', 'synk-vendor', 'synk-policy-publish.git');

function readLive(relPath) {
  return execFileSync('git', ['-C', POLICY_REPO, 'show', 'origin/main:' + relPath], { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
}

function writeOut(relPath, content) {
  const full = path.join(DIST, relPath);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content, 'utf8');
}

if (!fs.existsSync(POLICY_REPO)) {
  throw new Error(`POLICY_REPO not found: ${POLICY_REPO} (set SYNK_POLICY_REPO to override)`);
}
fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(path.join(DIST, 'assets/brand'), { recursive: true });

// 1. Copy canonical Blade Facet SVGs to assets/brand/
for (const svg of ['synk-master-dark.svg', 'synk-master-white.svg', 'favicon.svg']) {
  fs.copyFileSync(
    path.join(REPO, 'experiences/studio-fit/assets/brand', svg),
    path.join(DIST, 'assets/brand', svg)
  );
}

// 2. Upgraded monochrome legal.css (shared by /terms/ and /data-deletion/)
const legalCss = `@font-face{font-family:'SUIT Variable';src:url('/assets/suit.woff2') format('woff2');font-weight:100 900;font-display:swap}
@font-face{font-family:'Inter Tight';src:url('/assets/inter-tight.ttf') format('truetype');font-weight:400;font-display:swap}
@font-face{font-family:'Inter Tight';src:url('/assets/inter-tight-bold.ttf') format('truetype');font-weight:600 900;font-display:swap}
@font-face{font-family:'DM Mono';src:url('/assets/dm-mono.ttf') format('truetype');font-weight:400 500;font-display:swap}
:root{--paper:#FFFFFF;--ink:#0A0A0A;--navy:#0A0A0A;--navy-2:#171717;--navy-3:#595959;--cream:#F5F5F5;--cream-2:#D4D4D4;--accent:#FED027;--rule:#E5E5E5}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%;scroll-behavior:smooth}
body{margin:0;background:var(--paper);color:var(--ink);font:450 16px/1.75 'Inter Tight','SUIT Variable',system-ui,-apple-system,'Apple SD Gothic Neo','Malgun Gothic',sans-serif;letter-spacing:-.01em;-webkit-font-smoothing:antialiased}
.wrap{max-width:760px;margin:0 auto;padding:0 24px}
header{background:#0A0A0A;color:#FFFFFF;padding:52px 0 44px;border-bottom:1px solid #262626}
.brand-link{display:inline-flex;align-items:center;margin:0 0 24px;text-decoration:none}
.brand{display:block;height:22px;width:auto;margin:0}
.mark{margin:0 0 12px;color:#A3A3A3;font:500 12px/1.4 'DM Mono',ui-monospace,monospace;letter-spacing:.18em;text-transform:uppercase}
h1{margin:0 0 12px;font-size:clamp(26px,5vw,34px);font-weight:780;line-height:1.22;letter-spacing:-.03em;color:#FFFFFF}
.lede{max-width:650px;margin:0;color:#D4D4D4;font-weight:380}
.meta{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:1px;margin:28px 0 0;background:rgba(255,255,255,.14);border:1px solid rgba(255,255,255,.14)}
.meta div{padding:13px 16px;background:#0A0A0A}
.meta dt{margin:0 0 3px;color:#A3A3A3;font:500 11px/1.5 'DM Mono',ui-monospace,monospace;letter-spacing:.1em;text-transform:uppercase}
.meta dd{margin:0;color:#FFFFFF;word-break:break-word}
.meta a{color:#FFFFFF;text-underline-offset:3px}
.meta a:hover{color:var(--accent)}
.jump{display:flex;flex-wrap:wrap;gap:8px 20px;padding:17px 0;border-bottom:1px solid var(--rule);font-size:14px}
.jump a,.jump span{color:var(--ink);font-weight:600;text-decoration:none}
.jump a:hover{text-decoration:underline;text-underline-offset:4px}
main{padding-bottom:72px}
section{padding-top:44px;scroll-margin-top:20px}
h2{margin:0 0 26px;padding:0 0 14px;border-bottom:2px solid var(--ink);font-size:24px;font-weight:760;line-height:1.32;letter-spacing:-.025em}
h3{display:flex;gap:10px;align-items:baseline;margin:36px 0 12px;font-size:18px;font-weight:720;line-height:1.4;letter-spacing:-.015em}
.num{flex:none;color:var(--navy-3);font:700 14px/1 'DM Mono',ui-monospace,monospace}
p{margin:0 0 14px}
ul{margin:0 0 14px;padding-left:20px}
li{margin-bottom:7px}
strong{font-weight:700}
.note{margin:22px 0;padding:16px 18px;background:var(--cream);border:1px solid var(--rule);border-left:3px solid var(--ink);border-radius:6px;font-size:15px}
.steps{counter-reset:step;list-style:none;padding:0}
.steps li{position:relative;margin:0 0 12px;padding:14px 16px 14px 52px;background:var(--cream);border:1px solid var(--rule);border-radius:6px}
.steps li::before{counter-increment:step;content:counter(step,decimal-leading-zero);position:absolute;left:16px;top:15px;color:var(--ink);font:700 13px/1.5 'DM Mono',ui-monospace,monospace}
a{color:var(--ink);text-underline-offset:3px}
a:hover{color:#525252}
a:focus-visible{outline:2px solid var(--ink);outline-offset:2px}
header a:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
footer{padding:32px 0 54px;border-top:1px solid var(--rule);color:var(--navy-3);font-size:14px}
.foot-links{display:flex;flex-wrap:wrap;gap:8px 18px;margin-bottom:10px}
@media(max-width:560px){body{font-size:15.5px}.wrap{padding:0 18px}header{padding:38px 0 32px}h1{font-size:25px}h2{font-size:21px}.brand{height:20px}}
@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}}
@media print{header{background:#fff!important;color:#000!important}header h1,.meta a{color:#000!important}header .brand{filter:invert(1)}.meta,.meta div{background:#fff!important}.meta dt,.meta dd,.lede{color:#000!important}.jump{display:none}body{font-size:11pt}}
`;
writeOut('assets/legal.css', legalCss);

// 3. /terms/ and /data-deletion/
for (const p of ['terms/index.html', 'data-deletion/index.html']) {
  let html = readLive(p);
  html = html.replace(/<link rel="stylesheet" href="\/assets\/legal\.css[^"]*">/, '<link rel="icon" type="image/svg+xml" href="/assets/brand/favicon.svg">\n<link rel="stylesheet" href="/assets/legal.css?v=20261209">');
  html = html.replace(/<img class="brand" src="\/assets\/brand-synk-paper\.webp[^"]*" alt="SYNK"[^>]*>/, '<a class="brand-link" href="/" aria-label="SYNK 홈"><img class="brand" src="/assets/brand/synk-master-white.svg" alt="SYNK"></a>');
  writeOut(p, html);
}

// 4. /privacy/index.html
{
  let html = readLive('privacy/index.html');
  html = html.replace('<meta name="viewport" content="width=device-width, initial-scale=1">', '<meta name="viewport" content="width=device-width, initial-scale=1">\n<link rel="icon" type="image/svg+xml" href="/assets/brand/favicon.svg">');
  html = html
    .replace(/--paper:#FBF7EE;/gi, '--paper:#FFFFFF;')
    .replace(/--ink:#171820;/gi, '--ink:#0A0A0A;')
    .replace(/--navy:#0F1730;/gi, '--navy:#0A0A0A;')
    .replace(/--navy2:#1A2340;/gi, '--navy2:#171717;')
    .replace(/--cream:#F6F1E8;/gi, '--cream:#F5F5F5;')
    .replace(/--cream2:#E7DDC7;/gi, '--cream2:#D4D4D4;')
    .replace(/--coral:#FF6B5C;/gi, '--coral:#A3A3A3;')
    .replace(/--coral-soft:#FFE9E4;/gi, '--coral-soft:#F5F5F5;')
    .replace(/--rule:#E7DDC7;/gi, '--rule:#E5E5E5;')
    .replace(/--navy-3:#2A3358;/gi, '--navy-3:#595959;')
    .replace(/rgba\(246,241,232,\.14\)/g, 'rgba(255,255,255,.14)')
    .replace(/border-left:3px solid var\(--coral\)/g, 'border-left:3px solid #0A0A0A')
    .replace(/border-bottom:3px solid var\(--navy\)/g, 'border-bottom:2px solid #0A0A0A')
    .replace(/<img src="\/assets\/brand-lab-paper\.webp[^"]*" alt="SYNK LAB"[^>]*>/g, '<a href="/" aria-label="SYNK 홈" style="display:inline-block;margin:0 0 22px"><img class="brand-svg" src="/assets/brand/synk-master-white.svg" alt="SYNK" style="display:block;height:22px;width:auto"></a>');
  if (!html.includes('--paper:#FFFFFF;') || !html.includes('synk-master-white.svg')) {
    throw new Error('privacy/index.html monochrome token/logo replacement did not match expected live markup');
  }
  writeOut('privacy/index.html', html);
}

// 5. /name/index.html and /name/family/index.html
function upgradeNameHtml(html) {
  let out = html;
  if (!out.includes('favicon.svg')) {
    out = out.replace('<meta name="viewport" content="width=device-width, initial-scale=1">', '<meta name="viewport" content="width=device-width, initial-scale=1">\n<link rel="icon" type="image/svg+xml" href="/assets/brand/favicon.svg">');
  }
  if (!out.includes('synk-visit-scope')) {
    out = out.replace('<meta name="viewport" content="width=device-width, initial-scale=1">', '<meta name="viewport" content="width=device-width, initial-scale=1">\n<meta name="synk-visit-scope" content="excluded">');
  }
  out = out
    .replace(/--paper:#FBF7F0;/gi, '--paper:#FFFFFF;')
    .replace(/--ink:#2B2320;/gi, '--ink:#0A0A0A;')
    .replace(/--stitch:#F0E3C8;/gi, '--stitch:#E5E5E5;')
    .replace(/--oat:#EDE7DC;/gi, '--oat:#F5F5F5;')
    .replace(/--stone:#C7BFB2;/gi, '--stone:#D4D4D4;')
    .replace(/--ash:#6F675D;/gi, '--ash:#595959;')
    .replace(/--deepwool:#575046;/gi, '--deepwool:#404040;')
    .replace(/--coral:#F96859;/gi, '--coral:#0A0A0A;')
    .replace(/--coral-wash:#FEF0E9;/gi, '--coral-wash:#F5F5F5;')
    .replace(/--rim:#941F19;/gi, '--rim:#0A0A0A;')
    .replace(/--lapis:#3D6BC9;/gi, '--lapis:#262626;')
    .replace(/rgba\(251,247,240,\.92\)/g, 'rgba(255,255,255,.94)')
    .replace(/rgba\(43,35,32,/g, 'rgba(10,10,10,')
    .replace(/\.langbtn\[aria-pressed="true"\]\{background:var\(--coral\); border-color:var\(--coral\); color:var\(--ink\)\}/g, '.langbtn[aria-pressed="true"]{background:#0A0A0A; border-color:#0A0A0A; color:#FFFFFF}')
    .replace(/\.btn\.primary\{background:var\(--coral\); border-color:var\(--coral\); color:var\(--ink\)\}/g, '.btn.primary{background:#0A0A0A; border-color:#0A0A0A; color:#FFFFFF}')
    .replace(/\.btn\.primary:hover\{background:var\(--rim\); border-color:var\(--rim\)\}/g, '.btn.primary:hover{background:#1F1F1F; border-color:#FED027; color:#FFFFFF}')
    .replace(/border-radius:99px/g, 'border-radius:6px')
    .replace(/border-radius:18px/g, 'border-radius:10px')
    .replace(/border-radius:16px/g, 'border-radius:8px')
    .replace(/border-radius:12px/g, 'border-radius:6px')
    .replace(/<img src="\/assets\/brand-lab\.webp[^"]*" alt="SYNK LAB"[^>]*>/g, '<span style="display:inline-flex;align-items:center;gap:10px"><img src="/assets/brand/synk-master-dark.svg" alt="SYNK" style="display:block;height:18px;width:auto"><b style="font-family:var(--en);font-size:11px;font-weight:600;letter-spacing:.12em;color:#595959">LAB</b></span>');
  return out;
}
writeOut('name/index.html', upgradeNameHtml(readLive('name/index.html')));
writeOut('name/family/index.html', upgradeNameHtml(readLive('name/family/index.html')));

// 6. /listen/index.html (monochrome editorial ended notice, Carbon copy)
const listenHtml = `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>SYNK Radio 방송 종료 안내 | SYNK PULSE</title>
<meta name="description" content="SYNK Radio는 2026년 10월을 끝으로 24시간 방송을 종료했습니다. 그동안 함께해 주셔서 감사합니다.">
<meta name="robots" content="noindex">
<meta name="synk-visit-scope" content="excluded">
<link rel="canonical" href="https://synk.im/listen/">
<link rel="icon" type="image/svg+xml" href="/assets/brand/favicon.svg">
<meta property="og:type" content="website">
<meta property="og:site_name" content="SYNK PULSE">
<meta property="og:title" content="SYNK Radio — 방송 종료 안내">
<meta property="og:description" content="SYNK Radio는 2026년 10월을 끝으로 24시간 방송을 종료했습니다.">
<meta property="og:url" content="https://synk.im/listen/">
<meta property="og:image" content="https://synk.im/assets/v13/og/listen.jpg?v=c4e3eb89b0">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="SYNK PULSE 라디오 방송 종료 안내">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:image" content="https://synk.im/assets/v13/og/listen.jpg?v=c4e3eb89b0">
<link rel="preload" href="/assets/suit.woff2" as="font" type="font/woff2" crossorigin>
<style>
  @font-face{font-family:'SUIT Variable';src:url('/assets/suit.woff2') format('woff2');font-weight:100 900;font-display:swap}
  @font-face{font-family:'Inter Tight';src:url('/assets/inter-tight.ttf') format('truetype');font-weight:400;font-display:swap}
  @font-face{font-family:'Inter Tight';src:url('/assets/inter-tight-bold.ttf') format('truetype');font-weight:600 900;font-display:swap}
  :root{--bg:#0A0A0A;--panel:#121212;--ink:#FFFFFF;--muted:#A3A3A3;--line:rgba(255,255,255,.12);--accent:#FED027}
  *{box-sizing:border-box}
  body{margin:0;min-height:100vh;display:flex;flex-direction:column;background:var(--bg);color:var(--ink);font:400 16px/1.68 'Inter Tight','SUIT Variable',system-ui,-apple-system,sans-serif;letter-spacing:-.015em;-webkit-font-smoothing:antialiased;word-break:keep-all}
  .skip{position:absolute;left:-9999px}
  .skip:focus{left:16px;top:16px;z-index:20;padding:10px 14px;background:#FFFFFF;color:#0A0A0A;border-radius:6px;text-decoration:none;font-weight:700}
  .shell{width:100%;max-width:960px;margin:0 auto;padding:0 24px}
  header{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:24px 0;border-bottom:1px solid var(--line)}
  .brand{display:inline-flex;align-items:center;gap:12px;text-decoration:none;color:var(--ink)}
  .brand img{display:block;height:20px;width:auto}
  .brand span{font-size:11px;font-weight:600;letter-spacing:.14em;color:var(--muted)}
  .back{color:var(--muted);text-decoration:none;font-size:14px;font-weight:500}
  .back:hover{color:#FFFFFF}
  main{flex:1;padding:64px 0}
  .grid{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,.9fr);gap:48px;align-items:center}
  .eyebrow{display:inline-block;margin:0 0 14px;font-size:12px;font-weight:600;letter-spacing:.16em;color:var(--muted);text-transform:uppercase}
  h1{margin:0 0 18px;font-size:clamp(34px,5.5vw,56px);font-weight:780;line-height:1.1;letter-spacing:-.04em}
  .lead{margin:0 0 28px;font-size:17px;color:#D4D4D4;font-weight:360;max-width:34em}
  .cta{display:inline-flex;align-items:center;gap:8px;padding:14px 24px;border-radius:6px;background:#FFFFFF;color:#0A0A0A;text-decoration:none;font-size:15px;font-weight:700;border:1px solid #FFFFFF;transition:background .15s,border-color .15s}
  .cta:hover{background:var(--accent);border-color:var(--accent)}
  .caption{margin:20px 0 0;font-size:14px;color:var(--muted)}
  .frame{border:1px solid var(--line);border-radius:10px;overflow:hidden;background:var(--panel)}
  .frame img{display:block;width:100%;height:auto}
  .band{margin-top:56px;padding-top:28px;border-top:1px solid var(--line);display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;font-size:15px;color:#D4D4D4}
  .band a{color:#FFFFFF;font-weight:600;text-underline-offset:4px}
  .band a:hover{color:var(--accent)}
  footer{padding:24px 0 40px;border-top:1px solid var(--line);display:flex;flex-wrap:wrap;justify-content:space-between;gap:12px;font-size:13px;color:var(--muted)}
  footer a{color:var(--muted);text-decoration:none}
  footer a:hover{color:#FFFFFF}
  a:focus-visible{outline:2px solid var(--accent);outline-offset:3px}
  @media(max-width:760px){.grid{grid-template-columns:1fr;gap:32px}main{padding:40px 0}}
</style>
</head>
<body data-page="listen">
<a class="skip" href="#listen-main">본문으로 바로 가기</a>
<header class="shell">
  <a class="brand" href="/" aria-label="SYNK 홈"><img src="/assets/brand/synk-master-white.svg" alt="SYNK"><span>PULSE / RADIO</span></a>
  <a href="/studio/" class="back"><span aria-hidden="true">←</span> PULSE로 돌아가기</a>
</header>
<main id="listen-main" class="shell" tabindex="-1">
  <section class="grid" aria-labelledby="listen-title">
    <div>
      <span class="eyebrow">THANK YOU FOR LISTENING</span>
      <h1 id="listen-title">SYNK Radio 방송을<br>마쳤습니다.</h1>
      <p class="lead">24시간 스트리밍을 이어 온 SYNK Radio는 2026년 10월을 끝으로 방송을 종료했습니다. 그동안 함께 들어 주셔서 진심으로 감사합니다.</p>
      <a class="cta" href="/studio/">PULSE 작품 보러 가기 <span aria-hidden="true">↗</span></a>
      <p class="caption">음악과 오리지널 콘텐츠는 SYNK PULSE에서 계속 이어집니다.</p>
    </div>
    <div class="frame">
      <img src="/assets/pulse-radio-courtyard-20260919.webp" alt="SYNK PULSE 라디오 마당 일러스트" width="1280" height="720">
    </div>
  </section>
  <div class="band">
    <span>브랜드 캠페인, 오리지널 콘텐츠, 제작 협업을 함께 만듭니다.</span>
    <a href="/studio/">제작 협업 및 광고 문의 <span aria-hidden="true">↗</span></a>
  </div>
</main>
<footer class="shell">
  <span>© 2026 SYNK PULSE</span>
  <a href="/studio/">PULSE 홈페이지 <span aria-hidden="true">↗</span></a>
</footer>
</body>
</html>
`;
writeOut('listen/index.html', listenHtml);

console.log('Built standalone monochrome floor surfaces in:', DIST);
for (const f of ['assets/brand/favicon.svg', 'assets/legal.css', 'privacy/index.html', 'terms/index.html', 'data-deletion/index.html', 'name/index.html', 'name/family/index.html', 'listen/index.html']) {
  const st = fs.statSync(path.join(DIST, f));
  console.log(' ', f.padEnd(28), (st.size / 1024).toFixed(1) + ' KB');
}
