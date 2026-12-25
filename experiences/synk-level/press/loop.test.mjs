import test from 'node:test'; import assert from 'node:assert/strict'; import { createLoop } from './loop.mjs';

/** 손으로 넘기는 화면: step(ms)마다 그때까지 불린 장을 모두 그린다 */
function screen() { let now = 1000, id = 0; const asked = new Map(); return { raf: (f) => { asked.set(id += 1, f); return id; }, drop: (n) => { asked.delete(n); }, clock: () => now, waiting: () => asked.size, step(ms = 16) { now += ms; const all = [...asked.values()]; asked.clear(); for (const f of all) f(now); } }; }

test('그리는 도중에 몇 번을 불러도 고리는 하나이고 시간은 제 빠르기로 흐른다', () => {
  const s = screen(); let time = 0, times = 0, loop; loop = createLoop((dt) => { time += dt; times += 1; loop.wake(); loop.wake(); }, () => true, s);
  loop.wake(); for (let i = 0; i < 101; i += 1) { s.step(16); loop.wake(); assert.equal(s.waiting(), 1); }
  assert.equal(times, 101); assert.ok(Math.abs(time - (1 / 60 + 100 * .016)) < 1e-9);
});
test('움직일 것이 없으면 잠들고, 다시 부르면 잠든 동안의 시간은 세지 않는다', () => {
  const s = screen(); let on = true, time = 0; const loop = createLoop((dt) => { time += dt; }, () => on, s);
  loop.wake(); s.step(); on = false; s.step(); assert.equal(s.waiting(), 0); const was = time; s.step(5000); loop.wake(); s.step(16); assert.ok(time - was <= 1 / 60 + 1e-9);
});
test('잠들려는 장에서 불리면 한 장을 더 그린다', () => { const s = screen(); let n = 0, loop; loop = createLoop(() => { n += 1; if (n === 1) loop.wake(); }, () => false, s); loop.wake(); s.step(); assert.equal(s.waiting(), 1); s.step(); assert.equal(s.waiting(), 0); assert.equal(n, 2); });
test('그리다가 틀어져도 다음에 부르면 다시 돈다', () => { const s = screen(); let n = 0; const loop = createLoop(() => { n += 1; if (n === 1) throw new Error('그림'); }, () => false, s); loop.wake(); assert.throws(() => s.step(), /그림/); loop.wake(); s.step(); assert.equal(n, 2); });
test('부른 장이 오지 않으면 1초 뒤에 다시 부른다', () => { const s = screen(); let n = 0; const loop = createLoop(() => { n += 1; }, () => false, { ...s, raf: (f) => (n < 0 ? 0 : s.raf(f)) }); loop.wake(); loop.wake(); assert.equal(s.waiting(), 1); });
test('한 장이 오래 걸려도 한 번에 0.05초까지만 흐른다', () => { const s = screen(); let time = 0; const loop = createLoop((dt) => { time += dt; }, () => true, s); loop.wake(); s.step(); s.step(3000); assert.ok(Math.abs(time - (1 / 60 + .05)) < 1e-9); });
