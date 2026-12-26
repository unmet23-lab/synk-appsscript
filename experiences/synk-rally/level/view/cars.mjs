// 길에 함께 있는 다른 차들. 밤의 서울의 로드스터를 먹과 은과 흰빛으로 칠하고, 운전석마다 말 없는 우윳빛 젤리가 앉아 있다. 같은 길을 다시 달리면 지난번의 내가 유리처럼 비친다.
// 여럿이 한꺼번에 보여 한 장의 세모가 한도에 닿으면, 지난번의 나와 먼 차부터 한 단씩 더 성긴 모형으로 바꾸고, 그래도 모자라면 먼 차부터 젤리를 내린다.
import { LINE } from '../traffic.mjs';
import { clamp, place, smooth } from '../../road.mjs';
import { glow } from '../../sim.mjs';
import { veil } from '../../rivals.mjs';

const PAINT = [[0.30, 0.30, 0.31], [0.020, 0.020, 0.021], [0.62, 0.62, 0.61], [0.085, 0.085, 0.088], [0.42, 0.42, 0.42]], DARK = [0.030, 0.030, 0.031], PALE = [0.55, 0.55, 0.54], SLACK = 2600;
export function cars(gl, my, soul) {
  const kept = new WeakMap(), seen = [], { thin, dot, mote } = my.cost, rider = soul.cost; let spent = 0;          // rider: 젤리 한 알의 세모
  const of = (who, n = 1) => kept.get(who) ?? kept.set(who, Array.from({ length: n }, () => ({ M: new Float32Array(16), P: {} }))).get(who), tally = (f) => { const a = gl.tris; f(); spent += gl.tris - a; };
  const skin = (q, set) => ({ at: q.M, here: [q.P.x, q.P.y, q.P.z, q.s], go: [Math.sin(q.P.th + q.yaw * 0.5), q.P.slope, -Math.cos(q.P.th + q.yaw * 0.5), 1], stop: q.stop, steer: q.yaw, roll: q.s / 0.36, lift: Math.sin(q.s * 0.9 + q.hue) * 0.006, lean: 0, nod: 0, sway: 0, felt: set.felt, name: set.blank, glow: 0, lit: set.lit, paint: PAINT[q.hue % 5], trim: q.hue % 5 === 1 ? PALE : DARK, cloth: DARK, far: true, dot: q.dot, mote: q.mote, ghost: q.ghost });
  return {
    /** 보이는 차를 추리고 등불과 그늘을 더한다 */
    gather(g, lap, team, extra, shades, front) {
      seen.length = spent = 0; if (!team) return; const add = (q, s, x, yaw, stop, hue, ghost = 0) => { const gap = s - g.s; if (gap < -16 || gap > 170) return; Object.assign(q, { s, x, yaw, stop, hue, ghost, gap, ride: !ghost && gap < 90 }); place(lap, s, x, q.P); my.aim(q.P, yaw, 0.02, q.M); seen.push(q); if (!ghost && Math.abs(gap) < 60) shades.push([s, x, 1.75]); };
      for (const c of team.cars) if (c.on) add(of(c)[0], c.s, c.x, c.yaw, 0.28, c.i * 2);
      for (const j of team.jams) if (j.on) LINE.forEach((ahead, i) => add(of(j, LINE.length)[i], j.s + ahead + 2, j.x, 0, 0.75, i));
      const me = team.self, k = me && !me.over && front < 0.3 ? veil(g, me) : 0; if (k > 0.02) { const q = of(me)[0]; add(q, me.s, me.x, me.yaw, 0.28, 0, k); extra.push({ x: q.P.x, y: q.P.y + 0.7, z: q.P.z, r: 2.1, c: [0.20 * k, 0.20 * k, 0.19 * k], s: -1, ground: q.P.y }); }
      for (const q of seen) if (!q.ghost && q.gap > -9 && q.gap < 120) { const M = q.M, k = (0.16 + q.stop * 0.6) * Math.max(glow(g, q.s), (1 - smooth((q.gap - 18) / 20)) * 0.5), w = clamp(glow(g, q.s), 0, 1); if (k > 0.02) for (const x of [-0.655, 0.655]) { const t = [0, 1, 2].map((i) => M[i] * x + M[4 + i] * 0.69 + M[8 + i] * 1.99 + M[12 + i]); extra.push({ x: t[0], y: t[1], z: t[2], r: 0.45 + Math.max(0, q.gap) * 0.006, c: [k, k * (0.9 - 0.27 * w), k * (0.9 - 0.88 * w)], s: -1, ground: q.P.y }); } }
    },
    /** room은 이 차들에 쓸 수 있는 세모의 수다. 모자라면 먼 차부터 성기게 바꾼다 */
    fit(room) {
      const far = [...seen].sort((a, b) => b.ghost - a.ghost || Math.abs(b.gap) - Math.abs(a.gap)), times = (q) => (q.ghost ? 2 : 1); let over = seen.reduce((n, q) => n + thin * times(q) + (q.ride ? rider : 0), -room);
      for (const q of far) { q.dot = over > (q.dot ? -SLACK : 0); if (q.dot) over -= (thin - dot) * times(q); } for (const q of far) { q.mote = q.dot && !q.ghost && over > (q.mote ? -SLACK : 0); if (q.mote) over -= dot - mote; }
      for (const q of far) if (q.ride && (q.bare = over > (q.bare ? -rider * 2 : 0))) { q.ride = false; over -= rider; }
    },
    draw(set) { tally(() => { for (const q of seen) { if (q.ghost) continue; const k = skin(q, set); my.draw(k); if (q.ride) soul.draw({ ...k, lean: clamp(-q.yaw * 0.5, -0.3, 0.3), nod: 0, squash: Math.sin(q.s * 0.4 + q.hue) * 0.02, ground: q.P.y, fill: 0, word: 0, small: true }); } }); },
    glass(set) { tally(() => { for (const q of seen) if (!q.ghost && Math.abs(q.gap) < 15) my.glass(skin(q, set)); }); },
    /** 지난번의 나. 깊이를 먼저 적고 색을 얹어, 안쪽 살이 겹쳐 보이지 않는 매끈한 유리로 비친다 */
    ghost(set) { tally(() => { for (const q of seen) if (q.ghost) { const k = skin(q, set); gl.colorMask(false, false, false, false); my.draw(k); gl.colorMask(true, true, true, true); my.draw(k); } }); },
    get count() { return seen.length; }, get spent() { return spent; },
  };
}
