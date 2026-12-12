'use strict';
// 상세쪽 시안 다섯 쪽 점검과 전체 쪽 캡처 (2026-12-12)
// 실행: node "docs/디자인/synk.im_상세쪽_시안_20261212/점검.cjs" [주소=http://127.0.0.1:5394/] [저장 폴더=.tmp/상세쪽시안_캡처]
// 보는 것: 가로 넘침(visualViewport 폭 기준), 깨진 그림, 콘솔 오류, 400 이상 응답, 화면 밖으로 나간 nowrap 글, 겹쳐 가려진 단추
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.resolve(__dirname, '..', '..', '..');
const { chromium } = require(path.join(ROOT, 'node_modules', 'playwright'));
const { 화면시험, 닫기 } = require(path.join(ROOT, 'tools', 'lib', '화면시험.cjs'));

const BASE = process.argv[2] || 'http://127.0.0.1:5394/';
const OUT = path.resolve(ROOT, process.argv[3] || '.tmp/상세쪽시안_캡처');
const PAGES = ['p1-yuhak', 'p2-artist', 'p3-contents', 'p4-marketing', 'p5-solio'];
const VIEWS = [
  { name: '1440', viewport: { width: 1440, height: 900 } },
  { name: '390', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }
];

async function one(browser, page, view) {
  const ctx = await browser.newContext({ viewport: view.viewport, isMobile: !!view.isMobile, hasTouch: !!view.hasTouch, deviceScaleFactor: view.deviceScaleFactor || 1, locale: 'ko-KR', reducedMotion: 'reduce' });
  const p = await ctx.newPage();
  p.setDefaultTimeout(30000);
  const errors = [];
  const bad = [];
  p.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
  p.on('pageerror', e => errors.push('pageerror ' + String(e).slice(0, 200)));
  p.on('response', r => { if (r.status() >= 400) bad.push(`${r.status()} ${r.url()}`); });
  await p.goto(BASE + page + '.html', { waitUntil: 'networkidle', timeout: 45000 });
  await p.evaluate(() => document.fonts.ready);
  // 늦게 읽는 그림까지 불러오도록 끝까지 내렸다가 올라온다
  const H = await p.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y < H; y += Math.round(view.viewport.height * 0.8)) { await p.evaluate(v => window.scrollTo(0, v), y); await p.waitForTimeout(140); }
  await p.waitForLoadState('networkidle').catch(() => {});
  await p.evaluate(() => window.scrollTo(0, 0));
  await p.waitForTimeout(500);
  const r = await p.evaluate(() => {
    const vw = (window.visualViewport && window.visualViewport.width) || window.innerWidth;
    const over = document.documentElement.scrollWidth - vw;
    const broken = [...document.images].filter(i => i.complete && i.naturalWidth === 0 && i.getAttribute('src')).map(i => i.getAttribute('src'));
    // 화면 밖으로 나간 글: 가로 스크롤 칸(overflow-x:auto) 안은 뺀다
    const scrollers = [...document.querySelectorAll('*')].filter(e => { const s = getComputedStyle(e); return /(auto|scroll)/.test(s.overflowX) && e.scrollWidth > e.clientWidth; });
    const inScroller = e => scrollers.some(s => s !== e && s.contains(e));
    const outText = [];
    for (const e of document.querySelectorAll('h1,h2,h3,p,a,b,span,small,li,dt,dd,figcaption')) {
      if (!e.offsetParent || inScroller(e)) continue;
      const b = e.getBoundingClientRect();
      if (b.width === 0) continue;
      if (b.right > vw + 1 || b.left < -1) {
        const hidden = (() => { let n = e.parentElement; while (n) { const s = getComputedStyle(n); if (s.overflow === 'hidden' || s.overflowX === 'hidden' || s.overflowX === 'clip') return true; n = n.parentElement; } return false; })();
        if (!hidden) outText.push((e.tagName + ' ' + (e.textContent || '').trim().slice(0, 30)));
      }
    }
    // 글이 제 칸에서 잘림(한 줄 고정 글의 넘침)
    const clipped = [];
    for (const e of document.querySelectorAll('h1 span,h2,h3,b,small,.btn,figcaption b,dt,dd')) {
      if (!e.offsetParent || inScroller(e)) continue;
      const s = getComputedStyle(e);
      if (s.whiteSpace === 'nowrap' && e.scrollWidth > e.clientWidth + 1 && s.overflow !== 'visible') clipped.push((e.textContent || '').trim().slice(0, 30));
    }
    return { vw, over, broken, outText: [...new Set(outText)].slice(0, 12), clipped: [...new Set(clipped)].slice(0, 12), height: document.documentElement.scrollHeight };
  });
  fs.mkdirSync(OUT, { recursive: true });
  const shot = path.join(OUT, `${page}-${view.name}.jpg`);
  await p.screenshot({ path: shot, type: 'jpeg', quality: 82, fullPage: true });
  await p.screenshot({ path: path.join(OUT, `${page}-${view.name}-첫화면.jpg`), type: 'jpeg', quality: 86 });
  await ctx.close();
  return { page, view: view.name, ...r, errors: [...new Set(errors)].slice(0, 8), bad: [...new Set(bad)].slice(0, 8), shot };
}

화면시험({ 분: 12 }, async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const out = [];
    for (const page of PAGES) for (const view of VIEWS) {
      const r = await one(browser, page, view);
      out.push(r);
      const flags = [r.over > 0 ? `가로 넘침 ${r.over}px` : '', r.broken.length ? `깨진 그림 ${r.broken.length}` : '', r.errors.length ? `콘솔 오류 ${r.errors.length}` : '', r.bad.length ? `실패 응답 ${r.bad.length}` : '', r.outText.length ? `화면 밖 글 ${r.outText.length}` : '', r.clipped.length ? `잘린 글 ${r.clipped.length}` : ''].filter(Boolean);
      console.log(`${page} ${view.name}: 높이 ${r.height}px ${flags.length ? '→ ' + flags.join(', ') : '→ 이상 없음'}`);
      for (const k of ['broken', 'errors', 'bad', 'outText', 'clipped']) if (r[k].length) console.log(`   ${k}: ${r[k].join(' | ')}`);
    }
    fs.writeFileSync(path.join(OUT, '점검.json'), JSON.stringify(out, null, 1));
  } finally { await 닫기(browser); }
});
