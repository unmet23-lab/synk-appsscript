/* 모형 위에 놓는 길. 걷는 길은 골목을 따라 바닥에 붙고, 타는 길은 역에서 역으로 공중에 걸린다 */
import { path } from '../core/move.mjs';
import { mix } from './spring.mjs';

const far = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
/* 모형에서는 보이지 않을 만큼 잔 꺾임을 덜어 낸다. 단위는 킬로미터다 */
function thin(pts, eps = .006) {
  if (pts.length < 3) return pts;
  const a = pts[0], b = pts.at(-1), len = far(a, b) || 1e-9;
  let most = 0, at = 0;
  for (let i = 1; i < pts.length - 1; i += 1) {
    const p = pts[i], d = len < 1e-6 ? far(a, p) : Math.abs((b[0] - a[0]) * (a[1] - p[1]) - (a[0] - p[0]) * (b[1] - a[1])) / len;
    if (d > most) { most = d; at = i; }
  }
  return most <= eps ? [a, b] : [...thin(pts.slice(0, at + 1), eps).slice(0, -1), ...thin(pts.slice(at), eps)];
}
/* 줄 하나를 길이로 재어 두면 아무 자리나 바로 찾는다 */
function measure(pts) {
  const cum = [0];
  for (let i = 1; i < pts.length; i += 1) cum.push(cum[i - 1] + far(pts[i - 1], pts[i]));
  return { pts, cum, len: cum.at(-1) };
}
function along({ pts, cum, len }, f) {
  if (len < 1e-9) return pts[0];
  const d = f * len;
  let i = 1;
  while (i < cum.length - 1 && cum[i] < d) i += 1;
  const k = (d - cum[i - 1]) / Math.max(1e-9, cum[i] - cum[i - 1]), a = pts[i - 1], b = pts[i];
  return [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)];
}
const ground = (city, line) => measure(thin(line.map(([lon, lat]) => city.at3(lon, lat, .03))));
/* 두 자리 사이의 공중에 걸린 실. 멀수록 높이 걸린다 */
function arc(a, b) {
  const up = Math.min(1.5, .1 + far(a, b) * .2);
  return f => [mix(a[0], b[0], f), mix(a[1], b[1], f), mix(a[2], b[2], f) + .03 + Math.sin(Math.PI * f) * up];
}

export class Road {
  constructor(city, stops) {
    this.city = city;
    this.pts = stops.map(s => city.spot(s.id));
    this.legs = stops.map((s, i) => i ? this.#leg(stops[i - 1], s, i) : null);
  }
  #leg(from, to, i) {
    const { city } = this, a = this.pts[i - 1], b = this.pts[i], way = path(from.id, to.id), list = [];
    for (const l of way?.legs || []) {
      const line = Array.isArray(l.line) ? l.line : l.path;
      if (!(line?.length > 1)) continue;
      if (l.kind === 'walk') {
        const g = ground(city, line);
        list.push({ kind: 'walk', min: l.minutes, at: f => along(g, f), n: Math.max(2, g.pts.length * 2) });
      } else list.push({ kind: 'ride', min: l.minutes, at: arc(city.at3(...line[0]), city.at3(...line.at(-1))), n: 18 });
    }
    if (!list.length) {
      const flat = f => [mix(a[0], b[0], f), mix(a[1], b[1], f), mix(a[2], b[2], f) + .03];
      list.push(to.go?.how === 'walk' ? { kind: 'walk', min: 1, n: 2, at: flat } : { kind: 'ride', min: 1, n: 22, at: arc(a, b) });
    }
    const sum = list.reduce((n, l) => n + Math.max(.4, l.min), 0);
    let at = 0;
    for (const l of list) { l.from = at; at += Math.max(.4, l.min) / sum; l.to = at; }
    list.at(-1).to = 1;
    return { list, a, b };
  }
  /* i번째로 가는 길의 f만큼 간 자리 */
  at(i, f) {
    const { list } = this.legs[i], l = list.find(x => f <= x.to) || list.at(-1);
    return l.at((f - l.from) / Math.max(1e-6, l.to - l.from));
  }
  /* i번째 길을 f에서 g까지 잇는 자리들 */
  line(i, f, g) {
    const out = [];
    for (const l of this.legs[i].list) {
      const a = Math.max(f, l.from), b = Math.min(g, l.to);
      if (b <= a) continue;
      const w = l.to - l.from, n = Math.max(2, Math.ceil(l.n * (b - a) / w));
      for (let k = 0; k <= n; k += 1) out.push(l.at((mix(a, b, k / n) - l.from) / w));
    }
    return out;
  }
  /* i번째 길을 a에서 z까지 그린다. 옅은 테를 먼저 둘러 모형의 무늬에 묻히지 않게 한다. put은 자리를 화면의 점으로 옮기는 셈 */
  draw(ctx, put, i, a, z, w, night) {
    if (z <= a) return;
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.beginPath();
    this.line(i, a, z).forEach((p, k) => { const [x, y] = put(...p); if (k) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
    for (const [size, color] of [[w + 3, night ? 'rgba(20,20,22,.42)' : 'rgba(255,255,255,.62)'], [w, night ? '#fff' : '#0a0a0a']]) {
      ctx.lineWidth = size;
      ctx.strokeStyle = color;
      ctx.stroke();
    }
  }
  /* 카메라가 담아야 할 자리. 장소와 타고 내리는 역, 길이 휘어 나간 데까지 */
  get extent() {
    this.all ||= [...this.pts, ...this.legs.flatMap((l, i) => l ? l.list.flatMap(x => [mix(x.from, x.to, .5), x.to]).map(f => this.at(i, f)) : [])];
    return this.all;
  }
}
