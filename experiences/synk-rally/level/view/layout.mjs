// 흑백의 밤에 서는 말의 자리. 거리는 밤의 서울(../../view/layout.mjs) 그대로이고, 나무 문에 거는 표지판과 길 위의 표시만 여기서 놓는다.
// 같은 길이면 늘 같은 거리가 된다.
import { layout as town } from '../../view/layout.mjs';
import { NAP, place } from '../../road.mjs';

const HIGH = 5.62, CLEAN = 13;          // HIGH: 표지판의 가운데가 걸리는 높이 · CLEAN: 등불은 앞뒤 12m까지 번진다(../../view/light.mjs). 답을 알려 주는 것은 제 구간에 이만큼 들어온 자리의 불을 읽어, 앞말의 불빛에 물들지 않는다

export function layout(lap, { seed = 5, has = () => true } = {}) {
  const signs = [], marks = [], own = (q, s) => Math.max(s, q.from + CLEAN), mark = (q, s, kind, way = 0) => marks.push({ s, kind, way, lit: own(q, s) });
  const spot = (s, x, h) => { const q = place(lap, Math.min(Math.max(s, 0), lap.length), x, {}); return { at: [q.x, q.y + h, q.z], th: q.th }; };
  const { items, glows } = town(lap, { seed, has, tell({ put, glow, id, arch, r }) {
    /** 나무 문을 세운다. 다리의 아치와 겹치면 그 앞으로 당긴다. 세운 자리를 돌려준다 */
    const gate = (s) => { for (const a of arch) if (Math.abs(a - s) < 7) s = a - 9; put('gantry', s, 0, { face: false, up: 0 }); return s; }, board = (q, s, x, o) => signs.push({ part: q, s, ...spot(s, x, HIGH), w: 5.6, h: 1.62, arrow: 0, ok: true, lit: own(q, s), open: false, ...o });
    { const s = gate(lap.finish - 3), q = lap.parts.at(-1); board(q, s, 0, { w: 4.2, text: '시청', lit: s, open: true }); }
    // 말의 자리마다 서는 것. 답을 알려 주는 표지와 노면 표시는 lit 자리의 불을 읽는다. 앞말의 자리에 서 있어도 앞말의 불로는 켜지지 않는다
    for (const q of lap.parts) {
      const call = lap.calls[q.call], inside = id(q.s0 - 9) === 'tunnel';
      if (q.kind === 'fork') { const s = gate(q.signs?.[0] ? q.s0 - 42 : q.s0 - 4); q.signs.forEach((t, i) => board(q, s, i ? 3.0 : -3.0, { text: t, arrow: i ? 1 : -1, ok: (i ? 1 : -1) === q.dir, open: true })); }          // 길 이름이 나오는 문장이면, 말이 끝날 즈음 읽히게 갈림길보다 앞에 건다. 같은 이름을 두 번 걸지 않는다
      else {
        if (q.kind === 'after' && !inside) board(q, gate(q.gate), q.dir * 1.9, { w: 4.4, text: '공사 끝', open: true });
        board(q, gate(q.kind === 'after' ? q.gate + 40 : q.s0 - 9), (q.dir ?? 0) * 1.9, { w: 6.0, text: call.sign });          // 「나오는 대로」의 답은 나온 뒤에 걸린다. 굴속에 걸면 듣기도 전에 읽힌다. 도는 쪽 위에 걸어, 그쪽으로 붙은 차에서 바로 읽힌다
      }
      // 알아들으면 길바닥에도 켜진다: 1 화살표, 2 천천히, 3 빨리, 4 횡단보도
      if (q.kind === 'turn') for (const d of [46, 24]) mark(q, q.s0 - d, 1, q.dir); if (q.kind === 'fork') mark(q, q.s0 - 30, 1, q.dir); if (q.kind === 'after') for (const d of [12, 32]) mark(q, q.gate + d, 1, q.dir); if (q.kind === 'slow') { mark(q, q.s0 - 8, 2); if (call.id === 'cross') mark(q, q.s0 + NAP + 9, 4); } if (q.kind === 'fast') for (const d of [14, 52, 86]) mark(q, q.s0 + d, 3);
      if (q.kind === 'fast') for (const x of [-7.5, 7.5]) put('cross', q.s0 + 111.6, x, { face: false });
      if (q.kind === 'fork') for (let d = 18; d < q.s1 - q.s0 - 12; d += 3.1) put(r() < 0.6 ? 'bush1' : 'bush2', q.s0 + d, (r() - 0.5) * 0.5, { face: false, up: 0, scale: 0.62 + r() * 0.12 });          // 두 길 사이의 가름막
      if (q.kind === 'after') {                                           // 굴속에서는 가려는 쪽이 막혀 있고, 나온 뒤에는 반대쪽이 막혀 있다
        const o = q.dir, edge = 5.95, g = q.gate, wall = (s, x, turn = 0, loose = false) => { if (put('board', s, x, { face: false, up: 0.03, turn, loose })) glow(s, x, 1.52, 0.75, [1.0, 0.62, 0.3]); };          // 판마다 작은 경고등이 하나씩 얹혀 있어, 불이 닿으면 막힌 쪽이 한 줄로 켜진다
        for (let i = 0; i <= 4; i++) { const t = i / 4; wall(g - 50 + 14 * t, o * (edge + (0.5 - edge) * t + 1.9), o * 0.32, true); } for (let s = g - 33.5; s < g - 9; s += 2.75) wall(s, o * 1.72, o * Math.PI / 2); for (let i = 0; i < 2; i++) wall(g - 34.5, o * (3.6 + i * 2.6), 0, true);
        for (let i = 0; i <= 5; i++) { const t = i / 5; wall(g + 46 + 15 * t, -o * (edge + (-1.1 - edge) * t + 1.9), -o * 0.36, true); } for (let s = g + 63.5; s < g + 78; s += 2.75) wall(s, -o * 0.13, o * Math.PI / 2); for (let i = 0; i < 2; i++) wall(g + 63, -o * (2.3 + i * 2.6), 0, true);
      }
    }
  } });
  signs.sort((a, b) => a.s - b.s); marks.sort((a, b) => a.s - b.s); return { items, glows, signs, marks };
}
