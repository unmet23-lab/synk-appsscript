// 쏟아지는 국물 한 줄기. 흘러나온 덩이들이 저마다 떨어지고, 그 덩이들을 이어 매끈한 관 하나로 그린다.
// 입술에서는 넓고 얇게 넘치고, 떨어질수록 모여 가늘어지며, 닿는 자리에서 살짝 퍼진다.
const SIDES = 12, RINGS = 48, FALL = 9.2;
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], norm = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

export class Stream {
  constructor(G) {
    const { gl } = this.G = G; this.on = false; this.q = []; this.P = new Float32Array(SIDES * RINGS * 3); this.N = new Float32Array(SIDES * RINGS * 3); this.vao = gl.createVertexArray(); gl.bindVertexArray(this.vao);
    this.buf = [this.P, this.N].map((d, i) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, d, gl.DYNAMIC_DRAW); gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 0, 0); return b; });
    const ix = []; for (let i = 0; i < RINGS - 1; i++) for (let j = 0; j < SIDES; j++) { const a = i * SIDES + j, b = i * SIDES + (j + 1) % SIDES; ix.push(a, b, b + SIDES, a, b + SIDES, a + SIDES); }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(ix), gl.STATIC_DRAW); gl.bindVertexArray(null); gl.vertexAttrib4f(3, 1, 1, 1, 0);
  }

  /** from()은 지금 흘러나오는 자리와 빠르기와 넓은 쪽, floor()는 닿는 높이. land는 처음 닿을 때, wet은 닿아 있는 동안 */
  start(o) { Object.assign(this, { wide: 2.4, land: null, wet: null, clear: false, tint: null }, o, { on: true, t: 0, q: [], n: 0, hit: false }); }

  update(dt) {
    if (!this.on) return; this.t += dt; const { q } = this;
    for (const d of q) { d.v[2] -= FALL * dt; for (let i = 0; i < 3; i++) d.p[i] += d.v[i] * dt; d.t += dt; }
    if (this.t < this.dur && q.length < RINGS - 1) { const k = Math.min(1, this.t / 0.06) * Math.min(1, (this.dur - this.t) / 0.12), s = this.from(); q.push({ p: [...s.p], v: [...s.v], side: s.side, r: this.r * Math.sqrt(Math.max(0, k)), v0: Math.hypot(...s.v), t: 0, n: this.n++ }); }
    const z = this.floor(); while (q.length > 1 && q[1].p[2] < z) q.shift();
    if (q.length && q[0].p[2] < z) { if (!this.hit) { this.hit = true; this.land?.(q[0].p); } this.wet?.(q[0].p, dt); if (q.length === 1 && this.t >= this.dur) this.on = false; } if (this.t > this.dur + 1.5) this.on = false;
  }

  /** 지금 모양. 그릴 것이 없으면 null */
  mesh() {
    const { q, P, N, G } = this, { gl } = G, n = Math.min(RINGS, q.length); if (!this.on || n < 2) return null; const z = this.floor();
    for (let i = 0; i < n; i++) {
      const d = q[i], a = q[Math.max(0, i - 1)], b = q[Math.min(n - 1, i + 1)]; let p = d.p; if (i === 0 && p[2] < z) { const e = q[1].p, t = Math.min(1, (z - p[2]) / Math.max(1e-4, e[2] - p[2])); p = [p[0] + (e[0] - p[0]) * t, p[1] + (e[1] - p[1]) * t, z]; }
      const T = norm([b.p[0] - a.p[0], b.p[1] - a.p[1], b.p[2] - a.p[2]]), F = norm(cross(T, d.side)), A = norm(cross(F, T)), speed = Math.hypot(...d.v), w = 1 + (this.wide - 1) * Math.exp(-d.t * 15), near = Math.max(0, 1 - (p[2] - z) / 0.030);
      const r = d.r * Math.sqrt((d.v0 + 0.5) / (speed + 0.5)) * (1 + 0.055 * Math.sin(d.n * 0.46) + 0.035 * Math.sin(d.n * 0.83 + 1.3)) * (1 + 0.42 * near * near), rw = r * w, rt = r / Math.sqrt(w);
      for (let j = 0; j < SIDES; j++) { const g = (j / SIDES) * Math.PI * 2, c = Math.cos(g), s = Math.sin(g), k = (i * SIDES + j) * 3, m = norm([0, 1, 2].map((x) => A[x] * c / Math.max(rw, 1e-4) + F[x] * s / Math.max(rt, 1e-4))); for (let x = 0; x < 3; x++) { P[k + x] = p[x] + A[x] * c * rw + F[x] * s * rt; N[k + x] = m[x]; } }
    }
    [P, N].forEach((d, i) => { gl.bindBuffer(gl.ARRAY_BUFFER, this.buf[i]); gl.bufferSubData(gl.ARRAY_BUFFER, 0, d.subarray(0, n * SIDES * 3)); }); return { name: 'stream', vao: this.vao, count: (n - 1) * SIDES * 6 };
  }
}
