// 앱처럼 앉히고 나가 본다(약속은 experiences/synk-games/README.md). 서버(dev.mjs)를 먼저 띄운다: node qa/seat.mjs [포트=5541]
//   같은 자리에 되풀이해 앉혀도 남는 것이 없는지, 앉는 도중에 나가거나 받다가 끊겨도 넘어지지 않는지, 느린 휴대폰에서 첫 그림이 4초 안에 서는지 본다.
import { createRequire } from 'node:module'; import path from 'node:path'; import { say as wordsOf } from '../words.mjs'; import { checkResult } from '../../synk-games/deck.mjs'; import { readFileSync } from 'node:fs';
const port = Number(process.argv[2] ?? 5541), HOME = `http://127.0.0.1:${port}/`, find = () => { for (const d of [import.meta.dirname, 'C:/Users/q1212/Documents/SYNK-appsscript']) { try { return createRequire(path.join(d, 'x.js'))('playwright'); } catch { /* 다음 자리 */ } } throw new Error('playwright가 없다'); };
const wrong = [], say = (name, ok, more = '') => { console.log(ok ? '맞음' : '틀림', name, more); if (!ok) wrong.push(name); };
const PAGE = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>@font-face{font-family:SUIT;src:url(/fonts/SUIT.woff2);font-weight:100 900}@font-face{font-family:'Inter Tight';src:url(/fonts/InterTight.woff2);font-weight:100 900}html,body{height:100%;margin:0;background:#050505}#seat{position:fixed;inset:0;visibility:hidden}</style>`;
const browser = await find().chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--autoplay-policy=no-user-gesture-required'] });
/** 빈 앱 한 쪽. 연 소리판과 그림판, 창에 붙은 듣개를 세어 둔다 */
async function app({ width = 390, height = 844 } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }), page = await context.newPage(), errors = []; page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)));
  await page.addInitScript(() => {
    const kept = globalThis.kept = { sounds: [], boards: new Set(), ears: 0, frames: 0 }, AC = globalThis.AudioContext; globalThis.AudioContext = class extends AC { constructor(...a) { super(...a); kept.sounds.push(this); } };
    const get = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function getContext(kind, ...a) { const c = get.call(this, kind, ...a); if (kind === 'webgl2' && c) kept.boards.add(c); return c; };
    for (const t of [window, document]) { const { addEventListener: add, removeEventListener: drop } = t; t.addEventListener = function on(...a) { kept.ears += 1; return add.apply(t, a); }; t.removeEventListener = function off(...a) { kept.ears -= 1; return drop.apply(t, a); }; }
    const raf = globalThis.requestAnimationFrame; globalThis.requestAnimationFrame = (f) => { kept.frames += 1; return raf(f); };
    globalThis.left = async () => { await new Promise((r) => { setTimeout(r, 120); }); const was = kept.frames; await new Promise((r) => { setTimeout(r, 200); }); return { sounds: kept.sounds.filter((x) => x.state !== 'closed').length, boards: [...kept.boards].filter((x) => !x.isContextLost()).length, ears: kept.ears, frames: kept.frames - was, nodes: document.querySelectorAll('.beat').length }; };
    /** 앱이 하듯 앉힌다: 감춘 자리에 앉히고, 다 서면 보인다 */
    globalThis.sit = async (o = {}, { early = 0 } = {}) => {
      const { mount } = await import('/game.mjs'), el = document.createElement('div'); el.id = 'seat'; document.body.append(el); const got = { ends: [], left: 0 }, coming = mount(el, { skin: 'level', lang: 'mn', ...o, onEnd: (r) => { got.ends.push(r); }, onLeave: () => { got.left += 1; } });
      if (early !== 0) { await new Promise((r) => { setTimeout(r, early); }); el.remove(); }
      try { got.api = await coming; } catch (e) { got.error = String(e); } el.style.visibility = 'visible'; got.el = el; return globalThis.now = got;
    };
  });
  await page.route('**/app.html', (r) => r.fulfill({ contentType: 'text/html; charset=utf-8', body: PAGE })); return { context, page, errors, open: () => page.goto(`${HOME}app.html`) };
}
const none = (x) => Object.values(x).every((n) => n === 0), words = JSON.parse(readFileSync(new URL('../../synk-games/decks/level-u13.json', import.meta.url), 'utf8')), deck = 'fetch("/synk-games/decks/level-u13.json").then((r) => r.json())';
async function again() {
  const a = await app(); await a.open(); const out = await a.page.evaluate(`(async () => { const deck = await ${deck}, tall = []; for (let k = 0; k < 12; k += 1) { const g = await sit({ deck, song: 'meeting', options: { skipCount: true, from: 14 } }); g.api.inside.begin(); await g.api.inside.audio.ready; await new Promise((r) => { setTimeout(r, k % 3 ? 500 : 60); }); if (k % 4 === 1) g.api.pause(); g.api.leave(); g.api.leave(); tall.push(g.left); g.el.remove(); } return { left: await left(), tall }; })()`);
  say('열두 번 앉혔다 나가도 남는 것이 없다', none(out.left) && !a.errors.length, JSON.stringify(out.left) + a.errors.join(' ')); say('나가기는 한 번만 알린다', out.tall.every((n) => n === 1)); await a.context.close();
}
async function away() {
  const a = await app(); await a.open(); const out = await a.page.evaluate(`(async () => { const deck = await ${deck}, end = []; for (const early of [1, 60, 200, 500]) { const g = await sit({ deck, song: 'meeting' }, { early }); end.push(g.error ? '넘어짐 ' + g.error : '앉음'); g.api?.leave(); } return { end, left: await left() }; })()`);
  say('앉는 도중에 자리를 치워도 넘어지지 않고 모두 놓는다', none(out.left) && out.end.every((x) => x === '앉음') && !a.errors.length, `${out.end.join(', ')} ${JSON.stringify(out.left)} ${a.errors.join(' ')}`); await a.context.close();
}
async function broken() {
  const a = await app(); let cut = /song\.json/; await a.page.route((u) => cut?.test(u.pathname) ?? false, (r) => r.fulfill({ status: 503, body: '' })); await a.open();
  const one = await a.page.evaluate(`(async () => { const g = await sit({ song: 'meeting' }); return { error: g.error ?? null, left: await left() }; })()`); say('악보를 못 받으면 까닭을 앱에 넘기고 모두 놓는다', Boolean(one.error) && none(one.left), `${one.error} ${JSON.stringify(one.left)}`);
  cut = /\.mp3/; const two = await a.page.evaluate(`(async () => { document.getElementById('seat')?.remove(); const g = await sit({ song: 'meeting', options: { skipCount: true } }); const { inside } = g.api; inside.begin(); await new Promise((r) => { setTimeout(r, 900); }); return { state: inside.state, hint: document.querySelector('.b-hint').textContent }; })()`); say('노래를 못 받으면 제목으로 돌아와 다시 눌러 달라고 한다', two.state === 'title' && two.hint === wordsOf('mn').noSound, JSON.stringify(two));
  cut = null; const three = await a.page.evaluate(`(async () => { now.api.inside.begin(); for (let k = 0; k < 60 && now.api.inside.state !== 'play'; k += 1) await new Promise((r) => { setTimeout(r, 100); }); const s = now.api.inside.state; now.api.leave(); return { s, left: await left() }; })()`); say('다시 누르면 다시 받아 시작한다', three.s === 'play' && none(three.left) && !a.errors.length, JSON.stringify(three) + a.errors.join(' ')); await a.context.close();
}
async function end() {
  for (const [name, onward] of [['하루 공부에 앉은 판은 큰 단추가 다음 공부로 간다', 'Үргэлжлүүлэх'], ['놀러 온 판은 다시 하기가 크다', null]]) {
    const a = await app(); await a.open(); await a.page.$eval('body', () => { kept.ears = 0; }); /* 화면 도구가 쪽 안에 붙이는 듣개는 세지 않는다 */ await a.page.evaluate(`(async () => { const deck = await ${deck}; await sit({ deck, song: 'meeting', onward: ${JSON.stringify(onward)}, options: { skipCount: true, from: 140 } }); const { inside } = now.api; inside.begin(); while (inside.state !== 'play') await new Promise((r) => { setTimeout(r, 50); }); await new Promise((r) => { setTimeout(r, 400); }); inside.finish(); })()`);
    await a.page.waitForSelector('.b-end[data-on] .b-jelly', { timeout: 20_000 }); await a.page.waitForTimeout(1400); const text = (await a.page.textContent('.b-end .b-jelly')).trim(), small = await a.page.$$eval('.b-acts button:not(.b-jelly)', (l) => l.map((b) => b.textContent.trim())), first = await a.page.$eval('.b-end .b-jelly', (b) => { const p = b.getBoundingClientRect(); return Math.abs(p.left + p.width / 2 - innerWidth / 2) < 3; });
    if (process.argv[3]) await a.page.screenshot({ path: path.resolve(process.argv[3], onward ? 'end-onward.png' : 'end-play.png') });
    const band = await a.page.evaluate(() => { const { audio } = now.api.inside, on = () => audio.encore?.(performance.now()) !== null; return [on(), now.api.inside.state]; }); say('  판이 끝나도 밴드는 이어 연주한다', band[0] && band[1] === 'end', band.join(' ')); if (!onward) say('  앱이 멈추면 그 연주도 그친다', await a.page.evaluate(() => { now.api.pause(); return (now.api.inside.audio.encore?.(performance.now()) ?? null) === null; }));
    const told = () => a.page.evaluate(() => now.ends), before = await told();
    await a.page.click('.b-end .b-jelly'); await a.page.waitForTimeout(300); const after = await a.page.evaluate(() => ({ left: now.left, state: document.querySelector('.beat')?.dataset.state ?? null, ink: now.ends[0]?.keep?.ink?.length })), all = await told(), bad = all.flatMap((r) => checkResult(r, words)); say('  결과는 판이 끝날 때 꼭 한 번, 약속한 꼴로 알린다', before.length === 1 && all.length === 1 && !bad.length, `누르기 전 ${before.length}, 누른 뒤 ${all.length} ${bad.join(' ')}`); if (onward) { const rest = await a.page.evaluate(() => globalThis.left()); say('  연주가 흐르는 채로 나가도 남는 것이 없다', none(rest), JSON.stringify(rest)); }
    say(name, onward ? text === onward && after.left === 1 && after.state === null : text !== '' && after.left === 0 && after.state !== 'end', `「${text}」 곁에 ${small.join(', ')} ${JSON.stringify(after)}`); say('  큰 단추가 가운데에 선다', first); if (a.errors.length) say('  오류 없음', false, a.errors.join(' ')); await a.context.close();
  }
}
/** 손님이 겪을 만한 거친 순간: 노래를 받는 중의 멈춤, 두 엄지로 세는 박, 화면을 돌리다 놓친 그림, 아직 보이지 않는 단추 */
async function rough() {
  const a = await app(); let gate = null, open = null, cuts = 0; await a.page.route('**/meeting/back.mp3', async (r) => { if (gate) await gate; await r.continue(); }); await a.page.route('**/wide-amb.webp', (r) => ((cuts += 1) === 1 ? r.fulfill({ status: 503, body: '' }) : r.continue())); await a.open();
  gate = new Promise((r) => { open = r; }); await a.page.evaluate(`(async () => { const deck = await ${deck}; await sit({ deck, song: 'meeting', options: { log: [] } }); now.api.inside.begin(); await new Promise((r) => { setTimeout(r, 200); }); now.api.pause(); })()`); open(); gate = null;
  const wait = await a.page.evaluate(async () => { const { inside } = now.api; await inside.audio.ready; await new Promise((r) => { setTimeout(r, 700); }); return [inside.state, inside.audio.state]; }); say('노래를 받는 중에 앱이 멈추면, 늦게 온 노래가 저절로 시작하지 않는다', wait[0] === 'title' && wait[1] !== 'playing', wait.join(' '));
  await a.page.setViewportSize({ width: 844, height: 390 }); await a.page.waitForTimeout(2600); const turned = await a.page.evaluate(() => ({ tall: document.querySelector('.beat').dataset.tall, title: now.api.inside.stage.slotOf('title.meeting') >= 0 })); say('화면을 돌리다 그림 한 장을 못 받으면 다시 받아 돌린다', cuts > 1 && turned.tall === 'false' && turned.title && !a.errors.length, `${JSON.stringify(turned)} 받은 횟수 ${cuts} ${a.errors.join(' ')}`); await a.page.setViewportSize({ width: 390, height: 844 }); await a.page.waitForTimeout(300);
  const beat = await a.page.evaluate(async () => { const { inside } = now.api, { audio } = inside, sleep = (ms) => new Promise((r) => { setTimeout(r, ms); }); audio.log.length = 0; inside.begin(); while (inside.state !== 'count') await sleep(20); let wood = []; while (wood.length < 8) { await sleep(20); wood = audio.log.filter((x) => x.act === 'touch' && x.gain >= 1.2 && x.rate).map((x) => x.t); } for (const at of wood.slice(0, 4)) { await sleep(Math.max(0, (at + audio.lag - audio.ctx.currentTime) * 1000)); inside.strike(0, performance.now()); inside.strike(1, performance.now()); } await sleep(600); const s = inside.state; now.api.leave(); return s; }); say('여덟 박을 두 엄지로 함께 쳐도 네 박 만에 넘어가지 않는다', beat === 'count', beat);
  await a.page.evaluate(`(async () => { document.getElementById('seat')?.remove(); const deck = await ${deck}; await sit({ deck, song: 'meeting', onward: 'Үргэлжлүүлэх', options: { skipCount: true, from: 140 } }); const { inside } = now.api; inside.begin(); while (inside.state !== 'play') await new Promise((r) => { setTimeout(r, 50); }); await new Promise((r) => { setTimeout(r, 300); }); inside.finish(); })()`);
  await a.page.keyboard.press('Tab'); await a.page.keyboard.press('Enter'); await a.page.waitForTimeout(200); const early = await a.page.evaluate(() => [now.left, document.querySelector('.b-end').hasAttribute('data-ready')]); say('포스터가 뜨기 전에는 보이지 않는 단추가 눌리지 않는다', early[0] === 0, early.join(' ')); await a.context.close();
}
/** 20Mbps, 넉넉히 네 배 느린 손. 세 번 재어 가운데 값을 본다 */
async function slow() {
  const took = []; for (let k = 0; k < 3; k += 1) {
    const a = await app(), cdp = await a.context.newCDPSession(a.page); await a.open(); await cdp.send('Network.enable'); await cdp.send('Network.setCacheDisabled', { cacheDisabled: true }); await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 40, downloadThroughput: 20e6 / 8, uploadThroughput: 10e6 / 8 }); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    took.push(await a.page.evaluate(`(async () => { const deck = await ${deck}, from = performance.now(); await sit({ deck, song: 'meeting' }); return Math.round(performance.now() - from); })()`)); if (process.argv[3] && !k) await a.page.screenshot({ path: path.resolve(process.argv[3], 'first.png') }); await a.context.close();
  }
  say('느린 휴대폰에서 첫 그림이 4초 안에 선다', took.sort((x, y) => x - y)[1] < 4000, `${took.join(', ')}ms`);
}
try { await Promise.all([again(), away()]); await Promise.all([broken(), end()]); await rough(); await slow(); } finally { await browser.close(); }
console.log(wrong.length ? `틀린 것 ${wrong.length}: ${wrong.join(' / ')}` : '모두 맞음'); process.exitCode = wrong.length ? 1 : 0;
