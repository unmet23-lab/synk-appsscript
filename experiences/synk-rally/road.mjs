// 말의 차례를 받아 한 바퀴의 길을 짓는다. 말 한 덩이가 길 한 조각이다.
// 자리는 모두 미터다. s는 길을 따라 간 거리, x는 가운데에서 옆으로(오른쪽이 +).

export const HALF = 5.2;      // 차의 가운데가 갈 수 있는 끝. 여기에 꼰 실 연석이 있다
export const SIGHT = 30;      // 불이 꺼진 길에서 전조등이 닿는 거리
export const EASE = 14;       // 커브가 서서히 굽기 시작하는 길이

// 숫자가 작을수록 급하다. need는 버티는 데 드는 손의 양(0..1)
export const TURN = {
  1: { r: 34, deg: 96, need: 0.95 },
  2: { r: 56, deg: 70, need: 0.66 },
  3: { r: 92, deg: 46, need: 0.36 },
};
const LEN = { slow: 74, fast: 150, fork: 96, after: 146 };
export const BAR = 112;       // 「빨리」의 길에서 건널목까지. 구역이 바뀌는 자리면 그 앞에서 다음 구역이 시작된다
export const NAP = 26;        // 「천천히」의 길에서 노야가 졸고 있는 자리
export const GATE = 60;       // 「나오는 대로」의 길에서 터널이 끝나는 자리
export const JOIN = 12;       // 갈림길이 끝나기 이만큼 앞에서 가름막이 끝나고 두 길이 다시 만난다
const SHORE = 40;             // 터널을 나와 물 위로 올라서기까지의 강둑

// 구역의 차례. up은 그 구역에서 오르내리는 높이, bend는 말이 없는 곳에서 길이 저절로 휘는 정도
export const ZONES = [
  { id: 'namsan', ko: '남산', up: -46, hump: 1.5 },
  { id: 'tunnel', ko: '터널', up: -4, hump: 0 },
  { id: 'bridge', ko: '한강 다리', up: 0, hump: 5 },
  { id: 'river', ko: '강변', up: 0, hump: 1.2 },
  { id: 'town', ko: '시내', up: 4, hump: 1 },
];

export const rng = (seed) => { let s = (seed >>> 0) || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; };
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const mix = (a, b, t) => a + (b - a) * t;
export const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

/**
 * plan: [{ zone, call, gap? }] 말의 차례. call은 calls.mjs의 한 덩이고, gap은 그 앞의 곧은 길만 따로 줄일 때 준다.
 * lead는 첫 자리까지의 곧은 길이고, 그 run 앞에서 출발한다. gap: 말과 말 사이에 두는 곧은 길. 앞 커브를 빠져나와 다음 말을 듣고 움직일 자리다. stop은 길의 끝에서 도착하는 자리까지, rise는 구역마다 오르내리는 높이를 바꿔 준다.
 */
export function buildLap(plan, { gap = 126, lead = 192, tail = 150, stop = tail - 40, run = 118, rise = {} } = {}) {
  const k = [], zone = [], parts = [], calls = [];
  const zi = (id) => ZONES.findIndex((z) => z.id === id);
  let z = zi(plan[0]?.zone ?? 'namsan');
  const straight = (n) => { for (let i = 0; i < n; i++) { k.push(0); zone.push(z); } };
  const bend = (dir, n) => {
    const t = TURN[n], len = Math.round((t.r * t.deg * Math.PI) / 180 + EASE), s0 = k.length;
    for (let i = 0; i < len; i++) { const e = Math.min(smooth((i + 0.5) / EASE), smooth((len - i - 0.5) / EASE)); k.push((dir * e) / t.r); zone.push(z); }
    return { s0, s1: k.length };
  };
  straight(lead);
  plan.forEach((p, i) => {
    z = zi(p.zone);
    const c = { ...p.call, index: i, zone: p.zone, parts: [] };
    if (i) straight(p.gap ?? gap);
    for (const q of p.call.pieces) {
      if (q.straight) { straight(q.straight); continue; }
      if (q.turn) { const dir = q.turn === 'L' ? -1 : 1, n = q.n ?? 2, r = bend(dir, n); c.parts.push({ kind: 'turn', dir, n, sized: q.sized ?? q.n != null, care: !!q.care, ids: q.ids ?? [], ...r }); continue; }
      const s0 = k.length, len = LEN[q.do ?? 'fork'], next = plan[i + 1]?.zone, cut = q.do === 'after' ? GATE : BAR - 14; if ((q.do === 'fast' || q.do === 'after') && next && next !== p.zone) { straight(cut); z = zi(next); straight(len - cut); } else straight(len);
      c.parts.push({ kind: q.do ?? 'fork', dir: q.dir === 'L' ? -1 : q.dir === 'R' ? 1 : 0, signs: q.signs ?? null, ids: q.ids ?? [], s0, s1: s0 + len, ...(q.do === 'after' ? { gate: s0 + GATE } : {}) });
    }
    for (const t of c.parts) { t.call = i; t.index = parts.length; parts.push(t); }
    calls.push(c);
  });
  straight(tail);

  const N = k.length, th = new Float32Array(N + 1), px = new Float32Array(N + 1), pz = new Float32Array(N + 1), y = new Float32Array(N + 1);
  for (let i = 0; i < N; i++) { const a = th[i] + k[i] / 2; th[i + 1] = th[i] + k[i]; px[i + 1] = px[i] + Math.sin(a); pz[i + 1] = pz[i] - Math.cos(a); }
  // 높이: 구역마다 정한 만큼 내려가고, 그 위에 낮은 언덕을 얹는다. 언덕 너머는 안 보인다
  let h = 0, a = 0;
  for (let j = 0; j < ZONES.length; j++) {
    let b = a; while (b < N && zone[b] === j) b++;
    const Z = { ...ZONES[j], up: rise[ZONES[j].id] ?? ZONES[j].up }, n = b - a; if (!n) continue;
    for (let i = a; i <= b; i++) { const t = (i - a) / n; y[i] = h + Z.up * smooth(t) + Z.hump * (j === 2 ? Math.sin(Math.PI * t) ** 2 : Math.sin((Math.PI * 2 * (i - a)) / 170) * Math.min(1, (i - a) / 60, (b - i) / 60)); }
    h += Z.up; a = b;
  }
  // 한 말이 맡은 빛의 자리: 앞 자리가 끝난 데부터 이 자리의 커브가 끝나는 데까지
  // 터널 끝의 「빨리」는 다음 말의 문 앞까지 맡는다. 어두운 굴을 빠져나온 순간 불 켜진 다리가 통째로 펼쳐진다
  // 「나오는 대로」는 나오는 순간에야 답할 수 있으니, 굴속은 앞의 말이 맡는다
  let from = 0; for (const [i, t] of parts.entries()) { if (t.kind === 'after' && i) from = parts[i - 1].to = t.gate - 6; t.from = from; t.to = t.s1 + (t.kind === 'after' || (t.kind === 'fast' && zone[t.s0] !== zone[t.s1 - 1]) ? gap - 14 : 8); from = t.to; } if (parts.length) parts.at(-1).to = N - 1;          // 마지막 말은 도착하는 데까지 맡는다
  const zones = ZONES.map((q, j) => ({ ...q, from: zone.indexOf(j), to: zone.lastIndexOf(j) })), B = zones.find((q) => q.id === 'bridge');
  return { id: name(calls, k), deck: B.from < 0 ? null : { from: B.from + SHORE, to: B.to - 6 }, length: N, begin: lead - run, finish: N - stop, k: Float32Array.from(k), zone: Uint8Array.from(zone), th, px, pz, y, parts, calls, zones };
}

/** 길의 이름. 부르는 말과 길의 굽이가 모두 같아야 같은 길이다. 지난번의 나와는 같은 길에서만 겨룬다 */
function name(calls, k) { let h = 5381; const put = (v) => { h = ((h * 33) ^ v) >>> 0; }; for (const c of calls) for (const q of `${c.id} `) put(q.charCodeAt(0)); for (const v of k) put(Math.round(v * 1e4)); return `${k.length}.${h.toString(36)}`; }

const at = (arr, s) => { const i = clamp(Math.floor(s), 0, arr.length - 2); return mix(arr[i], arr[i + 1], clamp(s - i, 0, 1)); };
export const curve = (lap, s) => at(lap.k, s);

/** 길 위의 한 점을 세상의 자리로 옮긴다. */
export function place(lap, s, x = 0, out = {}) {
  const t = at(lap.th, s); out.th = t; out.x = at(lap.px, s) + Math.cos(t) * x; out.z = at(lap.pz, s) + Math.sin(t) * x; out.y = at(lap.y, s);
  out.slope = at(lap.y, s + 1.5) - at(lap.y, s - 1.5); out.slope /= 3; return out;
}
