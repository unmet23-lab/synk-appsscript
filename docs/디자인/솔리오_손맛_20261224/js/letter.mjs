/* 편지 한 통이 겪는 일: 더미 위 → 손 → 몽글의 머리 → 허공 → 우편함. 어느 때든 손이 끼어들 수 있다.
   종이의 꼴(pose)만 셈하고, 그리기는 paper.mjs가, 몽글과 우편함에 일어나는 일은 main.mjs가 한다 */
import { Spring, clamp, mix, smooth, ease } from './spring.mjs';

export const FLAT = 65 * Math.PI / 180;   // 카메라가 25도 위에서 내려다본다. 눕힌 봉투는 이만큼 기운다
const KEYS = ['x', 'y', 'gu', 'gv', 's', 'fold', 'env', 'kx', 'ky', 'rx', 'ry', 'roll', 'spin', 'up', 'shade', 'ui', 'thick', 'wave', 'deep', 'light'];
const REST = { gu: 0.5, gv: 0.5, s: 1, fold: 0, env: 0, kx: 0, ky: 0, rx: 0, ry: 0, roll: 0, spin: 0, up: 0, shade: 1, ui: 1, thick: 0, wave: 0, deep: 1500, light: 1 };

export function createLetter(id, w, h) {
  const p = { id, w, h, x: 0, y: 0, ...REST, wt: 0, cut: null, tone: [1, 1, 1] };
  const S = { rx: new Spring(0, 3.4, 0.5), ry: new Spring(0, 3.4, 0.5), roll: new Spring(0, 2.3, 0.36), kx: new Spring(0, 4.6, 0.42), ky: new Spring(0, 4.6, 0.42), up: new Spring(0, 6, 0.8), near: new Spring(0, 9, 1), x: new Spring(0, 3.5, 0.74), y: new Spring(0, 3.5, 0.74), ui: new Spring(1, 7, 1) };
  let vx = 0, vy = 0, lx = 0, ly = 0;
  const L = {
    id, p, phase: 'deck', t: 0, from: null, plan: null, grabU: 0.5, grabV: 0.5,
    get speed() { return Math.hypot(vx, vy); }, get v() { return [vx, vy]; },
    go(phase, plan = null) { L.phase = phase; L.t = 0; L.plan = plan; L.from = Object.fromEntries(KEYS.map(k => [k, p[k]])); },
    /* 손에 쥔다. 더미에서 기운 채로 이어 받는다 */
    hold(x, y, gu, gv, tilt = [0, 0]) {
      L.go('held');
      L.grabU = gu; L.grabV = gv;
      Object.assign(p, REST, { x, y, gu, gv, ui: p.ui, cut: null });
      S.rx.set(tilt[0]); S.ry.set(tilt[1]); S.roll.set(0); S.kx.set(0); S.ky.set(0); S.up.set(0); S.near.set(0); S.ui.set(1);
      vx = vy = 0; lx = x; ly = y;
    },
    /* near: 몽글이나 우편함에 다가간 정도(0~1), env0: 봉투가 됐을 때의 크기 */
    held(dt, x, y, near, env0) {
      L.t += dt;
      const k = 1 - Math.exp(-dt / 0.042);
      if (dt > 0) { vx += ((x - lx) / dt - vx) * k; vy += ((y - ly) / dt - vy) * k; }
      lx = x; ly = y;
      const v = Math.hypot(vx, vy), gu = L.grabU, gv = L.grabV;
      S.near.to = near; S.near.step(dt);
      const n = clamp(S.near.x), small = smooth(0, 0.92, n), loose = 1 - smooth(0.3, 0.95, n);
      // 앞서가는 쪽이 멀어지고, 쥔 점에서 먼 쪽이 늦게 온다. 쥔 자리에서 처진 만큼 조금 돈다
      S.ry.to = clamp(vx * 0.00021, -0.46, 0.46) * mix(0.75, 1, loose); S.rx.to = clamp(-vy * 0.00021, -0.42, 0.42) * mix(0.75, 1, loose) + 0.05;
      S.roll.to = clamp(vx * 0.00013 * (0.62 - gv) * 2 - vy * 0.00011 * (0.5 - gu) * 2, -0.3, 0.3) + (0.5 - gu) * 0.055 * (1.2 - gv);
      const bend = Math.min(0.00235, v * 0.00000125) * loose, cu = 0.5 - gu, cv = 0.5 - gv, cl = Math.hypot(cu, cv) || 1, hang = 0.00042 * loose;
      S.kx.to = v > 1 ? Math.abs(vx) / v * bend + Math.abs(cu / cl) * hang : hang * Math.abs(cu / cl);
      S.ky.to = (v > 1 ? vy / v * bend * Math.sign(vx || 1) : 0) + cv / cl * hang * Math.sign(cu || 1);
      for (const q of ['rx', 'ry', 'roll', 'kx', 'ky']) p[q] = S[q].step(dt);
      S.up.to = 1; p.up = S.up.step(dt);
      S.ui.to = 0; p.ui = clamp(S.ui.step(dt));
      p.fold = smooth(0.24, 0.8, n); p.env = smooth(0.78, 0.97, n);
      p.s = mix(1 + 0.018 * clamp(p.up), env0, small);
      const c = smooth(0.1, 0.8, n);
      p.gu = mix(gu, 0.5, c); p.gv = mix(gv, mix(0.5, 0.25, p.fold), c);
      p.x = x; p.y = y;
      p.wave = Math.min(7, v * 0.0034) * loose; p.wt += dt * (7 + v * 0.006);
      p.thick = 3 * p.env * smooth(0, 1, env0 * 4); p.shade = 1; p.deep = 1500;
    },
    /* 더미의 제자리로. 넘쳤다가 돌아와 앉는다 */
    back(dt, home) {
      L.t += dt;
      if (L.t <= dt) { S.x.x = p.x; S.y.x = p.y; S.x.v = clamp(vx, -2600, 2600); S.y.v = clamp(vy, -2600, 2600); S.near.set(clamp(S.near.x)); L.first = false; }
      const hx = home.x + L.grabU * p.w, hy = home.y + L.grabV * p.h;
      S.x.to = hx; S.y.to = hy; p.x = S.x.step(dt); p.y = S.y.step(dt);
      vx = S.x.v; vy = S.y.v;
      S.near.to = 0; S.near.step(dt);
      const n = clamp(S.near.x), c = smooth(0.1, 0.8, n);
      p.fold = smooth(0.24, 0.8, n); p.env = smooth(0.78, 0.97, n); p.s = mix(1 + 0.018 * clamp(p.up), L.from.s, smooth(0, 1, n / Math.max(0.01, L.nearFrom || 1)));
      p.gu = mix(L.grabU, 0.5, c); p.gv = mix(L.grabV, mix(0.5, 0.25, p.fold), c);
      S.ry.to = clamp(vx * 0.00016, -0.3, 0.3); S.rx.to = clamp(-vy * 0.00016, -0.3, 0.3); S.roll.to = 0; S.kx.to = 0; S.ky.to = 0;
      for (const q of ['rx', 'ry', 'roll', 'kx', 'ky']) p[q] = S[q].step(dt);
      const d = Math.hypot(p.x - hx, p.y - hy);
      S.up.to = d < 60 ? 0 : 0.7; p.up = S.up.step(dt);
      S.ui.to = d < 90 ? 1 : 0; p.ui = clamp(S.ui.step(dt));
      p.wave *= Math.exp(-dt / 0.08);
      const settled = d < 1.2 && Math.hypot(vx, vy) < 26 && Math.abs(p.rx) + Math.abs(p.ry) + Math.abs(p.roll) < 0.012 && Math.abs(p.up) < 0.03;
      return { touch: d < 9 && !L.first ? (L.first = true) : false, settled: settled || L.t > 1.5 };
    },
    /* 손을 떠나 정해진 자리로. to: { x, y, s, spin, roll, rx }, arc: 솟는 높이 */
    fly(dt, T, to, arc, { foldBy = 0.6, envFrom = 0.45, envBy = 0.78, curve = 'throw' } = {}) {
      L.t += dt;
      const u = clamp(L.t / T), A = L.from, e = curve === 'throw' ? u * (0.55 + 0.45 * u) : ease.io(u), q = ease.sine(u);
      p.x = mix(A.x, to.x, e); p.y = mix(A.y, to.y, e) - arc * 4 * u * (1 - u);
      p.s = mix(A.s, to.s, curve === 'throw' ? ease.out(u) : ease.sine(u));
      p.fold = mix(A.fold, 1, smooth(0, foldBy, u)); p.env = mix(A.env, 1, smooth(envFrom, envBy, u));
      const c = smooth(0, 0.7, u);
      p.gu = mix(A.gu, 0.5, c); p.gv = mix(A.gv, 0.25, c);
      p.rx = mix(A.rx, to.rx ?? FLAT, smooth(0.35, 1, u)); p.ry = mix(A.ry, 0, q); p.roll = mix(A.roll, to.roll || 0, q); p.spin = mix(A.spin, to.spin || 0, smooth(0.4, 1, u));
      const f = 1 - smooth(0, 0.5, u);
      p.kx = A.kx * f; p.ky = A.ky * f; p.wave = A.wave * f; p.up = mix(A.up, 1, smooth(0, 0.25, u)); p.ui = A.ui * (1 - smooth(0, 0.14, u));
      p.shade = mix(A.shade, 0.0, smooth(0.45, 0.95, u)); p.deep = mix(A.deep, 4200, q); p.thick = mix(A.thick, 4, smooth(0.6, 1, u));
      S.near.set(1);
      return u >= 1;
    },
  };
  return L;
}
