// SYNK Calm의 젤리 무대에서 브라우저 없이 볼 수 있는 셈: 숨의 윤곽, 단계가 이어지는 자리, 느린 기기에서 그리는 크기
import test from 'node:test';
import assert from 'node:assert/strict';

import { PROTOCOLS, breathPlan, cycleLength, evaluateBreathState } from '../experiences/synk-calm/core/index.mjs';
import { beatOf, loneValue, loopValue, sessionBreath, touchedValue, TAIL } from '../experiences/synk-calm/stage/breath.mjs';
import { createQuality } from '../experiences/synk-calm/stage/draw-size.mjs';
import { SHAPE, outline } from '../experiences/synk-calm/stage/shape.mjs';
import { createSpring, STEP } from '../experiences/synk-calm/stage/springs.mjs';

const SOFT = SHAPE.soft;
const lane = () => ({ v: 0, art: '', stageId: '', sec: 0, u: 0, pair: false, w: 0, art2: '', stageId2: '', sec2: 0, u2: 0 });

test('젤리의 봉우리는 들숨이 끝나는 초에, 골은 날숨이 끝나는 초에 선다', () => {
  for (const p of PROTOCOLS) {
    const { stageId, cycle, inhale } = beatOf(p);
    assert.equal(cycle, cycleLength(stageId));
    let [high, low, top] = [-1, 2, 0];
    for (let t = 0; t < cycle; t += 0.01) {
      const v = loopValue(stageId, t, SOFT);
      if (v > high) { high = v; top = t; }
      low = Math.min(low, v);
    }
    assert.ok(Math.abs(top - inhale) < 0.06, `${p.id} 봉우리 ${top} (들숨 ${inhale}초)`);
    assert.ok(loopValue(stageId, cycle, SOFT) - low < 0.02, `${p.id} 골`); // 골은 평평해서 때가 아니라 높이로 본다
    assert.ok(high > 0.93 && low < 0.07, `${p.id} ${low}~${high}`);
    // 혼자 선 숨 하나는 앞뒤가 잔잔하고, 가운데는 이어지는 숨과 같다
    assert.ok(loneValue(stageId, -1.4, SOFT) < 0.01 && loneValue(stageId, cycle + 1.4, SOFT) < 0.01);
    assert.ok(Math.abs(loneValue(stageId, inhale, SOFT) - loopValue(stageId, inhale, SOFT)) < 0.01);
  }
});

test('세션의 윤곽은 소리를 모는 숨과 같은 때에 오르내리고 끊기는 자리가 없다', () => {
  for (const p of PROTOCOLS) {
    for (const total of p.durationsSec) {
      const { stretch, stages } = breathPlan(p.breathProfile, total);
      const end = total / stretch;
      const out = lane();
      let prev = null;
      // 처음 40초, 단계가 넘어가는 자리의 앞뒤, 마지막 20초를 촘촘히 본다
      const spans = [[-1.4, 40], ...stages.slice(1).map((s) => [s.from - 4, s.from + 4]), [end - 20, end + TAIL]];
      for (const [from, to] of spans) {
        prev = null;
        for (let t = from; t <= to; t += 0.05) {
          const { v } = sessionBreath(p, t, stages, end, SOFT, out);
          assert.ok(v > -0.01 && v < 1.01, `${p.id} ${total}초 t=${t}: ${v}`);
          if (prev !== null) assert.ok(Math.abs(v - prev) < 0.055, `${p.id} ${total}초 t=${t.toFixed(2)}: ${prev} → ${v}`);
          if (t > 1.5 && t < end) {
            const heard = evaluateBreathState(p, t * stretch, total).breathValue;
            assert.ok(Math.abs(v - heard) < 0.14, `${p.id} ${total}초 t=${t.toFixed(2)}: 보이는 숨 ${v.toFixed(2)}, 들리는 숨 ${heard.toFixed(2)}`);
          }
          prev = v;
        }
      }
      assert.ok(sessionBreath(p, end + TAIL, stages, end, SOFT, out).v < 1e-6, `${p.id} ${total}초: 끝나면 잔잔하다`);
    }
  }
});

test('단계가 넘어가는 자리에서는 앞뒤의 그림을 반씩 섞는다', () => {
  const p = PROTOCOLS.find((x) => x.id === 'reset');
  const { stretch, stages } = breathPlan(p.breathProfile, 180);
  const at = (t) => ({ ...sessionBreath(p, t, stages, 180 / stretch, SOFT, lane()) });
  const b = stages[1].from;
  assert.deepEqual([at(b - 0.5).w, at(b + 0.5).w, at(b + 3).w], [0, 1, 0]);
  const [before, after] = [at(b - 0.001), at(b + 0.001)];
  assert.ok(Math.abs(before.w - 0.5) < 0.01 && Math.abs(after.w - 0.5) < 0.01);
  assert.deepEqual([before.art, before.art2, after.art, after.art2], ['reset-a', 'reset-b', 'reset-a', 'reset-b']);
  assert.ok(Math.abs(before.v - after.v) < 0.01);
});

test('그림을 바꿔 끼우는 칸은 늘 보이지 않는 쪽이라 젤리에 금이 서지 않는다', () => {
  // 세로줄 사이는 이어 그린다. 이웃한 두 줄에서 그림의 자리가 크게 다르면 여러 주기가 한 칸에 뭉개진다
  const far = (l, r, art, u) => l[art] !== r[art] || Math.abs(l[u] - r[u]) > 0.2;
  const p = PROTOCOLS.find((x) => x.id === 'reset');
  for (const total of p.durationsSec) {
    const { stretch, stages } = breathPlan(p.breathProfile, total);
    for (const { from } of stages.slice(1)) {
      let swaps = 0;
      for (const step of [0.03, 0.09, 0.17, 0.3]) { // 넓은 화면부터 좁은 화면까지 한 칸이 차지하는 초
        for (let k = 0; k < 7; k += 1) {
          let l = null;
          for (let t = from - 3 + (step * k) / 7; t < from + 4; t += step) {
            const r = { ...sessionBreath(p, t, stages, total / stretch, SOFT, lane()) };
            if (l && far(l, r, 'art', 'u')) { swaps += 1; assert.ok(l.w > 0.999 && r.w > 0.999, `${total}초 t=${t.toFixed(2)} 첫째 자리: ${l.w} → ${r.w}`); }
            if (l && far(l, r, 'art2', 'u2')) { swaps += 1; assert.ok(l.w < 0.001 && r.w < 0.001, `${total}초 t=${t.toFixed(2)} 둘째 자리: ${l.w} → ${r.w}`); }
            l = r;
          }
        }
      }
      assert.ok(swaps >= 56, `${total}초: 바꿔 끼우는 자리를 실제로 지났다(${swaps})`);
    }
  }
});

test('스스로 쉬는 숨은 지금의 숨에 이어지고 앞으로 갈수록 잔잔해진다', () => {
  const history = Array.from({ length: 200 }, (_, i) => ({ t: i * 0.05, v: 0.5 + 0.4 * Math.sin(i * 0.05) }));
  history.slope = 0.2;
  const now = history[history.length - 1];
  assert.ok(Math.abs(touchedValue(history, now.t, 0, 0.4) - now.v) < 1e-9);
  assert.ok(Math.abs(touchedValue(history, now.t, -0.001, 0.4) - now.v) < 0.01);
  assert.ok(touchedValue(history, now.t, 6, 0.4) < 0.01);
  assert.equal(touchedValue([], 0, 0, 0.4), 0);
});

test('윤곽은 높이를 따라 솟고 바닥 아래로 내려가지 않는다', () => {
  const out = { top: 0, bottom: 0 };
  let prev = 0;
  for (let h = SHAPE.base; h <= SHAPE.base + SHAPE.amp; h += 0.1) {
    outline(h, 1, SHAPE.depth, out);
    assert.ok(out.top > prev && out.top > out.bottom, `높이 ${h}`);
    prev = out.top;
  }
});

test('용수철은 목표에 멎고 튀는 정도가 정해져 있다', () => {
  const calm = createSpring(0, { hz: 2, zeta: 1 });
  const lively = createSpring(0, { hz: 2, zeta: 0.3 });
  calm.to = 1; lively.to = 1;
  let [a, b] = [0, 0];
  for (let i = 0; i < 6 / STEP; i += 1) { calm.step(STEP); lively.step(STEP); a = Math.max(a, calm.x); b = Math.max(b, lively.x); }
  assert.ok(a < 1.001 && b > 1.2 && b < 1.6, `${a} ${b}`);
  assert.ok(calm.resting(1e-3) && lively.resting(1e-2));
});

// 느린 기기에서는 그리는 크기를 줄여 움직임을 지키고, 줄여도 빨라지지 않는 기기에서는 본디 크기로 돌아온다
const TICK = 1000 / 60;
const onTick = (ms) => Math.max(1, Math.ceil(ms / TICK - 1e-6)) * TICK; // 화면은 정해진 박자에만 바뀐다
const jitter = (i) => ((i * 7919) % 13) / 13 - 0.5;
/** 한 장에 드는 시간을 돌려주는 기기로 2,000장을 그려 본다 */
function device(cost) {
  const q = createQuality();
  const path = [q.scale];
  for (let i = 0; i < 2000; i += 1) if (q.tell(cost(q.scale, i))) path.push(q.scale);
  return { last: q.scale, turns: path.length - 1, path };
}
for (const [name, cost, last, still] of [
  ['1초에 60번 도는 기기', () => TICK, 1, true],
  ['1초에 120번 도는 기기', () => TICK / 2, 1, true],
  ['절전 모드로 1초에 30번 묶인 기기', (q, i) => TICK * 2 + jitter(i), 1, false],
  ['열릴 때만 1초 버벅인 기기', (q, i) => (i < 40 ? 45 : TICK), 1, true],
  ['칠하는 넓이에 눌린 기기', (q) => onTick(38 * q * q), 0.64, false],
  ['반으로 줄여야 60번 도는 기기', (q) => onTick(60 * q * q), 0.5, false],
  ['반으로 줄여도 0.64와 빠르기가 같은 기기', (q) => onTick(70 * q * q), 0.64, false],
  ['넓이와 상관없이 느린 기기', () => onTick(40), 1, false],
  ['한 번 줄인 만큼만 빨라지는 기기', (q) => (q === 1 ? TICK * 3 : TICK * 2), 0.8, false],
  ['자리를 비웠다 돌아온 창', (q, i) => (i % 60 ? TICK : 5000), 1, true],
]) {
  test(`그리는 크기: ${name}`, () => {
    const r = device(cost);
    assert.equal(r.last, last, r.path.join(' '));
    if (still) assert.equal(r.turns, 0, r.path.join(' '));
  });
}
