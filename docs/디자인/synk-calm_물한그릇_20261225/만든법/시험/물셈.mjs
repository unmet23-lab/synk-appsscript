// 물의 셈을 화면 없이 잰다: 출렁임의 박자, 잦아드는 데 걸리는 시간, 물의 양, 한 장에 드는 시간
//   node 물셈.mjs [칸 수]
import { Water, FEEL } from '../../시안/lib/water.mjs';
import { size } from '../../시안/lib/bowl.mjs';

const cells = +(process.argv[2] || 76);
const shape = size(390, 844), { hx, hy } = shape;
const w = new Water(shape, cells);
console.log(`격자 ${w.nx}×${w.ny}, 한 걸음 ${(w.dt * 1000).toFixed(2)}밀리초, 물의 깊이 ${Math.max(...w.h).toFixed(3)}`);

const frame = 1 / 60;
const run = (sec, f) => { const n = Math.round(sec / frame); for (let i = 0; i < n; i++) { const [x, y] = f(i * frame); w.flow(frame, x, y); } };
const volume = () => { let s = 0; for (const v of w.h) s += v; return s / w.full; };

for (const [name, sx, sy, x, y] of [['좌우', 0.1, 0, hx * 0.6, 0], ['위아래', 0, 0.05, 0, hy * 0.7]]) {
  w.reset(); w.leanX = w.leanY = 0;
  // 1.2초 동안 기울였다가 다시 반듯이 든다
  run(1.2, () => [sx, sy]);
  const peak = w.at(x, y);
  const series = [];
  const n = 8 * 60;
  let calm = null;
  for (let i = 0; i < n; i++) { w.flow(frame, 0, 0); series.push(w.at(x, y)); if (w.stir > 0.012) calm = i * frame; }
  const cross = [];
  for (let i = 1; i < n; i++) if (series[i - 1] * series[i] < 0) cross.push(i * frame);
  const gaps = cross.slice(1).map((c, i) => c - cross[i]);
  console.log(`${name}: 기울였을 때 높이 ${peak.toFixed(4)} (바라는 값 ${(sx * x + sy * y).toFixed(4)}), 0을 지난 때 ${cross.slice(0, 7).map((c) => c.toFixed(2)).join(' ')} → 한 번 오가는 데 ${(2 * gaps.slice(0, 4).reduce((a, b) => a + b, 0) / Math.min(4, gaps.length)).toFixed(2)}초, 물살이 멎기까지 ${calm?.toFixed(1)}초, 물의 양 ${volume().toFixed(4)}`);
}
// 가장 세게 흔들어도 깨지지 않나
w.reset();
let worst = 0;
run(6, (t) => { worst = Math.max(worst, w.stir); return [0.13 * Math.sign(Math.sin(t * 5)), 0.06 * Math.sign(Math.sin(t * 3.1))]; });
console.log('세게 흔듦: 가장 빠른 물살', worst.toFixed(2), '물의 양', volume().toFixed(4), '이상한 값', w.h.some((v) => !Number.isFinite(v)));
// 출렁이는 도중에 화면 크기가 바뀌어도 물과 물살과 젖은 벽이 그대로 이어져야 한다
for (const [name, to] of [['주소창이 접힘', [390, 800]], ['1픽셀 바뀜', [390, 845]], ['눕힘', [844, 390]]]) {
  w.reset(); run(0.9, () => [0.12, 0]); run(0.3, () => [-0.12, 0]);
  const was = { stir: w.stir, wet: w.wet.filter((v, k) => v > 0.3 && !w.h[k]).length / w.n }, next = new Water(size(...to), cells); next.take(w.keep());
  let sum = 0; for (const v of next.h) sum += v; const wet = next.wet.filter((v, k) => v > 0.3 && !next.h[k]).length / next.n;
  const ok = next.stir > was.stir * 0.7 && Math.abs(sum / next.full - 1) < 0.03 && (name === '눕힘' || wet > was.wet * 0.6);      // 눕히면 젖은 벽이 있던 자리는 화면 밖으로 나간다
  console.log(`${ok ? '좋음' : '탈  '} ${name}: 물살 ${was.stir.toFixed(3)} → ${next.stir.toFixed(3)}, 물의 양 ${(sum / next.full).toFixed(3)}, 젖은 벽 ${(was.wet * 100).toFixed(1)} → ${(wet * 100).toFixed(1)}%`); if (!ok) process.exitCode = 1;
}
// 다른 일이 도는 PC라 가장 빨랐던 묶음으로 본다
const each = [];
for (let b = 0; b < 24; b++) { const t0 = performance.now(); run(0.5, (t) => [0.08 * Math.sin((t + b) * 2), 0.04 * Math.sin((t + b) * 1.3)]); each.push((performance.now() - t0) / 30); }
each.sort((a, b) => a - b);
console.log(`한 장에 가장 빠를 때 ${each[0].toFixed(2)}, 가운데 ${each[12].toFixed(2)}밀리초(이 PC)`);
