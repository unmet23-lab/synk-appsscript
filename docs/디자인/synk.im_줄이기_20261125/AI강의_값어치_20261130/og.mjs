/* 후보 /ai/ · /en/ai/ 첫 화면을 1200×630으로 찍어 공유 그림(assets/v11/og/ai-ko.jpg · ai-en.jpg)을 바꾸고, 두 쪽의 og:image 주소 해시를 맞춘다(2026-11-30).
   쓰임: node og.mjs <후보 폴더>   — 후보에 없는 파일은 공개본에서 받는다 */
import { createRequire } from 'module'; import fs from 'fs'; import path from 'path'; import crypto from 'crypto';
const { chromium } = createRequire('C:/Users/q1212/Documents/SYNK-appsscript/package.json')('playwright');
const D = path.resolve(process.argv[2]), T = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' };
fs.mkdirSync(path.join(D, 'assets/v11/og'), { recursive: true });
const b = await chromium.launch({ channel: 'chrome', headless: true });
for (const [k, u] of [['ko', 'ai/'], ['en', 'en/ai/']]) {
  const p = await (await b.newContext({ viewport: { width: 1200, height: 630 }, reducedMotion: 'reduce' })).newPage();
  await p.clock.setFixedTime(new Date('2026-11-30T14:20:00+09:00'));
  await p.route(/visit-count|social-conversion|client\.js|launch-notice/, r => r.fulfill({ status: 200, contentType: 'text/javascript', body: '' }));
  await p.route(x => x.hostname === 'synk.im', r => { let f = decodeURIComponent(new URL(r.request().url()).pathname); if (f.endsWith('/')) f += 'index.html'; const fp = path.join(D, f); fs.existsSync(fp) ? r.fulfill({ status: 200, contentType: T[path.extname(fp)], body: fs.readFileSync(fp) }) : r.fallback(); });
  await p.goto('https://synk.im/' + u, { waitUntil: 'load' }); await p.waitForTimeout(1500);
  const jpg = path.join(D, `assets/v11/og/ai-${k}.jpg`);
  await p.screenshot({ path: jpg, type: 'jpeg', quality: 86 });
  const v = crypto.createHash('sha256').update(fs.readFileSync(jpg)).digest('hex').slice(0, 12);
  const html = path.join(D, u, 'index.html'); const s = fs.readFileSync(html, 'utf8');
  const n = s.replace(new RegExp(`(/assets/v11/og/ai-${k}\\.jpg\\?v=)[0-9a-f]{12}`, 'g'), `$1${v}`);
  if (n === s) throw new Error(`${u} og:image 주소를 못 찾음`);
  fs.writeFileSync(html, n);
  console.log(k, v);
}
await b.close();
