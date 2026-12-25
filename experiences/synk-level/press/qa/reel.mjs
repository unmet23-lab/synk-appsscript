// 화면의 시계를 멈추고 조금씩 넘기며 움직임을 한 장면씩 찍는다: node press/qa/reel.mjs <나갈 폴더> <주소 뒤> <너비> <높이> <간격 ms> [일…]
// 일: 1 첫째 젤리를 톡, 1h600 600ms 꾹, r2 둘째 줄, f12 열두 장 찍기, w500 찍지 않고 넘기기, a9 아홉째 걸음의 젤리가 설 때까지 넘기기, ok 맞는 답을 톡(말 짓기는 지어 둔다), js:… 실행. 이 PC가 바빠도 움직임은 같은 때에 찍힌다
import fs from 'node:fs'; import path from 'node:path'; import { chromium } from 'playwright'; import { snapOn } from './flaws.mjs';

const [out, at, w, h, gap, ...acts] = process.argv.slice(2), step = Number(gap); fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--mute-audio'] });
try {
  const page = await (await browser.newContext({ viewport: { width: Number(w), height: Number(h) }, deviceScaleFactor: 1 })).newPage(); page.on('pageerror', (e) => console.log(String(e.stack ?? e).slice(0, 500)));
  await page.clock.install(); await page.goto(`http://127.0.0.1:${process.env.PORT ?? 5531}/${at}`); await page.waitForFunction(() => document.documentElement.dataset.ready === '1' && press.deck.pads.length > 0, null, { timeout: 30_000 }); await page.waitForTimeout(900);
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1200)); let n = 0, clock = 0;
  const shoot = async (many) => { for (let i = 0; i < many; i += 1) { await page.clock.runFor(step); clock += step; await page.screenshot({ path: path.join(out, `${String(n += 1).padStart(3, '0')}_${clock}ms.jpg`), type: 'jpeg', quality: 86, animations: 'allow' }); } };
  for (const a of acts) {
    if (/^f\d+$/.test(a)) await shoot(Number(a.slice(1))); else if (/^w\d+$/.test(a)) { await page.clock.runFor(Number(a.slice(1))); clock += Number(a.slice(1)); } else if (a.startsWith('js:')) await page.evaluate(a.slice(3));
    else if (/^r\d$/.test(a)) await page.locator('.row').nth(Number(a[1]) - 1).click();
    else if (/^a\d+$/.test(a)) { for (let i = 0; i < 120 && !(await page.evaluate((x) => press.at() === x && (press.deck.keys.length > 20 || (press.deck.pads.length > 0 && press.deck.pads.every((p) => p.film.x > .97))), Number(a.slice(1)))); i += 1) { await page.clock.runFor(100); clock += 100; await new Promise((r) => { setTimeout(r, 12); }); } }
    else if (a === 'ok' && await page.evaluate(() => press.steps()[press.at()].way === 'fit')) { const done = page.evaluate(snapOn, await page.evaluate(() => press.steps()[press.at()].q.answer)); for (let i = 0; i < 24; i += 1) await shoot(1); await done; const b = await page.evaluate(() => { const p = press.deck.pads[0]; return [p.home.x * press.view.k, p.home.y * press.view.k]; }); await page.mouse.move(...b); await page.mouse.down(); await shoot(1); await page.mouse.up(); }
    else if (a === 'ok') { const to = await page.evaluate(() => { const s = press.steps()[press.at()]; if (s.way === 'type') { press.type(s.q.accept[0]); return null; } if (s.way === 'choose') return ['row', s.q.answer]; const p = press.deck.pads.find((x) => x.value === s.q.answer); return [p.home.x * press.view.k, p.home.y * press.view.k]; }); if (to?.[0] === 'row') await page.locator('.row').nth(to[1]).click(); else if (to) { await page.mouse.move(...to); await page.mouse.down(); await page.clock.runFor(33); clock += 33; await page.mouse.up(); } }
    else { const [, i, , hold] = /^(\d)(h(\d+))?$/.exec(a), b = await page.evaluate((j) => { const p = press.deck.pads[j]; return p ? [p.home.x * press.view.k, p.home.y * press.view.k] : null; }, Number(i) - 1); if (!b) { console.log('젤리 없음', a); continue; } await page.mouse.move(b[0], b[1]); await page.mouse.down(); const f = Math.max(1, Math.round(Number(hold ?? step) / step)); await shoot(f); await page.mouse.up(); }
  }
  console.log(out, n, '장');
} finally { await browser.close(); }
