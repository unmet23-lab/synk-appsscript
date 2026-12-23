// 화면이 쓰는 윤곽 식이 구운 그림의 윤곽과 맞는지 볼 수 있게, 그림마다 세로줄의 위와 아래(단위)를 적어 낸다.
//   node qa/outline.mjs > 식.json   이어서   python blender/check_outline.py <구운 폴더> 식.json
import { SHAPE, WIDTH, outline, slopeValue, taper } from '../stage/shape.mjs';
import { beatOf, loneValue, loopValue } from '../stage/breath.mjs';
import { PROTOCOLS, cycleLength } from '../core/index.mjs';

const { base, amp, cap, capRound, depth, soft, left, right, span, frame, bar, run } = SHAPE;
const N = 400;
const out = {};
const add = (name, x0, x1, high, ends, d = depth) => {
  const live = { top: 0, bottom: 0 };
  out[name] = Array.from({ length: N }, (_, i) => {
    const x = x0 + ((x1 - x0) * (i + 0.5)) / N;
    const k = ends(x);
    if (k <= 0) return null;
    outline(high(x), k, d, live);
    return [live.top, live.bottom].map((v) => Number(v.toFixed(5)));
  });
};
for (const p of PROTOCOLS) {
  const { stageId, cycle } = beatOf(p);
  const sec = span / cycle;
  add(`one-${p.id}`, -left - frame.side, span + right + frame.side, (x) => base + amp * loneValue(stageId, x / sec, soft), (x) => Math.min(taper(x + left), taper(span + right - x)) * (x > -left && x < span + right));
  add(`hill-${p.id}`, -frame.side, WIDTH + frame.side, (x) => base + amp * slopeValue(x), (x) => Math.min(taper(x), taper(WIDTH - x)) * (x > 0 && x < WIDTH));
  add(`bar-${p.id}`, -bar.side, bar.length + bar.side, () => bar.height, (x) => Math.min(taper(x, bar.cap, bar.capRound), taper(bar.length - x, bar.cap, bar.capRound)) * (x > 0 && x < bar.length), bar.depth);
  // 과열 식히기는 세션에서 숨이 두 가지라 그림도 두 장이다
  const runs = p.id === 'reset' ? [['run-reset-a', stageId], ['run-reset-b', 'resonance-0.1hz']] : [[`run-${p.id}`, stageId]];
  for (const [name, id] of runs) add(name, 0, cycleLength(id) * run, (x) => base + amp * loopValue(id, x / run, soft), () => 1);
}
console.log(JSON.stringify({ frame, sheets: out }));
