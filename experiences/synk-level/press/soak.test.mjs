// 하루의 사진: 마지막 칸까지는 밑자락만 물들고, 다 마치면 온 사진이 제 색을 찾는다
import assert from 'node:assert/strict'; import { test } from 'node:test';
import { litOf, orderOf, tonesOf } from './soak.mjs';

test('색이 밴 몫은 칸마다 늘고, 마지막 칸에서만 다 찬다', () => {
  for (const all of [2, 3, 4, 6]) { let last = -1; for (let n = 0; n < all; n += 1) { const lit = litOf(n, all); assert.ok(lit > last && lit < .39, `${n}/${all} → ${lit}`); last = lit; } assert.equal(litOf(all, all), 1); }
});
test('색은 정한 쪽에서 들어오고, 모든 자리에 차례가 있다', () => {
  for (const [w, h, dir] of [[390, 214, [.18, 1]], [360, 130, [.18, 1]], [512, 484, [1, .8]], [183, 98, [.25, 1]]]) {
    const { cols, rows, at } = orderOf(w, h, dir, 5); assert.equal(at.length, cols * rows); let lo = 9, hi = -9; for (const v of at) { lo = Math.min(lo, v); hi = Math.max(hi, v); } assert.ok(Math.abs(lo) < 1e-6 && Math.abs(hi - 1) < 1e-6, `${lo}~${hi}`);
    const mean = (from, to) => { let s = 0, n = 0; for (let j = from; j < to; j += 1) for (let i = 0; i < cols; i += 1) { s += at[j * cols + i]; n += 1; } return s / n; }; assert.ok(mean(rows - 4, rows) < mean(0, 4) - .3, '아래가 먼저');
    const again = orderOf(w, h, dir, 5).at; assert.ok(again.every((v, i) => v === at[i]), '같은 사진은 늘 같은 모양으로 스민다');
  }
});
test('먹만 묻은 색은 회색 한 가지고, 제 색은 나무의 따뜻함을 지키되 벽은 희다', () => {
  assert.equal(tonesOf(0, 0, 0)[0], 0); assert.equal(tonesOf(255, 255, 255)[0], 255);
  const [, wood] = tonesOf(196, 132, 74); assert.ok(wood[0] > wood[1] && wood[1] > wood[2] && wood[0] - wood[2] > 110, wood.join());
  const [, wall] = tonesOf(232, 226, 214); assert.ok(Math.max(...wall) - Math.min(...wall) < 12, wall.join());
});
