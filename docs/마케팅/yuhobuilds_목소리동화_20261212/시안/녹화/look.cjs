// OmniVoice 웹 데모 첫 화면 생김새 보기(눌러 보지 않음) — node look.cjs <나갈 폴더>
const { chromium } = require(require('path').resolve(__dirname, '../../../../../node_modules/playwright'));
const fs = require('fs'); const path = require('path'); const OUT = process.argv[2]; fs.mkdirSync(OUT, { recursive: true });
(async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  const ctx = await b.newContext({ viewport: { width: 540, height: 960 }, deviceScaleFactor: 2, locale: 'ko-KR' });
  const p = await ctx.newPage();
  await p.goto('https://k2-fsa-omnivoice.hf.space/', { waitUntil: 'domcontentloaded', timeout: 120000 });
  await p.waitForTimeout(8000);
  await p.screenshot({ path: path.join(OUT, 'look_top.png') });
  await p.screenshot({ path: path.join(OUT, 'look_full.png'), fullPage: true });
  const items = await p.evaluate(() => [...document.querySelectorAll('button, label, textarea, input, [role=tab], h1, h2, h3')].map(e => ({ tag: e.tagName, text: (e.innerText || e.placeholder || e.getAttribute('aria-label') || '').slice(0, 80), y: Math.round(e.getBoundingClientRect().y), type: e.type || '' })).filter(x => x.text || x.type === 'file'));
  fs.writeFileSync(path.join(OUT, 'look.json'), JSON.stringify(items, null, 1));
  console.log(JSON.stringify(items.slice(0, 80)));
  await b.close();
})().catch(e => { console.error(e); process.exit(1); });
