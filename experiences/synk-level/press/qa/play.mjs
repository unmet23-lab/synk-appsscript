// 손으로 하는 모습을 소리까지 영상으로 남긴다: node press/qa/play.mjs <나갈 mp4> <ko|en|mn> <너비> <높이> <일 파일(.mjs)> [초당 장수=30] [곱기=2]
// 시계를 멈추고 한 장씩 넘기며 찍고, 소리는 언제 무엇이 났는지 적어 두었다가 같은 소리판으로 다시 섞는다. 그래서 이 PC가 바빠도 그림과 소리가 어긋나지 않는다
// 일 파일은 export default async (hand) => { … } 이다. hand: page, wait(ms), tap(i, 꾹 ms), drag(i, 자리, ms), row(n), keys(말), at(고른 것), press(코드)
import { execFileSync } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { pathToFileURL } from 'node:url'; import { chromium } from 'playwright';

const GUARD = JSON.parse(/export const GUARD = (\{.*?\});/.exec(fs.readFileSync(new URL('../sound.mjs', import.meta.url), 'utf8'))[1].replace(/(\w+):/g, '"$1":').replace(/([ :-])\.(\d)/g, '$10.$2')); // 앱이 겹친 소리를 눌러 주는 값 그대로
const [out, lang, w, h, file, rate = '30', dpr = '2'] = process.argv.slice(2), FPS = Number(rate), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'level-play-')), t0 = Date.now();
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--mute-audio', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
try {
  const small = Number(w) < 900, page = await (await browser.newContext({ viewport: { width: Number(w), height: Number(h) }, deviceScaleFactor: Number(dpr), hasTouch: small })).newPage(), line = small ? await page.context().newCDPSession(page) : null; // 휴대폰 크기는 진짜 손가락으로 누른다
  page.on('response', (r) => r.status() >= 400 && console.log('못 받은 파일', r.status(), r.url())); page.on('pageerror', (e) => console.log('오류', String(e.stack ?? e).slice(0, 400)));
  await page.addInitScript(() => {
    const heard = globalThis.heard = [], S = AudioBufferSourceNode.prototype, begin = S.start, link = AudioNode.prototype.connect; heard.begin = begin;
    Object.defineProperty(BaseAudioContext.prototype, 'currentTime', { get() { return performance.now() / 1000; } });
    AudioNode.prototype.connect = function connect(to, ...more) { if (this instanceof AudioBufferSourceNode && to instanceof GainNode) this.toGain = to; else if (this instanceof GainNode) this.next = to; return link.call(this, to, ...more); };
    S.start = function start(when = 0, offset = 0, duration = Infinity) { if (this.context instanceof OfflineAudioContext) { begin.call(this, when, offset, ...(Number.isFinite(duration) ? [duration] : [])); return; } const now = performance.now() / 1000, speed = this.playbackRate.value, long = Math.min(duration, this.buffer.duration - offset), voice = this.toGain?.next === this.context.destination; this.mark = { at: Math.max(when, now), offset, long, speed, gain: voice ? 1 : this.toGain?.gain.value ?? 1, voice, buffer: this.buffer }; heard.push(this.mark); setTimeout(() => this.onended?.(new Event('ended')), (this.mark.at - now + long / speed) * 1000); };
    S.stop = function stop() { if (this.mark) this.mark.cut = performance.now() / 1000; };
  });
  await page.addInitScript((l) => { localStorage.setItem('synk.lang', l); }, lang);
  // 쪽 안의 영상도 멈춘 시계를 모른다. 틀고 멈추는 것만 적어 두고 한 장마다 그만큼씩 넘긴다
  await page.addInitScript(() => {
    const M = HTMLMediaElement.prototype, on = globalThis.rolling = new Set();
    Object.defineProperty(M, 'paused', { get() { return !on.has(this); } }); M.pause = function pause() { on.delete(this); };
    M.play = function play() { if (!on.has(this)) { on.add(this); this.begun = false; if (this.readyState === 0) { this.preload = 'auto'; this.load(); } this.at = this.currentTime; } return Promise.resolve(); };
  });
  await page.clock.install(); await page.goto(`http://127.0.0.1:${process.env.PORT ?? 5531}/?lang=${lang}`); await page.waitForFunction(() => document.documentElement.dataset.ready === '1', null, { timeout: 30_000 });
  await page.evaluate(() => { const d = document.createElement('div'); d.id = 'finger'; d.style.cssText = 'position:fixed;z-index:99999;width:46px;height:46px;margin:-23px 0 0 -23px;border-radius:50%;background:rgba(120,120,120,.42);pointer-events:none;opacity:0;left:0;top:0'; document.body.append(d); });
  await new Promise((r) => { setTimeout(r, 900); }); await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1500));
  let n = 0, owed = 0, pos = [Number(w) / 2, Number(h) * .8], from = await page.evaluate(() => performance.now() / 1000);
  /** 여기까지 찍은 것은 버리고 지금부터 영상으로 삼는다 */
  const cut = async () => { for (const f of fs.readdirSync(dir)) fs.rmSync(path.join(dir, f)); n = 0; from = await page.evaluate(() => performance.now() / 1000); };
  /** 브라우저가 스스로 돌리는 움직임(animate와 transition)은 멈춘 시계를 모른다. 하나하나 붙들어 같은 시계로 넘긴다 */
  const tween = (ms) => page.evaluate((by) => { const own = globalThis.tweens ??= new WeakMap(); for (const a of document.getAnimations()) { if (a.playState === 'finished' || a.playState === 'idle') continue; const end = a.effect?.getComputedTiming().endTime ?? 0; if (!own.has(a)) { a.pause(); own.set(a, 0); a.currentTime = 0; continue; } const t = own.get(a) + by; own.set(a, t); if (t >= end && Number.isFinite(end)) a.finish(); else a.currentTime = t; } }, ms);
  const films = (ms) => page.evaluate(async (by) => {
    const once = (v, ...names) => new Promise((r) => { for (const n of names) v.addEventListener(n, r, { once: true }); });
    for (const v of [...globalThis.rolling]) {
      if (!v.isConnected) { globalThis.rolling.delete(v); continue; } if (v.readyState < 2) await once(v, 'loadeddata', 'error'); if (v.error) { globalThis.rolling.delete(v); continue; }
      if (!v.begun) { v.begun = true; v.dispatchEvent(new Event('playing')); } let t = v.at + by / 1000; if (t >= v.duration - .001) { if (!v.loop) { globalThis.rolling.delete(v); v.dispatchEvent(new Event('ended')); continue; } t %= v.duration; }
      v.at = t; const seen = once(v, 'seeked', 'error'); v.currentTime = t; await seen;
    }
  }, ms);
  const frame = async () => { owed += 1000 / FPS; const ms = Math.floor(owed); owed -= ms; await page.clock.runFor(ms); await tween(ms); await films(ms); await page.screenshot({ path: path.join(dir, `${String(n += 1).padStart(5, '0')}.jpg`), type: 'jpeg', quality: 90, animations: 'allow' }); };
  const wait = async (ms) => { for (let i = Math.round(ms * FPS / 1000); i > 0; i -= 1) await frame(); };
  const finger = (on) => page.evaluate(([x, y, o]) => { const d = document.getElementById('finger'); d.style.left = `${x}px`; d.style.top = `${y}px`; d.style.opacity = o; }, [...pos, on ? 1 : 0]);
  const at = (sel, i = 0) => page.evaluate(([s, j]) => { const r = document.querySelectorAll(s)[j].getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, [sel, i]);
  const pad = (i) => page.evaluate((j) => { const p = press.deck.pads[j]; return p ? [p.home.x * press.view.k, p.home.y * press.view.k] : null; }, i);
  const touch = (type) => line.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: pos[0], y: pos[1], radiusX: 11, radiusY: 11, force: .5 }] });
  const down = async (x, y) => { pos = [x, y]; if (!small) await page.mouse.move(x, y); await finger(true); await (small ? touch('touchStart') : page.mouse.down()); }, up = async () => { await (small ? touch('touchEnd') : page.mouse.up()); await finger(false); };
  /** 젤리가 다 설 때까지 넘긴다(찍으면서) */
  const ready = async (many = null, most = 9000) => { for (let i = 0; i < most * FPS / 1000; i += 1) { if (await page.evaluate((m) => press.deck.pads.length > 0 && (m === null || press.deck.pads.length === m) && press.deck.pads.every((p) => p.film.x > .97), many)) return; await frame(); await new Promise((r) => { setTimeout(r, 1); }); } console.log('젤리가 안 섰다', n); };
  const tap = async (i = 0, hold = 70) => { const p = await pad(i); if (!p) { console.log('젤리 없음', i, n); return; } await down(...p); await wait(Math.max(34, hold)); await up(); };
  const glide = async (a, b, ms) => { const many = Math.max(3, Math.round(ms * FPS / 1000)); for (let i = 1; i <= many; i += 1) { const t = i / many, e = t < .5 ? 2 * t * t : 1 - 2 * (1 - t) ** 2; pos = [a[0] + (b[0] - a[0]) * e, a[1] + (b[1] - a[1]) * e]; await (small ? touch('touchMove') : page.mouse.move(...pos)); await finger(true); await frame(); } };
  const drag = async (i, to, ms = 600, press_ = 140) => { const p = await pad(i); await down(...p); await wait(press_); await glide(p, to, ms); await wait(90); await up(); };
  const row = async (i) => { const p = await at('.row', i); await down(...p); await wait(60); await up(); };
  const click = async (sel, i = 0) => { const p = await at(sel, i); await down(...p); await wait(60); await up(); };
  /** 젤리 자판을 한 글자씩 친다 */
  const keys = async (text, gap = 130) => {
    const list = await page.evaluate(() => press.deck.keys.map((q) => ({ word: q.item.word, up: q.item.up, value: q.value, at: [q.home.x * press.view.k, q.home.y * press.view.k] }))), hit = async (k) => { await down(...k.at); await wait(50); await up(); await wait(gap - 50); };
    for (const j of await page.evaluate((t) => press.strokes(t), text)) { const low = list.find((q) => q.word === j), high = low ? null : list.find((q) => q.up === j); if (low) await hit(low); else if (high) { await hit(list.find((q) => q.value === 'shift')); await hit(high); } else await hit(list.find((q) => q.value === (j === ' ' ? 'space' : j))); }
  };
  const hand = { page, count: () => n, cut, wait, ready, tap, drag, row, click, keys, at, pad, down, up, glide, run: (code, arg) => page.evaluate(code, arg) };
  await (await import(pathToFileURL(path.resolve(file)).href)).default(hand);
  const bytes = await page.evaluate(async ([from_, G]) => {
    const end = performance.now() / 1000 - from_, R = 44100, ctx = new OfflineAudioContext(1, Math.ceil(end * R), R), bus = ctx.createGain(), guard = ctx.createDynamicsCompressor(); bus.gain.value = .9; for (const [k, v] of Object.entries(G)) guard[k].value = v; bus.connect(guard); guard.connect(ctx.destination);
    for (const m of globalThis.heard) { const t = m.at - from_, long = m.cut ? Math.min(m.long, Math.max(0, (m.cut - m.at) * m.speed)) : m.long; if (t + long < 0 || t > end || long <= 0) continue; const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = m.buffer; s.playbackRate.value = m.speed; g.gain.value = m.gain; s.connect(g); g.connect(m.voice ? ctx.destination : bus); s.start(Math.max(0, t), m.offset, long); }
    const d = (await ctx.startRendering()).getChannelData(0), v = new Int16Array(d.length); for (let i = 0; i < d.length; i += 1) v[i] = Math.max(-1, Math.min(1, d[i])) * 32767; const b = new Uint8Array(v.buffer); let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768)); return btoa(s);
  }, [from, GUARD]);
  fs.writeFileSync(path.join(dir, 's.pcm'), Buffer.from(bytes, 'base64')); fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', path.join(dir, '%05d.jpg'), '-f', 's16le', '-ar', '44100', '-ac', '1', '-i', path.join(dir, 's.pcm'), '-c:v', 'libx264', '-crf', '19', '-pix_fmt', 'yuv420p', '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2', '-c:a', 'aac', '-b:a', '160k', '-shortest', '-movflags', '+faststart', out]);
  console.log(out, n, '장', (n / FPS).toFixed(1), '초', '소리', await page.evaluate(() => globalThis.heard.length), '걸린 때', Math.round((Date.now() - t0) / 1000));
} finally { await browser.close(); fs.rmSync(dir, { recursive: true, force: true }); }
