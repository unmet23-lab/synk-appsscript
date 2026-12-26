// 두 길 견주기: 구운 영상 쪽에 넘길 10초의 길, 물건, 눈의 자리를 적는다.
//   node qa/film-path.mjs <나갈 json> [시작 자리=1420] [초=10] [초당 장수=24]
import { writeFileSync } from 'node:fs';
import { buildLap, clamp, mix, place } from '../road.mjs';
import { plan } from '../calls.mjs';
import { TICK, start, step } from '../sim.mjs';
import { robot } from '../robots.mjs';
import { layout } from '../view/layout.mjs';

const [out, from = '1420', sec = '10', fps = '24'] = process.argv.slice(2), lap = buildLap(plan({ rung: 0, seed: 1 })), g = start(lap, { at: +from }), bot = robot('know'), cams = []; let next = 0;
while (g.t < +sec && !g.done) { step(g, bot(g), TICK); if (g.t >= next / +fps) { next++; const Q = place(lap, Math.max(0, g.s - 8), 0), P = place(lap, g.s, 0), R = place(lap, g.s + 11, 0), v = clamp(g.v / 45, 0, 1.2); cams.push({ eye: [Q.x, mix(Q.y, P.y, 0.5) + 3.55, Q.z], aim: [R.x, R.y + 0.75, R.z], fov: 60 + v * 7, s: g.s }); } }
const a = Math.floor(+from) - 30, b = Math.ceil(g.s) + 230, L = layout(lap), road = []; for (let s = a; s <= b; s += 2) { const p = place(lap, s, 0); road.push([p.x, p.y, p.z, p.th, lap.zone[Math.min(s, lap.zone.length - 1)]]); }
writeFileSync(out, JSON.stringify({ fps: +fps, cams, road, items: L.items.filter((i) => i.s > a && i.s < b), tunnel: lap.zones[1], from: a })); console.log('장', cams.length, '자리', a, b, '물건', L.items.filter((i) => i.s > a && i.s < b).length, [...new Set(L.items.filter((i) => i.s > a && i.s < b).map((i) => i.type))].join(' '));
