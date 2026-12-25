// 폰을 마구 흔들거나 확 뒤집어도 물이 깨지지 않나. 깨지면 잔잔한 물로 되돌려지므로 그 횟수를 센다:  node 흔듦.mjs
import { readFileSync } from 'node:fs';
import { Water, quick } from '../../시안/lib/water.mjs';
import { size } from '../../시안/lib/bowl.mjs';
const core = await quick(readFileSync(new URL('../../시안/lib/water.wasm', import.meta.url)));
const hands = {
  네모: (t) => [0.135 * Math.sign(Math.sin(t * 2.2)), 0.062 * Math.sin(t * 1.3)],
  빠른네모: (t) => [0.135 * Math.sign(Math.sin(t * 6)), 0.062 * Math.sign(Math.sin(t * 5))],
  마구: (t) => [0.135 * Math.sin(t * 9 + 3 * Math.sin(t * 2)), 0.062 * Math.sin(t * 7 + 2 * Math.sin(t * 3))],
  박자맞춤: (t) => [0.135 * Math.sin(t * 5.9), 0.062 * Math.sin(t * 3.8)],
};
let bad = 0;
for (const [kind, w, h] of [['휴대폰', 390, 844], ['긴폰', 360, 800], ['접힘', 280, 653], ['태블릿', 820, 1180], ['PC', 1440, 900], ['눕힘', 844, 390], ['넓은 PC', 2560, 1080]]) {
  const line = [];
  for (const [name, f] of Object.entries(hands)) for (const c of [core, null]) {
    if (!c && kind !== '휴대폰') continue;
    const q = new Water(size(w, h), 76, c), R = q.reset.bind(q); let n = 0, deep = 0, x = 0, y = 0, stir = 0;
    q.reset = () => { n++; R(); };
    for (let i = 0; i < 600; i++) {
      const [a, b] = f(i / 60), k = 1 - Math.exp(-1 / 60 / 0.03); x += (a - x) * k; y += (b - y) * k;
      q.flow(1 / 60, x, y); stir = Math.max(stir, q.stir);
      if (i % 10 === 0) for (let k = 0; k < q.n; k++) if (q.h[k] > deep) deep = q.h[k];
    }
    bad += n; line.push(`${name}${c ? '' : '(JS)'} ${n}번, 깊이 ${deep.toFixed(2)}, 물살 ${stir.toFixed(2)}`);
  }
  console.log(`${kind}: ${line.join(' | ')}`);
}
console.log(bad ? `되돌린 횟수 ${bad}` : '한 번도 깨지지 않았다');
