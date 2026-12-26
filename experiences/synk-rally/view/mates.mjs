// 함께 달리는 친구 셋의 차와, 종이등처럼 비치는 지난번의 나. 차 모형 하나에 칠과 이름판만 바꿔 입힌다.
// 여럿이 한꺼번에 보여 한 장의 세모가 한도에 닿으면, 먼 차부터 더 성긴 모형으로 바꿔 그린다.
import { nameplate } from './car.mjs';
import { clamp, place, smooth } from '../road.mjs';
import { glow } from '../sim.mjs';
import { veil } from '../rivals.mjs';

const SLACK = 2600;          // 성긴 모형으로 바꾼 차는 세모가 이만큼 남아야 되돌린다. 경계에서 오락가락하지 않는다
export function mates(gl, my, felt, font) {
  let spent = 0; const tally = (f) => { const a = gl.tris; f(); spent += gl.tris - a; }, { thin, dot } = my.cost;
  const plates = new Map(), seen = [], P = {}, name = (n) => plates.get(n) ?? plates.set(n, nameplate(gl, n, font.now)).get(n);
  const roll = new WeakMap(), skin = (q, lit) => ({ at: q.M, here: [q.P.x, q.P.y, q.P.z, q.c.s], go: [Math.sin(q.P.th + q.c.yaw * 0.5), q.P.slope, -Math.cos(q.P.th + q.c.yaw * 0.5), 1], stop: q.c.ghost ? 0.28 : q.c.brake, steer: q.steer, roll: q.c.s / 0.36, lift: Math.sin(q.c.s * 0.9 + (q.c.i ?? 0)) * 0.006, lean: clamp(-(q.c.u ?? 0) * 0.014, -0.12, 0.12), nod: 0, sway: 0, felt, name: q.c.ghost ? null : name(q.c.name), lit, paint: q.c.paint, trim: q.c.trim, far: true, dot: q.dot, ghost: q.ghost });
  const seat = (q) => { const p = my.seat(-1, q.M); if (q.c.who === 'bito') p[1] += 0.17; return p; };          // 비토는 산호빛 가방이 보이게 방석을 하나 더 깔고 앉는다
  return {
    /** 보이는 차를 추리고, 등불과 그늘을 더한다. 지난번의 나는 앞뒤 26m 안에서만 보여 앞길을 흘리지 않는다 */
    gather(g, lap, team, extra, shades, front) {
      seen.length = spent = 0; if (!team) return; const list = team.self && !team.self.over && front < 0.3 ? [...team.cars, team.self] : team.cars;
      for (const c of list) {
        const gap = c.s - g.s; if (gap < -16 || gap > 170) continue; const q = roll.get(c) ?? roll.set(c, { c, M: new Float32Array(16), P: {}, steer: 0 }).get(c); place(lap, c.s, c.x, q.P); q.gap = gap; my.aim(q.P, c.yaw, 0.02 + (c.hop ?? 0), q.M); q.steer = clamp((c.u ?? 0) * 0.08, -0.4, 0.4); q.ghost = 0;
        if (c.ghost) { const k = q.ghost = veil(g, c); if (k < 0.02) continue; extra.push({ x: q.P.x, y: q.P.y + 0.7, z: q.P.z, r: 2.1, c: [0.42 * k, 0.21 * k, 0.07 * k], s: -1, ground: q.P.y }); seen.push(q); continue; }
        seen.push(q); const M = q.M, at = (x, h, z) => [0, 1, 2].map((k) => M[k] * x + M[4 + k] * h + M[8 + k] * z + M[12 + k]);
        if (gap > -9 && gap < 120) for (const x of [-0.655, 0.655]) { const t = at(x, 0.69, 1.99), k = (0.20 + c.brake * 0.9) * Math.max(glow(g, c.s), 1 - smooth((gap - 18) / 20)); if (k < 0.02) continue; extra.push({ x: t[0], y: t[1], z: t[2], r: 0.50 + c.brake * 0.45 + Math.max(0, gap) * 0.006, c: [k, 0.09 * k, 0.05 * k], s: -1, ground: q.P.y }); if (front > 0) { const h = at(x * 0.95, 0.60, -1.72); extra.push({ x: h[0], y: h[1], z: h[2], r: 0.9, c: [0.7 * front, 0.58 * front, 0.40 * front], s: -1, ground: q.P.y }); } }
        if (Math.abs(gap) < 60) shades.push([c.s, c.x, 1.75]);
      }
    },
    /** room은 이 차들에 쓸 수 있는 세모의 수다. 모자라면 먼 차부터 성기게 바꾼다 */
    fit(room) {
      let over = seen.length * thin - room; for (const q of [...seen].sort((a, b) => Math.abs(b.gap) - Math.abs(a.gap))) { q.dot = over > (q.dot ? -SLACK : 0); if (q.dot) over -= thin - dot; }
    },
    draw(lit) { tally(() => { for (const q of seen) if (!q.c.ghost) my.draw(skin(q, lit)); }); },
    glass(lit) { tally(() => { for (const q of seen) if (!q.c.ghost && Math.abs(q.gap) < 15) my.glass(skin(q, lit)); }); },
    ghost(lit) { tally(() => { for (const q of seen) if (q.c.ghost) my.draw(skin(q, lit)); }); },
    /** 운전석의 친구. 뒤에서는 뒤통수가, 앞에서는 얼굴이 보인다 */
    faces(folk, g, eye, inside) {
      for (const q of seen) { if (q.c.ghost || q.gap > 90) continue; const th = q.P.th + q.c.yaw, face = Math.atan2(eye[0] - q.P.x, -(eye[2] - q.P.z)), turn = ((th - face) * 180) / Math.PI, a = ((turn % 360) + 360) % 360, d = q.c.s - g.s, k = glow(g, q.c.s) * 0.75, near = d > 0 ? (1 - smooth((d - 12) / 20)) * 0.42 : 0, bob = Math.sin(g.t * 7.1 + q.c.i * 2) * 0.012;
        folk.add(q.c.who, a > 90 && a < 270 ? 'drive' : 'front', turn, seat(q), { scale: 0.90, lean: clamp((q.c.u ?? 0) * 0.02, -0.2, 0.2), squash: 1 + bob, left: k + near, right: k + near, deep: inside('tunnel', q.c.s) }); }
    },
    get count() { return seen.length; }, get spent() { return spent; },
    /** 글꼴이 늦게 왔다. 대신 쓴 글꼴로 새긴 이름판을 버려 다음 장에서 새로 새긴다 */
    letter() { for (const t of plates.values()) gl.deleteTexture(t); plates.clear(); },
  };
}
