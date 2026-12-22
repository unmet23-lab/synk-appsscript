#!/usr/bin/env node
// 링크를 보냈을 때 보이는 그림(1200x630)을 img/share.jpg에 그린다: node experiences/synk-level/tools/share.mjs
// 세 말이 한 주소를 함께 쓰므로 글은 어느 말에서도 읽히는 「TOPIK 4」만 둔다. 화면처럼 글은 하늘에 서고, 학생과 두 친구가 함께 보인다.
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const HERE = path.resolve(import.meta.dirname, '..'), ROOT = path.resolve(HERE, '../..');
const { chromium } = createRequire(import.meta.url)('playwright');
const url = (...parts) => pathToFileURL(path.join(...parts)).href;
const html = `<!doctype html><meta charset="utf-8"><style>
@font-face{font-family:T;src:url("${url(ROOT, 'docs/브랜드_폰트/InterTight/InterTight-Variable.woff2')}");font-weight:100 900}
body{margin:0;width:1200px;height:630px;overflow:hidden;position:relative;background:#f4f6f9}
img{position:absolute;left:0;top:-190px;width:1200px}
b{position:absolute;right:60px;top:52px;font:800 30px/1 T;letter-spacing:.01em;color:#0a0a0a}b i{font-style:normal;font-weight:300}
p{position:absolute;left:52px;top:58px;margin:0;font:300 170px/1 T;letter-spacing:-.045em;color:#0a0a0a;white-space:nowrap}
</style><img src="${url(HERE, 'img', 'april-2048.webp')}"><b>SYNK <i>LEVEL</i></b><p>TOPIK 4</p>`;

const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  await page.goto(url(HERE, 'index.html'));
  await page.setContent(html, { waitUntil: 'load' });
  const ready = await page.evaluate(async () => { await document.fonts.load('300 170px T'); return document.fonts.check('300 170px T') && [...document.images].every((i) => i.naturalWidth === 2048); });
  if (!ready) throw new Error('글꼴이나 사진을 못 읽었다');
  await page.screenshot({ path: path.join(HERE, 'img/share.jpg'), type: 'jpeg', quality: 86 });
} finally { await browser.close(); }
console.log('그렸다: img/share.jpg');
