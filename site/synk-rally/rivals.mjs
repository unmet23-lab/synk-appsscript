// 함께 달리는 셋과 지난번의 나. 그림도 소리도 모르고 셈만 한다. 같은 판을 주면 늘 같게 달린다.
//   비토는 서두르다 굽은 길에서 한 바퀴 돌고, 솔리오는 자로 잰 듯 달리고, 모루는 불이 켜져야 기운을 낸다.
//   뒤처진 차를 빠르게 해 주는 일은 10% 안에서만 하고, 끝이 가까우면 그만둔다. 길을 막지 않고 늘 비켜 준다.
//   한 걸음은 세 마디다: 저마다 가고 싶은 자리와 빠르기를 정하고(wish), 함께 움직이고(move), 닿은 것을 뗀다(nudge, split).
import { BAR, JOIN, NAP, clamp, curve, mix, smooth } from './road.mjs';
import { glow } from './sim.mjs';

export const CREW = [
  { who: 'bito', name: '비토', paint: [0.300, 0.016, 0.014], trim: [0.75, 0.68, 0.52], dot: '#e2503f', pace: 1.050, gap: 30, lane: 2.6, slot: [34, 3.9] },
  { who: 'solio', name: '솔리오', paint: [0.430, 0.370, 0.270], trim: [0.10, 0.10, 0.12], dot: '#efe3c8', pace: 1.000, gap: 20, lane: -2.6, slot: [32, -3.9] },
  { who: 'moru', name: '모루', paint: [0.300, 0.130, 0.012], trim: [0.75, 0.68, 0.52], dot: '#e0a030', pace: 0.955, gap: 10, lane: 2.4, slot: [25, 3.9] },
];
const HELP = 0.10, NEAR_END = 420, SPIN = 1.05, WAITS = [46, 34, 22], DROP = 110, HALT = 7, QUEUE = 4.8, CLEARED = 0.45, BED = 1.7;          // DROP: 못 알아들은 우리가 건널목에서 이만큼 앞이면 친구들도 설 채비를 한다. 이때 이미 못 서는 차는 봉이 내려오기 전에 지나간다 · HALT: 봉에서 이만큼 앞에 선다. 같은 쪽에 먼저 선 차가 있으면 QUEUE만큼 뒤에 서서 가운데를 비워 둔다 · CLEARED: 우리가 다시 떠나고 이만큼 뒤면 전차가 길을 비운다 · BED: 졸고 있는 노야 곁은 가운데에서 이만큼 떨어져 지난다
const SPOTS = { 1: [34, 25, 16], [-1]: [32, 23, 14] };          // 도착해서 설 자리(결승선을 지나 몇 m). 오른쪽과 왼쪽
const WIDE = 0.93, LONG = 1.86; export const EDGE = 4.75, BESIDE = 2.3, CLEAR = 4.6;          // 차의 반폭과 반길이, 나란히 달릴 때 두 차의 가운데 사이, 앞뒤로 떨어졌다고 치는 거리

/** 두 차의 상자가 파고든 깊이와, 우리에게서 친구를 떼어 놓을 쪽. 닿지 않았으면 null */
export function press(a, b) {
  const dx = b.x - a.x, ds = b.s - a.s; if (dx * dx + ds * ds > 18) return null; const ca = Math.cos(a.yaw), sa = Math.sin(a.yaw), cb = Math.cos(b.yaw), sb = Math.sin(b.yaw); let deep = 9, nx = 0, ns = 0;
  for (const [x, s] of [[ca, -sa], [sa, ca], [cb, -sb], [sb, cb]]) {
    const q = WIDE * (Math.abs(x * ca - s * sa) + Math.abs(x * cb - s * sb)) + LONG * (Math.abs(x * sa + s * ca) + Math.abs(x * sb + s * cb)) - Math.abs(dx * x + ds * s); if (q <= 0) return null;
    if (q < deep) { const f = Math.sign(dx * x + ds * s) || 1; deep = q; nx = x * f; ns = s * f; }
  }
  return { deep, nx, ns };
}
/** 콩: 닿으면 서로 밀려난다. 벌은 없고 다른 차가 통통 튄다. 길 끝에 몰린 차는 벽과 같아서, 우리가 더 밀고 들어가지 못한다. was는 이 걸음에 앞서 있던 자리다. 뒤로는 밀리지 않는다. end는 그쪽으로 밀릴 수 있는 끝이다 */
export function nudge(g, c, was, dt, events, end = (_, way) => way * EDGE) {
  let q = press(g, c); if (!q) return; const side = Math.sign(c.x - g.x) || Math.sign(c.lane), shut = c.wall && c.s > g.s && q.ns > 0.5 && c.s + q.ns * Math.min(q.deep, 26 * dt) > c.wall; if (shut) q = { deep: Math.max(0.1, WIDE * 2.1 - Math.abs(c.x - g.x)), nx: side, ns: 0 };          // 닫힌 건널목 앞에서는 앞이 아니라 옆으로 밀린다
  const push = Math.min(q.deep, 26 * dt), way = Math.sign(q.nx), to = c.x + way * clamp((end(c, way) - c.x) * way, 0, Math.abs(q.nx) * push), rest = Math.abs(q.nx) * push - Math.abs(to - c.x); c.x = to; if (rest > 0) { g.x -= way * rest; if (g.u * way > 0) g.u *= Math.exp(-dt / 0.03); } c.s = Math.max(was, c.wall ? Math.min(c.s + q.ns * push, c.wall) : c.s + q.ns * push);
  if (Math.abs(q.nx) > 0.5) c.u = side * Math.max(side * c.u, 3.4 * Math.min(1, c.v / 8)); if (shut || (c.wall && c.s >= c.wall)) c.v = 0; else if (Math.abs(q.ns) > 0.5 || rest > 0) c.v = c.s > g.s ? Math.max(c.v, g.v + 5) : Math.max(0, Math.min(c.v, g.v - 5));
  if (g.t - (c.hit ?? -9) > 0.55) { c.hit = g.t; c.hopV = 2.7; if (Math.abs(q.nx) > 0.5) g.u -= side * 2.2; events.push({ type: 'touch', who: c.who, side, s: c.s, x: c.x }); }
}
/** 지난번의 나. 반 초마다 적어 둔 자리(trail)를 이어 그때 그대로 달린다. 마지막으로 적은 자리에서 결승선까지는 그 빠르기로 잇고, 선을 넘으면 우리처럼 서며 옅어진다 */
export function echo(lap, trail) {
  if (!(trail?.length > 4)) return null; const last = trail.length - 1, end = Math.max(1, (trail[last][0] - trail[last - 1][0]) * 2), home = last / 2 + Math.max(0, lap.finish - trail[last][0]) / end, me = { who: 'me', s: 0, x: 0, v: 0, yaw: 0, fade: 1, ghost: true, over: false };          // home: 결승선을 넘은 때(초)
  me.step = (g, dt) => {
    const q = g.t * 2, i = clamp(Math.floor(q), 0, last), a = trail[i], b = trail[Math.min(i + 1, last)], more = i < last ? 0 : g.t - last / 2, after = Math.max(0, g.t - home);
    me.v = i < last ? (b[0] - a[0]) * 2 : end * Math.exp(-after * 1.1); me.s = i < last ? mix(a[0], b[0], clamp(q - i, 0, 1)) : a[0] + end * (more - after) + (end - me.v) / 1.1; me.x = mix(a[1], b[1], clamp(q - i, 0, 1));
    me.yaw += (Math.atan2((b[1] - a[1]) * 2, Math.max(6, me.v)) + curve(lap, me.s) * 9 - me.yaw) * (1 - Math.exp(-dt / 0.2)); me.fade = 1 - smooth(clamp(after / 0.9, 0, 1)); me.over = after > 0.9;
  }; return me;
}
/** 지난번의 내가 얼마나 또렷한가(0..1). 앞 26m 안에서만 보여 앞길을 흘리지 않고, 우리와 겹치면 비쳐 사라진다. 뒤로 처지면 곧 사라진다. 뒤따르는 눈이 8m 뒤에 있어, 그 사이에 서면 화면 아래를 통째로 덮는다 */
export const veil = (g, c) => { const gap = c.s - g.s; return (c.fade ?? 1) * smooth(clamp((Math.hypot(gap, c.x - g.x) - 2.2) / 3.4, 0, 1)) * (1 - smooth(clamp((gap - 17) / 9, 0, 1))) * smooth(clamp((gap + 2.6) / 3, 0, 1)); };
/** 우리는 이어서 맞힐수록 빨라진다. 친구들도 몸이 풀리며 함께 빨라져야 끝까지 겨루는 맛이 있다 */
const tide = (u) => mix(0.90, 1.03, smooth(u * 1.5));

/** mean은 가운데 친구(솔리오)의 빠르기. 지난 기록이 있으면 그보다 조금 빠르게 짝을 맞춘다 */
export function rivals(lap, { mean = 31, at = 0, ghost = null, learn = false } = {}) {
  const from = Math.max(at, lap.begin), cars = CREW.map((c, i) => ({ ...c, i, s: from + c.gap + (at > lap.begin ? 40 + 34 * (2 - i) : 0), x: c.lane, u: 0, v: at > lap.begin ? mean : 0, yaw: 0, spin: 0, brake: 0.3, spun: 0, ahead: true, done: 0, k: 0, p: null, rail: [-EDGE, EDGE] }));
  let mine = 0, pace = mean; const long = lap.finish - from, self = echo(lap, ghost), left = new Map(); if (learn) mean = Math.min(mean, 27);          // mine: 결승선을 넘을 때의 순위

  /** 못 알아들은 우리가 서게 될 건널목. 봉이 내려오기 시작할 때부터 전차가 길을 비울 때까지다 */
  function crossing(g) {
    const p = lap.parts.find((q) => q.kind === 'fast' && g.s > q.s0 + BAR - DROP && g.s < q.s0 + BAR + 4), r = p && g.result[p.index]; if (!p || r.level > 0.3) return null;
    if (r.waited && !left.has(p)) left.set(p, g.t); return left.has(p) && g.t > left.get(p) + CLEARED ? null : p;
  }
  /** 이 걸음에 c가 있는 구간(p, 24m 앞부터)과, 넘지 못하는 두 끝(rail): 길가, 졸고 있는 노야의 곁, 갈림길의 가름막. 어느 쪽으로 비킬지는 지금 있는 쪽이 정한다 */
  function look(c, g) {
    while (c.k < lap.parts.length && c.s >= lap.parts[c.k].s1) c.k++; const p = c.p = lap.parts[c.k] && c.s >= lap.parts[c.k].s0 - 24 ? lap.parts[c.k] : null;
    const nap = p?.kind === 'slow' && Math.abs(c.s - p.s0 - NAP + 4) < 8 && !g.result[p.index].met, side = nap ? Math.sign(c.x) || 1 : parted(c) ? p.dir : 0, near = nap ? BED : 1.5; c.rail = [side > 0 ? near : -EDGE, side < 0 ? -near : EDGE];
  }
  /** 갈림길에서 두 길이 가름막으로 나뉜 동안인가 */
  const parted = (c) => c.p?.kind === 'fork' && c.s > c.p.s0 - 10 && c.s < c.p.s1 - JOIN;
  /** 가고 싶은 옆 자리(goal)와 빠르기(want)를 정한다. 나란한 차들 사이에 설 자리[lo, hi]가 있으면 그 안으로 가고, 없으면 앞선 차가 앞으로, 뒤따르는 차가 뒤로 빠진다 */
  function wish(c, g, bar, events) {
    const k = curve(lap, c.s), p = c.p, turn = p?.kind === 'turn' && c.s > p.s0, gap = g.s - c.s, late = lap.finish - c.s < NEAR_END;
    let want = mean * tide((c.s - from) / long) * c.pace * (late ? 1 : 1 + clamp(gap / 240, -1, 1) * HELP) * (1.05 - 0.24 * Math.min(1, Math.abs(k) / 0.028)) * (c.who !== 'moru' ? 1 : glow(g, c.s) > 0.3 ? 1.045 : 0.94), goal = c.lane + Math.sin(c.s / 61 + c.i * 2) * 0.5, hold = Infinity;
    const most = gap > 0 ? want : Infinity;          // 뒤따르는 차는 어떤 까닭으로도 이보다 빨라지지 않는다
    if (g.t < 26 && gap <= 0 && !(at > lap.begin)) want = -gap < WAITS[c.i] ? Math.max(want, g.v * 1.06) : Math.min(want, g.v * 0.95);          // 처음 몇 굽이는 앞에 모여 달리며 길을 보여 준다
    if (Math.abs(k) > 0.002) goal = Math.sign(k) * 2.9 * Math.min(1, Math.abs(k) / 0.012) + (c.i - 1) * 0.5;          // 굽은 길은 안쪽으로
    // 비토는 우리가 보고 있으면 꼭 멋을 부리다 돈다
    if (c.who === 'bito' && turn && !c.spin && g.t - c.spun > (c.spun ? 24 : 8) && gap < -9 && gap > -75 && c.s > (p.s0 + p.s1) / 2 - 6) { c.spin = 0.001; c.spun = g.t; c.way = p.dir; events.push({ type: 'twirl', who: c.who, s: c.s, x: c.x }); }
    if (c.spin) { want *= 0.42; goal = -c.way * 3.4; }
    let [lo, hi] = c.rail; const fork = parted(c);
    const nap = p?.kind === 'slow' ? p.s0 + NAP - c.s : 99; if (Math.abs(nap) < 20) want = Math.min(want, gap < 0 && gap > -34 ? Math.max(mean * 0.62, g.v + 3) : mean * 0.62);          // 졸고 있는 노야 곁은 천천히 지난다. 우리가 바짝 뒤에 있으면 길을 막지 않게 늦추지 않는다
    if (p?.kind === 'fork') goal = p.dir * 3.2;
    if (c.s >= lap.finish - 2) { goal = c.slot[1]; want = Math.min(want, Math.sqrt(Math.max(0, 26 * (lap.finish + c.slot[0] - c.s)))); }          // 도착: 저마다 맡은 자리에 가서 선다
    c.wall = 0; if (bar && c.pass !== bar) {          // 전차가 지나갈 때는 함께 선다
      const line = bar.s0 + BAR, d = line - HALT - QUEUE * cars.filter((o) => o !== c && o.held === bar && o.s > c.s && o.s < line && o.lane * c.lane > 0).length - c.s, front = cars.filter((o) => o !== c && o.wall && o.s > c.s && Math.abs(o.x - c.x) < BESIDE).reduce((m, o) => Math.min(m, o.s - QUEUE - c.s), d);          // front: 바로 앞에 이미 선 차가 있으면 그 뒤에 선다
      if (d < 70 && c.s < line) { if (c.held !== bar && c.v * c.v > 28 * d) c.pass = bar; else { c.held = bar; c.wall = line - 2.8; hold = Math.sqrt(Math.max(0, 28 * front)); if (d < 45) goal = Math.sign(c.lane) * 3.9; } }
    }
    // 우리 곁에서는 길을 비켜 준다. 반대쪽으로 건너가는 것은 앞뒤로 떨어져 있을 때만 한다
    const close = Math.abs(gap) < 16 && !(fork && g.side && g.side !== p.dir);
    if (close) {
      const bend = lap.parts.slice(c.k, c.k + 2).find((q) => q.kind === 'turn' && c.s < q.s1 && c.s > q.s0 - (g.result[q.index].level > 0.3 ? 80 : 20)), my = clamp(g.x + g.u * 0.28, -EDGE, EDGE), need = BESIDE + 0.9 * Math.abs(Math.sin(g.yaw)), room = (d) => (d > 0 ? hi - my : my - lo) - need;
      if (Math.abs(c.x - g.x) > (Math.abs(gap) > CLEAR ? 0.35 : 1.2) || !c.near) c.near = Math.sign(c.x - g.x) || Math.sign(c.lane); let side = c.near; if (Math.abs(gap) > CLEAR && !fork) side = bend ? -bend.dir : room(side) < 0 && room(-side) > room(side) ? -side : side;          // 나란한 동안에는 한 번 정한 쪽을 지킨다
      if (side > 0) lo = Math.max(lo, my + need); else hi = Math.min(hi, my - need); if (gap <= 0 && gap > -CLEAR && want > g.v + 1) want = Math.max(want, g.v + 5);          // 앞질렀으면 머뭇거리지 않는다
      if (lo > hi + 0.05 && Math.abs(gap) < CLEAR + 2.5) want = gap <= 0 ? Math.max(want, g.v + 7) : Math.min(want, g.v - 7);
    }
    // 친구들끼리: 나란하면 서로 벌어지고, 앞뒤면 뒤따르는 쪽이 비킨다. 비킬 자리가 없으면 속도를 늦춘다
    const full = lo > hi + 0.05; for (const o of cars) {
      if (o === c || (c.wall && o.wall)) continue; const d = o.s - c.s, first = d > 0 || (d === 0 && o.i < c.i); if (Math.abs(d) < CLEAR) { if (c.x > o.x || (c.x === o.x && c.i > o.i)) lo = Math.max(lo, o.x + BESIDE); else hi = Math.min(hi, o.x - BESIDE); if (!full && lo > hi + 0.05 && first) want = Math.min(want, o.v - 3); }
      else if (first && d < 7.5 + Math.max(0, c.v - o.v) * 0.5 && Math.abs(o.x - goal) < BESIDE) { const w = goal >= o.x ? 1 : -1, fit = (x) => x >= Math.max(lo, -EDGE) && x <= Math.min(hi, EDGE); if (fit(o.x + w * BESIDE)) goal = o.x + w * BESIDE; else if (fit(o.x - w * BESIDE)) goal = o.x - w * BESIDE; else if (d < 9) want = Math.min(want, o.v - 3); }
    }
    if (nap > -4 && nap < 50 && !g.result[p.index].met) { const way = hi < BED ? -1 : lo > -BED ? 1 : Math.sign(Math.abs(c.x) > 0.8 ? c.x : c.lane); goal = way * 3.9; if (way > 0) lo = Math.max(lo, BED); else hi = Math.min(hi, -BED); }          // 노야를 비켜 갈 쪽은 멀리서부터 정한다. 옆에 차가 있으면 빈 쪽이다
    if (g.t < 0.35 + (2 - c.i) * 0.16 && !(at > lap.begin)) want = 0;
    return { goal: clamp(lo > hi ? (lo + hi) / 2 : clamp(goal, lo, hi), ...c.rail), want: Math.max(0, Math.min(want, most, hold)), close, chase: gap <= 0, stop: hold < Infinity };
  }
  function move(c, q, dt) {
    if (c.spin) { c.spin = Math.min(1, c.spin + dt / SPIN); if (c.spin >= 1) c.spin = 0; }
    const roll = Math.min(1, c.v / 8), pull = q.want < c.v ? (q.stop ? 9 : 3.2) : q.close && q.chase ? 3.4 : 1.5; c.brake += ((q.want < c.v - 1.5 ? 1 : 0.28) - c.brake) * (1 - Math.exp(-dt / 0.08)); c.v += (q.want - c.v) * (1 - Math.exp(-dt * pull));
    c.u += ((q.goal - c.x) * (q.close ? 24 : 9) - c.u * (q.close ? 8.6 : 5.4)) * dt * roll; const most = 1 + c.v * 0.75, [lo, hi] = c.rail; c.u = clamp(c.u * Math.exp(-dt * 9 * (1 - roll)), -most, most); const x = clamp(c.x + c.u * dt, Math.min(lo, c.x), Math.max(hi, c.x)); if (x !== c.x + c.u * dt) c.u = 0; c.x = x; c.s = Math.min(c.s + c.v * dt, c.wall ? Math.max(c.wall, c.s) : lap.length - 12);
  }
  /** c가 way 쪽으로 밀릴 수 있는 끝. 그쪽에 나란한 차가 있으면 그 차가 밀릴 수 있는 끝에서 차 한 대를 뺀 데다. us가 있으면 우리도 벽으로 친다 */
  function end(c, way, g, us) {
    let x = c.rail[way > 0 ? 1 : 0] * way; if (us && Math.abs(g.s - c.s) < LONG * 2 && (g.x - c.x) * way > 0) x = Math.min(x, g.x * way - WIDE * 2);
    for (const o of cars) if (o !== c && Math.abs(o.s - c.s) < LONG * 2 && (o.x - c.x) * way > 0) x = Math.min(x, end(o, way, g, us) * way - WIDE * 2); return way * Math.max(x, c.x * way);
  }
  /** 닿은 두 친구를 뗀다. 옆으로 나눠 밀리고, 둘 다 막혔으면 뒤따르는 차가 그 걸음을 멈춘다. was는 이 걸음에 앞서 있던 자리들이다 */
  function split(a, b, g, was, dt) {
    const q = press(a, b); if (!q) return; const back = b.s < a.s || (b.s === a.s && b.i > a.i) ? b : a, lead = back === b ? a : b, push = Math.min(q.deep, 26 * dt); let rest = push;
    if (Math.abs(q.nx) > 0.5) {
      const w = Math.sign(q.nx), fb = (end(b, w, g, true) - b.x) * w, fa = (a.x - end(a, -w, g, true)) * w, mb = Math.min(fb, Math.max(push / 2, push - fa)), ma = Math.min(fa, push - mb); b.x += w * mb; a.x -= w * ma; rest = push - ma - mb;
      if (a.u * w > b.u * w) a.u = b.u = (a.u + b.u) / 2;
    }
    const shoved = back.s > g.s && back.s - g.s < CLEAR + 1 && Math.abs(back.x - g.x) < BESIDE && g.v > lead.v && !lead.wall;          // 우리가 뒤에서 밀고 있으면 앞차까지 함께 밀려 나간다
    if (shoved) { lead.s += rest; lead.v = Math.max(lead.v, Math.min(back.v, g.v + 5) + 1); } else { if (rest > 0) back.s = Math.max(was[back.i], back.s - rest); back.v = Math.max(0, Math.min(back.v, lead.v - 3)); } if (g.t - (b.tap ?? -9) > 0.8) { b.tap = g.t; a.hopV = b.hopV = 2.2; }
  }
  /** 우리가 결승선을 넘었다. 아직 구르는 친구는 제가 있는 쪽의 빈자리로 간다. 우리 앞을 가로지르지 않는다 */
  function park(g) {
    const free = { 1: [...SPOTS[1]], [-1]: [...SPOTS[-1]] }, rolling = cars.filter((c) => c.s < lap.finish || c.v > 0.5); for (const c of cars) if (!rolling.includes(c)) { const list = free[Math.sign(c.slot[1])]; list.splice(list.indexOf(c.slot[0]), 1); }
    for (const c of rolling.sort((a, b) => b.s - a.s)) { const side = Math.abs(c.s - g.s) < 30 ? Math.sign(c.x - g.x) || Math.sign(c.lane) : Math.sign(c.slot[1]); c.slot = [free[side].shift(), side * 3.9]; }
  }
  return {
    cars, self,
    /** 몇 번째로 달리고 있나(1부터) */
    place: (g) => mine || 1 + cars.filter((c) => c.s > g.s).length,
    step(g, dt, events = []) {
      // 처음 달리는 사람이면 앞 절반 동안 그 사람의 빠르기를 보고 짝을 맞춘다
      if (learn) { pace += (g.v - pace) * (1 - Math.exp(-dt / 11)); if (g.t > 12 && g.s < from + long * 0.5) mean += (clamp((pace * 0.955) / tide((g.s - from) / long), 25, 35.4) - mean) * (1 - Math.exp(-dt / 9)); }
      for (const c of cars) look(c, g); const bar = crossing(g), was = cars.map((c) => c.s), side = cars.map((c) => c.x), all = cars.map((c) => wish(c, g, bar, events)); cars.forEach((c, i) => move(c, all[i], dt));
      for (const c of cars) nudge(g, c, was[c.i], dt, events, (q, way) => end(q, way, g)); for (let n = 0; n < 3; n++) for (const b of cars) for (const a of cars) if (a.i < b.i) split(a, b, g, was, dt / 3);
      for (const c of cars) {
        c.x = clamp(c.x, side[c.i] - 27 * dt, side[c.i] + 27 * dt);          // 밀려도 순간이동은 하지 않는다
        if (c.s >= lap.finish) c.done = 1; if (c.hopV || c.hop > 0) { c.hopV -= 26 * dt; c.hop = Math.max(0, (c.hop ?? 0) + c.hopV * dt); if (c.hop <= 0) c.hopV = 0; }
        const lean = Math.atan2(c.u, Math.max(6, c.v)) + curve(lap, c.s) * 9 + (c.spin ? c.way * 6.2832 * (c.spin * c.spin * (3 - 2 * c.spin)) : 0); c.yaw += (lean - c.yaw) * (c.spin ? 1 : 1 - Math.exp(-dt / 0.14)); if (!c.spin && Math.abs(c.yaw) > 3) c.yaw -= Math.sign(c.yaw) * 6.2832;
        const ahead = c.s > g.s; if (ahead !== c.ahead && Math.abs(g.s - c.s) < 4) events.push({ type: ahead ? 'passed' : 'pass', who: c.who, side: Math.sign(c.x - g.x) || 1 }); c.ahead = ahead;
      }
      if (g.done && !mine) { mine = 1 + cars.filter((c) => c.s > g.s).length; park(g); }
      self?.step(g, dt); return events;
    },
  };
}
