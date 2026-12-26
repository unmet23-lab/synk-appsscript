// 바퀴에서 이는 것들. 미끄러지면 솜이 뭉게뭉게 날리고, 젖은 길에서는 물방울이 튀고, 힘이 모이면 실밥이 불티처럼 인다.
import { mesh, program } from './gl.mjs';
import { clamp, mix, rng } from '../road.mjs';

const VS = `
layout(location=0) in vec2 aQ; layout(location=1) in vec4 aA; layout(location=2) in vec4 aB;          // aA: 자리와 크기  aB: 종류(0 솜, 1 물방울, 2 실밥, 3 실바람), 나이, 씨, 각
uniform vec3 uRight, uUp, uGo; out vec2 vQ; out vec4 vB; out vec3 vP;
void main() {
  if (aB.x > 2.5) { vec3 w = aA.xyz + uGo * aQ.y * aA.w, e = uEye.xyz - w, sd = normalize(cross(uGo, e)); w += sd * aQ.x * (.010 + .0011 * length(e)); vP = w; vQ = aQ; vB = aB; gl_Position = uVP * vec4(w, 1.); return; }          // 실바람은 달리는 쪽으로 세상에 놓인 실이라, 저절로 소실점으로 모인다
  float c = cos(aB.w), n = sin(aB.w); vec2 q = aQ * (aB.x > .5 && aB.x < 1.5 ? vec2(.30, 1.) : vec2(1.)), k = vec2(q.x * c - q.y * n, q.x * n + q.y * c); vP = aA.xyz + (uRight * k.x + uUp * k.y) * aA.w; vQ = aQ; vB = aB; gl_Position = uVP * vec4(vP, 1.); }`;
const FS = `
in vec2 vQ; in vec4 vB; in vec3 vP; out vec4 o; uniform sampler2D tFelt; uniform float uTint;
#ifdef NOIR
#define DEW .42          // 흑백의 밤에는 튀는 물이 달빛에 희게 부서진다
#else
#define DEW .09
#endif
void main() {
  float r = length(vQ), on = lit(uCar.w), age = vB.y, low = smoothstep(-.02, .16, vP.y - uCar.y); vec3 far = vP - uCar.xyz; float red = uTail.x * exp(-dot(far, far) * .16) * smoothstep(.3, 1.7, -dot(far, uFwd.xyz));          // 뒷불은 차 뒤만 물들인다
 
  if (vB.x < .5) {                                                     // 솜: 가장자리는 올올이 풀리고, 늙을수록 성겨진다
    vec4 f = texture(tFelt, vQ * .30 + vB.z), h = texture(tFelt, vQ * .85 + vB.z * 1.7); float e = r + (f.r - .5) * .40 + (h.r - .5) * .16, a = smoothstep(.96, .26, e) * (1. - age) * smoothstep(0., .10, age) * smoothstep(2.6, 5.2, length(uEye.xyz - vP)); if (a < .01) discard;
    vec3 n = normalize(vec3(vQ + (f.gb - .5) * .8, .75 * sqrt(max(0., 1. - r * r)) + .1)); vec3 L = uMoon.rgb * uMoon.w * (.34 + .30 * n.y) + uWarm.rgb * uWarm.w * on * (.085 + .095 * max(0., n.y)) + RED(vec3(1., .13, .07), uCar.w) * red * .55 * (.6 + .4 * n.z) + skyAt(vec3(0., .1, 0.)) * .8;
    vec3 c = ALB(mix(vec3(.74, .70, .64), vec3(.80, .33, .24), uTint * step(.62, fract(vB.z * 7.3)))) * (.66 + .52 * f.r) * L; o = vec4(grade(c), 1.) * (a * 1.15 * low);
  } else if (vB.x < 1.5) {                                             // 물방울: 등불과 뒷불을 머금고 튄다
    float a = smoothstep(1., .2, r) * smoothstep(1., .5, age) * low; vec3 c = uWarm.rgb * uWarm.w * on * .10 + uMoon.rgb * DEW + RED(vec3(1., .12, .06), uCar.w) * red * .55; o = vec4(grade(c) * a, a * .25);
  } else if (vB.x > 2.5) {                                             // 실바람: 길게 스치는 꼰 실 한 가닥
    float d = length(uEye.xyz - vP), a = smoothstep(1., .3, abs(vQ.x)) * smoothstep(1., .2, abs(vQ.y)) * smoothstep(0., .2, age) * smoothstep(1., .6, age) * smoothstep(2., 4.5, d) * smoothstep(26., 11., d); vec3 k = mix(vec3(.50, .62, 1.), vec3(1., .84, .62), .2 + .6 * on) * .42; o = vec4(grade(k) * a * .55, a * .12);
  } else {                                                             // 실밥: 열십자로 놓은 땀 하나
    vec2 p = abs(vQ); float c = min(max(p.x * 4.6, p.y), max(p.y * 4.6, p.x)), a = smoothstep(.96, .74, c) * smoothstep(1., .6, age) * low; vec3 k = mix(vec3(1., .74, .36), vec3(1., .40, .20), fract(vB.z * 3.1)) * mix(1.7, .7, age); o = vec4(grade(k) * a, a * .55);
  }
}`;

export function puff(gl, head) {
  const N = 180, A = new Float32Array(N * 4), B = new Float32Array(N * 4), bits = [], r = rng(4127); let live = 0; const due = [0, 0, 0, 0];
  const prog = program(gl, head, VS, FS, '솜'), m = mesh(gl, { attrs: { q: { at: 0, size: 2, data: new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]) }, a: { at: 1, size: 4, data: A, each: 1 }, b: { at: 2, size: 4, data: B, each: 1 } } });
  const put = (kind, p, v, life, size, grow, fall = 0) => { if (bits.length >= N) bits.shift(); bits.push({ kind, p, v, life, size, grow, fall, t: 0, seed: r() * 9, turn: r() * 6.28, spin: (r() - 0.5) * (kind === 2 ? 14 : 2.4) }); }, n = () => r() - 0.5;
  return {
    clear() { bits.length = 0; },
    /** 한 장마다. at(x, h, z)는 차에 붙은 자리를 세상으로 옮기고, f와 side는 차가 보는 쪽과 오른쪽이다. splash면 길 한복판에 있는 것이 노야의 잠자리가 아니라 고인 물이라, 양옆으로 물벽이 선다 */
    step(g, dt, at, f, side, events, { calm = false, splash = false } = {}) {
      const v = g.v, k = calm ? 0.35 : 1, vel = (drag, out, up, jit) => [f[0] * v * drag + side[0] * out + n() * jit, up + n() * jit * 0.5, f[2] * v * drag + side[2] * out + n() * jit];
      const slide = clamp((g.slip - 0.12) * 1.5 + Math.max(0, Math.abs(g.u) - 3.2) * 0.09, 0, 1) * clamp(v / 14, 0, 1), grip = g.charge > 0.18 ? g.charge : 0, wet = clamp((v - 17) / 24, 0, 1), away = -Math.sign(g.st || 1);
      due[0] += dt * k * (slide * 54 + grip * 24); due[1] += dt * k * (wet * 26 + slide * 46 + grip * 26); due[2] += dt * k * (grip > 0.35 ? grip * 30 : 0);
      due[3] += dt * k * clamp((g.boost - 2.5) * 5.5 + (v - 37) * 1.6, 0, 70);          // 빠를수록 실바람이 옆을 스친다
      while (due[3] > 1) { due[3]--; const w = r() < 0.5 ? -1 : 1; put(3, at(w * (3.4 + r() * 4.2), 0.35 + r() * 3.4, -(14 + r() * 10)), [0, 0, 0], 0.50 + r() * 0.25, 0.8 + r() * 0.9, 0); }
      while (due[0] > 1) { due[0]--; const x = r() < 0.5 ? -0.82 : 0.82; put(0, at(x + n() * 0.2, 0.16, 1.25 + r() * 0.3), vel(0.74, away * (0.6 + r() * 1.6) * (slide + grip), 0.7 + r() * 0.9, 0.9), 0.40 + r() * 0.30, 0.13 + r() * 0.09, 0.24 + 0.22 * slide); }
      while (due[1] > 1) { due[1]--; const x = r() < 0.5 ? -0.84 : 0.84; put(1, at(x + n() * 0.22, 0.08, 1.2 + r() * 0.35), vel(0.62, Math.sign(x) * r() * 1.4 + away * slide * 3.0, 1.0 + r() * 2.4, 0.8), 0.22 + r() * 0.26, 0.030 + r() * 0.030, 0, 9.8); }
      while (due[2] > 1) { due[2]--; const x = g.st > 0 ? -0.84 : 0.84; put(2, at(x + n() * 0.16, 0.10, 1.25), vel(0.78, away * (0.8 + r() * 2.2), 1.2 + r() * 2.2, 0.9), 0.26 + r() * 0.24, 0.034 + r() * 0.030, 0, 7); }
      for (const e of events) {
        if (e.type === 'touch') for (let i = 0; i < 9 * k; i++) put(0, at(e.side * 0.95, 0.35 + r() * 0.5, n() * 2.0), vel(0.84, e.side * (n() * 2.4), 0.8 + r() * 1.4, 1.2), 0.40 + r() * 0.25, 0.13 + r() * 0.10, 0.42);
        if ((e.type === 'boost' || e.type === 'leap') && e.power > 4) { const q = clamp(e.power / 14, 0.3, 1) * k; for (let i = 0; i < 10 * q; i++) put(0, at((i % 2 ? 0.55 : -0.55) + n() * 0.4, 0.20 + r() * 0.16, 1.9), vel(0.78, n() * 4.6, 0.4 + r() * 1.0, 1.2), 0.34 + r() * 0.24, 0.12 + r() * 0.08, 0.24); for (let i = 0; i < 14 * q; i++) put(2, at((i % 2 ? 0.45 : -0.45) + n() * 0.5, 0.20 + r() * 0.3, 1.98), vel(0.60 + r() * 0.2, n() * 9, 0.9 + r() * 4.2, 2.0), 0.34 + r() * 0.34, 0.040 + r() * 0.040, 0, 6); }
        if (e.type === 'bump') for (let i = 0; i < 12 * k; i++) put(0, at(e.side * 0.95, 0.3 + r() * 0.5, -0.8 + r() * 2.2), vel(0.70, -e.side * (1 + r() * 2.6), 0.8 + r() * 1.6, 1.2), 0.45 + r() * 0.3, 0.16 + r() * 0.12, 0.55);
        if (e.type === 'cat' && splash) {
          for (let i = 0; i < 110 * k; i++) { const w = i % 2 ? 1 : -1, h = r(); put(1, at(w * (0.6 + r() * 0.5), 0.08, -1.7 + r() * 2.0), vel(0.80 + r() * 0.16, w * (1.2 + r() * 4.6), 1.6 + h * 5.6, 0.9), 0.55 + h * 0.5, 0.045 + r() * 0.075, 0, 9.8); }
          for (let i = 0; i < 16 * k; i++) { const w = i % 2 ? 1 : -1; put(0, at(w * (0.9 + r() * 0.6), 0.3 + r() * 0.5, -1.2 + r() * 1.6), vel(0.88, w * (1.4 + r() * 2.4), 1.2 + r() * 2.0, 1.0), 0.45 + r() * 0.35, 0.16 + r() * 0.14, 0.75); }
        } else if (e.type === 'cat') for (let i = 0; i < 14; i++) put(0, at(n() * 1.5, 0.5 + r() * 0.5, -1.7), vel(0.86, n() * 4, 1.4 + r() * 2.0, 1.3), 0.6 + r() * 0.4, 0.17 + r() * 0.12, 0.55);
      }
      for (let i = bits.length - 1; i >= 0; i--) { const b = bits[i]; b.t += dt; if (b.t >= b.life) { bits.splice(i, 1); continue; } const d = Math.exp(-dt * (b.kind ? 0.8 : 2.2)); b.v[0] *= d; b.v[2] *= d; b.v[1] = b.v[1] * d - b.fall * dt; for (let j = 0; j < 3; j++) b.p[j] += b.v[j] * dt; b.turn += b.spin * dt; }
    },
    /** go는 달리는 쪽이다. 실바람이 그쪽으로 뻗는다 */
    draw(values, right, up, go = [0, 0, -1]) {
      live = bits.length; if (!live) return;
      bits.forEach((b, i) => { const a = b.t / b.life, vx = b.v[0] * right[0] + b.v[1] * right[1] + b.v[2] * right[2], vy = b.v[0] * up[0] + b.v[1] * up[1] + b.v[2] * up[2]; A.set([b.p[0], b.p[1], b.p[2], b.size + b.grow * (1 - (1 - a) ** 2)], i * 4); B.set([b.kind, a, b.seed, b.kind === 1 ? -Math.atan2(vx, vy) : b.turn], i * 4); });
      m.put('a', A, live * 4); m.put('b', B, live * 4); prog.use({ ...values, uRight: right, uUp: up, uGo: go, uTint: 0.0 }); m.draw(live);
    },
    get count() { return live; },
  };
}
