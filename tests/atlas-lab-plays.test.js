'use strict';
// 순간 맞춤 실험실의 두 놀이(experiences/atlas-lab): 화면에 적힌 값과 말이 같은 엔진에서 나온 것인지 대 본다.
const test = require('node:test');
const assert = require('node:assert/strict');
const Flow = require('../atlas/flow.js');
const Temper = require('../atlas/temper-flow.js');

globalThis.SynkFlow = Flow;
globalThis.matchMedia = () => ({ matches: false });
const load = name => import(`../experiences/atlas-lab/${name}.js`);

const seeded = seed => {
  let h = 2166136261; for (let i = 0; i < seed.length; i += 1) { h ^= seed.charCodeAt(i); h = Math.imul(h, 16777619); }
  let a = h >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
};
const normal = rng => Math.sqrt(-2 * Math.log(Math.max(rng(), 1e-12))) * Math.cos(2 * Math.PI * rng());
const seats = run => { const { indices } = run.settings(); return [indices['item.difficulty'], indices.sweep, indices.peak]; };

/* 가상의 한 사람이 여덟 번 해 본 뒤의 자리: [너비, 빠르기, 도움] */
function eight(spec, person, seed) {
  const rng = seeded(`${seed}|${person.id}`), self = { ...person }, run = Flow.start({ spec, now: '2026-10-02T00:00:00.000Z' });
  for (let i = 0; i < 8; i += 1) {
    const truth = Temper.truth(spec, run.settings().indices, self);
    let correct = truth.correct, assisted = false;
    if (correct < 0.5 && rng() < (self.assist || 0)) { assisted = true; correct = Math.max(correct, 0.8); }
    const took = truth.median * Math.exp(0.35 * normal(rng)), late = took > 1, success = !late && rng() < correct;
    run.observe({ outcome: late ? 'timeout' : success ? 'success' : 'fail', assisted, pressure: Math.min(1, took), latencyMs: Math.round(took * 10000) });
    if (success && !assisted) { self.content += self.growth; self.speed += self.growth / 2; }
  }
  return seats(run);
}

test('일곱 사람의 잔과 렌즈는 엔진을 200번씩 돌린 평균에 가장 가까운 한 번이다', async () => {
  const [{ SPEC: cup }, { SPEC: cut }, { SEVEN, PEOPLE }] = await Promise.all(['cup', 'cut', 'words'].map(load));
  for (const spec of [cup, cut]) {
    const taken = new Set(), seven = {};
    for (const person of Temper.PERSONAS) {
      const all = Array.from({ length: 200 }, (_, i) => eight(spec, person, `cut-${i}`)), mean = [0, 1, 2].map(j => all.reduce((sum, a) => sum + a[j], 0) / all.length);
      const far = a => Math.hypot(...a.map((x, j) => (x - mean[j]) / [4, 5, 2][j]));
      const best = all.map((a, i) => [far(a), i, a]).sort((x, y) => x[0] - y[0] || x[1] - y[1]).find(([, , a]) => !taken.has(a.join()));
      taken.add(best[2].join()); seven[person.id] = best[2];
    }
    assert.deepEqual(SEVEN, seven, spec.id);
  }
  assert.deepEqual(Object.keys(PEOPLE), Object.keys(SEVEN));
});

test('두 놀이는 모두 같은 자리에서 시작하고, 자리마다 화면에 쓸 말이 있다', async () => {
  const [{ SPEC: cup }, { SPEC: cut }, words] = await Promise.all(['cup', 'cut', 'words'].map(load));
  for (const spec of [cup, cut]) assert.deepEqual(seats(Flow.start({ spec, now: '2026-10-02T00:00:00.000Z' })), [2, 2, 1], spec.id);
  assert.deepEqual([words.WIDTH.length, words.PACE.length, words.MARK.length], [5, 6, 3]);
});

test('잘 맞히면 어려워지고, 자꾸 놓치면 쉬워진다', async () => {
  const [{ SPEC: cup }, { SPEC: cut }] = await Promise.all(['cup', 'cut'].map(load)), total = ([width, pace, help]) => width + pace + help;
  for (const spec of [cup, cut]) for (const [outcome, sign] of [['success', 1], ['fail', -1]]) {
    const run = Flow.start({ spec, now: '2026-10-02T00:00:00.000Z' }), from = total(seats(run));
    for (let i = 0; i < 8; i += 1) run.observe({ outcome, pressure: 0.4, level: run.settings().indices['item.difficulty'] + 1, assisted: false, latencyMs: 1500 });
    assert.ok(Math.sign(total(seats(run)) - from) === sign, `${spec.id} ${outcome}: ${from} -> ${seats(run)}`);
  }
});

test('놀이하는 사이에 연결이 끊겨도 돌아오면 이어지고, 놀이를 떠났거나 그림을 못 그리는 기기면 그만둔다', async () => {
  const { stay } = await load('parts'); let tried = 0;
  assert.equal(await stay(async () => { tried += 1; if (tried < 2) throw new Error('art/f11.webp'); return '받음'; }, () => false), '받음'); assert.equal(tried, 2);
  assert.equal(await stay(async () => { throw new Error('art/f11.webp'); }, () => tried++ > 2), undefined);
  await assert.rejects(stay(async () => { throw new Error('webgl2'); }, () => false), /webgl2/);
});

test('그림 판을 잃었다 되찾으면 쪽을 새로 열지 않고 다시 그리고, 끝내 못 찾을 때만 새로 연다', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] }); const { lasting } = await load('parts'), canvas = new EventTarget(), lose = () => canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true })), find = () => canvas.dispatchEvent(new Event('webglcontextrestored')); let back = 0, opened = 0;
  const kept = [globalThis.document, globalThis.location]; globalThis.document = { hidden: false }; globalThis.location = { reload() { opened += 1; } }; t.after(() => { [globalThis.document, globalThis.location] = kept; });
  lasting(canvas, () => { back += 1; }); assert.equal(lose(), false, '돌려받겠다고 알려야 한다'); find(); t.mock.timers.tick(20000); assert.deepEqual([back, opened], [1, 0]);
  lose(); document.hidden = true; t.mock.timers.tick(9000); assert.equal(opened, 0, '보고 있지 않을 때는 기다린다'); document.hidden = false; t.mock.timers.tick(9000); assert.equal(opened, 1);
});

test('화면에 나오는 말에는 기록에서 쓰는 부호와 내부 말이 없다', async () => {
  const { KOREAN, ...words } = await load('words'), all = [];
  (function walk(value) { if (typeof value === 'string') all.push(value); else if (value && typeof value === 'object') Object.values(value).forEach(walk); })(words);
  assert.ok(all.length > 80); assert.equal(KOREAN, 'https://synk.im/korean/');
  for (const text of all) assert.doesNotMatch(text, /[·—–…]|엔진|순간 맞춤|미확인|난이도|알고리즘|\bAI\b|Atlas/i, text);
});
