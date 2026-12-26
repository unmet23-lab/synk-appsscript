// 길가에 무엇을 어디 세울지 정한다. 같은 길이면 늘 같은 거리가 된다.
//   남산: 왼쪽은 불 밝힌 성곽과 소나무, 오른쪽은 한옥 담과 대문 / 터널 / 한강 다리 / 강변: 가게와 벚나무 / 시내: 가게 골목
import { LAMP } from './light.mjs';
import { BAR, clamp, place, rng } from '../road.mjs';
import { mound } from './hill.mjs';

const ALL = ['bread', 'flower', 'pharm', 'coffee', 'book', 'rice', 'clinic', 'noodle', 'fruit', 'gimbap', 'clothes', 'chicken'], BIG = 1.18;
const WORD = { L: ['flag-L', 3.3], R: ['flag-R', 4.4], slow: ['flag-slow', 4.4], fast: ['flag-fast', 3.3], 1: ['num-1', 3.2], 2: ['num-2', 2.1], 3: ['num-3', 2.1] };          // 현수막과 그 폭
const SIGN = { 서울역: 'sign-station', 시청: 'sign-hall', 시장: 'sign-market', 박물관: 'sign-museum' }, SPAN = { fort: 4, hanok: 3, gate: 3, tent: 2.6, tree1: 1.6, cherry: 1.6, pine1: 1.6, pine2: 1.6 };
const FRONT = 9.7;                    // 가게 앞면이 서는 옆 거리

/** tell을 주면 말의 문과 길 위의 표지를 그쪽에 맡긴다(LEVEL의 옷). 없으면 나무 문에 현수막을 건다 */
export function layout(lap, { seed = 5, has = () => true, tell = null } = {}) {
  const SHOPS = ALL.filter(has), cut = lap.parts.filter((q) => q.kind === 'fast').map((q) => q.s0 + BAR + 3), items = [], glows = [], r = rng(seed * 31 + lap.length), p = {}, Z = Object.fromEntries(lap.zones.map((z) => [z.id, z])), id = (s) => lap.zones[lap.zone[clamp(Math.floor(s), 0, lap.zone.length - 1)]]?.id;
  const put = (type, s, x, { up = 0.3, turn = 0, scale = 1, face = true, tone = 1, ...more } = {}) => { if (!has(type) || (Math.abs(x) > 8 && cut.some((c) => Math.abs(c - s) < 5.4 + (SPAN[type] ?? (SHOPS.includes(type) ? 4.2 : 0))))) return null; place(lap, s, x, p);          // 전차가 지나갈 틈은 비운다
    const o = { type, s, x: p.x, y: p.y + up, z: p.z, yaw: -p.th - (face ? Math.sign(x) * Math.PI / 2 : 0) + turn, seed: r(), scale, tone, ...more }; items.push(o); return o; };
  const glow = (s, x, h, size, c, low = 0) => { place(lap, s, x, p); glows.push({ s, x: p.x, y: p.y + h, z: p.z, r: size, c, low, ground: p.y }); };
  /** 커브 안쪽에서는 앞면이 모이니 사이를 벌리고, 바깥에서는 좁힌다 */
  const arc = (s, side, x) => Math.max(0.42, 1 - lap.k[clamp(Math.floor(s), 0, lap.length - 1)] * side * x);

  // 가로등: 왼쪽은 18의 배수, 오른쪽은 9를 더한 자리. 길바닥의 빛 웅덩이가 같은 식을 쓴다
  for (let s = 0, i = 0; s < lap.length; s += LAMP.gap / 2, i++) {
    const side = i % 2 ? 1 : -1, zone = id(s);
    if (zone === 'tunnel') { for (const x of [-4.9, 4.9]) glow(s, x, 6.72, 1.5, [1.0, 0.60, 0.28], 0.075); continue; }          // 굴속의 등은 꺼져 있어도 불씨가 남아, 어귀 밖에서도 굴이 굽어 들어가는 것이 보인다
    glow(s, side * LAMP.reach, LAMP.high + 0.28, 2.5, [1.0, 0.56, 0.24]); put('lamp', s, side * LAMP.side);
  }
  // 터널 어귀와 다리의 문
  const T = Z.tunnel, B = Z.bridge;
  if (T?.from >= 0) { put('portal', T.from, 0, { face: false, up: 0 }); put('portal', T.to, 0, { face: false, up: 0, turn: Math.PI });
    // 굴을 품은 산: 비탈에 소나무와 벚나무를 심는다
    for (const [t, x, d, k] of [['pine1', -12.4, 1.6, 1.0], ['bush1', -10.6, 1.0, 1.0], ['bush2', 10.8, 1.0, 1.1], ['cherry', 13.2, 2.2, 1.0], ['pine2', -17, 4.2, 1.15], ['tree1', 18, 4.4, 1.05], ['pine1', 23.5, 6, 1.2], ['cherry', -22.5, 6.2, 1.1], ['pine2', -6.8, 5.6, 0.85], ['pine1', 6.2, 6.8, 0.9], ['bush3', 0.8, 4.4, 1.0], ['tree1', -1.8, 10, 0.95], ['pine2', 12, 10.5, 1.1], ['pine1', -12.5, 12, 1.2], ['tree1', 29, 9.5, 1.2], ['pine2', -29, 10, 1.25], ['pine1', 4, 17, 1.15], ['pine2', 19, 18, 1.2], ['tree1', -20, 19, 1.2]]) put(t, T.from + d, x, { face: false, up: mound(x, d - 0.7) - 0.35, scale: k }); }
  const D = lap.deck, arch = []; if (D) for (let s = D.from + 8; s < D.to; s += 36) { arch.push(s); put('bridge', s, 0, { face: false, up: 0 }); for (let i = 2; i < 24; i += 4) glow(s, -7.6 + (15.2 * i) / 24, 6.63 + 1.35 * Math.sin((Math.PI * i) / 24), 0.8, [1.0, 0.62, 0.3]); }
  if (D) for (const side of [-1, 1]) for (let s = D.from + 3; s < D.to;) { const o = put('rail', s, side * 9.15); s += 6 / arc(s, side, 9.15); if (o && r() < 0.5) glow(o.s, side * 9.1, 1.7, 0.7, [1.0, 0.62, 0.3]); }

  // 말의 문: 말이 맡은 길 어귀마다 나무 문이 서 있고, 알아들으면 그 말이 현수막으로 풀려 내려온다
  const gate_ = (s, words, more = {}) => {
    const inside = id(s) === 'tunnel'; for (const a of arch) if (Math.abs(a - s) < 7) s = a - 9; if (!inside) put('gantry', s, 0, { face: false, up: 0, ...more }); const k = 1.15, all = words.reduce((q, w) => q + w[1] * k + 0.35, -0.35), way = words[0][0] === 'flag-L' ? -1 : words[0][0] === 'flag-R' ? 1 : 0; let x = -all / 2 + way * Math.max(0, Math.min(2.7, 5.7 - all / 2));          // 간판은 꺾는 쪽 차로 위에 걸린다
    for (const [t, w] of words) { const o = put(t, s, x + (w * k) / 2, { face: false, up: inside ? 6.95 : 6.36, scale: k }); if (o) o.seed = 2 + r(); x += w * k + 0.35; }
  };
  if (!tell) { const s = lap.begin - 13, k = 1.5; put('gantry', s, 0, { face: false, up: 0, turn: Math.PI }); put('flag-go', s, -0.7, { face: false, up: 5.5, scale: k, turn: Math.PI, always: true }); put('wire', s - 0.4, 0, { face: false, up: 6.9, turn: Math.PI }); gate_(lap.finish - 3, [['flag-goal', 3.4]]); put('flag-goal', lap.finish - 2.7, 0, { face: false, up: 6.36, scale: 1.15, turn: Math.PI }); put('wire', lap.finish - 2.6, 0, { face: false, up: 6.7 }); }
  for (const x of [-12, -4, 4, 12]) put('fort', 3, x, { face: false, turn: Math.PI }); for (const [x, t] of [[-9, 'pine1'], [-1.5, 'pine2'], [7, 'pine1'], [13, 'pine2']]) put(t, 0.5, x, { face: false, turn: Math.PI, up: 1.4, scale: 1.3 });          // 출발하는 마당 뒤는 성곽이 막는다
  if (tell) tell({ put, glow, id, arch, r }); else for (const q of lap.parts) {
    if (q.kind === 'fork') {
      const s = q.s0 - 4; put('gantry', s, 0, { face: false, up: 0, always: true }); q.signs.forEach((t, i) => put(SIGN[t], s, i ? 3.0 : -3.0, { face: false, up: 5.42, scale: 1.16, always: true }));
      for (let d = 18; d < q.s1 - q.s0 - 12; d += 3.1) put(r() < 0.6 ? 'bush1' : 'bush2', q.s0 + d, (r() - 0.5) * 0.5, { face: false, up: 0, scale: 0.62 + r() * 0.12 });
    } else gate_(q.s0 - 7, [WORD[q.kind === 'turn' ? (q.dir < 0 ? 'L' : 'R') : q.kind], ...(q.sized ? [WORD[q.n]] : [])]);
    if (q.kind === 'fast') for (const x of [-7.5, 7.5]) put('cross', q.s0 + BAR - 0.4, x, { face: false });
  }
  const shops = (side, from, to, last = '') => {
    let s = from; while (s < to - 6) {
      const wide = 7.6 * BIG, a = arc(s + wide / 2, side, FRONT + (lap.k[Math.floor(s)] * side > 0 ? 3.6 : 0)); let t; do { t = SHOPS[Math.floor(r() * SHOPS.length)]; } while (t === last); last = t;
      s += wide / 2 / a; if (s > to - 3) break; put(t, s, side * FRONT, { scale: BIG }); s += wide / 2 / a;
      const free = r(); if (free < 0.22) { s += 2.6 / a; put(r() < 0.5 ? 'tree1' : 'cherry', s, side * (FRONT + 1.2), { scale: 0.9 + r() * 0.3 }); put('bush1', s, side * (FRONT - 0.4)); s += 2.4 / a; } else if (free < 0.34) { s += 2.6 / a; put('tent', s, side * (FRONT - 0.4), { scale: 1.05 }); s += 2.8 / a; }
    }
  };
  const fort = (side, from, to) => { for (let s = from + 4; s < to - 3;) { const a = arc(s, side, 9.4); put('fort', s, side * 9.4, { scale: 1 }); if (r() < 0.8) put(r() < 0.5 ? 'pine1' : 'pine2', s + (r() - 0.5) * 6, side * (12.4 + r() * 4), { up: 1.1 + r() * 1.2, scale: 0.95 + r() * 0.55 }); if (r() < 0.34) put('bush3', s + (r() - 0.5) * 6, side * 8.75, { scale: 0.75 + r() * 0.3 }); s += 8 / a; } };
  const houses = (side, from, to) => {
    let s = from + 3; while (s < to - 8) {
      const n = 2 + Math.floor(r() * 3), g = Math.floor(r() * n); for (let i = 0; i < n && s < to - 8; i++) { if (i === g) { s += 3 / arc(s, side, 9.4); put('gate', s, side * 9.6); s += 3 / arc(s, side, 9.4); } s += 3 / arc(s, side, 9.4); put('hanok', s, side * 9.6); if (r() < 0.55) put(r() < 0.6 ? 'pine2' : 'tree1', s, side * (12 + r() * 2.5), { scale: 0.85 + r() * 0.4 }); s += 3 / arc(s, side, 9.4); }
      const q = r(); if (q < 0.4) { s += 5 / arc(s, side, FRONT); put(q < 0.2 ? 'coffee' : 'flower', s, side * FRONT, { scale: BIG }); s += 5 / arc(s, side, FRONT); } else { for (let i = 0; i < 2; i++) { s += 2.4; put(r() < 0.5 ? 'cherry' : 'tree1', s, side * (9.6 + r() * 1.4), { scale: 0.9 + r() * 0.35 }); put(r() < 0.5 ? 'bush2' : 'bush1', s + 1.6, side * 8.9); s += 2; } }
    }
  };
  const park = (side, from, to) => { for (let s = from + 2; s < to - 2; s += 5.4 + r() * 2.6) { put(r() < 0.7 ? 'cherry' : 'tree1', s, side * (9.8 + r() * 1.6), { scale: 0.95 + r() * 0.4 }); put(r() < 0.5 ? 'bush2' : 'bush1', s + 2.4, side * (8.9 + r() * 0.5), { scale: 0.9 + r() * 0.3 }); } };
  for (const z of lap.zones) {
    if (z.from < 0) continue; const a = z.from, b = z.to + 1;
    if (z.id === 'namsan') { fort(-1, a, b - 6); houses(1, a, b - 6); }
    else if (z.id === 'bridge' && D) { park(-1, a + 6, D.from - 5); park(1, a + 6, D.from - 5); }
    else if (z.id === 'river') { shops(-1, a + 4, b); park(1, a + 4, b); }
    else if (z.id === 'town') { shops(-1, a, b); shops(1, a, b); }
  }
  items.sort((q, w) => q.s - w.s); return { items, glows };
}
