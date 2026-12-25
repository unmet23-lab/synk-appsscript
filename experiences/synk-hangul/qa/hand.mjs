// 시험하는 손: 크롬을 띄워 골목을 열고, 글자를 끌거나 누르거나 돌린다. 화면 찍기와 로봇이 함께 쓴다.
import { chromium } from 'playwright';
import { split } from '../app/hangul.mjs';

export const PORT = process.env.HANGUL_PORT ?? '5571';
export async function open({ w = 390, h = 844, dpr = 2, url = '', touch = w < 900, before = null, wait = true } = {}) {
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--mute-audio'] });
  const page = await (await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr, hasTouch: touch })).newPage(), bad = [];
  const got = new Map(); page.on('requestfinished', async (r) => { try { got.set(new URL(r.url()).pathname, (await r.sizes()).responseBodySize); } catch { /* 닫힌 뒤에 온 답 */ } });      // 이 기기가 받은 양
  page.on('pageerror', (e) => bad.push(String(e.stack ?? e).slice(0, 500))); page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') bad.push(m.text().slice(0, 400)); });
  try {
    if (before) await before(page);
    await page.goto(`http://127.0.0.1:${PORT}/${url}`); if (wait) await page.waitForFunction(() => document.documentElement.dataset.ready === '1' || document.documentElement.dataset.state, null, { timeout: 40_000 });
  } catch (e) { await browser.close(); throw new Error(`열리지 않았다: ${e.message}\n${bad.join('\n')}`); }
  const line = touch ? await page.context().newCDPSession(page) : null; let pos = [w / 2, h * 0.8];
  const send = (type) => line.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: pos[0], y: pos[1], radiusX: 11, radiusY: 11, force: 0.5 }] });
  const hand = {
    page, bad, browser, got, get pos() { return pos; }, close: () => browser.close(), wait: (ms) => page.waitForTimeout(ms),
    down: async (x, y) => { pos = [x, y]; if (touch) await send('touchStart'); else { await page.mouse.move(x, y); await page.mouse.down(); } },
    move: async (x, y) => { pos = [x, y]; if (touch) await send('touchMove'); else await page.mouse.move(x, y); },
    up: async () => { if (touch) await send('touchEnd'); else await page.mouse.up(); },
    /** 화면의 자리: 글자, 자리, 틀 */
    letter: (ch) => page.evaluate((c) => { const { letters: L, view } = globalThis.hangul, v = view(), l = L.list.find((q) => q.ch === c && q.state === 'line') ?? L.list.find((q) => q.ch === c); const r = document.querySelector('canvas').getBoundingClientRect(); return l && [r.left + (l.at[0] - v.left) * v.k, r.top + (v.top - l.at[1]) * v.k, l.state]; }, ch),
    hoop: () => page.evaluate(() => { const { letters: L, view } = globalThis.hangul, v = view(), r = document.querySelector('canvas').getBoundingClientRect(); return [r.left + (L.hoop.x - v.left) * v.k, r.top + (v.top - L.hoop.y) * v.k, L.hoop.D * v.k]; }),
    tap: async (ch, hold = 60) => { const p = await hand.letter(ch); if (!p) return false; await hand.down(p[0], p[1]); await hand.wait(hold); await hand.up(); return true; },
    glide: async (a, b, ms = 400) => { const n = Math.max(4, Math.round(ms / 16)); for (let i = 1; i <= n; i += 1) { const t = i / n, e = t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) ** 2; await hand.move(a[0] + (b[0] - a[0]) * e, a[1] + (b[1] - a[1]) * e); await hand.wait(16); } },
    drag: async (ch, dx, dy, ms = 450) => { const p = await hand.letter(ch), h = await hand.hoop(); await hand.down(p[0], p[1]); await hand.wait(90); await hand.glide(p, [h[0] + dx * h[2], h[1] + dy * h[2]], ms); await hand.wait(60); await hand.up(); },
    /** 다른 글자만 골라 저마다의 자리에 끌어다 놓아 말 하나를 만든다 */
    make: async (word, ms = 300) => {
      const [a, v, b] = split(word), want = { a, v, b }; for (const k of ['a', 'v', 'b']) {
        const now = await page.evaluate(() => ({ parts: globalThis.hangul.letters.parts(), k: globalThis.hangul.view().k })); if (!want[k] || now.parts[k] === want[k]) continue;
        await page.waitForFunction((c) => globalThis.hangul.letters.list.some((l) => l.ch === c && l.state === 'line' && l.born <= 0), want[k], { timeout: 8000 }); const p = await hand.letter(want[k]), h = await hand.hoop(); await hand.down(p[0], p[1]); await hand.wait(80);
        await hand.glide(p, [h[0], h[1] + { a: -0.24, v: 0, b: 0.24 }[k] * h[2] + (touch ? 0.19 : 0.05) * now.k], ms); await hand.wait(60); await hand.up(); await hand.wait(300);
      }
    },
    spin: async (turn = Math.PI, ms = 900) => { const [x, y, D] = await hand.hoop(), r = D * 0.52, n = Math.round(ms / 16); await hand.down(x + r * Math.cos(-0.4), y + r * Math.sin(-0.4)); for (let i = 1; i <= n; i += 1) { const a = -0.4 + turn * (i / n); await hand.move(x + r * Math.cos(a), y + r * Math.sin(a)); await hand.wait(16); } await hand.up(); },
    until: (test, ms = 15_000) => page.waitForFunction(test, null, { timeout: ms }).then(() => true, () => false),
    shot: (path, o = {}) => page.screenshot({ path, ...o }),
    state: () => page.evaluate(() => { const g = globalThis.hangul; return { at: g.story.now?.at, word: g.letters.word(), thing: g.stage.thing.set, mood: g.stage.M.mood, t: Number(g.clock.t.toFixed(2)), quality: g.quality, list: g.letters.list.map((l) => `${l.ch}${l.state[0]}`).join(' ') }; }),
  };
  return hand;
}
