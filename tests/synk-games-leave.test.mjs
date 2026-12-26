// 놀이 셋에서 나갈 때 남는 것이 없는지 본다. 약속은 experiences/synk-games/README.md의 「나가기」다.
// 그림판과 소리판만 흉내이고, 앉고 나가는 차례와 듣개와 시계와 끝 화면은 진짜 코드다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { getEventListeners } from 'node:events';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';

const HOME = new URL('../experiences/', import.meta.url), at = (path) => import(new URL(path, HOME).href), noop = () => {}, turn = () => new Promise(setImmediate);
const pen = new Proxy({ createRadialGradient: () => ({ addColorStop: noop }), measureText: (s) => ({ width: s.length * 7 }) }, { get: (o, k) => o[k] ?? noop });

/** 화면의 마디 하나. 안 만든 것을 찾으면 그 자리에서 만들어 준다 */
class Bit extends EventTarget {
  constructor(tag = 'div') { super(); this.tagName = tag.toUpperCase(); }
  children = []; dataset = {}; style = { setProperty: noop, removeProperty: noop }; attrs = new Map(); inert = false; clientWidth = 390; clientHeight = 844; offsetHeight = 40; textContent = '';
  classList = { add: noop, remove: noop, toggle: noop, contains: () => false };
  get firstChild() { return this.children[0] ?? new Bit(); } get lastChild() { return this.children.at(-1) ?? new Bit(); } get isConnected() { return true; }
  set innerHTML(s) { if (s === '<canvas></canvas>') this.append(new Bit('canvas')); }
  getBoundingClientRect() { return { left: 0, top: 0, width: this.clientWidth, height: this.clientHeight }; }
  append(...all) { for (const n of all) { if (typeof n === 'string') continue; this.children.push(n); n.parentNode = this; } }
  prepend(n) { this.children.unshift(n); n.parentNode = this; }
  remove() { if (this.parentNode) this.parentNode.children = this.parentNode.children.filter((n) => n !== this); this.parentNode = null; }
  replaceChildren(...all) { this.children = []; this.append(...all); }
  getAttribute(k) { return this.attrs.get(k) ?? null; } setAttribute(k, v) { this.attrs.set(k, v); } removeAttribute(k) { this.attrs.delete(k); } hasAttribute(k) { return this.attrs.has(k); }
  getContext(kind) { return kind === 'webgl2' ? Bit.gl : pen; } focus() {}
  find(k) { return this.children.find((n) => (k[0] === '.' ? n.className?.split(' ').includes(k.slice(1)) : n.tagName === k.toUpperCase())) ?? this.children.map((n) => n.find(k)).find(Boolean); }
  querySelector(k) { const hit = this.find(k); if (hit) return hit; const n = new Bit(k[0] === '.' ? 'div' : k); n.className = k.slice(1); this.append(n); return n; }
  /** 손으로 누른다. 위의 어느 마디든 잠겨 있으면 안 눌린다 */
  press() { for (let p = this; p; p = p.parentNode) if (p.inert) return; for (const k of ['pointerdown', 'pointerup', 'click']) this.dispatchEvent(new Event(k)); this.onclick?.(); }
}

/** 휴대폰 한 대. 시계는 손으로 돌리고, 다음 그림의 예약과 크기 감시와 소리판을 셀 수 있다 */
function phone(t) {
  delete globalThis[Symbol.for('synk.games.sound')]; const kept = {}, frames = new Map(), sizes = new Set(), boards = []; let serial = 0; t.mock.timers.enable({ apis: ['setTimeout'] });
  const knobs = () => ({ connect: (n) => n, disconnect: noop, ...Object.fromEntries(['gain', 'threshold', 'ratio', 'attack', 'release', 'frequency', 'Q', 'playbackRate', 'pan', 'knee'].map((k) => [k, { setTargetAtTime: noop, cancelScheduledValues: noop }])) });
  class Board extends EventTarget {
    constructor() { super(); boards.push(this); } state = 'running'; currentTime = 1; sampleRate = 44100; destination = {};
    close() { this.state = 'closed'; } suspend() { this.state = 'suspended'; } resume() { this.state = 'running'; } createBuffer() { return { getChannelData: () => [] }; }
    createGain() { return knobs(); } createDynamicsCompressor() { return knobs(); } createConvolver() { return knobs(); } createBiquadFilter() { return knobs(); }
  }
  const set = {
    document: Object.assign(new EventTarget(), { hidden: false, createElement: (k) => new Bit(k), createElementNS: (_, k) => new Bit(k), getElementById: () => null, querySelector: () => true, head: new Bit(), fonts: new Set() }),
    window: Object.assign(new EventTarget(), { AudioContext: Board }), AudioContext: Board, Image: class {}, getComputedStyle: () => ({ top: '0', fontFamily: 'sans-serif' }), matchMedia: () => ({ matches: false }), devicePixelRatio: 1,
    requestAnimationFrame: (f) => { frames.set(++serial, f); return serial; }, cancelAnimationFrame: (id) => frames.delete(id), addEventListener: noop, removeEventListener: noop, OffscreenCanvas: class { constructor(w, h) { this.width = w; this.height = h; } getContext() { return pen; } },
    ResizeObserver: class { constructor(f) { this.run = f; } observe() { sizes.add(this); } disconnect() { sizes.delete(this); } }, fetch: () => new Promise(noop),
  };
  for (const k in set) { kept[k] = Object.getOwnPropertyDescriptor(globalThis, k); Object.defineProperty(globalThis, k, { value: set[k], configurable: true, writable: true }); }
  const seat = { type: 'auto' }; Object.defineProperty(navigator, 'audioSession', { value: seat, configurable: true });
  t.after(() => { for (const k in kept) if (kept[k]) Object.defineProperty(globalThis, k, kept[k]); else delete globalThis[k]; delete navigator.audioSession; Bit.gl = null; });
  const draw = () => { for (const [id, f] of [...frames]) { frames.delete(id); f(performance.now()); } }, hide = (v) => { document.hidden = v; document.dispatchEvent(new Event('visibilitychange')); };
  return { el: new Bit(), frames, sizes, boards, seat, draw, hide, watching: () => getEventListeners(document, 'visibilitychange').length };
}

/** 길. 무대와 소리 파일만 흉내다 */
async function road() {
  const from = new URL('synk-rally/game.mjs', HOME).href, plain = {
    './skin.mjs': 'export const load = () => globalThis.roadSound ?? new Promise(() => {}), stage = async (canvas) => { if (globalThis.badStage) { canvas.getContext("webgl2"); throw globalThis.badStage; } const f = () => {}, any = (o) => new Proxy(o, { get: (_, k) => o[k] ?? (k === "then" ? undefined : f) }); return any({ gl: any({}) }); };',
    './view/art.mjs': 'export const art = async () => ({ later: async () => null }), faces = async () => {}, style = async (el) => { (globalThis.worn ??= []).push(el); return () => {}; };',
  }; for (const n of ['skin', 'view/art']) plain[`./level/${n}.mjs`] = plain[`./${n}.mjs`];
  const hook = registerHooks({ resolve: (name, ctx, next) => (ctx.parentURL === from && plain[name] ? { url: 'data:text/javascript,' + encodeURIComponent(`export * from '${new URL(name, from).href}'; ${plain[name]}`), shortCircuit: true } : next(name, ctx)) });
  try { const { mount } = await import(from); return mount; } finally { road.hook ??= hook; }
}
/** 부엌. 그림판만 흉내다 */
async function kitchen(p, options = {}, { draw = noop } = {}) {
  const { mount } = await at('synk-kitchen/game.mjs'); p.freed = 0;
  const job = mount(p.el, { auto: false, ...options, began: (api) => { const s = api.scene; s.load = async ({ key }) => {
    s.st = { s: { trays: [{ y: 1, d: .3 }] }, sets: { [key]: {} }, key, fit: [1, 1], resize: noop, toScreen: () => [10, 150], G: { dispose: () => { p.freed += 1; } } };
    Object.assign(s, { pot: { boil: 0 }, board: { slices: [] }, guests: {}, lids: {}, bulbNow: [], reset: noop, dry: noop, layout: noop, update: noop, draw, pourIn: noop, fill: () => new Promise(noop) }); }; } });
  job.catch(noop); await turn(); p.draw(); return job;
}
/** 리듬. 그림판이 없는 기기로 앉힌다 */
async function song(p, options = {}) { globalThis.fetch = async (url) => new Response(readFileSync(new URL(url))); const { mount } = await at('synk-beat/game.mjs'); return mount(p.el, options); }

test('앱이 다음 화면을 다 넘기면, 넘기다 넘어져도, 놀이가 걸어 둔 1.5초 시계가 남지 않는다', async (t) => {
  const p = phone(t), waiting = new Set(), set = globalThis.setTimeout, clear = globalThis.clearTimeout, left = [];
  globalThis.setTimeout = (f, ms, ...a) => { const id = set((...b) => { waiting.delete(id); f(...b); }, ms, ...a); if (ms === 1500) waiting.add(id); return id; }; globalThis.clearTimeout = (id) => { waiting.delete(id); clear(id); }; t.after(() => { globalThis.setTimeout = set; globalThis.clearTimeout = clear; });
  const mount = await road();
  for (const [name, sit] of [['길', (o) => mount(p.el, o)], ['부엌', (o) => kitchen(p, o)], ['리듬', (o) => song(p, o)]]) for (const how of ['resolve', 'reject']) {
    const till = Promise.withResolvers(), game = await sit({ onLeave: () => till.promise }); game.leave(); assert.equal(waiting.size, 1, `${name}: 기다리는 동안에는 시계가 하나`); till[how](); await turn(); if (waiting.size) left.push(`${name} ${how}`); assert.equal(p.el.children.length, 0, `${name} ${how}: 화면이 걷힌다`); t.mock.timers.tick(1500);
  }
  assert.deepEqual(left, []);
});

for (const skin of ['hangul', 'level']) test(`길의 끝 화면에서 계속을 누른 뒤에는 지도가 눌리지도, 다시 그려지지도 않는다(${skin})`, async (t) => {
  const p = phone(t), till = Promise.withResolvers(), mount = await road(); let left = 0;
  const game = await mount(p.el, { skin, bot: 'know', onward: '계속', onLeave: () => { left += 1; return till.promise; } }); game.hud.start.press();
  for (let i = 0; i < 4000 && game.phase !== 'end'; i += 1) game.frame(.1); assert.equal(game.phase, 'end'); for (let i = 0; i < 160; i += 1) game.frame(.1);
  const { box } = game.end, paper = box.find('canvas'), wide = paper.width; assert.ok(p.sizes.size > 0, '끝 화면은 크기를 지켜본다'); const seen = p.sizes.size;
  game.leave(); assert.equal(left, 1); assert.equal(box.inert, true, '끝 화면이 잠긴다'); assert.ok(p.sizes.size < seen, '크기를 더는 지켜보지 않는다'); const [own] = p.el.children; assert.ok(own.children.includes(box), '마지막 그림은 서 있다');
  p.el.clientWidth = own.clientWidth = 340; for (const ro of p.sizes) ro.run(); assert.equal(paper.width, wide); till.resolve(); await turn(); assert.equal(p.el.children.length, 0);
});

test('아이폰의 소리 자리는 놀이 셋이 함께 센다. 앞 놀이가 줄어드는 사이 다음 놀이가 앉으면 마지막 놀이가 나갈 때 되돌린다', async (t) => {
  const p = phone(t), mount = await road(), { createAudio } = await at('synk-beat/audio.mjs'), { Sound } = await at('synk-kitchen/sound.mjs'), base = new URL('synk-beat/songs/meeting/', HOME), score = JSON.parse(readFileSync(new URL('song.json', base))), kinds = {
    길: async () => { const g = await mount(p.el, {}); g.hud.start.press(); return () => g.leave(); }, 리듬: async () => { const a = createAudio({ song: score, base }); a.wake(); return () => a.close(); }, 부엌: async () => { const s = new Sound({ get: () => new Promise(noop) }); s.unlock(); return () => s.close(); } };
  for (const was of ['auto', 'ambient']) for (const one of Object.keys(kinds)) for (const two of Object.keys(kinds)) {
    p.seat.type = was; const off = await kinds[one](), where = `${one} 다음 ${two}`; assert.equal(p.seat.type, 'playback', where); off(); t.mock.timers.tick(400); const last = await kinds[two](); t.mock.timers.tick(900); assert.equal(p.seat.type, 'playback', `${where}: 앞 놀이가 자리를 거두어 간다`); last(); t.mock.timers.tick(1000); assert.equal(p.seat.type, was, `${where}: 되돌린다`);
  }
  const off = await kinds.리듬(); p.seat.type = 'ambient'; off(); t.mock.timers.tick(1000); assert.equal(p.seat.type, 'ambient', '그사이 앱이 바꾼 자리는 건드리지 않는다');
  for (const one of Object.keys(kinds)) for (const two of Object.keys(kinds)) for (const wait of [0, 400, 1500]) {
    p.seat.type = 'auto'; (await kinds[one]())(); p.seat.type = 'ambient'; t.mock.timers.tick(wait); const last = await kinds[two](); t.mock.timers.tick(1000); last(); t.mock.timers.tick(1000); assert.equal(p.seat.type, 'ambient', `${one} 다음 ${two}: 판과 판 사이(${wait}ms)에 앱이 바꾼 자리를 잃었다`);
  }
});

test('소리 자리를 세는 함수는 놀이 셋에 똑같이 있다', () => {
  const [one, ...rest] = ['synk-rally/game', 'synk-beat/audio', 'synk-kitchen/sound'].map((n) => /function soundSeat\(\) \{[\s\S]*?\r?\n\}/.exec(readFileSync(new URL(`${n}.mjs`, HOME), 'utf8'))?.[0].replaceAll('\r', '')); assert.ok(one?.length > 200); for (const x of rest) assert.equal(x, one);
});

test('앱이 소리판을 빌려준 길도 소리를 줄이며 끝내고, 빌린 소리판은 닫지 않는다', async (t) => {
  const p = phone(t), mount = await road(), table = (n) => JSON.parse(readFileSync(new URL(`synk-rally/assets/${n}.json`, HOME))), stops = [], ctx = new AudioContext(), { createGain } = ctx;
  globalThis.roadSound = { vm: table('voice'), sm: table('sfx'), vb: {}, sb: {} }; globalThis.AudioParam ??= class { setTargetAtTime() {} cancelScheduledValues() {} setValueAtTime() {} linearRampToValueAtTime() {} }; t.after(() => { delete globalThis.roadSound; delete globalThis.AudioParam; });
  for (const k of ['Gain', 'DynamicsCompressor', 'WaveShaper', 'BiquadFilter', 'BufferSource', 'Convolver']) ctx[`create${k}`] = () => ({ ...createGain(), context: ctx, start: noop, stop: (when) => stops.push(when - ctx.currentTime), ...Object.fromEntries(['gain', 'threshold', 'ratio', 'attack', 'release', 'frequency', 'Q', 'playbackRate', 'pan', 'knee'].map((n) => [n, new AudioParam()])) });
  const game = await mount(p.el, { audio: { ctx, now: () => ctx.currentTime } }); await game.loading; game.hud.start.press(); ctx.currentTime += 1; game.leave(); t.mock.timers.tick(1200);
  assert.equal(ctx.state, 'running'); assert.ok(Math.max(...stops) >= .55, `소리가 ${Math.max(...stops)}초 만에 끊긴다`);
});

test('가려진 채 나간 길은 다음 그림을 예약해 둔 채 남지 않는다', async (t) => {
  const p = phone(t), game = await (await road())(p.el, {}); game.hud.start.press(); p.draw(); assert.equal(p.frames.size, 1); p.hide(true); game.leave(); t.mock.timers.tick(2000); assert.equal(p.frames.size, 0);
});

test('같은 자리에서 새 길을 열면 앞 판의 마지막 그림보다 위에 선다', async (t) => {
  const p = phone(t), till = Promise.withResolvers(), mount = await road(), one = await mount(p.el, { onLeave: () => till.promise }), [first] = p.el.children; one.leave(); const two = await mount(p.el, {}), [under, second] = p.el.children;
  assert.ok(under === first && second && second !== first); assert.ok(first.inert && !second.inert); till.resolve(); await turn(); assert.ok(!p.el.children.includes(first) && p.el.children.includes(second)); two.leave(); assert.equal(p.el.children.length, 0);
});

test('부엌은 첫 장을 그리다 넘어져도, 그림판을 잃은 채 나가도, 나간 뒤에 다시 부려도 아무것도 남기지 않는다', async (t) => {
  const p = phone(t), broken = new Error('첫 장'), rest = () => ({ 화면: p.el.children.length, 크기: p.sizes.size, 가림: p.watching(), 소리: p.boards.map((b) => b.state).filter((s) => s !== 'closed') }), none = { 화면: 0, 크기: 0, 가림: 0, 소리: [] };
  await assert.rejects(kitchen(p, { auto: true }, { draw: () => { throw broken; } }), (e) => e === broken); t.mock.timers.tick(2000); assert.deepEqual(rest(), none, '첫 장'); assert.equal(p.freed, 1);
  const lost = await kitchen(p); p.hide(true); lost.hud.canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true })); lost.leave(); t.mock.timers.tick(2000); assert.deepEqual(rest(), none, '잃은 그림판'); p.hide(false);
  const late = await kitchen(p, { auto: true }); late.pause(); t.mock.timers.tick(500); late.leave(); late.resume(); late.leave(); t.mock.timers.tick(2000); assert.deepEqual(rest(), none, '늦은 resume'); late.snd.unlock(); assert.deepEqual(rest(), none, '닫은 소리판을 다시 열지 않는다');
});

test('리듬은 무대를 짓다 넘어지면 연 그림판을 놓고 까닭을 던진다', async (t) => {
  const p = phone(t); let freed = 0; Bit.gl = new Proxy({ createProgram: () => ({}), createShader: () => ({}), getProgramParameter: () => false, getAttachedShaders: () => [], getProgramInfoLog: () => '연결 실패', getExtension: (k) => (k === 'WEBGL_lose_context' ? { loseContext: () => { freed += 1; } } : null) }, { get: (o, k) => o[k] ?? noop });
  await assert.rejects(song(p, { song: 'meeting' }), /연결 실패/); assert.deepEqual([p.el.children.length, freed], [0, 1]);
});

test('길은 앱이 준 자리에 제 이름을 붙이지 않는다. 겉모양은 그 안에 둔 제 자리에만 입힌다', async (t) => {
  const p = phone(t), mount = await road(); for (const skin of ['hangul', 'level']) { globalThis.worn = []; const g = await mount(p.el, { skin }); assert.ok(globalThis.worn.length === 1 && globalThis.worn[0] === p.el.children[0], skin); g.leave(); assert.equal(p.el.children.length, 0); }
});

test('출발 단추를 누른 채 앱이 나가면, 뒤늦게 뗀 손으로 길의 소리판이 열리지 않는다', async (t) => {
  const p = phone(t), till = Promise.withResolvers(), mount = await road(), g = await mount(p.el, { onLeave: () => till.promise }), { start } = g.hud;
  start.dispatchEvent(new Event('pointerdown')); g.leave(); for (const k of ['pointerup', 'click']) start.dispatchEvent(new Event(k)); assert.deepEqual([g.phase, p.boards.length, p.seat.type], ['ready', 0, 'auto']); till.resolve(); await turn(); assert.equal(p.el.children.length, 0);
});

test('길과 부엌은 무대를 짓다 넘어져도 연 그림판을 놓고 까닭을 던진다', async (t) => {
  const p = phone(t), mount = await road(), { mount: cook } = await at('synk-kitchen/game.mjs'), broken = new RangeError('그림판 기억이 모자라다'); let freed = 0; t.after(() => { delete globalThis.badStage; }); globalThis.badStage = broken;
  Bit.gl = new Proxy({ getExtension: (k) => (k === 'WEBGL_lose_context' ? { loseContext: () => { freed += 1; } } : null), createBuffer: () => { throw broken; } }, { get: (o, k) => o[k] ?? noop });
  for (const [name, sit] of [['길', () => mount(p.el, {})], ['흰 길', () => mount(p.el, { skin: 'level' })], ['부엌', () => cook(p.el, { auto: false })], ['흰 부엌', () => cook(p.el, { auto: false, skin: 'level' })]]) { freed = 0; await assert.rejects(sit(), (e) => e === broken, name); assert.deepEqual([freed, p.el.children.length], [1, 0], name); }
});

test('부엌이 앉기 시작하자마자 앱이 나가면 그림판을 열지 않는다', async (t) => {
  const p = phone(t); let opened = 0, left = 0; Bit.gl = new Proxy({}, { get: () => { opened += 1; return noop; } }); const { mount } = await at('synk-kitchen/game.mjs'), g = await mount(p.el, { auto: false, began: (api) => api.leave(), onLeave: () => { left += 1; } }); g.leave(); assert.deepEqual([opened, left, p.el.children.length], [0, 1, 0]);
});

test('부엌의 소리판을 짓다 넘어지면 연 것을 닫고 까닭을 던진다', async (t) => {
  const p = phone(t), broken = new Error('소리 마디'), { mount } = await at('synk-kitchen/game.mjs'); window.AudioContext = class extends AudioContext { createDynamicsCompressor() { throw broken; } };
  await assert.rejects(mount(p.el, { auto: true }), (e) => e === broken); t.mock.timers.tick(2000); assert.deepEqual([p.el.children.length, p.boards.map((b) => b.state), p.seat.type, p.watching()], [0, ['closed'], 'auto', 0]);
});

test('앉자마자 나가면 길과 부엌이 걸어 둔 시계와 그림 예약이 하나도 남지 않는다', async (t) => {
  const p = phone(t), waiting = new Map(), set = globalThis.setTimeout, clear = globalThis.clearTimeout, mount = await road(), left = {};
  globalThis.setTimeout = (f, ms, ...a) => { const id = set((...b) => { waiting.delete(id); f(...b); }, ms, ...a); waiting.set(id, ms); return id; }; globalThis.clearTimeout = (id) => { waiting.delete(id); clear(id); }; t.after(() => { globalThis.setTimeout = set; globalThis.clearTimeout = clear; });
  for (const [name, sit] of [['길', () => mount(p.el, {})], ['부엌', () => kitchen(p, { auto: true })]]) { const g = await sit(); p.hide(true); g.leave(); await turn(); left[name] = [[...waiting.values()], p.frames.size]; t.mock.timers.tick(5000); p.frames.clear(); p.hide(false); } assert.deepEqual(left, { 길: [[], 0], 부엌: [[], 0] });
});

test('앱이 결과를 받는 그 순간에 나가면 부엌은 세워 둔 마지막 그림에 더 그리지 않는다', async (t) => {
  const p = phone(t), till = Promise.withResolvers(); let left = 0, over = 0; const g = await kitchen(p, { onEnd: () => g.leave(), onLeave: () => { left += 1; return till.promise; } }, { draw: () => { over += left; } });
  g.scene.turn = { to: 0 }; g.night.emit('end', g.night.result()); const { fn } = g.scene.jobs.at(-1); g.scene.update = () => fn(); p.draw(); assert.deepEqual([left, over], [1, 0]); till.resolve(); await turn(); assert.equal(p.el.children.length, 0);
});
