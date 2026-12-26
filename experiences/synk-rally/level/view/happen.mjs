// 길 위에서 일어나는 일. 문장을 알아들었는지에 따라 달라지는 것만 여기 있다.
//   천천히: 고인 물. 살살 지나면 등불만 흔들리고, 그대로 지나면 물벼락을 뒤집어쓴다
//   빨리: 밤의 서울의 전차와 차단봉(../../view/happen.mjs). 제때 달리면 전차 코앞을 스쳐 지나고, 늦으면 다 지나갈 때까지 기다린다
//   다른 차: 셈은 ../traffic.mjs가 하고 ./cars.mjs가 그린다
import { happen as trams } from '../../view/happen.mjs';
import { NAP } from '../../road.mjs';

export function happen(lap) {
  const tram = trams(lap, ['fast']), pools = new Map(); for (const p of lap.parts) if (p.kind === 'slow') pools.set(p, { s: p.s0 + NAP, x: 0.35, wave: 0.3 });
  return {
    items: tram.items,
    /** 한 장마다. 돌려주는 값: 고인 물의 자리와 물결, 바닥의 그늘, 가장 가까운 철길 */
    step(g, dt, events) {
      const out = { pool: [0, 0, 1, 0], ...tram.step(g, dt) };
      for (const e of events) if (e.type === 'cat') { const o = pools.get(e.part); if (o) o.wave = 4; }
      for (const [p, o] of pools) { if (p.s0 > g.s + 250 || p.s1 < g.s - 40) continue; const d = g.s - o.s; if (g.result[p.index].level > 0.3 && Math.abs(d) < 5) o.wave = Math.max(o.wave, 0.5 + g.v * 0.07); o.wave += (0.3 - o.wave) * (1 - Math.exp(-dt / 0.9)); if (d < 60) out.pool = [o.s, o.x, 4.6, o.wave]; }
      return out;
    },
  };
}
