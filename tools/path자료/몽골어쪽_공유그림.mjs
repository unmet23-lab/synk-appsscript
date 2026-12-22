#!/usr/bin/env node
// 몽골어 유학 쪽 일곱이 함께 쓰는 공유 그림(study-abroad/mn/assets/share-mn.jpg, 1200x630)을 굽는다.
//   node tools/path자료/몽골어쪽_공유그림.mjs                공개 폴더에 굽는다. 이어 node tools/build-path-mn-pages.js로 쪽을 다시 지으면 꼬리표가 맞는다
//   node tools/path자료/몽골어쪽_공유그림.mjs --시험 <폴더>   그 폴더에만 굽는다
//
// 글은 새로 짓지 않는다. 몽골어 대조를 거친 쪽 제목(TEXT.listTitleTag)과 단추 글(TEXT.cta)을 그대로 쓴다.
// 금액, 환율, 과정 수, 날짜는 자료 회차가 날마다 바꾸므로 그림에 넣지 않는다(그림이 낡지 않게).
// 캠퍼스 사진도 쓰지 않는다. 일반 캠퍼스 그림은 없는 건물이고, 대학별 그림은 원본 표기(CC BY-SA)가 따라붙어야 한다.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const PUBLIC = path.join(REPO, 'experiences/synk-home-v2/public');
const LOGO = path.join(REPO, 'docs/디자인/브랜드로고_정본_20261209/svg/synk-master-white.svg');
const require = createRequire(import.meta.url);
const { TEXT, ASSET_DIR, SHARE_IMAGE } = require('../build-path-mn-pages.js');

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** 쪽 제목 「대학 이름들 их сургууль: 등록금, 입학 | SYNK PATH」를 그림의 세 줄로 나눈다 */
export function copy() {
  const [who, what] = TEXT.listTitleTag.mn.replace(/ \| SYNK PATH$/, '').split(': ');
  const m = String(who).match(/^(.+) (их сургууль)$/);
  if (!m || !what) throw new Error('쪽 제목(TEXT.listTitleTag)의 꼴이 바뀌었다. 그림의 줄을 다시 정한다.');
  return { light: [m[1], m[2]], bold: what[0].toUpperCase() + what.slice(1), cta: TEXT.cta.mn, url: 'synk.im/study-abroad/mn' };
}

export function cardHtml(c, logoSvg) {
  return `<!doctype html><html lang="mn"><head><meta charset="utf-8"><style>
@font-face{font-family:'Inter Tight';src:url(/assets/v13/fonts/InterTight-Variable.woff2) format('woff2');font-weight:100 900}
@font-face{font-family:'Inter Tight MN';src:url(/study-abroad/mn/assets/inter-tight-mn.woff2) format('woff2');font-weight:100 900;unicode-range:U+0400-04FF,U+20AE}
*{box-sizing:border-box;margin:0}
html,body{width:1200px;height:630px;overflow:hidden;background:#0a0a0a;color:#fff;-webkit-font-smoothing:antialiased}
body{position:relative;font-family:'Inter Tight MN','Inter Tight',sans-serif}
.logo{position:absolute;left:64px;top:56px;width:150px;height:auto;display:block}
h1{position:absolute;left:60px;top:170px;font-size:88px;line-height:1.09;letter-spacing:-.04em;font-weight:300}
h1 span{display:block;white-space:nowrap}
h1 b{display:block;white-space:nowrap;font-weight:800;letter-spacing:-.032em}
.foot{position:absolute;left:64px;right:64px;top:520px;padding-top:28px;border-top:1px solid rgba(255,255,255,.18);display:flex;justify-content:space-between;align-items:baseline;white-space:nowrap}
.foot .cta{font-size:28px;font-weight:600;letter-spacing:-.02em}
.foot .url{font-size:24px;font-weight:400;letter-spacing:-.01em;color:#a8a8a8}
</style></head><body>
${logoSvg.replace('<svg ', '<svg class="logo" aria-label="SYNK" ')}
<h1>${c.light.map((l) => `<span>${esc(l)}</span>`).join('')}<b>${esc(c.bold)}</b></h1>
<div class="foot"><span class="cta">${esc(c.cta)}</span><span class="url">${esc(c.url)}</span></div>
</body></html>`;
}

async function main(argv = process.argv.slice(2)) {
  const at = argv.indexOf('--시험');
  const outDir = at >= 0 ? path.resolve(argv[at + 1]) : ASSET_DIR;
  fs.mkdirSync(outDir, { recursive: true });
  const logoSvg = fs.readFileSync(LOGO, 'utf8').replace(/<\?xml[^>]*>\s*/, '').trim();
  const html = cardHtml(copy(), logoSvg);
  const { chromium } = require('playwright');
  const { 화면시험, 닫기 } = require('../lib/화면시험.cjs');
  await 화면시험({ 분: 2 }, async () => {
    const browser = await chromium.launch({ channel: 'chrome', headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
      await page.route('http://og.local/**', (r) => {
        const u = decodeURIComponent(new URL(r.request().url()).pathname);
        if (u === '/card.html') return r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: html });
        const f = path.join(PUBLIC, u);
        if (u.endsWith('.woff2') && fs.existsSync(f)) return r.fulfill({ status: 200, contentType: 'font/woff2', body: fs.readFileSync(f) });
        return r.fulfill({ status: 404, body: '' });
      });
      await page.goto('http://og.local/card.html', { waitUntil: 'load' });
      const seen = await page.evaluate(async () => {
        await document.fonts.ready;
        const box = (s) => document.querySelector(s).getBoundingClientRect();
        const wide = [...document.querySelectorAll('h1 span, h1 b')].map((e) => { const r = document.createRange(); r.selectNodeContents(e); return Math.round(r.getBoundingClientRect().right); });
        return { fonts: [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family.replace(/"/g, '')), wide, gap: Math.round(box('.url').left - box('.cta').right), low: Math.round(box('h1').bottom) };
      });
      for (const n of ['Inter Tight', 'Inter Tight MN']) if (!seen.fonts.includes(n)) throw new Error(`글꼴 ${n}이 안 실렸다(${seen.fonts.join(', ')})`);
      if (Math.max(...seen.wide) > 1136 || seen.gap < 40 || seen.low > 500) throw new Error(`글이 여백을 넘는다: ${JSON.stringify(seen)}`);
      const file = path.join(outDir, SHARE_IMAGE);
      await page.screenshot({ path: file, type: 'jpeg', quality: 90 });
      console.log(`${path.relative(REPO, file).replace(/\\/g, '/')}  ${fs.statSync(file).size}바이트  ${JSON.stringify(seen)}`);
    } finally { await 닫기(browser); }
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
