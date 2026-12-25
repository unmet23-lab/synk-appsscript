// 손을 멈춘 뒤 달이 온전해지기까지: 1초마다 물살과, 달이 흩어지는 정도(물낯 기울기의 고르지 않은 몫)를 적는다
//   node 잦아듦.mjs [still 값…]
import { Water, FEEL } from '../../시안/lib/water.mjs';
import { size } from '../../시안/lib/bowl.mjs';
const shape = size(390, 844), { hx, hy } = shape;
for (const still of (process.argv.slice(2).length ? process.argv.slice(2).map(Number) : [FEEL.still])) {
  FEEL.still = still;
  const w = new Water(shape);
  const rough = () => {                       // 달이 놓이는 자리의 기울기가 얼마나 들쭉날쭉한가
    let sx = 0, sy = 0, xx = 0, yy = 0, n = 0;
    for (let j = Math.round(w.ny * 0.42); j < w.ny * 0.72; j++) for (let i = Math.round(w.nx * 0.3); i < w.nx * 0.9; i++) {
      const k = j * w.nx + i, x = (w.top[k + 1] - w.top[k - 1]) / 2 / w.d, y = (w.top[k + w.nx] - w.top[k - w.nx]) / 2 / w.d;
      sx += x; sy += y; xx += x * x; yy += y * y; n++;
    }
    return [Math.hypot(sx / n, sy / n), Math.sqrt(Math.max(0, xx / n - (sx / n) ** 2) + Math.max(0, yy / n - (sy / n) ** 2))];
  };
  for (let i = 0; i < 300; i++) { const t = i / 60; w.flow(1 / 60, 0.07 * Math.sin(t * 2.6), 0.035 * Math.sin(t * 1.7 + 1)); }
  const row = [];
  for (let s = 0; s <= 8; s++) { const [m, r] = rough(); row.push(`${s}초 ${w.stir.toFixed(3)}/${m.toFixed(4)}/${r.toFixed(4)}`); for (let i = 0; i < 60; i++) w.flow(1 / 60, 0, 0); }
  console.log('still', still, '물살/기운 정도/들쭉날쭉:', row.join('  '));
}
