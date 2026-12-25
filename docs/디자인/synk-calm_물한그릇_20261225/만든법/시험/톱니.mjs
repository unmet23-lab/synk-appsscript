// 세게 기울일 때 한 칸 건너 엇갈리는 무늬(톱니)가 얼마나 서는지 잰다. 작을수록 물가가 매끈하다
//   node 톱니.mjs [edge 값…]
import { Water, FEEL } from '../../시안/lib/water.mjs';
import { size } from '../../시안/lib/bowl.mjs';
const shape = size(390, 844);
const LEAN = [0.135, 0.062], soft = (x) => Math.tanh(x / 0.22);
const comb = (w, f) => {
  const { nx, ny } = w; let a = 0, n = 0;
  for (let j = 2; j < ny - 3; j++) for (let i = 2; i < nx - 3; i++) {
    const k = j * nx + i;
    for (const o of [1, nx]) {
      const p = f[k - o] - 2 * f[k] + f[k + o], q = f[k] - 2 * f[k + o] + f[k + 2 * o];
      if (p * q < 0) a += Math.min(Math.abs(p), Math.abs(q)); n++;
    }
  }
  return a / n * 1e6;
};
for (const edge of (process.argv.slice(2).length ? process.argv.slice(2).map(Number) : [FEEL.edge ?? 0])) {
  FEEL.edge = edge;
  const w = new Water(shape); let worst = 0, shown = 0, sum = 0, n = 0;
  const show = new Float32Array(w.n);
  const run = (sec, f) => { for (let i = 0; i < sec * 60; i++) { const [x, y] = f(i / 60); w.flow(1 / 60, LEAN[0] * soft(x), LEAN[1] * soft(y)); for (let k = 0; k < w.n; k++) show[k] = w.out[2 * k]; const c = comb(w, w.h), o = comb(w, show); worst = Math.max(worst, c); shown = Math.max(shown, o); sum += o; n++; } };
  run(0.55, (t) => [0.17 * Math.min(1, t * 3), 0]);
  run(0.8, (t) => [0.17 - 0.38 * Math.min(1, t * 1.8), 0.03]);
  run(1.0, (t) => [-0.2 * (1 - t), 0.2 * Math.min(1, t * 1.6)]);
  run(1.2, (t) => [0.04, 0.2 - 0.42 * Math.min(1, t * 1.4)]);
  console.log(`edge ${edge}: 물의 톱니 가장 클 때 ${worst.toFixed(1)}, 화면의 톱니 가장 클 때 ${shown.toFixed(1)}, 평균 ${(sum / n).toFixed(2)}`);
}
