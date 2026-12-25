// 로봇이 치는 모습을 소리까지 영상으로 남기거나, 정한 때의 화면만 찍는다. 서버(dev.mjs)를 먼저 띄운다.
//   node qa/film.mjs --out <mp4> --size 390x844 --from 40 --to 74 [--fps 60] [--dpr 2] [--q "lang=mn&lanes=4"] [--robot '{"miss":0.02}'] [--since 120]
//     --since는 그때까지 찍지 않고 치기만 한다. 처음부터 친 노랫말 한 장까지 담을 때 쓴다
//   node qa/film.mjs --shots 50.2,57.4,60 --dir <폴더> --size 390x844 [같은 고름]
//   node qa/film.mjs --wav <wav> --from 40 --to 74 [같은 고름]      소리만. <이름>-손없이도 함께 남겨, 치는 소리가 노래 위로 얼마나 솟는지 잴 수 있다
// 시계를 멈추고 한 장씩 넘기며 찍는다. 소리는 무엇이 언제 났는지 적은 것을 같은 소리 길로 다시 섞으니 이 PC가 바빠도 어긋나지 않는다.
import { execFileSync } from 'node:child_process'; import fs from 'node:fs'; import { createRequire } from 'node:module'; import os from 'node:os'; import path from 'node:path';
const arg = Object.fromEntries(process.argv.slice(2).join('\u0001').split('\u0001--').map((x) => { const [k, ...v] = x.replace(/^--/, '').split('\u0001'); return [k, v.join(' ') || true]; })), [w, h] = (arg.size ?? '390x844').split('x').map(Number), dpr = Number(arg.dpr ?? 2), FPS = Number(arg.fps ?? 60), port = Number(arg.port ?? 5541);
const find = () => { for (const d of [import.meta.dirname, 'C:/Users/q1212/Documents/SYNK-appsscript']) { try { return createRequire(path.join(d, 'x.js'))('playwright'); } catch { /* 다음 자리 */ } } throw new Error('playwright가 없다'); };
const { chromium } = find(), dir = arg.dir ? path.resolve(arg.dir) : fs.mkdtempSync(path.join(os.tmpdir(), 'beat-film-')), t0 = Date.now(); fs.mkdirSync(dir, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--mute-audio'] });
try {
  /** 노래의 from초부터 시작하는 화면 하나를 열어 시계를 세운다 */
  const open = async (from) => {
    const page = await (await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr, hasTouch: w < 900, isMobile: w < 900 })).newPage(); page.on('pageerror', (e) => console.log('오류', String(e.stack ?? e).slice(0, 500))); page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) console.log(m.type(), m.text().slice(0, 300)); });
    await page.addInitScript(() => { Object.defineProperty(BaseAudioContext.prototype, 'currentTime', { get() { return performance.now() / 1000; } }); Object.defineProperty(AudioContext.prototype, 'outputLatency', { get: () => 0 }); Object.defineProperty(AudioContext.prototype, 'baseLatency', { get: () => 0 }); });
    const q = new URLSearchParams({ count: '0', log: '1', lang: 'en', ...(from ? { from: String(from) } : {}), ...Object.fromEntries(new URLSearchParams(arg.q ?? '')) });
    await page.clock.install(); await page.goto(`http://127.0.0.1:${port}/?${q}`); await page.waitForFunction(() => globalThis.game?.inside.state === 'title', null, { timeout: 60_000 }); await page.evaluate(() => { game.inside.audio.wake(); return game.inside.audio.ready; });
    await page.clock.pauseAt(await page.evaluate(() => Date.now() + 400)); let owed = 0; const step = async (ms) => { owed += ms; const n = Math.floor(owed); owed -= n; if (n) await page.clock.runFor(n); }, T = () => page.evaluate(() => (game.inside.state === 'play' || game.inside.state === 'end' ? game.inside.audio.at(performance.now()) : -99));
    if (arg.run) await page.evaluate(arg.run);
    return { page, step, T, shot: (f, o = {}) => page.screenshot({ path: f, animations: 'allow', ...o }), begin: async () => { await page.evaluate(async (o) => { const { sit } = await import('/qa-robot.mjs'); sit(game, o); game.inside.begin(); }, JSON.parse(arg.robot ?? '{}')); await step(60); } };
  };
  if (arg.shots) {
    const list = arg.shots.split(','), at = list.map(Number).filter((x) => !Number.isNaN(x)).sort((x, y) => x - y), groups = []; for (const x of at) { if (groups.length && x - groups.at(-1).at(-1) < 6) groups.at(-1).push(x); else groups.push([x]); }      // 멀리 떨어진 자리는 그 앞에서 새로 시작한다
    const first = list.find((x) => x.startsWith('title')); if (first) { const v = await open(0); await v.step(1200 + Number(first.split(':')[1] ?? 0)); await v.shot(path.join(dir, 'title.png')); await v.page.context().close(); }
    for (const g of groups) { const v = await open(arg.from !== undefined && groups.length === 1 ? Number(arg.from) : Math.max(0, g[0] - 5)); await v.begin(); for (const x of g) { for (let k = 0; k < 40000; k += 1) { const t = await v.T(), gap = t < -90 ? .05 : x - t; if (t > -90 && gap <= .0009) break; await v.step(Math.min(gap * 1000, 48)); } await v.shot(path.join(dir, `${x.toFixed(2)}.png`)); } await v.page.context().close(); }
    console.log(dir, list.length, '장', Math.round((Date.now() - t0) / 1000), '초');
  } else {
    const { page, step, T, shot, begin } = await open(Number(arg.from ?? 0)); await begin();
    if (arg.since) { await page.evaluate(() => { const { stage } = game.inside; globalThis.paint = stage.paint; stage.paint = () => {}; }); while ((await T()) < Number(arg.since)) await step(1000 / 60 * 8); await page.evaluate(() => { game.inside.stage.paint = globalThis.paint; }); }
    const a = await page.evaluate(() => performance.now() / 1000); let n = 0; const to = Number(arg.to ?? 40);
    const sound = async (long, bare = false) => Buffer.from(await page.evaluate(async ([from_, long_, bare_]) => { const { remix } = await import('/audio.mjs'), { audio } = game.inside, b = await remix(bare_ ? audio.log.filter((e) => e.act !== 'touch' && e.act !== 'duck') : audio.log, audio.buffers, audio.marks, from_, long_), L = b.getChannelData(0), R = b.getChannelData(1), v = new Int16Array(L.length * 2); for (let i = 0; i < L.length; i += 1) { v[i * 2] = Math.max(-1, Math.min(1, L[i])) * 32767; v[i * 2 + 1] = Math.max(-1, Math.min(1, R[i])) * 32767; } const u = new Uint8Array(v.buffer); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); }, [a, long, bare]), 'base64');
    if (arg.wav) { await page.evaluate(() => { game.inside.stage.paint = () => {}; }); while ((await T()) < to) { await step(1000 / 60 * 8); n += 8; } const to_ = path.parse(path.resolve(arg.wav)); for (const bare of [false, true]) { fs.writeFileSync(path.join(dir, 's.pcm'), await sound(n / 60, bare)); const out = path.join(to_.dir, `${to_.name}${bare ? '-손없이' : ''}${to_.ext || '.wav'}`); fs.mkdirSync(path.dirname(out), { recursive: true }); execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 's16le', '-ar', '44100', '-ac', '2', '-i', path.join(dir, 's.pcm'), out]); console.log(out, (n / 60).toFixed(1), '초', '걸린 때', Math.round((Date.now() - t0) / 1000)); } } else {
    while (true) { await shot(path.join(dir, `${String(n += 1).padStart(5, '0')}.jpg`), { type: 'jpeg', quality: 92 }); await step(1000 / FPS); /* 먼저 찍고 넘긴다. 첫 장이 소리의 0초다 */ if (n % 30 === 0) { const t = await T(); if (t > to) break; if (n % 300 === 0) console.log(n, '장', t.toFixed(1)); } }
    fs.writeFileSync(path.join(dir, 's.pcm'), await sound(n / FPS)); const out = path.resolve(arg.out); fs.mkdirSync(path.dirname(out), { recursive: true });
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', path.join(dir, '%05d.jpg'), '-f', 's16le', '-ar', '44100', '-ac', '2', '-i', path.join(dir, 's.pcm'), '-c:v', 'libx264', '-crf', '18', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2', '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart', out]);
    console.log(out, n, '장', (n / FPS).toFixed(1), '초', '걸린 때', Math.round((Date.now() - t0) / 1000), JSON.stringify(await page.evaluate(() => game.inside.run.score()))); }
  }
} finally { await browser.close(); if (!arg.dir) fs.rmSync(dir, { recursive: true, force: true }); }
