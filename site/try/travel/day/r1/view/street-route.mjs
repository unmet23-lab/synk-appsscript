/* 하루의 길을 지도 위의 줄로 바꾼다. 화면을 모르는 셈이라 시험에서도 그대로 부른다. 자리는 모두 미터다(street-pack.mjs) */
import { meters } from './street-pack.mjs';

const far = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);

/* ---------- 줄 ---------- */
/* 줄 하나를 길이로 재어 두면 아무 자리나 바로 찾는다 */
export function measure(pts) {
  const cum = [0];
  for (let i = 1; i < pts.length; i += 1) cum.push(cum[i - 1] + far(pts[i - 1], pts[i]));
  return { pts, cum, len: cum.at(-1) };
}
/* d미터 간 자리가 몇째 도막에 드는가 */
function piece(cum, d) {
  let a = 1, b = cum.length - 1;
  while (a < b) { const m = (a + b) >> 1; if (cum[m] < d) a = m + 1; else b = m; }
  return a;
}
export function along({ pts, cum }, d) {
  if (pts.length < 2) return [...pts[0]];
  const i = piece(cum, d), f = Math.max(0, Math.min(1, (d - cum[i - 1]) / (cum[i] - cum[i - 1] || 1)));
  return [0, 1].map(o => pts[i - 1][o] + (pts[i][o] - pts[i - 1][o]) * f);
}
/* a미터에서 b미터까지의 도막 */
export function cut(line, a, b) {
  const { pts, cum } = line, out = [along(line, a)];
  for (let i = piece(cum, a); i < pts.length && cum[i] < b; i += 1) if (cum[i] > a) out.push(pts[i]);
  out.push(along(line, b));
  return out;
}
/* 점에서 줄까지의 거리와 그 자리가 줄의 몇 미터째인지 */
export function nearest({ pts, cum }, p) {
  let best = [Infinity, 0];
  for (let i = 1; i < pts.length; i += 1) {
    const [ax, ay] = pts[i - 1], dx = pts[i][0] - ax, dy = pts[i][1] - ay;
    const f = Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - ay) * dy) / (dx * dx + dy * dy || 1)));
    const d = Math.hypot(p[0] - ax - f * dx, p[1] - ay - f * dy);
    if (d < best[0]) best = [d, cum[i - 1] + f * (cum[i] - cum[i - 1])];
  }
  return best;
}

/* ---------- 가는 길 ---------- */
/* 3미터보다 가까우면 같은 자리로 본다 */
const SAME = 3;
/* 앞 줄의 끝에서 다음 줄의 처음까지 비어 있으면 잇는다 */
const join = (from, pts, to) => [
  ...(from && far(from, pts[0]) > SAME ? [from] : []), ...pts, ...(to && far(to, pts.at(-1)) > SAME ? [to] : []),
];
/* 길 자료는 장소 앞을 지나 다음 갈림길까지 갔다가 되돌아오기도 한다. 장소에 가장 가까운 데서 바로 들어가게 한다.
   길게 되짚는 길은 담이나 건널목 때문일 수 있어 그대로 둔다 */
const BACK = 90;
function enter(pts, spot) {
  const way = far(pts.at(-1), spot) < SAME ? pts.slice(0, -1) : pts;
  if (way.length < 2) return pts;
  const line = measure(way), [d, at] = nearest(line, spot), back = line.len - at;
  return back > BACK || back > line.len / 2 || d > far(way.at(-1), spot) - 2 ? pts : cut(line, 0, at);
}
const leave = (pts, spot) => enter([...pts].reverse(), spot).reverse();

/* 타고 내리는 곳. 역에는 드나드는 출구의 번호가 붙고, 정류장은 점으로 이어 적은 이름 가운데 첫째로 부른다 */
const halt = (kind, at, name, walk) => kind === 'subway'
  ? { at, name: name ? `${name.replace(/역$/, '')}역` : '', gate: /^\d/.test(walk?.exit) ? walk.exit : '' }
  : { at, name: name ? `${name.split(/\.(?!\d)/)[0]} 정류장` : '', gate: '' };

/* 가는 길 하나를 탈것이 바뀌는 데마다 나눈다. 도막은 { kind, line, from, to, name, halts, rough }이고 from과 to는
   이 길에 드는 시간 가운데 이 도막의 몫이다. 몫을 셈하는 법은 모형 위의 길(road.mjs)과 같아야
   노란 점이 두 화면에서 같은 자리에 선다 */
function leg(a, b, way) {
  const list = (way?.legs || []).map(l => ({ l, pts: (Array.isArray(l.line) ? l.line : l.path || []).map(p => meters(...p)) })).filter(x => x.pts.length > 1);
  if (!list.length) return [{ kind: 'bus', line: measure([a, b]), from: 0, to: 1, name: '', halts: [], rough: true }];
  const share = l => Math.max(.4, l.minutes || 0), sum = list.reduce((n, { l }) => n + share(l), 0), parts = [];
  let at = 0;
  list.forEach(({ l, pts }, i) => {
    const kind = l.kind === 'walk' || l.kind === 'subway' ? l.kind : 'bus', walk = kind === 'walk', first = !i, last = i === list.length - 1;
    if (walk && first) pts = leave(pts, a);
    if (walk && last) pts = enter(pts, b);
    /* 걷는 줄은 걸은 데까지만 두고, 역이나 정류장까지의 빈틈은 타는 줄이 잇는다 */
    const line = measure(join(first ? a : walk ? null : parts[i - 1].line.pts.at(-1), pts, last ? b : null)), from = at;
    at += share(l) / sum;
    parts.push({
      kind, line, from, to: last ? 1 : at, name: typeof l.line === 'string' ? l.line : l.name || '',
      halts: walk ? [] : [halt(kind, pts[0], l.from, list[i - 1]?.l), halt(kind, pts.at(-1), l.to, list[i + 1]?.l)], rough: !!l.approx,
    });
  });
  /* 내려서 걷기 시작하는 자리가 역에서 떨어져 있으면 타는 줄을 거기까지 늘인다 */
  parts.forEach((p, i) => {
    const next = parts[i + 1];
    if (next?.kind === 'walk' && p.kind !== 'walk') p.line = measure(join(null, p.line.pts, next.line.pts[0]));
  });
  return parts;
}
export function route(stops, legs) {
  const at = stops.map(s => meters(s.lon, s.lat));
  return stops.map((_, i) => i ? leg(at[i - 1], at[i], legs[i]) : []);
}
/* 이 길의 f(0~1)만큼 간 자리 */
export function walked(parts, f) {
  const p = parts.find(x => f <= x.to) || parts.at(-1);
  return along(p.line, (f - p.from) / Math.max(1e-6, p.to - p.from) * p.line.len);
}
/* 걷는 줄이 지나는 계단의 [처음, 끝] 미터. 양 끝이 줄에 닿고 그 사이의 길이가 계단의 길이와 비슷하면 지나는 것이다 */
export function climb(line, steps) {
  const list = [];
  for (const s of steps) {
    const [d0, a] = nearest(line, s.pts[0]), [d1, b] = nearest(line, s.pts.at(-1));
    if (d0 < 3 && d1 < 3 && Math.abs(Math.abs(a - b) - s.len) < 3 + s.len * .3) list.push([Math.min(a, b), Math.max(a, b)]);
  }
  const out = [];
  for (const s of list.sort((p, q) => p[0] - q[0])) {
    const p = out.at(-1);
    if (p && s[0] < p[1] + 6) p[1] = Math.max(p[1], s[1]); else out.push(s);
  }
  return out;
}
