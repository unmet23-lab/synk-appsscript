'use strict';
/* 공유 그림 — 빌드한 시험장(dist)을 띄워 card.mjs의 배치로 링크 미리 보기 그림(og:image, 1200x630)을 그려 src/og.png에 쓴다.
 *
 *   node experiences/topik-mock/tools/공유그림.cjs [--뿌리 experiences/topik-mock/dist] [--밖 experiences/topik-mock/src/og.png] [--카드 <새 폴더>]
 *     --카드를 주면 성적표 카드 견본(세 말 × TOPIK I · II)도 그 폴더에 PNG로 찍는다(눈으로 넘침과 균형을 본다).
 *     og.png를 바꾼 뒤에는 build.mjs를 다시 돌려야 dist에 들어간다.
 *
 * 화면과 같은 글꼴 · 로고로 그리려고 dist를 쓴다(글꼴과 brand/는 build.mjs가 지문을 확인해 넣는다). */
const fs = require('node:fs');
const path = require('node:path');
const { serve } = require('./화면확인.cjs');
const { 화면시험, 닫기 } = require('../../../tools/lib/화면시험.cjs');

function arg(name, fallback) {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : fallback;
}

// 카드 견본: 넘치기 쉬운 쪽(세 줄 + 약점 + 긴 몽골어)과 짧은 쪽(두 줄)을 함께 본다.
const SAMPLES = [
  { name: 'topik-ii', data: { exam: 'topik-ii', rows: [{ section: 'listening', period: 1, points: 72, max: 100 }, { section: 'reading', period: 2, points: 64, max: 100 }], self: { points: 58, max: 100 }, weakSkill: 'inference' } },
  { name: 'topik-i', data: { exam: 'topik-i', rows: [{ section: 'listening', period: 1, points: 100, max: 100 }, { section: 'reading', period: 1, points: 88, max: 100 }], self: null, weakSkill: null } },
  { name: 'topik-ii-skip', data: { exam: 'topik-ii', rows: [{ section: 'listening', period: 1, skipped: true }, { section: 'reading', period: 2, points: 46, max: 100 }], self: null, weakSkill: 'structure' } },
  { name: 'topik-ii-long', data: { exam: 'topik-ii', rows: [{ section: 'listening', period: 1, points: 100, max: 100 }, { section: 'reading', period: 2, points: 100, max: 100 }], self: { points: 100, max: 100 }, weakSkill: 'attitude' } },
];

async function main() {
  const root = arg('--뿌리', 'experiences/topik-mock/dist');
  const out = path.resolve(arg('--밖', 'experiences/topik-mock/src/og.png'));
  const cards = arg('--카드', null);
  if (cards) {
    fs.mkdirSync(path.dirname(path.resolve(cards)), { recursive: true });
    fs.mkdirSync(path.resolve(cards)); // 이미 있는 폴더면 멈춘다
  }
  const { chromium } = require('playwright');
  const server = await serve(root);
  const origin = `http://127.0.0.1:${server.address().port}`;
  let browser = null;
  try {
    browser = await chromium.launch({ channel: 'msedge' });
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    // 글꼴이나 로고를 못 받으면 브라우저가 다른 글꼴로 그려 버리므로, 실패한 요청과 400 이상 응답도 오류로 센다.
    const errors = [];
    const stop = () => { if (errors.length) throw new Error(`쪽 오류: ${errors.join(' / ')}`); };
    page.on('pageerror', e => errors.push(String(e)));
    page.on('requestfailed', r => errors.push(`${r.url().replace(origin, '')} ${r.failure()?.errorText || '실패'}`));
    page.on('response', r => { if (r.status() >= 400) errors.push(`${r.url().replace(origin, '')} ${r.status()}`); });
    await page.goto(`${origin}/`, { waitUntil: 'networkidle' });
    const draw = (kind, lang, data) => page.evaluate(async ({ kind, lang, data }) => {
      const card = await import(new URL('card.mjs', window.location.href).href);
      const canvas = document.createElement('canvas');
      if (kind === 'og') await card.drawOg(canvas, lang);
      else await card.drawCard(canvas, card.cardModel(lang, data));
      return canvas.toDataURL('image/png').split(',')[1];
    }, { kind, lang, data });
    // 다 그린 뒤 오류가 없을 때만 쓴다(정본 src/og.png를 어긋난 그림으로 덮지 않는다).
    const og = Buffer.from(await draw('og', 'ko'), 'base64');
    const shots = [];
    if (cards) for (const lang of ['ko', 'en', 'mn']) for (const sample of SAMPLES) shots.push([path.join(path.resolve(cards), `${lang}-${sample.name}.png`), Buffer.from(await draw('card', lang, sample.data), 'base64')]);
    stop();
    fs.writeFileSync(out, og);
    console.log(`링크 미리 보기 그림: ${out}`);
    for (const [file, bytes] of shots) fs.writeFileSync(file, bytes);
    if (cards) console.log(`카드 견본 ${shots.length}장: ${path.resolve(cards)}`);
  } finally {
    if (browser) await 닫기(browser);
    server.close();
  }
}

if (require.main === module) 화면시험({ 분: 5 }, main);
module.exports = { SAMPLES };
