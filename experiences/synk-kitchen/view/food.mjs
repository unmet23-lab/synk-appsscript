// 냄비와 그릇 속 재료의 움직임. 조각마다 둥근 자리 몇 개로 보고, 서로 밀고 기대고 국물에 떠다닌다.
import { M } from './mesh.mjs';

/** 조각마다의 생김: 둥근 자리[x, y, r], 두께의 절반, 모형 이름, 겹의 차례(낮을수록 아래). s는 밑을 더듬는 자리다. 넓은 어묵은 촘촘히 더듬어야 떡을 뚫지 않고 그 위에 걸쳐진다 */
export const KIND = {
  tteok: { mesh: ['tteok0', 'tteok1', 'tteok2'], c: [[-0.118, 0, 0.046], [-0.041, 0, 0.049], [0.041, 0, 0.049], [0.118, 0, 0.046]], h: 0.0465, order: 0, mass: 1.2, coat: 1, soak: 0.85, rough: 0.22, roll: true, g: 1.42, tint: [1.02, 1.01, 1.0] },
  egg: { mesh: ['egg'], c: [[0, 0, 0.078]], h: 0.044, order: 1, lay: true, mass: 1.1, coat: 0.34, soak: 0.25, rough: 0.20, g: 1.34 },
  // 면은 끓을수록 풀려 넓게 퍼진다(loose). 모형의 바닥이 0이라 반 두께만큼 내려 앉힌다
  ramyeon: { mesh: ['ramyeon'], c: [[-0.082, -0.082, 0.084], [0.082, -0.082, 0.084], [-0.082, 0.082, 0.084], [0.082, 0.082, 0.084]], h: 0.040, dz: -0.040, order: 1, mass: 1.5, coat: 0.42, soak: 0.55, rough: 0.30, loose: 0.42, df: 0.74, g: 1.22 },
  eomuk: { mesh: ['eomuk0', 'eomuk1', 'eomuk2'], c: [[-0.092, -0.050, 0.050], [0.092, -0.050, 0.050], [0, 0.082, 0.046], [0, -0.01, 0.056]], h: 0.019, order: 2, mass: 0.6, coat: 0.40, soak: 0.45, rough: 0.40, skin: 'eomuk', g: 1.46, thin: 0.036, s: [[-0.118, -0.076], [0.118, -0.076], [0, 0.112], [0, -0.076], [-0.058, 0.020], [0.058, 0.020], [0, 0.004]] },
  pa: { mesh: ['pa0', 'pa1', 'pa2', 'pa3'], c: [[-0.027, 0, 0.026], [0.027, 0, 0.026]], h: 0.0104, order: 3, mass: 0.12, coat: 0.07, soak: 0.04, rough: 0.26, light: true, g: 1.24, thin: 0.030 },
};
/** 통보다 먼 냄비에서도 손에 든 크기로 보이고 냄비가 넉넉히 차 보이게 키우는 배수 */
export const growOf = (kind) => KIND[kind]?.g ?? 1.3;
for (const k of Object.values(KIND)) { k.c = k.c.map((c) => c.map((x) => x * k.g)); if (k.s) k.s = k.s.map((c) => c.map((x) => x * k.g)); k.h *= k.g; }
const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), TAU = Math.PI * 2;

export class Heap {
  /** pot: 물결과 흐름을 가진 그릇. models: 모형 묶음. skins: 이름 → 무늬 */
  constructor(pot, models, skins, rnd = Math.random, { f = 1, R = pot.geo.base * 0.985 } = {}) { this.pot = pot; this.models = models; this.skins = skins; this.rnd = rnd; this.items = []; this.R = R; this.f = f; this.n = 0; this.K = f === 1 ? KIND : Object.fromEntries(Object.entries(KIND).map(([n, k]) => { const q = f * (k.df ?? 1); return [n, { ...k, g: k.g * (k.df ?? 1), c: k.c.map((c) => c.map((x) => x * q)), ...(k.s && { s: k.s.map((c) => c.map((x) => x * q)) }), h: k.h * q }]; })); }

  add(kind, x, y, o) { const it = this.make(kind, x, y, o); this.put(it); return it; }
  put(it) { this.items.push(it); this.items.sort((p, q) => p.k.order - q.k.order); }
  make(kind, x, y, { a = this.rnd() * TAU, v = this.n++, drop = 0.12, stain = 0, coat = 0, tint, morph = 0 } = {}) {
    const k = this.K[kind], r = Math.hypot(x, y), far = Math.max(0.02, this.R - 0.12 * this.f); if (r > far) { x *= far / r; y *= far / r; }
    const it = { kind, k, v: v % k.mesh.length, x, y, a, vx: 0, vy: 0, va: 0, z: this.pot.level + drop, vz: -1.1, tx: 0, ty: 0, vtx: 0, vty: 0, roll: k.roll ? this.rnd() * TAU : 0, stain, coat, tint, morph, born: 0, ph: this.rnd() * TAU, zt: 0, soft: 0, bow: (this.rnd() < 0.5 ? -1 : 1) * (0.55 + 0.45 * this.rnd()), wob: 0, wv: 0, air: true }; return it;
  }

  /** 한 자리의 받침 높이: 바닥이거나 아래 깔린 조각의 등 */
  support(x, y, me, upto) {
    let h = 0; for (let i = 0; i < upto; i++) { const q = this.items[i]; if (q === me) continue; const c = Math.cos(q.a), s = Math.sin(q.a), dx = x - q.x, dy = y - q.y; if (dx * dx + dy * dy > 0.10) continue; const lx = dx * c + dy * s, ly = -dx * s + dy * c;
      for (const [cx, cy, r] of q.k.c) { const d2 = ((lx - cx) ** 2 + (ly - cy) ** 2) / (r * r); if (d2 < 1) { const top = q.z + q.tx * lx + q.ty * ly + q.k.h * Math.sqrt(1 - d2 * 0.92); if (top > h) h = top; } } }
    return h;
  }

  /** 한 장이 길면 짧은 걸음으로 나눈다. 느린 화면에서도 같은 빠르기로 떠다닌다 */
  step(dt, o = {}) { dt = Math.max(0, Math.min(dt, 0.1)); const n = Math.ceil(dt * 50); for (let i = 0; i < n; i++) this.walk(dt / n, o); }
  walk(dt, { boil = 0, keep = null, want = null } = {}) {
    const { pot, items, R } = this, f = pot.flow, n = items.length, visc = pot.thick, soup = this.f === 1; this.t = (this.t ?? 0) + dt;
    for (let i = 0; i < n; i++) {
      const p = items[i], k = p.k, c = Math.cos(p.a), s = Math.sin(p.a); let fx = 0, fy = 0, tq = 0; p.born += dt;
      // 국물의 흐름에 실린다
      for (const [cx, cy] of k.c) { const ox = cx * c - cy * s, oy = cx * s + cy * c, u = f.at(f.u, p.x + ox, p.y + oy), v = f.at(f.v, p.x + ox, p.y + oy), du = u - (p.vx - p.va * oy), dv = v - (p.vy + p.va * ox); fx += du; fy += dv; tq += ox * dv - oy * du; }
      const g = 7 / k.c.length; let ax = fx * g, ay = fy * g, aa = tq * g * 60;
      if (boil > 0) { const w = boil * (k.light ? 0.30 : 0.10), t = this.t; ax += w * Math.sin(t * 2.3 + p.ph) + w * Math.sin(t * 5.1 + p.ph * 2.1); ay += w * Math.cos(t * 1.9 + p.ph * 1.7) + w * Math.cos(t * 4.4 + p.ph * 0.6); aa += w * 3.4 * Math.sin(t * 1.4 + p.ph); }
      p.vx += ax * dt; p.vy += ay * dt; p.va += aa * dt; const drag = Math.exp(-dt * (3.2 + 5 * visc)); p.vx *= drag; p.vy *= drag; p.va *= drag;
    }
    // 서로 밀어낸다. 같은 겹끼리는 힘껏, 다른 겹은 살짝(위에 기대어도 된다)
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const p = items[i], q = items[j], dx = q.x - p.x, dy = q.y - p.y; if (dx * dx + dy * dy > 0.19) continue; const same = p.k.order === q.k.order || (soup && p.k.order + q.k.order === 1 && (p.k.lay || q.k.lay)), w = (same ? (p.k.light ? 0.5 : 1) : 0.16) * (want && (want.has(p) || want.has(q)) ? 0.25 : 1); if (w <= 0) continue;
      const pc = Math.cos(p.a), ps = Math.sin(p.a), qc = Math.cos(q.a), qs = Math.sin(q.a), mp = q.k.mass / (p.k.mass + q.k.mass), mq = 1 - mp;
      for (const [ax, ay, ar] of p.k.c) { const pox = ax * pc - ay * ps, poy = ax * ps + ay * pc; for (const [bx, by, br] of q.k.c) { const qox = bx * qc - by * qs, qoy = bx * qs + by * qc, ex = q.x + qox - p.x - pox, ey = q.y + qoy - p.y - poy, d = Math.hypot(ex, ey), o = ar + br - d; if (o <= 0) continue; const nx = d > 1e-5 ? ex / d : 1, ny = d > 1e-5 ? ey / d : 0, push = o * w * 26 * dt, m = push * 0.5;
        p.x -= nx * m * mp; p.y -= ny * m * mp; q.x += nx * m * mq; q.y += ny * m * mq; p.va -= (pox * ny - poy * nx) * push * mp * 42; q.va += (qox * ny - qoy * nx) * push * mq * 42; p.vx -= nx * push * mp * 2; p.vy -= ny * push * mp * 2; q.vx += nx * push * mq * 2; q.vy += ny * push * mq * 2; } }
    }
    for (let i = 0; i < n; i++) {
      const p = items[i], k = p.k; p.x += p.vx * dt; p.y += p.vy * dt; p.a += p.va * dt;
      const wide = 1 + (k.loose ?? 0) * (p.morph ?? 0); for (const [cx, cy, r0] of k.c) { const r = r0 * wide, c = Math.cos(p.a) * wide, s = Math.sin(p.a) * wide, ox = cx * c - cy * s, oy = cx * s + cy * c, x = p.x + ox, y = p.y + oy, d = Math.hypot(x, y), o = d + r - R; if (o > 0) { const nx = x / d, ny = y / d; p.x -= nx * o * 0.7; p.y -= ny * o * 0.7; p.va -= (ox * ny - oy * nx) * o * 60; const vn = p.vx * nx + p.vy * ny; if (vn > 0) { p.vx -= nx * vn; p.vy -= ny * vn; } } }
      // 담가 둔 국자의 자리는 비켜 준다
      if (keep && !want?.has(p)) for (const [cx, cy, r] of k.c) { const c = Math.cos(p.a), s = Math.sin(p.a), ox = cx * c - cy * s, oy = cx * s + cy * c, dx = p.x + ox - keep[0], dy = p.y + oy - keep[1], d = Math.hypot(dx, dy) || 1e-4, o = keep[2] + r * 0.9 - d; if (o > 0) { const at = Math.hypot(p.x + ox, p.y + oy) || 1e-4, rx = (p.x + ox) / at, ry = (p.y + oy) / at, out = (dx * rx + dy * ry) / d; let nx = dx / d, ny = dy / d;
        if (out > 0 && at + r > R - 0.03) { let tx = nx - out * rx, ty = ny - out * ry; const l = Math.hypot(tx, ty), g = p.ph > Math.PI ? 1 : -1; if (l < 0.30) { tx = -ry * g; ty = rx * g; } else { tx /= l; ty /= l; } nx = tx; ny = ty; }          // 벽에 막혔으면 벽을 따라 비킨다
        const m = o * Math.min(1, dt * 26), vn = p.vx * nx + p.vy * ny; p.x += nx * m; p.y += ny * m; if (vn < 0.4) { p.vx += nx * (0.4 - vn) * Math.min(1, dt * 20); p.vy += ny * (0.4 - vn) * Math.min(1, dt * 20); } p.va += (ox * ny - oy * nx) * o * dt * 900; } }
      if (k.roll) p.roll += (-Math.sin(p.a) * p.vx + Math.cos(p.a) * p.vy) * dt / 0.068 * 0.35;
      // 높이와 기울기: 밑에 받치는 것들에 기댄다
      const c = Math.cos(p.a), s = Math.sin(p.a); let sw = 0, sz = 0, sxz = 0, syz = 0, sxx = 1e-5, syy = 1e-5; const lift = k.light ? pot.level - k.h * 0.86 : k.loose ? Math.max(0, pot.level - 0.016) * (0.35 + 0.65 * p.morph) : k.order >= 2 ? Math.max(0, pot.level - 0.006) : 0;
      const lie = k.loose ? lift + 0.012 + (1 - p.morph) * 0.3 : k.lay && soup ? Math.max(0, pot.level - k.h * 0.72) : 9; const on = k.s ?? k.c, hs = on.map(([cx, cy]) => Math.max(Math.min(this.support(p.x + cx * c - cy * s, p.y + cx * s + cy * c, p, i), lie), lift));          // 풀린 면은 떡 위에 얹히지 않고 사이로 내려앉는다
      for (const h of hs) { sw++; sz += h; } const mean = sz / sw; on.forEach(([cx, cy], j) => { sxz += cx * (hs[j] - mean); syz += cy * (hs[j] - mean); sxx += cx * cx; syy += cy * cy; }); let gx = on.length > 1 ? sxz / sxx : 0, gy = on.length > 1 ? syz / syy : 0; if (k.roll) gy = 0; gx = clamp(gx, -0.6, 0.6); gy = clamp(gy, -0.6, 0.6);
      let over = 0; if (k.s) on.forEach(([cx, cy], j) => { over = Math.max(over, hs[j] - mean - gx * cx - gy * cy); });          // 밑의 떡이 뚫고 올라오지 않을 만큼 떠받친다
      if (k.light) { gx += 0.35 * Math.sin(p.ph); gy += 0.35 * Math.cos(p.ph * 1.7); }
      const bob = boil * (k.light ? 0.006 : 0.0035) * Math.sin(this.t * 7 + p.ph) * (0.5 + 0.5 * Math.sin(this.t * 1.1 + p.ph * 3)); p.zt = mean + over * 0.9 + k.h * 0.96 + bob;
      const kz = p.z > p.zt + 0.02 ? 0 : 210, dz = p.z > p.zt + 0.02 ? 0.2 : 15 + 10 * visc; p.vz += (kz ? (p.zt - p.z) * kz : -9.0) * dt; if (kz && p.air) { p.air = false; p.wv += clamp(p.vz, -1.6, 0) * 46; } p.vz *= Math.exp(-dz * dt); p.z += p.vz * dt; if (k.s && mean > lift + 0.008 && p.z < p.zt - 0.012) { p.z = p.zt - 0.012; p.vz = Math.max(p.vz, 0); }
      // 말랑한 것은 떨어진 뒤에도 양 끝이 출렁이고, 끓는 동안 조금씩 들썩인다
      if (!k.light) { const calm = boil * 0.30 * p.soft * Math.sin(this.t * 8.3 + p.ph * 5); p.wv += ((calm - p.wob) * 860 - p.wv * 9.5) * dt; p.wob = clamp(p.wob + p.wv * dt, -2.4, 2.4); }
      p.vtx += ((gx - p.tx) * 130 - p.vtx * 15) * dt; p.vty += ((gy - p.ty) * 130 - p.vty * 15) * dt; p.tx += p.vtx * dt; p.ty += p.vty * dt;
    }
  }

  /** 떡은 눕힌 쪽으로 활처럼 휘고, 어묵은 가운데가 솟거나 꺼진다. 구르는 떡도 휜 쪽은 늘 옆이다 */
  bend(p) { const b = p.bow * (0.30 * clamp(p.born * 2.5, 0, 1) + 0.70 * p.soft); const w = p.wob * 0.85, c = Math.cos(p.roll), s = Math.sin(p.roll); return p.k.roll ? [0, c * b * 1.25 + s * w, -s * b * 1.25 + c * w, 0] : p.kind === 'eomuk' ? [0, 0, b * 1.9 + w * 1.2, 0.75] : [0, 0, 0, 0]; }

  /** 양념이 배고 묻는다. red 0~1 고추장의 진하기, k 이번 장에 익은 만큼 */
  season(red, k) { for (const p of this.items) { p.stain = Math.max(p.stain, Math.min(p.k.soak ?? 0.7, p.stain + k * red * 0.9)); p.coat = Math.min(1, p.coat + k * 1.6); } }

  matrix(p) { const c = Math.cos(p.a), s = Math.sin(p.a), yaw = M.trs([p.x, p.y, p.z], [0, 0, p.a]), tilt = M.trs([0, 0, 0], [Math.atan(p.ty), -Math.atan(p.tx), 0]); void c; void s; const m = M.mul(yaw, tilt), g = p.k.g * this.f; return M.mul(m, M.trs([0, 0, (p.k.dz ?? 0) * g], [p.k.roll ? p.roll : 0, 0, 0], g)); }

  /** 높이 그림에 그릴 목록 */
  list() { return this.items.map((p) => ({ mesh: this.models.get(p.k.mesh[p.v]), m: this.matrix(p), coat: p.k.coat * p.coat, stain: p.stain, skin: p.k.skin ? this.skins[p.k.skin] : null, tint: p.tint ?? p.k.tint, inner: p.kind === 'pa', thin: p.k.thin, morph: p.morph, bend: this.bend(p), rough: p.k.rough })).filter((q) => q.mesh); }

  /** 국자가 뜰 것: 자리에서 가까운 순으로 */
  near(x, y, n) { return [...this.items].sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y)).slice(0, n); }
  remove(p) { const i = this.items.indexOf(p); if (i >= 0) this.items.splice(i, 1); }
}
