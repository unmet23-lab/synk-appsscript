// 러스트로 옮긴 셈이 자바스크립트와 같은 물을 내는지, 얼마나 빠른지 견준다:  node 빠른셈.mjs
import { readFileSync } from 'node:fs';
import { Water, quick } from '../../시안/lib/water.mjs';
import { size } from '../../시안/lib/bowl.mjs';
const core = await quick(readFileSync(new URL('../../시안/lib/water.wasm', import.meta.url)));
if (!core) throw new Error('water.wasm을 못 열었다');
const shape = size(390, 844), a = new Water(shape), b = new Water(shape, 76, core);
const hand = { 살살: (t) => [0.055 * Math.sin(t * 2.4), 0.022 * Math.sin(t * 1.5)], 세게: (t) => [0.13 * Math.sign(Math.sin(t * 2.2)), 0.06 * Math.sin(t * 1.3)], 멈춤: () => [0, 0] };
for (const [name, f] of Object.entries(hand)) {
  if (name !== '멈춤') { a.reset(); b.reset(); }
  let off = 0, top = 0, stirA = 0, stirB = 0, wide = 0;
  for (let i = 0; i < 6 * 60; i++) {
    const [x, y] = f(i / 60); a.flow(1 / 60, x, y); b.flow(1 / 60, x, y);
    let e = 0, m = 0, c = 0;
    for (let k = 0; k < a.n; k++) if (a.h[k] > 0.03) { const d = a.out[2 * k] - b.out[2 * k]; e += d * d; m += a.out[2 * k] ** 2; c++; }
    off += Math.sqrt(e / c); top += Math.sqrt(m / c); wide = Math.max(wide, Math.abs(a.stir - b.stir)); stirA += a.stir; stirB += b.stir;
  }
  let sa = 0, sb = 0; for (let k = 0; k < a.n; k++) { sa += a.h[k]; sb += b.h[k]; }
  console.log(`${name}: 물낯이 서로 다른 만큼 ${(off / 360 * 1000).toFixed(3)} (물낯의 높낮이 ${(top / 360 * 1000).toFixed(3)}, 단위 1/1000), 물살 평균 ${(stirA / 360).toFixed(4)} 대 ${(stirB / 360).toFixed(4)}, 가장 벌어진 때 ${wide.toFixed(4)}, 물의 양 ${(sa / a.full).toFixed(4)} 대 ${(sb / b.full).toFixed(4)}`);
}
const time = (w) => { const each = []; for (let q = 0; q < 20; q++) { const t0 = performance.now(); for (let i = 0; i < 20; i++) { const [x, y] = hand.살살(q + i / 60); w.flow(1 / 60, x, y); } each.push((performance.now() - t0) / 20); } return each.sort((x, y) => x - y); };
const ta = time(a), tb = time(b);
console.log(`한 장에 자바스크립트 가장 빠를 때 ${ta[0].toFixed(2)}, 가운데 ${ta[10].toFixed(2)} / 러스트 ${tb[0].toFixed(2)}, ${tb[10].toFixed(2)}밀리초(이 PC, 다른 일이 도는 중)`);
