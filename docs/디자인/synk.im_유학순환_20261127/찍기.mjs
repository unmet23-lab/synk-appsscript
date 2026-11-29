#!/usr/bin/env node
// 시안 세 판을 컴퓨터(1440×900) · 휴대폰(390×844)에서 찍고, 움직임의 주요 순간을 한 장에 모은다(2026-11-27).
//   node docs/디자인/synk.im_유학순환_20261127/찍기.mjs [A B C] [--쪽 classroom] [--영어] [--녹화 <저장소 밖 폴더> [--녹화만]]
// 각 판의 loop.js가 내놓는 __loop.keys(순간 목록)와 __loop.at(ms)(그 순간에 멈추기)를 쓴다. 그림 · 글꼴은 synk.im에서 받는다.
// 캡처는 JPEG로 캡처/에 둔다. --녹화는 실제 속도 영상(메뉴 둘레만 자른 mp4)을 저장소 밖에 둔다(영상은 Git 이력에 넣지 않는다).
import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, '캡처');
const args = process.argv.slice(2);
const opt = k => (args.includes(k) ? args[args.indexOf(k) + 1] : null);
const pick = args.filter(a => /^[ABC]$/.test(a));
const VS = pick.length ? pick : ['A', 'B', 'C'];
const PAGE = opt('--쪽') || 'classroom';
const EN = args.includes('--영어');
const REC = opt('--녹화'), ONLY_REC = args.includes('--녹화만');
const file = (v, extra) => pathToFileURL(path.join(HERE, '시안', v, (EN ? 'en-' : '') + PAGE + '.html')).href + extra;
fs.mkdirSync(OUT, { recursive: true });
const tag = (v, s) => `${v}${EN ? '_en' : ''}${PAGE === 'classroom' ? '' : '_' + PAGE}_${s}`;
const JPG = { type: 'jpeg', quality: 84 };

const browser = await chromium.launch({ channel: 'chrome' });
async function open(v, w, h, dsf, reduce, video) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dsf, reducedMotion: reduce ? 'reduce' : 'no-preference', isMobile: w < 600, hasTouch: w < 600,
    ...(video ? { recordVideo: { dir: video, size: { width: w, height: h } } } : {}) });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push(e.message));
  await page.goto(file(v, reduce ? '?bare' : '?bare&lap=1'), { waitUntil: 'load', timeout: 90000 });
  await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});
  await page.evaluate(() => document.fonts.ready);
  await page.waitForFunction(() => window.__loop);
  if (!video) await page.waitForTimeout(400);
  return { ctx, page, errs };
}
const clipOf = async (page, w) => {
  const box = await page.evaluate(() => { const r = document.querySelector('.loop').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
  return w > 900
    ? { x: 0, y: Math.max(0, Math.floor(box.y - 24)), width: Math.min(w, Math.ceil(box.x + box.w + 120)), height: Math.ceil(box.h + 48) }
    : { x: 0, y: Math.max(0, Math.floor(box.y - 16)), width: w, height: Math.ceil(box.h + 32) };
};
async function sheet(page, frames, cols, title, out) {
  const cells = frames.map(f => `<figure><figcaption><b>${(f.ms / 1000).toFixed(1)}초</b> ${f.label}</figcaption><img src="data:image/jpeg;base64,${f.img.toString('base64')}"></figure>`).join('');
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.setContent(`<!doctype html><meta charset="utf-8"><style>body{margin:0;padding:28px;background:#f3f1ee;font:500 15px/1.4 'Malgun Gothic',sans-serif;color:#1d1d1f}
h1{font-size:20px;margin:0 0 18px}main{display:grid;grid-template-columns:repeat(${cols},1fr);gap:18px}figure{margin:0;background:#fff;border-radius:10px;overflow:hidden;box-shadow:0 1px 0 rgba(0,0,0,.06)}
figcaption{padding:9px 12px}figcaption b{display:inline-block;min-width:44px;font-variant-numeric:tabular-nums}img{display:block;width:100%}</style><h1>${title}</h1><main>${cells}</main>`);
  await page.waitForTimeout(200);
  await page.screenshot({ path: out, fullPage: true, ...JPG });
}

const report = [];
for (const v of VS) {
  if (!ONLY_REC) for (const [w, h, dsf, name, cols] of [[1440, 900, 1, '1440', 3], [390, 844, 2, '390', 4]]) {
    const { ctx, page, errs } = await open(v, w, h, dsf, false);
    const { end, keys, mode } = await page.evaluate(() => ({ end: window.__loop.end, keys: window.__loop.keys, mode: window.__loop.mode }));
    // 움직임의 순간들: 메뉴 둘레만 잘라 찍어 한 장에 모은다
    const clip = await clipOf(page, w);
    const frames = [];
    for (const [ms, label] of keys) {
      await page.evaluate(t => window.__loop.at(t), ms);
      await page.waitForTimeout(80);
      frames.push({ ms, label, img: await page.screenshot({ clip, ...JPG }) });
    }
    // 끝 장면(지금 쪽에서 멈춘 뒤) 전체
    await page.evaluate(t => window.__loop.at(t), end);
    await page.waitForTimeout(120);
    await page.screenshot({ path: path.join(OUT, tag(v, `${name}.jpg`)), ...JPG });
    const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    await sheet(page, frames, cols, `시안 ${v} · ${name} · 처음 들어왔을 때(${(end / 1000).toFixed(1)}초에 멈춤)`, path.join(OUT, tag(v, `움직임_${name}.jpg`)));
    report.push({ v, name, mode, end, frames: frames.length, overflowX: over, errors: errs });
    await ctx.close();
  }
  // 움직임 줄이기: 휴대폰 폭에서 처음부터 끝 장면이어야 한다
  if (!ONLY_REC) {
    const { ctx, page, errs } = await open(v, 390, 844, 2, true);
    await page.screenshot({ path: path.join(OUT, tag(v, '390_움직임줄임.jpg')), ...JPG });
    report.push({ v, name: '390 움직임 줄임', mode: await page.evaluate(() => window.__loop.mode), errors: errs });
    await ctx.close();
  }

  // 실제 속도 영상(저장소 밖): __loop.at(ms)로 0.05초마다 한 장씩 찍어 이어 붙인다(창 녹화는 쪽 여는 시간이 섞여 길이가 들쭉날쭉했다)
  if (REC) {
    for (const [w, h, name] of [[1440, 900, '1440'], [390, 844, '390']]) {
      const tmp = path.join(REC, '_frames');
      fs.rmSync(tmp, { recursive: true, force: true });
      fs.mkdirSync(tmp, { recursive: true });
      const { ctx, page } = await open(v, w, h, w > 900 ? 1 : 2, false);
      const clip = await clipOf(page, w);
      const end = await page.evaluate(() => window.__loop.end);
      let k = 0;
      for (let t = 0; t <= end + 1200; t += 50) {
        await page.evaluate(ms => window.__loop.at(ms), t);
        fs.writeFileSync(path.join(tmp, `f_${String(k++).padStart(4, '0')}.jpg`), await page.screenshot({ clip, ...JPG }));
      }
      await ctx.close();
      const out = path.join(REC, tag(v, `${name}.mp4`));
      execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '20', '-i', path.join(tmp, 'f_%04d.jpg'), '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '24', '-an', out]);
      fs.rmSync(tmp, { recursive: true, force: true });
      report.push({ v, name: `${name} 영상`, out, seconds: (k / 20).toFixed(1) });
    }
  }
}
await browser.close();
console.log(JSON.stringify(report, null, 1));
