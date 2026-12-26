// 움직임의 셈: 감쇠 용수철, 줄, 이징. 화면을 모르는 순수 셈이라 시험이 그대로 부른다.
export const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
export const mix = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const TAU = Math.PI * 2;

/** 한 걸음(dt)의 정확한 풀이. 어림으로 더하면 빠른 용수철이 튄다 */
const SOLVED = new Map();
function solve(hz, zeta, dt) {
  const key = `${hz}/${zeta}/${dt}`, had = SOLVED.get(key);
  if (had) return had;
  const w = TAU * hz, e = Math.exp(-zeta * w * dt);
  let out;
  if (zeta < 0.999) {
    const q = w * Math.sqrt(1 - zeta * zeta), cos = Math.cos(q * dt), sin = Math.sin(q * dt), k = zeta * w / q;
    out = [e * (cos + k * sin), e * sin / q, -e * w * w / q * sin, e * (cos - k * sin)];
  } else out = [e * (1 + w * dt), e * dt, -e * w * w * dt, e * (1 - w * dt)];
  if (SOLVED.size > 400) SOLVED.clear();
  SOLVED.set(key, out);
  return out;
}
/** 감쇠 용수철. hz는 1초에 출렁이는 횟수, zeta는 멎는 세기(1이면 넘치지 않는다) */
export function spring(value = 0, hz = 6, zeta = 1) {
  const s = { x: value, v: 0, to: value, hz, zeta };
  s.step = (dt) => { const [a, b, c, d] = solve(s.hz, s.zeta, dt), y = s.x - s.to, { v } = s; s.x = s.to + a * y + b * v; s.v = c * y + d * v; return s.x; };
  s.jump = (v) => { s.x = s.to = v; s.v = 0; return s; };
  s.kick = (v) => { s.v += v; return s; };
  s.still = (e = 1e-3) => Math.abs(s.x - s.to) < e && Math.abs(s.v) < e * 12;
  return s;
}

/**
 * 도르래에 걸린 줄. 마디마다 자리를 기억해 다음 자리를 정하고(베를레), 마디 사이의 길이를 지킨다.
 * hang: [{ at: 0~1, load }] 매달린 것. 돌려주는 pts는 [x, y]의 목록이다.
 */
export function rope({ from, to, slack = 1.03, n = 26, gravity = -9 }) {
  const pts = [], old = [], r = { from, to, pts, hang: [], pull: null, gravity };
  const rest = () => Math.hypot(r.to[0] - r.from[0], r.to[1] - r.from[1]) * slack / (n - 1);
  r.lay = () => { for (let i = 0; i < n; i += 1) { const t = i / (n - 1), x = mix(r.from[0], r.to[0], t), y = mix(r.from[1], r.to[1], t) - Math.sin(Math.PI * t) * 0.05; pts[i] = [x, y]; old[i] = [x, y]; } };
  r.lay();
  r.move = (a, b) => { r.from = a; r.to = b; r.lay(); };
  const load = (i) => { let m = 1; for (const h of r.hang) { const k = h.at * (n - 1), d = Math.abs(k - i); if (d < 1) m += h.load * (1 - d); } return m; };
  r.step = (dt) => {
    const h = dt * dt, L = rest();
    for (let i = 1; i < n - 1; i += 1) {
      const p = pts[i], q = old[i], m = load(i), vx = (p[0] - q[0]) * 0.985, vy = (p[1] - q[1]) * 0.985;
      old[i] = [p[0], p[1]];
      p[0] += vx; p[1] += vy + r.gravity * (0.25 + 0.75 * Math.min(m, 4) / 4) * h;
    }
    for (let k = 0; k < 14; k += 1) {
      pts[0][0] = r.from[0]; pts[0][1] = r.from[1]; pts[n - 1][0] = r.to[0]; pts[n - 1][1] = r.to[1];
      for (let i = 0; i < n - 1; i += 1) {
        const a = pts[i], b = pts[i + 1], dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1e-6, f = (d - L) / d;
        if (f < 0) continue;                                    // 줄은 당겨질 뿐 밀지 않는다
        const wa = i === 0 ? 0 : 1 / load(i), wb = i + 1 === n - 1 ? 0 : 1 / load(i + 1), w = wa + wb || 1;
        a[0] += dx * f * wa / w; a[1] += dy * f * wa / w; b[0] -= dx * f * wb / w; b[1] -= dy * f * wb / w;
      }
      if (r.pull) { const i = r.pull.at * (n - 1), j = Math.min(n - 2, Math.floor(i)), t = i - j; for (const [q, w] of [[j, 1 - t], [j + 1, t]]) { pts[q][0] = mix(pts[q][0], r.pull.x, w * 0.6); pts[q][1] = mix(pts[q][1], r.pull.y, w * 0.6); } }
    }
  };
  /** 줄 위의 자리(0~1): [x, y, 기울기, 위아래 빠르기] */
  r.at = (t) => { const i = clamp(t) * (n - 1), j = Math.min(n - 2, Math.floor(i)), f = i - j, a = pts[j], b = pts[j + 1]; return [mix(a[0], b[0], f), mix(a[1], b[1], f), Math.atan2(b[1] - a[1], b[0] - a[0]), a[1] - old[j][1]]; };
  /** 줄을 튕긴다 */
  r.pluck = (t, vy, wide = 3) => { const i = t * (n - 1); for (let k = 1; k < n - 1; k += 1) old[k][1] -= vy * Math.exp(-(((k - i) / wide) ** 2)); };
  return r;
}

/** 돌리는 각의 셈: 손가락이 가운데를 한 바퀴 넘어가도 끊기지 않게 잇는다 */
export function turning(cx, cy, x, y) {
  let last = Math.atan2(y - cy, x - cx), sum = 0;
  return (nx, ny) => { const a = Math.atan2(ny - cy, nx - cx); let d = a - last; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; last = a; sum += d; return sum; };
}

/** 씨가 있는 난수(같은 씨면 같은 움직임) */
export function dice(seed = 1) { let s = seed >>> 0 || 1; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
