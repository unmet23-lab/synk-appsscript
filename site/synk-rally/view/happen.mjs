// 길 위에서 일어나는 일. 말을 알아들었는지에 따라 달라지는 것만 여기 있다.
//   천천히: 길 한복판에 요를 펴고 졸던 노야가 세 번 통통 뛰어 요째로 비킨다. 못 알아들으면 차 꽁무니에 올라탄다
//   빨리: 차단봉이 내려오기 전에 전차 코앞으로 건널목을 빠져나간다. 못 알아들으면 봉이 내려오고 전차가 앞을 가로질러 간다
//   갈림길: 틀린 쪽은 빨래가 널린 골목이다. 이불을 들추고 지나간다
import { BAR, NAP, clamp, mix, place, smooth } from '../road.mjs';

const P = {}, WALK = 1.75, BED = 0.35;          // 비키는 데 걸리는 시간, 잠자리가 놓인 옆 자리
const shove = (k) => { const q = clamp(k, 0, 1) * 3, i = Math.min(2, Math.floor(q)), f = q - i; return (i + 1 - (1 - f) ** 3) / 3; };          // 세 번에 나눠 스윽, 스윽, 스윽

/** only에 적은 일만 벌인다. LEVEL의 옷은 전차만 빌려 쓴다 */
export function happen(lap, only = ['slow', 'fast', 'fork']) {
  const tick = new Map(), items = [], add = (type, part, s, x, o = {}) => { const q = place(lap, s, x, {}), i = { type, s, x: q.x, y: q.y + (o.up ?? 0), z: q.z, yaw: -q.th, seed: 0, scale: 1, tone: 1, part, ...o }; items.push(i); return i; };
  for (const p of lap.parts) {
    if (!only.includes(p.kind)) continue;
    if (p.kind === 'slow') tick.set(p, { mat: add('mat', p, p.s0 + NAP, BED), at: p.s0 + NAP, x: BED, bed: BED, up: 0.34, mood: 'nap', t: 0 });
    if (p.kind === 'fast') tick.set(p, { tram: add('tram', p, p.s0 + BAR + 3, -60, { up: 0.04, always: true }), x: -60, arms: [1, -1].map((w) => { const a = add('arm', p, p.s0 + BAR - 0.8, w * 7.35, { up: 1.12, seed: 3.9, always: true }); if (w < 0) a.yaw += Math.PI; return a; }), up: 0.92, upV: 0 });
    if (p.kind === 'fork') tick.set(p, { sheets: [46, 60].map((d, i) => add('quilt', p, p.s0 + d, -p.dir * (3.0 + i * 0.5), { up: 3.35 })), up: [0, 0], v: [0, 0] });
  }
  const move = (o, s, x, up) => { const q = place(lap, s, x, P); o.x = q.x; o.y = q.y + up; o.z = q.z; o.yaw = -q.th; };
  let ride = null;                                            // 꽁무니에 탄 노야
  return {
    items,
    /** 한 장마다. 돌려주는 값: 길 위에 그릴 친구들, 바닥에 드리울 그늘, 가장 가까운 철길 */
    step(g, dt) {
      const folk = [], shades = []; let rail = -1;
      for (const [p, o] of tick) {
        if (p.s0 > g.s + 260 || p.s1 < g.s - 60) continue; const ok = g.result[p.index].level > 0.3;
        if (o.mat) {
          const gap = o.at - g.s; o.t += dt;
          if (o.mood === 'nap' && ok && gap < 46) { o.mood = 'walk'; o.t = 0; }
          if (o.mood === 'nap' && g.drag > 0 && gap < 6 && gap > -14) { o.mood = 'ride'; o.t = 0; o.side = g.x > o.bed ? -1 : 1; ride = o; }
          if (o.mood !== 'nap' && o.mood !== 'walk' && o.side) { o.fly = Math.min(1, (o.fly ?? 0) + dt / 0.55); const k = 1 - (1 - o.fly) ** 2; move(o.mat, p.s0 + NAP + k * 5, mix(o.bed, o.side * 8.0, k), Math.sin(k * Math.PI) * 1.1 + 0.3 * k); }          // 밀려난 요는 길가로 미끄러진다
          if (o.mood === 'walk') { const k = clamp(o.t / WALK, 0, 1), u = shove(k); o.x = mix(BED, 7.7, u); o.up = 0.34 + 0.3 * smooth(clamp((o.x - 5.0) / 0.9, 0, 1)); { const f = (k * 3) % 1, land = k < 1 ? Math.exp(-f * 9) + Math.exp(-(1 - f) * 11) : 1; o.hop = k < 1 ? 2.5 * f * (1 - f) : 0; o.sq = 1.07 - 0.21 * land; o.lean = (0.5 - f) * -0.16 * (k < 1 ? 1 : 0); } move(o.mat, o.at, o.x, o.up - 0.34); if (k >= 1) { o.mood = 'sit'; o.t = 0; o.hop = 0; } }
          if (o.mood === 'ride') { if (g.drag <= 0) { o.mood = 'off'; o.t = 0; o.from = g.s - 2.2; o.fx = g.x; ride = null; } continue; }
          if (o.mood === 'off') { const k = clamp(o.t / 0.5, 0, 1); o.at = o.from + k * 1.5; o.x = mix(o.fx, 4.6, k); o.up = 0.02 + Math.sin(k * Math.PI) * 1.2 + mix(0.9, 0, k); }
          folk.push({ who: 'noya', pose: o.mood === 'nap' || (o.mood === 'sit' && o.t > 0.9) ? 'sleep' : 'chic', deg: o.mood === 'sit' ? 338 : 0, s: o.at - 0.25, x: o.x + 0.25, up: o.up + (o.hop ?? 0), scale: 1.62, lamp: 0.62, lean: o.lean ?? 0, squash: o.mood === 'nap' ? 1 - 0.035 * (0.5 + 0.5 * Math.sin(g.t * 2.1)) ** 2 : o.mood === 'walk' ? o.sq : o.mood === 'sit' ? 1 - 0.16 * Math.exp(-o.t * 7) * Math.cos(o.t * 19) : 1 }); shades.push([o.at, o.x + 0.2, 1.9]);
        }
        if (o.tram) {
          const bar = p.s0 + BAR, gap = bar - g.s; if (rail < 0 || Math.abs(gap) < Math.abs(rail - 3 - g.s)) rail = bar + 3;
          // 우리가 먼저면 전차의 코가 길가까지 밀고 들어올 때 그 앞을 스쳐 지나고, 기다리면 앞을 가로지른다
          if (g.stop > 0 || o.go) { o.go = true; o.x += 13 * dt; } else if (gap < -2) o.x += 13 * dt; else o.x += clamp((ok ? -10.0 - 0.9 * smooth(clamp(gap / 30, 0, 1)) - Math.max(0, gap - 30) * 0.24 : -17 - Math.max(0, gap - 8) * 0.7) - o.x, 0, 30 * dt);          // 좁은 화면에서도 보이게 일찌감치 길가까지 코를 내민다
         
          // 차단봉: 가까워질수록 내려온다. 알아들었으면 머리 위로 아슬아슬하게 빠져나가고, 전차가 다 지나가면 다시 들린다
          const goal = o.go ? (o.x > 9 ? 0.92 : 0) : gap < 0 ? 0 : ok ? 0.36 + 0.56 * clamp((gap - 6) / 80, 0, 1) : 0.92 * clamp((gap - 44) / 44, 0, 1); o.upV += ((goal - o.up) * 130 - o.upV * 15) * dt; o.up = clamp(o.up + o.upV * dt, 0, 0.97); for (const a of o.arms) a.seed = 3.002 + o.up * 0.99;
          move(o.tram, bar + 3, o.x, 0.04 + Math.sin(o.x * 1.3) * 0.02); shades.push([bar + 3, o.x, 5]);
        }
        if (o.sheets) o.sheets.forEach((q, i) => {
          const near = g.side && g.side !== p.dir && Math.abs(g.s + 1.5 - q.s) < 5.5 ? 1 : 0; o.v[i] += ((near * 2.3 - o.up[i]) * 90 - o.v[i] * 7) * dt; o.up[i] += o.v[i] * dt; move(q, q.s, -p.dir * (3.0 + i * 0.5), 3.35 + o.up[i]); q.yaw += Math.sin(g.t * 1.7 + i * 2) * 0.05;
        });
      }
      return { folk, shades, rail, ride: ride && { t: ride.t } };
    },
  };
}
