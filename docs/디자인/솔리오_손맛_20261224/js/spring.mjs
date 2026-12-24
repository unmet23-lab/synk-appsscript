/* 용수철과 셈. 움직임은 모두 여기의 용수철로 간다. 손이 도중에 끼어들어도 지금 속도에서 이어진다 */
export const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const mix = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
export const ease = {
  out: t => 1 - (1 - t) ** 3,
  in: t => t * t * t,
  io: t => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2),
  sine: t => 0.5 - 0.5 * Math.cos(Math.PI * t),
};

/* hz: 1초에 몇 번 오가는지, damp: 1이면 넘치지 않고 선다 */
export class Spring {
  constructor(x = 0, hz = 4, damp = 0.8) { this.x = x; this.v = 0; this.to = x; this.hz = hz; this.damp = damp; }
  step(dt) {
    const w = this.hz * 6.283185, n = Math.max(1, Math.ceil(dt * 240)), h = dt / n;
    for (let i = 0; i < n; i++) { this.v += (-w * w * (this.x - this.to) - 2 * this.damp * w * this.v) * h; this.x += this.v * h; }
    return this.x;
  }
  set(x) { this.x = this.to = x; this.v = 0; return this; }
  tune(hz, damp) { this.hz = hz; this.damp = damp; return this; }
}

/* 되풀이가 눈에 띄지 않는 느린 흔들림 */
export const drift = (t, a, b, c) => Math.sin(t * a) * 0.6 + Math.sin(t * b + 1.7) * 0.28 + Math.sin(t * c + 4.1) * 0.12;
