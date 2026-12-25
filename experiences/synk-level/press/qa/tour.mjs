// 화면을 실제로 눌러 가며 한 장씩 찍는다: node press/qa/tour.mjs <나갈 폴더> <주소 뒤> [너비=390] [높이=844] [일…]
// 일: 숫자 n은 n번째 젤리 누르기, r숫자는 줄 누르기, t말은 자판으로 쓰기, n숫자는 숫자판 누르기, w숫자는 ms 기다리기, s이름은 찍기, enter
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { strokesOf, ROWS } from '../hangul.mjs';

const [out, at, w, h, ...acts] = process.argv.slice(2); fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--mute-audio', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
const KEY = new Map(ROWS.flat().flatMap((k) => [[k.jamo, [k.code, false]], ...(k.up !== k.jamo ? [[k.up, [k.code, true]]] : [])]));
try {
  const ctx = await browser.newContext({ viewport: { width: Number(w), height: Number(h) }, deviceScaleFactor: 2, hasTouch: Number(w) < 900 }), page = await ctx.newPage(), bad = [];
  page.on('console', (m) => m.type() === 'error' && bad.push(m.text())); page.on('pageerror', (e) => bad.push(String(e.stack ?? e).slice(0, 600)));
  await page.goto(`http://127.0.0.1:${process.env.PORT ?? 5531}/${at}`); await page.waitForFunction(() => document.documentElement.dataset.ready === '1', null, { timeout: 30_000 }).catch((e) => bad.push(`안 뜸 ${e.message.slice(0, 80)}`));
  const pads = (n) => page.waitForFunction((i) => (globalThis.press?.deck.pads.length ?? 0) >= i, n, { timeout: 6000 }).catch(() => bad.push(`젤리 ${n}개가 안 나옴`));
  for (const a of acts) {
    if (a.startsWith('js:')) await page.evaluate(a.slice(3)); else if (/^w\d+$/.test(a)) await page.waitForTimeout(Number(a.slice(1)));
    else if (a.startsWith('s')) await page.screenshot({ path: path.join(out, `${a.slice(1)}.png`) });
    else if (/^r\d$/.test(a)) await page.locator('.row').nth(Number(a[1]) - 1).click({ timeout: 4000 }).catch((e) => bad.push(`${a}: ${e.message.slice(0, 120)}`));
    else if (/^\d(h\d+)?$/.test(a)) { const hold = Number(a.split('h')[1] ?? 45); await pads(Number(a[0])); const b = await page.evaluate((i) => { const p = globalThis.press.deck.pads[i]; return p ? [p.home.x * press.view.k, p.home.y * press.view.k] : null; }, Number(a[0]) - 1); if (b) { await page.mouse.move(b[0], b[1]); await page.mouse.down(); await page.waitForTimeout(hold); await page.mouse.up(); } }
    else if (/^n\d+$/.test(a)) for (const d of a.slice(1)) { const b = await page.locator(`.hit.key[aria-label="${d}"]`).boundingBox({ timeout: 4000 }).catch(() => null); if (!b) { bad.push(`숫자 ${d}가 없음`); break; } await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); await page.waitForTimeout(70); }
    else if (a === 'enter') await page.evaluate(() => { const p = globalThis.press.deck.word; dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter' })); return Boolean(p); });
    else if (a.startsWith('t')) { await page.waitForFunction(() => globalThis.press?.deck.keys.length > 20, null, { timeout: 6000 }).catch(() => bad.push('자판이 안 나옴')); for (const j of strokesOf(a.slice(1))) { if (j === ' ') { await page.evaluate(() => globalThis.press.deck.strike('space')); continue; } const [code, up] = KEY.get(j) ?? []; if (!code) { bad.push(`없는 자모 ${j}`); continue; } await page.evaluate(([c, u]) => { if (u) globalThis.press.deck.strike('shift'); globalThis.press.deck.strike(c); }, [code, up]); await page.waitForTimeout(24); } }
  }
  console.log(bad.length ? `오류 ${bad.join('\n')}` : '오류 없음', '|', await page.evaluate(() => { const s = document.querySelector('.sheet:last-of-type'); return `${s?.className} ${(s?.innerText ?? '').replace(/\s+/g, ' ').slice(0, 160)}`; }));
} finally { await browser.close(); }
