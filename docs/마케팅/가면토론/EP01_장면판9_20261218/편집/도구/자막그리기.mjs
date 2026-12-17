// 가면 토론 30초 장면판 — 말자막 PNG(1920×1080 투명). 상자 없는 SUIT Medium 48px 단색 흰 글, 짙은 그림자(흐림 6)와 옅은 번짐(흐림 16).
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
const 뿌리 = 'C:/Users/q1212/Documents/SYNK-appsscript';
const { chromium } = createRequire(뿌리 + '/package.json')('playwright');
const 밖 = process.argv[2];
const 줄 = JSON.parse(fs.readFileSync(process.argv[3], 'utf8')); // [{이름, 글}]
const 글꼴 = pathToFileURL(path.join(뿌리, 'docs/디자인/synk.im_두줄기_리디자인_20261208/시안/fonts/SUIT.woff2')).href;
const html = `<!doctype html><meta charset="utf-8"><style>
@font-face{font-family:SUIT;src:url('${글꼴}') format('woff2');font-weight:100 900}
html,body{margin:0;background:transparent;width:1920px;height:1080px}
.c{position:absolute;left:160px;right:160px;bottom:60px;text-align:center;font-family:SUIT;font-weight:500;font-size:48px;line-height:1.4;letter-spacing:-.02em;color:#fff;
text-shadow:0 0 6px rgba(0,0,0,.67),0 0 16px rgba(0,0,0,.35),0 2px 3px rgba(0,0,0,.5);word-break:keep-all}
.k{display:inline-flex;align-items:center;justify-content:center;width:56px;height:56px;background:#fff;color:#0a0a0a;font-weight:800;font-size:40px;letter-spacing:0;text-shadow:none;margin-right:20px;vertical-align:3px}
.s{font-size:32px;font-weight:700;margin-right:20px;vertical-align:4px}
</style><div class="c" id="c"></div>`;
const 임시 = path.join(밖, '_자막.html');
fs.writeFileSync(임시, html);
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--force-color-profile=srgb'] });
try {
  const page = await b.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  await page.goto(pathToFileURL(임시).href);
  for (const { 이름, 글, 글자, 속말 } of 줄) {
    await page.evaluate(([t, g, s]) => { const c = document.getElementById('c'); c.textContent = t; if (s) c.insertAdjacentHTML('afterbegin', '<span class="s">속마음</span>'); if (g) c.insertAdjacentHTML('afterbegin', `<span class="k">${g}</span>`); return document.fonts.ready.then(() => 1); }, [글, 글자, 속말]);
    await page.waitForTimeout(100);
    await page.screenshot({ path: path.join(밖, `${이름}.png`), omitBackground: true });
    console.log(이름, 글);
  }
} finally { await b.close(); }
