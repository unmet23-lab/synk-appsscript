// LTX-2.5 공식 웹 데모 첫 화면을 찍고 누를 수 있는 것들을 적는다(녹화 전에 화면 짜임 보기 · 12-06).
//   node look.cjs <나갈 폴더>
const path = require('path');
const fs = require('fs');
const { chromium } = require(path.resolve(__dirname, '../../../../../node_modules/playwright'));
const OUT = process.argv[2];
fs.mkdirSync(OUT, { recursive: true });
(async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  const ctx = await b.newContext({ viewport: { width: 540, height: 960 }, deviceScaleFactor: 2, locale: 'ko-KR', colorScheme: 'light' });
  const P = await ctx.newPage();
  await P.goto('https://lightricks-ltx-2-5.hf.space/', { waitUntil: 'domcontentloaded', timeout: 120000 });
  await P.waitForTimeout(8000);
  await P.screenshot({ path: path.join(OUT, 'look_top.jpg'), type: 'jpeg', quality: 85 });
  await P.screenshot({ path: path.join(OUT, 'look_full.jpg'), type: 'jpeg', quality: 70, fullPage: true });
  const items = await P.evaluate(() => [...document.querySelectorAll('button, input, textarea, label, h1, h2, h3, [role=button], .gr-button, a')].map((e) => {
    const r = e.getBoundingClientRect();
    return { tag: e.tagName, type: e.type || '', id: e.id || '', cls: String(e.className || '').slice(0, 50), text: (e.innerText || e.value || e.placeholder || e.getAttribute('aria-label') || '').trim().slice(0, 80), x: Math.round(r.x), y: Math.round(r.y + window.scrollY), w: Math.round(r.width), h: Math.round(r.height) };
  }).filter((r) => r.w > 0 && r.h > 0));
  fs.writeFileSync(path.join(OUT, 'look_items.json'), JSON.stringify(items, null, 1));
  console.log(items.length, 'items');
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
