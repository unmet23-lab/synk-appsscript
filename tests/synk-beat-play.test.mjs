// SYNK 비트를 앉혀 놓고 친다. 브라우저의 시계, 그림판, 소리판만 흉내 내고 악보, 판정, 종이, 뜻과 글자의 자리는 mount가 하는 그대로다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { AHEAD, glance, paging, READ } from '../experiences/synk-beat/chart.mjs';
import { result } from '../experiences/synk-beat/judge.mjs';
import { checkResult } from '../experiences/synk-games/deck.mjs';

const read = (p) => JSON.parse(readFileSync(new URL(`../experiences/${p}`, import.meta.url), 'utf8')), foleys = read('synk-beat/art/foley.json');
const noop = () => {}, fake = (own = {}) => new Proxy(own, { get: (o, k) => (k in o ? o[k] : k === 'then' ? undefined : noop) });
// 시계와 소리판은 시험 전체에 하나다. 소리 코드는 처음 불릴 때 본 소리판을 끝까지 쓰니, 휴대폰마다 새로 만들면 뒤의 시험은 멈춘 시계로 돈다
let now = 1000; const played = [], node = () => fake(Object.fromEntries(['gain', 'frequency', 'Q', 'threshold', 'ratio', 'attack', 'release', 'playbackRate'].map((k) => [k, fake()])));
class Board {
  state = 'running'; sampleRate = 44100; get currentTime() { return (this.stopped ?? now) / 1000 - (this.lost ?? 0); } createBuffer() { return { getChannelData: () => [] }; } createBufferSource() { const s = node(); s.start = (at, from, long) => played.push([from, long]); return s; }
  suspend() { this.state = 'suspended'; this.stopped = now; } async resume() { if (this.stopped !== undefined) this.lost = (this.lost ?? 0) + (now - this.stopped) / 1000; delete this.stopped; this.state = 'running'; } async close() { this.state = 'closed'; } decodeAudioData(_, done) { done({ sampleRate: 44100, duration: 200, getChannelData: () => [] }); }
}
for (const k of ['createGain', 'createDynamicsCompressor', 'createConvolver', 'createBiquadFilter']) Board.prototype[k] = node;

/** 휴대폰 한 대. open으로 노래를 앉히고, to로 노래의 그 때까지 흘려보낸다 */
function phone(t, { width = 390, height = 844 } = {}) {
  let serial = 0, glyph = null, resized = null, foley = null, touch = true, root = null, blind = false, bare = false /* 그림판이 지워진 채인지 */, onto = null; const box = { width, height, top: 0, left: 0 }, timers = new Map(), frames = new Map(), events = {}, games = [];
  const gl = fake({ LINK_STATUS: 1, getProgramParameter: (_, what) => (what === 1 ? true : 0), isContextLost: () => false, createFramebuffer: () => ({}), bindFramebuffer: (_, to) => { onto = to; }, drawArrays: () => { if (!onto) bare = false; }, texSubImage2D: (...a) => { if (a.at(-1) instanceof Float32Array) glyph = a.at(-1); } }), pen = fake({ getImageData: () => ({ data: [] }), createImageData: () => ({ data: [] }), measureText: (s) => ({ actualBoundingBoxAscent: 10, actualBoundingBoxDescent: 2, width: s.length * 30 }) });
  const parts = {}, element = () => fake({ classList: { contains: () => false }, children: [], dataset: {}, style: { setProperty(k, v) { this[k] = v; } }, addEventListener: (k, f) => { events[k] = f; }, getBoundingClientRect: () => box, getContext: (k) => (k !== 'webgl2' ? pen : blind ? null : gl), querySelector: (k) => (parts[k] ??= k === '.b-stage' ? Object.defineProperty(element(), 'width', { set: () => { bare = true; }, get: () => box.width }) : element()) });
  const world = {
    AudioContext: Board, OfflineAudioContext: Board, devicePixelRatio: 1, localStorage: { getItem: () => null, setItem: noop }, document: { createElement: (k) => { const made = element(); if (k === 'div') root = made; return made; }, querySelector: () => true, addEventListener: noop, removeEventListener: noop, hidden: false }, matchMedia: (q) => ({ matches: touch && q.includes('coarse') }), addEventListener: noop, removeEventListener: noop, ResizeObserver: class { constructor(f) { resized = f; } observe() {} disconnect() {} }, createImageBitmap: async () => ({ width: 1, height: 1, close: noop }),
    fetch: async (url) => { if (String(url).endsWith('foley.wav')) await foley; const bytes = () => readFileSync(new URL(url)); return { ok: true, headers: new Headers({ 'content-length': statSync(new URL(url)).size }), json: async () => JSON.parse(bytes()), blob: async () => new Blob([bytes()]), arrayBuffer: noop }; }, innerWidth: width, innerHeight: height, requestAnimationFrame: (f) => { frames.set(serial += 1, f); return serial; }, cancelAnimationFrame: (id) => frames.delete(id), setTimeout: (f, ms = 0) => { timers.set(serial += 1, { f, at: now + ms }); return serial; }, clearTimeout: (id) => timers.delete(id),
  };
  const was = Object.keys(world).map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]); for (const [k, value] of Object.entries(world)) Object.defineProperty(globalThis, k, { value, configurable: true, writable: true }); Object.defineProperty(performance, 'now', { value: () => now, configurable: true });
  t.after(() => { for (const g of games) g.leave(); for (const [k, d] of was) { if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k]; } delete performance.now; });
  const tick = (ms = 16) => { now += ms; for (const [id, { at, f }] of [...timers]) if (at <= now && timers.delete(id)) f(); for (const [id, f] of [...frames]) if (frames.delete(id)) f(now); }, settle = () => new Promise((done) => { setImmediate(done); });
  return {
    tick, settle, parts, events, gl, timers, frames, get root() { return root; }, /** 다음에 앉힐 화면의 크기. 글쇠로 치는 컴퓨터면 key가 참이다 */ size(w, h, key = false) { Object.assign(box, { width: w, height: h }); touch = !key; }, set foley(p) { foley = p; }, /** 3D 그림판이 없는 기기 */ set blind(v) { blind = v; }, click: (dataset) => events.click({ target: { closest: () => ({ dataset, classList: { contains: () => false }, setAttribute: noop }) } }),
    /** 화면의 크기를 바꾼다. 브라우저는 그 장을 그린 뒤에야 바뀐 크기를 알리고, 그 답이 끝나는 대로 화면에 내보낸다. look은 그 순간에 불린다 */ async resize(w, h, look = noop) { Object.assign(box, { width: w, height: h }); const done = resized(); await settle(); look(bare); await done; tick(); }, get bare() { return bare; }, tapPaper: () => events.pointerdown({ target: { closest: () => null }, preventDefault: noop, clientX: 180, clientY: 70, timeStamp: now, pointerId: 2 }),
    async open(id, { deck = null, lang = 'mn', onEnd, onLeave, ...options } = {}) {
      const { mount } = await import('../experiences/synk-beat/game.mjs'), coming = mount(element(), { song: id, lang, deck, onEnd, onLeave, options: { skipCount: true, lanes: 2, word: 1, hand: 'normal', seed: 7, ...options } }); let sat = false; coming.then(() => { sat = true; }, () => { sat = true; }); for (let k = 0; k < 2000 && !sat; k += 1) { await settle(); tick(); } assert.ok(sat, `${id}이 앉지 않는다`);
      const game = await coming, a = game.inside, slot = (li) => a.stage.slotOf(`l${li}.${a.stage.frame.tall}`), seen = { flies: [], says: [], pads: [] }, { paint } = a.stage; games.push(game); a.stage.paint = (s) => { seen.flies = s.flies.filter((f) => !f.flat); seen.says = s.flies.filter((f) => f.flat).map((f) => f.text); seen.pads = s.pads; paint(s); };
      return { game, a, slot, seen, /** 노래를 시작한다 */ async start() { await a.begin(); tick(245); tick(30); }, to(time) { while (time - a.audio.at(now) > .0161) tick(); const left = (time - a.audio.at(now)) * 1000; if (left > 0) tick(left); }, /** 그 줄의 뜻이 드러난 만큼(0에서 1) */ meaning: (li) => glyph[(slot(li) * 64 + a.stage.footing(slot(li))?.mean) * 4] / .82, /** 종이에 앉은 글자의 [잉크, 번짐, 자국, 꼴] */ ink: (li, i) => { const s = a.stage.footing(slot(li)); return [...glyph.slice((slot(li) * 64 + s.marks.get(i)) * 4).slice(0, 4)]; } };
    },
  };
}
/** 첫 주의 말을 모두 배운 묶음. 줄마다 뜻이 감춰진 채 온다 */
const learnt = () => { const deck = read('synk-games/decks/hangul-w1.json'); return { ...deck, known: deck.items.map((x) => x.id) }; };
const asks = (c) => c.notes.filter((n) => n.part === 'choose' && n.right), wrongOf = (c, n) => c.notes[c.groups[n.group].notes.find((k) => k !== n.k)], lastItem = (a, deck) => result(a.run, a.song, a.chart, deck, 9).items.at(-1);

test(`고르기 ${READ}초 앞이면 그 줄의 글이 다 드러나 있다. 넘어온 종이든, 앞 종이의 걷힌 아랫단이든`, async (t) => {
  const p = phone(t), looked = { turn: 0, peel: 0 };
  for (const id of ['arayo', 'meeting']) {
    const { a, slot, start, to, game } = await p.open(id); await start(); const { peekAt } = glance(a.chart.notes, paging(a.song, a.chart.notes), 'normal');
    for (const n of asks(a.chart)) { if (n.t - READ < a.t) continue; to(n.t - READ); const s = slot(n.line), { roll } = a.stage, how = peekAt[n.line] === Infinity ? 'turn' : 'peel', bare = how === 'turn' ? roll.up / .9 : (roll.up + roll.peek) / (a.stage.footing(s).lift * .9); assert.ok(roll.a === s || (roll.b === s && bare >= 1), `${id} 「${n.text}」 ${READ}초 앞에 ${{ turn: '종이', peel: '아랫단' }[how]}가 덜 드러났다(${bare.toFixed(2)})`); looked[how] += 1; }
    game.leave();
  }
  assert.ok(looked.peel > 5 && looked.turn > 0, `살핀 물음이 ${JSON.stringify(looked)}뿐이다`);
});

test('나갈 때 앱이 약속을 돌려주면 마지막 그림을 그때까지 세워 둔다. 끝내 놓아 주지 않아도 1.5초면 걷고, 돌려주지 않으면 바로 걷는다', async (t) => {
  const p = phone(t), free = Promise.withResolvers();
  for (const [held, first, then] of [[undefined, 2, noop], [free.promise, 0, () => free.resolve()], [new Promise(noop), 0, () => { p.tick(1400); assert.equal(gone.length, 0); p.tick(200); }]]) {
    var gone = []; let left = 0; const { a, game } = await p.open('meeting', { onLeave: () => { left += 1; return held; } }), { root } = p, { stage } = a, { close } = stage; stage.close = () => { gone.push('그림판'); close.call(stage); }; root.remove = () => { gone.push('종이'); };
    game.leave(); game.leave(); await p.settle(); assert.deepEqual([left, gone.length, root.inert], [1, first, true]); then(); await p.settle(); assert.deepEqual(gone, ['그림판', '종이']);
  }
});

test('나간 뒤에 온 손과 앱의 부름과 늦은 그림은 아무것도 되살리거나 덧칠하지 않는다', async (t) => {
  const p = phone(t), leave = async (options = {}) => { const till = Promise.withResolvers(), sat = await p.open('meeting', { onLeave: () => till.promise, ...options }); return { ...sat, over: async () => { till.resolve(); await p.settle(); p.tick(1000); } }; };
  for (const paused of [true, false]) { const { game, a, start, over } = await leave(); await start(); if (paused) game.pause(); const { state } = a; game.leave(); await (paused ? game.resume() : game.pause()); assert.equal(a.state, state); await over(); }
  { const { game, a, over } = await leave(); p.events.pointerdown({ target: { closest: () => null }, preventDefault: noop, clientX: 180, clientY: 600, timeStamp: now, pointerId: 3 }); game.leave(); p.events.pointerup({ timeStamp: now, pointerId: 3 }); assert.equal(a.audio.ctx, null, '댄 손을 뒤늦게 떼니 소리판이 다시 열렸다'); await over(); }
  { const { game, a, over } = await leave(), get = globalThis.fetch, gate = Promise.withResolvers(); globalThis.fetch = async (url) => { if (String(url).includes('/wide-')) await gate.promise; return get(url); }; const turning = p.resize(844, 390); await p.settle(); game.leave(); gate.resolve(); await turning; globalThis.fetch = get; assert.deepEqual([a.stage.frame.tall, p.bare], [true, false], '돌리다 나갔는데 늦게 온 가로 그림이 마지막 그림을 지웠다'); await over(); p.size(390, 844); }
  { let left = false, over_ = 0; const { game, start, over } = await leave({ from: 140, onEnd: () => { game.leave(); left = true; } }), { drawArrays } = p.gl; p.gl.drawArrays = (...x) => { over_ += left; drawArrays(...x); }; await start(); for (let i = 0; i < 1800 && !left; i += 1) p.tick(16); assert.ok(left); assert.equal(over_, 0, '결과를 받은 앱이 나갔는데 한 장을 더 그렸다'); p.gl.drawArrays = drawArrays; await over(); }
});

test('가려진 채 앉혀도 넘어지지 않고, 앉자마자 나가면 걸어 둔 시계와 그림 예약이 남지 않는다', async (t) => {
  const p = phone(t), ask = globalThis.requestAnimationFrame, held = new Map(); let n = 0; globalThis.requestAnimationFrame = (f) => { held.set(n -= 1, f); return n; }; const drop = globalThis.cancelAnimationFrame; globalThis.cancelAnimationFrame = (id) => { held.delete(id); drop(id); }; document.hidden = true;
  const { game, a } = await p.open('meeting'); assert.equal(a.state, 'title'); game.leave(); await p.settle(); assert.deepEqual([p.timers.size, held.size], [0, 0]); globalThis.requestAnimationFrame = ask; globalThis.cancelAnimationFrame = drop; document.hidden = false;
});

test('늦게라도 제힘으로 맞힌 말은 도움받은 말이 되지 않는다. 답하기 전에 뜻이 저절로 열리지 않는다', async (t) => {
  const p = phone(t); let looked = 0;
  for (const id of ['green', 'meeting']) {
    const { a, start, to, meaning, game } = await p.open(id, { width: 'slow' }), own = read(`synk-beat/songs/${id}/deck.json`), seen = new Set(); await start(); const { again } = paging(a.song);
    for (const n of a.chart.notes) { if (n.part === 'recall' || n.follow !== undefined || n.t > 112) break; if (n.right === false) continue; const late = n.part === 'choose' && again[n.line] ? .22 : 0; to(n.t + late); if (a.run.done[n.k]) continue; const open = meaning(n.line); a.strike(n.lane, now); if (n.part !== 'choose') continue; const word = a.song.words[n.word]?.id, fresh = !seen.has(word); seen.add(word); if (!late) continue; looked += 1; assert.ok(open < .5, `${id} 「${n.text}」를 고르기 전에 뜻이 ${open.toFixed(2)}만큼 열렸다`); assert.equal(a.run.asked.at(-1).helped, false); if (fresh) assert.equal(lastItem(a, own).first, true); }
    game.leave();
  }
  assert.ok(looked > 1, `다시 만난 줄의 물음이 ${looked}개뿐이다`);
});

test('미리 보이는 줄을 일찍 틀리면 뜻이 바로 열리고, 눌러서 연 뜻은 화면을 돌려도 열려 있다', async (t) => {
  const p = phone(t), deck = learnt(); let looked = 0;
  for (const text of ['버스', '떡볶', '안녕']) for (const how of ['early', 'turn']) {
    const { a, start, to, meaning, game } = await p.open('arayo', { deck, width: 'slow', from: { 버스: 56, 떡볶: 61, 안녕: 80 }[text] }); await start(); const n = asks(a.chart).find((x) => x.text === text && x.t > a.t); assert.ok(n, `「${text}」를 묻지 않는다`); looked += 1;
    if (how === 'early') { to(n.t - .18); assert.ok(meaning(n.line) < .1); a.strike(wrongOf(a.chart, n).lane, now); assert.equal(a.run.done[n.k].type, 'gone'); to(n.t + .27); assert.ok(meaning(n.line) > .5, `「${text}」를 일찍 틀렸는데 뜻이 닫혀 있다`); }
    else { to(n.t - .8); p.tapPaper(); to(n.t - .55); assert.ok(meaning(n.line) > .5); await p.resize(844, 390); to(n.t); a.strike(n.lane, now); assert.ok(meaning(n.line) > .5, `「${text}」의 뜻이 화면을 돌리자 닫혔다`); assert.equal(lastItem(a, deck).first, false, '뜻을 보고 맞힌 말이다'); await p.resize(390, 844); }
    game.leave();
  }
  assert.equal(looked, 6);
});

test('떼창에서 띄어쓰기가 든 말을 맞혀도 그 박의 글자가 빠짐없이 날아간다', async (t) => {
  const p = phone(t); let spaced = 0;
  for (const [id, from] of [['meeting', 124], ['green', 157]]) for (const hand of Object.keys(AHEAD)) {
    const { a, seen, start, to, game } = await p.open(id, { from, hand }); await start();
    for (const n of a.chart.notes.filter((x) => x.part === 'recall' && x.t > from)) {
      const tile = a.chart.tiles[n.set], want = n.at.map((i) => a.song.notes[i][0]); to(n.t); a.strike(tile.lanes[tile.text.indexOf(n.text)], now); assert.equal(a.run.done[n.k].type, 'hit'); if (!n.text.includes(' ')) continue; spaced += 1;
      const flown = new Set(), until = a.song.notes[n.at.at(-1)][1] + .2; while (a.t < until) { p.tick(8); for (const f of seen.flies) flown.add(f.text); } for (const ch of want) assert.ok(flown.has(ch), `「${n.text}」에서 「${ch}」가 날아가지 않았다(${[...flown]})`); assert.ok(!flown.has(' '));
    }
    game.leave();
  }
  assert.ok(spaced > 3, `띄어쓰기가 든 말이 ${spaced}개뿐이다`);
});

test('여럿 가운데 하나만 치는 자리는 허리가 붙은 한 덩이다. 친 말만 떨어져 나가고, 새 말이 떠올라 다시 붙는다', async (t) => {
  const p = phone(t), plain = (w) => w.replace(/\s/g, ''), words = (list) => list.map(plain).sort().join(); let pairs = 0, calls = 0;
  for (const lanes of [2, 4, 7]) {
    const { a, seen, start, to, game } = await p.open('meeting', { lanes, from: 66 }), bodies = (low, high) => seen.pads.filter((q) => q.y >= low && q.y <= high && q.text !== '꾹').map((q) => (q.row ?? [{ x: 0, text: q.text }]).map((w) => ({ text: w.text, x: q.x + w.x }))), at = (lane) => (lane + .5) * 4 / lanes - 2; await start(); let fresh = 0;
    for (const n of a.chart.notes) {
      if (n.t < a.t + .1) continue;
      if (n.part === 'choose' && n.right) { to(n.t - .1); const two = [n, wrongOf(a.chart, n)].map((x) => x.label ?? x.text), one = bodies(.01, 2).find((b) => b.some((w) => plain(w.text) === plain(two[0]))); assert.equal(words(one.map((w) => w.text)), words(two), `${lanes}줄 「${n.text}」의 짝이 떨어져 있다`); pairs += 1; }
      if (n.part !== 'recall') { to(n.t); if (n.right !== false) a.strike(n.lane, now); if (n.end) to(n.end - .02); continue; }
      const tile = a.chart.tiles[n.set], lane = tile.lanes[tile.text.indexOf(n.text)], rest = tile.text.filter((x) => x !== n.text), calm = n.t - fresh > .4; to(n.t - .02); const [body] = bodies(0, 0).filter((b) => b.length > 1);
      if (calm) { calls += 1; assert.equal(words((body ?? []).map((w) => w.text)), words(tile.text), `${lanes}줄 「${n.text}」를 고를 때 말들이 한 덩이가 아니다`); for (const w of body) assert.ok(Math.abs(w.x - at(tile.lanes[tile.text.findIndex((x) => plain(x) === plain(w.text))])) < .01, `「${w.text}」가 제 줄에 없다`); }
      to(n.t); a.strike(lane, now); p.tick(16); const left = bodies(0, 0).flat().map((w) => w.text); if (calm) for (const x of rest) assert.ok(left.some((w) => plain(w) === plain(x)), `「${n.text}」를 치자 「${x}」까지 사라졌다`); assert.ok(bodies(0, 0).filter((b) => b.length > 1).every((b) => b.every((w) => plain(w.text) !== plain(n.text))), `친 「${n.text}」가 아직 붙어 있다`); fresh = Math.max(n.t, ...a.chart.notes.filter((x) => x.follow === n.k).map((x) => x.end ?? x.t));      // 고른 말의 남은 글자가 그 칸을 쓰는 동안에는 새 말이 뜨지 않는다
    }
    game.leave();
  }
  assert.ok(pairs > 6 && calls > 6, `살핀 짝이 ${pairs}, 떼창이 ${calls}뿐이다`);
});

test('한 판이 끝날 때마다 그 판의 결과를 한 번 알린다. 끝 화면에서 다시 하면 그 판이 끝날 때 또 알린다', async (t) => {
  const p = phone(t), deck = read('synk-games/decks/level-u13.json'), ends = []; const { a, start, to, game } = await p.open('meeting', { deck, from: 140, onEnd: (r) => ends.push(r) }); await start();
  for (const n of a.chart.notes) if (n.t > a.t && n.right !== false) { to(n.t); a.strike(n.lane, now); } for (let k = 0; k < 900 && a.state === 'play'; k += 1) p.tick(20); assert.equal(a.state, 'end'); assert.equal(ends.length, 1); a.finish(); p.tick(3000); assert.equal(ends.length, 1, '같은 판을 두 번 알렸다');
  p.click({ do: 'again' }); await p.settle(); for (let k = 0; k < 60 && a.state !== 'play'; k += 1) { p.tick(20); await p.settle(); } assert.equal(a.state, 'play'); assert.equal(ends.length, 1); to(3); a.finish(); assert.equal(ends.length, 2); assert.ok(ends[1].seconds < 6 && ends[0] !== ends[1], `둘째 판의 길이가 ${ends[1].seconds}초다`); assert.deepEqual(ends.flatMap((r) => checkResult(r, deck)), []); game.leave();
});

test('효과음이 늦게 와도 처음 누른 단추는 한 번 소리 나고, 한참 뒤에 온 것은 내지 않는다', async (t) => {
  const p = phone(t), ticks = () => played.filter(([from, long]) => from === foleys.key[0] && long === foleys.key[1]).length;
  for (const what of [{ set: 'lanes' }, { set: 'word' }, { set: 'hand' }, { song: 'meeting' }]) for (const [wait, want] of [[0, 1], [100, 1], [900, 0]]) {
    let arrive; p.foley = new Promise((done) => { arrive = done; }); const { a, game } = await p.open('meeting'), before = ticks(); if (!wait) { arrive(); await a.audio.ready; }
    p.click(what); p.tick(wait); arrive(); await a.audio.ready; p.tick(200); assert.equal(ticks() - before, want, `${JSON.stringify(what)} ${wait}ms 늦은 효과음`); game.leave();
  }
  let arrive; p.foley = new Promise((done) => { arrive = done; }); const { a, game } = await p.open('meeting'), from = played.length, begun = a.begin(); p.tick(35); arrive(); await begun; p.tick(240); assert.ok(played.slice(from).some(([at, long]) => at === foleys.squish[0] && long === foleys.squish[1]), '시작 젤리를 누른 첫 소리가 빠졌다'); game.leave();
});

for (const [side, width, height] of [['tall', 390, 844], ['wide', 844, 390]]) test(`고르는 화면에서 미리 받은 파일은 앉힐 때 다시 받지 않는다. 못 받은 것만 그때 받는다(${side})`, async (t) => {
  const p = phone(t, { width, height }), deck = read('synk-games/decks/level-u13.json'), home = new URL('../experiences/synk-beat/', import.meta.url), { warm } = await import('../experiences/synk-beat/game.mjs'), open = globalThis.fetch, asked = []; let lost = /jelly/; globalThis.fetch = async (url, how) => { const x = String(url).slice(home.href.length); asked.push(x); if (lost?.test(x)) throw new Error('끊김'); return open(url, how); };
  await warm({ deck, skin: 'level', lang: 'mn', song: 'meeting' }); const early = asked.splice(0), size = early.reduce((a, x) => a + statSync(new URL(x, home)).size, 0); assert.ok(size < 5e6, `${size}바이트를 받는다`); assert.ok(early.includes(`art/${side}-key.webp`) && early.includes('songs/meeting/back.mp3'), early.join(' '));
  lost = null; const { game } = await p.open('meeting', { deck }); assert.deepEqual(asked, ['art/jelly.webp']); game.leave();
  lost = /./; await warm({ deck }); lost = null; const again = await p.open('meeting', { deck }); assert.equal(again.a.song.id, 'meeting'); again.game.leave();
});

test('노래는 첫 그림에 드는 것이 다 온 뒤에 한 번만 받는다. 고르는 화면에서는 모두 합쳐 5MB를 넘기지 않는다', async (t) => {
  const p = phone(t), { warm, mount } = await import('../experiences/synk-beat/game.mjs'), open = globalThis.fetch, asked = [], took = [], songs = (list) => list.filter((x) => x.endsWith('.mp3')).sort(), idle = async () => { for (let k = 0; k < 30; k += 1) await p.settle(); }; let size = 0, hold = null, go = null;
  globalThis.fetch = async (url, how) => { const x = String(url).split('/synk-beat/')[1]; asked.push(x); if (x.endsWith('-box.webp')) await hold; const r = await open(url, how), body = (k) => async () => { took.push(x); size += Number(r.headers.get('content-length')); return r[k](); }; return { ...r, json: body('json'), blob: body('blob'), arrayBuffer: body('arrayBuffer') }; };
  for (const { id, decks } of read('synk-beat/songs/index.json')) for (const way of ['바로 앉힌다', '누르는 순간 부른다', '머문 뒤 앉힌다']) {
    const deck = decks.length ? read(`synk-games/decks/${decks[0]}.json`) : null, both = ['back', 'vocal'].map((x) => `songs/${id}/${x}.mp3`), name = `${id} ${way}`; asked.length = took.length = size = 0; hold = new Promise((r) => { go = r; });
    const early = way.startsWith('바로') ? null : warm({ deck, song: id }), coming = way.startsWith('머문') ? null : p.open(id, { deck }); await idle(); assert.deepEqual(songs(asked), [], `${name}: 그림이 덜 왔는데 노래를 받는다`);
    go(); await early; if (!coming) { assert.ok(size < 5e6, `${name}: ${size}바이트를 받는다`); if (deck) assert.deepEqual(songs(took), both, name); }
    const { a, game } = await (coming ?? p.open(id, { deck })); await a.audio.ready; assert.deepEqual(songs(took), both, `${name}: 노래를 받은 수`); game.leave();
  }
  p.blind = true; hold = null; asked.length = 0; const none = await mount(globalThis.document.createElement('div'), { song: 'meeting' }); await idle(); assert.deepEqual(songs(asked), [], '그릴 수 없는 기기에서 노래를 받는다'); none.leave();
});

test('앉히는 쪽이 받고 있는 파일은 미리 받는 쪽이 또 받지 않는다', async (t) => {
  const was = globalThis.fetch, { grab, keep } = await import('../experiences/synk-beat/grab.mjs'), url = 'http://127.0.0.1/노래.mp3', text = (r) => r.text(); let n = 0, go = null; t.after(() => { globalThis.fetch = was; }); globalThis.fetch = async () => { n += 1; await new Promise((r) => { go = r; }); return new Response('노래'); }; const settle = () => new Promise((r) => { setImmediate(r); });
  const one = grab(url, text); await settle(); assert.equal(await keep(url), null); go(); assert.equal(await one, '노래'); assert.equal(n, 1);
  const two = keep(url); await settle(); const three = grab(url, text); assert.equal(await keep(url), null); go(); assert.equal(await (await two).text(), '노래'); assert.equal(await three, '노래'); assert.equal(n, 2);      // 미리 받던 것은 앉히는 쪽이 이어받는다
});

test('미리 받은 것이 읽히지 않으면 새로 받아 앉는다. 옷은 한 번만 받아 한 번만 입힌다', async (t) => {
  const p = phone(t), deck = read('synk-games/decks/level-u13.json'), { warm } = await import('../experiences/synk-beat/game.mjs'), open = globalThis.fetch, asked = [], failed = new Set(); let broken = null, hurt = ['songs/index.json', 'beat.css'], worn = []; const login = () => new Response('<!doctype html><title>로그인</title>', { headers: { 'Content-Type': 'text/html' } });
  globalThis.fetch = async (url, how) => { const x = String(url).split('/synk-beat/')[1]; asked.push(x); if (broken && hurt.includes(x)) { failed.add(x); return broken(); } if (failed.delete(x)) assert.equal(how?.cache, 'reload', `${x}를 다시 받을 때 브라우저가 간직한 실패를 쓴다`); const r = await open(url, how); return { ...r, text: async () => readFileSync(new URL(url), 'utf8') }; }; const times = (x) => asked.filter((y) => y === x).length;
  Object.assign(globalThis.document, { querySelector: () => worn[0] ?? null, head: { append: (s) => { worn.push(s); s.onload(); } } }); const css = readFileSync(new URL('../experiences/synk-beat/beat.css', import.meta.url), 'utf8');
  for (const [name, bad] of [['멀쩡함', null], ['끊김', () => { throw new TypeError('Failed to fetch'); }], ['503', () => new Response('', { status: 503 })], ['204', () => new Response(null, { status: 204 })], ['빈 글', () => new Response('')], ['잘린 글', () => new Response('[{"id":"meeting"')], ['로그인 쪽', login], ['null', () => new Response('null')]]) {
    worn = []; asked.length = 0; broken = bad; await warm({ deck, song: 'meeting' }); broken = null; const { a, game } = await p.open('meeting', { deck }), want = bad ? 2 : 1; assert.equal(a.song.id, 'meeting', name); assert.equal(times('songs/index.json'), want, `${name}: 목록을 받은 수`); assert.equal(times('beat.css'), want, `${name}: 옷을 받은 수`); assert.equal(worn.length, 1); assert.ok(worn[0].textContent === css, `${name}: 옷이 다르다`);
    game.leave(); const again = await p.open('meeting', { deck }); assert.equal(times('beat.css'), want, '다시 앉힐 때 옷을 또 받았다'); again.game.leave();
  }
  // 점검 중이거나 로그인이 풀린 서버가 멀쩡한 답(200)에 오류를 담아 보내도, 옷이 어디에서 잘려 와도 그대로 쓰지 않는다
  const own = 'songs/meeting/deck.json', cut = (at) => css.slice(0, css.indexOf(at));
  for (const [file, text] of [...['songs/index.json', 'songs/meeting/song.json', 'art/stage.json', 'art/foley.json', own].flatMap((x) => ['{"error":"Sign in required"}', '{"code":401,"message":"Unauthorized"}', '{"ok":false,"data":null}', '[]'].map((y) => [x, y])), ...['.b-run {', '.b-mean {', '.b-front {', '.b-sheet {', '@media (max-height: 480px)', '.b-last'].map((x) => ['beat.css', cut(x)])]) {
    const given = file === own ? null : deck; worn = []; asked.length = 0; hurt = [file]; broken = () => new Response(text); await warm({ deck: given, song: 'meeting' }); broken = null; const { a, game } = await p.open('meeting', { deck: given }); assert.equal(times(file), 2, `${file}이 「${text.slice(-24)}」로 왔는데 그대로 썼다`); assert.ok(a.song.notes.length > 100 && worn.length === 1 && worn[0].textContent === css); game.leave();
  }
  // 쪽 안에 적은 옷을 막는 앱(style-src 'self')에서는 옷을 파일째 건다
  worn = []; const make = globalThis.document.createElement; globalThis.document.createElement = (k) => (k === 'style' ? Object.assign(make(k), { sheet: null, remove: () => { worn = []; } }) : make(k)); for (let k = 0; k < 2; k += 1) { const { game } = await p.open('meeting', { deck }); assert.equal(worn.length, 1); assert.equal(worn[0].rel, 'stylesheet'); assert.ok(worn[0].href.endsWith('/synk-beat/beat.css')); game.leave(); }
});

test('처음 두 번 만나는 「꾹」 곁에는 길게 누르라는 뜻이 붙는다. 한국어 화면에는 붙지 않는다', async (t) => {
  const p = phone(t);
  for (const [lang, want] of [['mn', [true, true, false]], ['ko', [false, false, false]]]) {
    const { a, seen, start, to, game } = await p.open('meeting', { lang, from: 45 }), got = []; await start(); for (const n of a.chart.notes) if (n.charge > 45) { to(n.charge - .4); got.push(seen.says.includes('꾹')); } assert.deepEqual(got, want, lang); game.leave();
  }
});

test('「꾹」 앞에서 멈췄다 이으면 되감은 때에 맞춰 뜻이 다시 붙고, 처음부터 하면 앞 판의 뜻이 남지 않는다', async (t) => {
  const p = phone(t), shown = () => ('on' in p.parts['.b-mean'].dataset ? p.parts['.b-mean'].textContent : null);
  for (const [lang, want] of [['mn', 'Удаан дараарай'], ['ko', null]]) for (const [how, wait] of [['resume', 160], ['resume', 3500], ['again', 500]]) {
    const { a, game, start, to } = await p.open('meeting', { lang, from: 45 }), what = `${lang} ${wait}ms 뒤 ${how}`; await start(); const gates = a.chart.notes.filter((n) => n.charge > 45).map((n) => n.charge); to(gates[0] - .5); assert.equal(shown(), want);
    game.pause(); p.tick(wait); if (how === 'again') p.click({ do: 'again' }); else await game.resume(); p.tick(120); assert.equal(shown(), null, `${what}: 지나간 뜻이 남았다`); to(gates[0] - .35); assert.equal(shown(), want, `${what}: 다시 만난 「꾹」에 뜻이 없다`);
    if (how === 'resume') { to(gates[1] - .35); assert.equal(shown(), want, `${what}: 되감겨 다시 뜬 것까지 세었다`); } game.leave(); p.tick(2000);
  }
  // 문을 연 바로 뒤에 멈췄다 이으면 되감긴 데에 그 문은 다시 오지 않는다. 뜻은 여전히 첫째와 둘째에만 붙는다
  const { a, game, start, to } = await p.open('meeting', { from: 45 }); await start(); const [one, two, three] = a.chart.notes.filter((n) => n.charge > 45), got = []; to(one.charge - .4); got.push(shown()); to(one.charge); a.strike(0, now); to(one.t - .1); a.lift(0, now); to(one.t - .02); assert.equal(a.run.done[one.k]?.type, 'hit'); game.pause(); p.tick(200); await game.resume(); for (const n of [two, three]) { to(n.charge - .4); got.push(shown()); } assert.deepEqual(got, ['Удаан дараарай', 'Удаан дараарай', null]);
});

test('떼창에서 답을 조금 일찍 쳐도 남은 말은 한 겹으로 그 자리에 있다', async (t) => {
  const p = phone(t);
  for (const lanes of [2, 4, 7]) for (const early of [0, .1, .2]) {
    const { game, a, start, to, seen } = await p.open('arayo', { from: 108, lanes, width: 'slow' }); await start(); const n = a.chart.notes.find((x) => x.part === 'recall' && x.t > 110), tile = a.chart.tiles[n.set], next = a.chart.tiles[n.set + 1], rest = tile.text.filter((x) => x !== n.text).map((x) => x.replace(/\s/g, '')).sort().join();
    const lie = () => seen.pads.filter((q) => q.y === 0 && q.show > 0).flatMap((q) => (q.row ?? [q]).map((w) => w.text.replace(/\s/g, ''))).filter((x) => rest.split(',').includes(x)).sort().join(); assert.ok(!next.after && next.from < n.t && next.from > n.t - .1, '다음 줄의 말이 이 답 바로 앞에 뜨는 자리라야 한다');
    to(n.t - early); assert.equal(lie(), rest); a.strike(tile.lanes[tile.text.indexOf(n.text)], now); assert.equal(a.run.done[n.k].type, 'hit'); for (let k = 0; k < 24; k += 1) { p.tick(16); assert.equal(lie(), rest, `${lanes}줄에서 ${early}초 일찍 친 지 ${(k + 1) * 16}ms`); } game.leave();
  }
});

test('판정의 뜻은 어느 크기의 창에서도 화면 안에, 길과 글쇠 글자 밖에 놓인다. 멈춤 단추는 종이 위에 놓일 때만 검다', async (t) => {
  const p = phone(t);
  for (const [w, h, key, snug] of [[390, 844, false, true], [320, 568, false, true], [375, 553, false, false], [768, 954, false, false], [667, 375, false, false], [960, 937, true, false], [960, 800, true, false], [600, 500, true, false], [448, 560, true, false], [719, 900, true, false], [790, 900, true, false], [1080, 1920, true, false], [1199, 1366, true, false], [1024, 768, true, false], [1440, 900, true, false], [1920, 1080, true, false]]) {
    p.size(w, h, key); const { a, start, to, game } = await p.open('meeting', { from: 45, lanes: key ? 4 : 2 }); await start(); const el = p.parts['.b-mean'], keys = p.parts['.b-keys'], near = p.root.style['--near'] ?? 1, long = 122 * near * (a.stage.frame.tall ? 1 : 17 / 16) /* 「Удаан дараарай」의 너비(css px) */; el.offsetWidth = long; if (key) { keys.children = [0, 1, 2, 3].map(() => ({ style: {} })); await p.resize(w + 2, h); await p.resize(w, h); } to(a.chart.notes.find((n) => n.charge > 45).charge - .4); assert.equal(el.textContent, 'Удаан дараарай');
    const [, x, y, back] = el.style.transform.match(/^translate\((-?[\d.]+)px,(-?[\d.]+)px\) translate\((-?\d+)%?,/).map(Number), left = x + back / 100 * long; assert.ok(left >= 8 && left + long <= w - 6, `${w}x${h}에서 뜻이 ${left.toFixed(0)}부터 ${(left + long).toFixed(0)}까지다`);
    const line = a.stage.screen(0, 0)[1]; let d = 0; while (d < 6 && a.stage.screen(0, d)[1] > y) d += .02; if (y < line) assert.ok(left + long < a.stage.screen(-2, d)[0] - 6, `${w}x${h}에서 뜻이 길을 덮는다`); assert.ok(y > 0 && y < h - 8);
    for (const { style } of key ? keys.children : []) { const [, kx, ky] = style.transform.match(/^translate\((-?[\d.]+)px,(-?[\d.]+)px\)/).map(Number), size = parseFloat(style.fontSize); assert.ok(ky > line + size && ky + size / 2 < h, `${w}x${h}에서 글쇠 글자가 화면 밖에 있다`); assert.ok(Math.abs(ky - y) > 10 * near + size / 2 || left > kx + size || left + long < kx - size, `${w}x${h}에서 뜻이 글쇠 글자와 겹친다`); }
    assert.equal(p.root.dataset.snug, snug, `${w}x${h}`); assert.equal(p.root.dataset.bar, snug ? 'ink' : 'light', `${w}x${h}`); el.offsetWidth = undefined; game.leave();
  }
  // 뜻이 떠 있는 동안 창을 줄이거나 늘려도 판정을 따라간다
  p.size(1440, 900, true); const { a, start, to } = await p.open('meeting', { from: 45, lanes: 4 }); await start(); const el = p.parts['.b-mean']; el.offsetWidth = 130; to(a.chart.notes.find((n) => n.charge > 45).charge - .6); assert.ok('on' in el.dataset);
  for (const [w, h] of [[960, 600], [720, 937], [1024, 560], [1440, 900]]) { await p.resize(w, h); assert.ok('on' in el.dataset); const [, x, y] = el.style.transform.match(/^translate\((-?[\d.]+)px,(-?[\d.]+)px\)/).map(Number), { frame } = a.stage; assert.ok(x > 0 && x < w && y > 0 && y < h && Math.abs(y - a.stage.screen(0, 0)[1]) < 200 * frame.s, `${w}x${h}로 바꾸자 뜻이 ${x.toFixed(0)}, ${y.toFixed(0)}에 남았다`); }
});

test('폰을 눕힌 낮은 화면에서도, 조금씩 낮아져도 노랫말이 화면 안에 읽을 크기로 선다', async (t) => {
  const p = phone(t, { width: 844, height: 390 }), { a, start, to } = await p.open('meeting', { from: 69.4 }); await start(); to(68.2); const li = a.song.lines.findIndex((l) => l.ko.startsWith('내일 일정을')), i = a.song.notes.findIndex((n) => n[4] === li), where = () => a.stage.spot(a.stage.roll.a, i);
  for (const [w, h] of [[844, 340], [800, 304], [844, 290], [800, 280], [667, 281], [568, 232], [932, 310], [1280, 400], [1920, 500]]) { await p.resize(w, h); const { y, size } = where(); assert.ok(size > 18 && y - size / 2 > 0, `${w}x${h}에서 글자의 크기 ${size.toFixed(1)}, 높이 ${y.toFixed(1)}`); }
  await p.resize(844, 390); for (let h = 388; h >= 280; h -= 2) await p.resize(844, h); const slow = where(); await p.resize(844, 390); await p.resize(844, 280); const once = where(); assert.ok(Math.abs(slow.y - once.y) < 4 && Math.abs(slow.size - once.size) < 4, `조금씩 줄이면 ${slow.y.toFixed(1)}px, 한 번에 줄이면 ${once.y.toFixed(1)}px`);
  // 치는 동안 미리 짜 둔 다음 종이도 줄어든 높이에 맞춰 다시 짠다
  await p.resize(844, 390); const next = await p.open('green'); await next.start(); next.to(5); await p.resize(844, 300); next.to(paging(next.a.song, next.a.chart.notes).turnAt[1] + .4); const first = next.a.stage.spot(next.slot(1), next.a.song.notes.findIndex((n) => n[4] === 1)); assert.equal(next.a.stage.roll.a, next.slot(1)); assert.ok(first.y - first.size / 2 > 0, `다음 줄의 글자가 ${first.y.toFixed(1)}px에 있다`);
});

test('화면을 돌리거나 창을 끌어도 까만 장이 나가지 않는다. 크기가 바뀐 그 장에 새 종이까지 걸려 있다', async (t) => {
  const p = phone(t), sizes = [[390, 844], [390, 788], [390, 844], [844, 390], [800, 380]];
  for (const state of ['title', 'play', 'pause', 'end']) {
    const { a, game, start, to } = await p.open('meeting', { from: 44 }); if (state !== 'title') { await start(); to(47); } if (state === 'pause') { game.pause(); p.tick(500); } if (state === 'end') { a.finish(); for (let k = 0; k < 90; k += 1) p.tick(); await p.settle(); } assert.equal(a.state, state);
    await p.resize(844, 390); let paper = null; const { paint } = a.stage; a.stage.paint = (s) => { paper = [a.stage.frame.tall, a.stage.footing(a.stage.roll.a) !== null]; paint(s); };
    for (const [w, h] of sizes) { const now_ = a.t; paper = null; await p.resize(w, h, (bare) => { assert.equal(bare, false, `${state}: ${w}x${h}로 바뀐 장이 까맣다`); assert.deepEqual(paper, [h > w, true], `${state}: ${w}x${h}로 바뀐 장의 종이가 비었다`); assert.equal(a.t, now_, '다시 그리는 동안 노래의 때가 흐르지 않는다'); }); }
    await p.resize(390, 844); game.leave();
  }
  // 느린 기기에서 그림의 촘촘함을 낮출 때도 지운 그 장에 다시 그린다
  const { a } = await p.open('meeting'); a.stage.cost = () => 30; const from = a.stage.quality; for (let k = 0; k < 300; k += 1) { p.tick(30); assert.equal(p.bare, false, '촘촘함을 낮춘 장이 까맣다'); } assert.ok(a.stage.quality < from);
});

test('이어 하거나 가운데서 시작하면 지금 들리는 줄의 종이가 걸린다', async (t) => {
  const p = phone(t), on = (a) => { const { turnAt } = paging(a.song, a.chart.notes), li = turnAt.findLastIndex((x) => x <= a.t); return `l${li}.true`; };
  for (const from of [14, 18, 22, 27, 31, 34, 37]) { const { a, start, game } = await p.open('meeting', { from }); await start(); do p.tick(); while (a.stage.roll.up); assert.equal(a.stage.slotOf(on(a)), a.stage.roll.a, `${from}초에서 시작`); game.leave(); }
  const { a, game, start, to } = await p.open('arayo'); await start(); const { turnAt, lineAt } = paging(a.song, a.chart.notes); to(turnAt[1] + .36); assert.equal(a.stage.slotOf('l1.true'), a.stage.roll.a); game.pause(); p.tick(550); await game.resume(); for (let k = 0; k < 22; k += 1) p.tick(20); assert.ok(a.t < lineAt[0].last, '되감긴 데서 앞 줄을 다시 부르고 있어야 한다'); assert.equal(a.stage.slotOf('l0.true'), a.stage.roll.a, '앞 줄이 들리는데 다음 줄이 걸려 있다');
});

test('말로 먼저 익히는 줄에서 멈췄다 이어도 친 글자의 잉크와 놓친 글자의 테두리가 그대로다', async (t) => {
  const p = phone(t), { a, game, ink, start, to } = await p.open('arayo'); await start(); const [hit, miss] = a.chart.notes; assert.equal(hit.part, 'talk'); to(hit.t); a.strike(hit.lane, now); to(miss.t + .36);
  const marks = () => [ink(0, hit.at[0])[0], ink(0, miss.at[0])[3]]; assert.deepEqual(marks(), [1, 2]); game.pause(); p.tick(500); await game.resume(); p.tick(20); to(miss.t + .4); assert.deepEqual(marks(), [1, 2]);
});
