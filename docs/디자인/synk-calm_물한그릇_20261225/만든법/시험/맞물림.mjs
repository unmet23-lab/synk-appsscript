// 소리가 물이 벽에 닿는 순간과 맞는지, 가만히 들고 있을 때 조용한지 잰다:  node 맞물림.mjs
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
let T = 0;
Object.defineProperty(globalThis, 'performance', { value: { now: () => T * 1000 + 1000 }, configurable: true });
const { Water, quick } = await import('../../시안/lib/water.mjs'), { size } = await import('../../시안/lib/bowl.mjs'), { Hand, LEAN } = await import('../../시안/lib/hand.mjs'), { Sound, Knock } = await import('../../시안/lib/sound.mjs');
const core = await quick(readFileSync(new URL('../../시안/lib/water.wasm', import.meta.url))), S = Math.sin, C = Math.cos, RAD = Math.PI / 180;
const HANDS = {                                              // 손짓: [옆, 위아래](라디안)와 초
  영상: [new Function('T', createRequire(import.meta.url)('../찍기/손.cjs')), 11], 살살: [(t) => [0.09 * S(t * 2.4), 0.06 * S(t * 1.5)], 13], 천천히: [(t) => [0.16 * S(t * 1.3), 0], 15], 몸쪽: [(t) => [0, 0.14 * S(t * 2)], 13],
  빙글: [(t) => [0.12 * S(t * 2.6), 0.12 * C(t * 2.6) - 0.12], 13], 세게: [(t) => [0.2 * Math.sign(S(t * 2.2)), 0.1 * S(t * 1.3)], 9], 제멋: [(t) => [0.10 * S(t * 1.9) + 0.06 * S(t * 3.1 + 1), 0.08 * S(t * 1.3 + 2) + 0.05 * S(t * 2.7)], 16],
};
const HOLD = {                                               // 가만히 든 손의 떨림(도). 앱의 거르개를 거친다
  '두 손': (t) => [0.25 * S(t * 9.1) + 0.12 * S(t * 23) + 0.10 * S(t * 57) + 0.4 * S(t * 1.3), 0.25 * S(t * 7.7) + 0.12 * C(t * 21) + 0.10 * C(t * 55) + 0.4 * C(t * 1.1)],
  '배 위에서 숨쉬기': (t) => [1.2 * S(t * 1.4), 0.3 * S(t * 1.4 + 1)],
};
/** 소리판 대신 언제 나서 언제 가장 큰지만 적는 자리에 진짜 Sound를 물린다 */
function listen(sec, lean) {
  T = 0;
  const water = new Water(size(390, 844), 76, core), sound = new Sound('./'), knock = new Knock(), laps = [], runs = [], cur = [null, null];
  const dial = () => ({ setValueAtTime() {}, setTargetAtTime() {} }), node = () => ({ connect() {}, gain: dial(), playbackRate: {}, pan: {} });
  const ac = { createGain: node, createStereoPanner: node, createBufferSource: () => ({ ...node(), start(t, from) { laps.push({ t, peak: t + (0.62 - (from - Math.floor(from / 1.9 + 1e-6) * 1.9)) / this.playbackRate.value }); } }) };
  Object.assign(sound, { ac, ready: true, on: true, now: () => T });
  const lap = sound.lap.bind(sound); sound.lap = (axis, way, ...r) => { lap(axis, way, ...r); Object.assign(laps.at(-1), { axis, way }); };
  water.tilt(0.055, 0.020);
  for (let i = 0; i < sec * 60; i++) {
    T = i / 60; water.flow(1 / 60, ...lean(T)); const hits = knock.read(water, 1 / 60); sound.follow(knock.runs);
    [water.flowX, water.flowY].forEach((f, axis) => { const way = Math.sign(f); if (cur[axis]?.way !== way) { if (cur[axis]) runs.push({ ...cur[axis], end: T }); cur[axis] = { axis, way, from: T, top: 0 }; } if (Math.abs(f) > 0.02) cur[axis].last = T; cur[axis].top = Math.max(cur[axis].top, Math.abs(f)); });
  }
  return { laps, runs };
}
const every = []; let lost = 0;
for (const [name, [hand, sec]] of Object.entries(HANDS)) {
  let x = 0, y = 0; const { laps, runs } = listen(sec, (t) => { const [a, b] = hand(t), k = 1 - Math.exp(-1 / 60 / 0.03); x += (a - x) * k; y += (b - y) * k; return [LEAN[0] * Math.tanh(x / 0.22), LEAN[1] * Math.tanh(y / 0.22)]; });
  const big = runs.filter((r) => r.top > 0.15 && !runs.some((q) => q !== r && Math.abs(q.end - r.end) < 0.44 && q.top > r.top));      // 눈에 띄게 쏠린 것
  const off = big.map((r) => laps.filter((q) => q.axis === r.axis && q.way === r.way && q.t > r.from - 0.05 && q.t < r.end + 0.1).map((q) => q.peak < r.last ? q.peak - r.last : Math.max(0, q.peak - r.end)).sort((a, b) => Math.abs(a) - Math.abs(b))[0]);
  const had = off.filter((v) => v !== undefined).map(Math.abs).sort((a, b) => a - b); every.push(...had); lost += off.length - had.length;
  console.log(`${name}: 물이 쏠린 ${big.length}번 가운데 소리가 난 것 ${had.length}번, 벽에 닿는 때와 어긋난 만큼 가운데 ${had[had.length >> 1].toFixed(2)}초, 가장 큼 ${had.at(-1).toFixed(2)}초, 1초에 ${(laps.length / sec).toFixed(1)}번`);
}
every.sort((a, b) => a - b); const nine = every[Math.floor(every.length * 0.9)];
let noise = 0;
for (const [name, hand] of Object.entries(HOLD)) {
  const el = { addEventListener() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 390, height: 844 }) }, h = new Hand(el, { DeviceOrientationEvent: {}, addEventListener() {}, screen: { orientation: { angle: 0 } } }); h.settle = 9;
  const { laps } = listen(15, (t) => { const [b, g] = hand(t); h.tilt({ beta: 38 + b, gamma: g, timeStamp: performance.now() }); h.read(1 / 60); return [h.x, h.y]; }), late = laps.filter((l) => l.t > 4).length; noise += late;
  console.log(`${name}: 처음 4초의 출렁임이 가라앉은 뒤 11초 동안 난 소리 ${late}번`);
}
const good = nine < 0.16 && lost <= every.length * 0.12 && noise === 0;
console.log(`${good ? '좋음' : '탈'} 열에 아홉은 ${nine.toFixed(2)}초 안에서 맞고, 소리 없이 지나간 쏠림은 ${every.length + lost}번 가운데 ${lost}번`); process.exit(good ? 0 : 1);
