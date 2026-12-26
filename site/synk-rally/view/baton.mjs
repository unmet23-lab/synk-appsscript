// 유주가 치켜드는 초롱. 막대 끝에 매단 붉은 종이등이라, 어두운 데서도 어느 쪽인지 한눈에 보인다. 도움말이 있을 때와 알아들은 직후에만 든다.
//   왼쪽  몽글 머리 너머로 길게 내밀고 저쪽, 저쪽      오른쪽  제 쪽으로 내밀고 저쪽, 저쪽
//   천천히  무릎께로 내려 지그시 누르듯                빨리  머리 위에서 빙글빙글
import { mesh, program } from './gl.mjs';
import { clamp } from '../road.mjs';

const VS = `
layout(location=0) in vec4 aP; layout(location=1) in vec3 aN; uniform vec3 uFrom, uDir, uSide, uTip, uHang; uniform vec2 uGrow; out vec3 vP, vN; out vec2 vL;   // aP.w: 0 막대, 1 등  uGrow: 나온 정도, 막대의 길이
void main() {
  vec3 w, x, y, z; float k = uGrow.x; if (aP.w < .5) { y = uDir; x = uSide; z = cross(x, y); w = uFrom + (x * aP.x + y * aP.y * uGrow.y + z * aP.z) * k; } else { y = -uHang; x = normalize(uSide - y * dot(uSide, y) + vec3(1e-4)); z = cross(x, y); w = uTip + (x * aP.x + y * aP.y + z * aP.z) * k; }
  vP = w; vN = x * aN.x + y * aN.y + z * aN.z; vL = vec2(aP.y, aP.w); gl_Position = uVP * vec4(w, 1.);
}`;
const FS = `
in vec3 vP, vN; in vec2 vL; out vec4 o; uniform float uGlow;
void main() {
  float nv = clamp(dot(normalize(vN), normalize(uEye.xyz - vP)), 0., 1.), h = -vL.y; vec3 c, wood = vec3(.16, .085, .045) * (.25 + .9 * nv) * (uMoon.rgb * .5 + uWarm.rgb * (.35 + lit(uCar.w) * 1.4));
  if (vL.y < .5) c = wood; else { h = -vL.x; float paper = smoothstep(.110, .118, h) * smoothstep(.452, .444, h);
    float rib = .80 + .20 * smoothstep(.10, .34, abs(fract((h - .115) * 21.) - .5)); vec3 lamp = mix(vec3(1., .060, .022) * 1.15, vec3(1., .43, .19) * 2.9, pow(nv, 2.2)) * rib * (.80 + .30 * smoothstep(.44, .20, h)) * uGlow;
    c = h > .485 ? mix(vec3(.62, .34, .08), vec3(1., .66, .22), nv) * (.35 + .25 * uGlow) : mix(wood * 1.5 + vec3(.30, .05, .02) * .35, lamp, paper); }
  o = vec4(grade(c), 1.);
}`;
// 손의 자리(유주의 자리에서 화면의 옆과 위), 막대의 각(위가 0, 오른쪽이 더하기), 막대의 길이, 몸에서 앞뒤로(더하기가 우리 쪽). 왼쪽은 몽글 등 너머로 뻗어 머리 위로 나온다
const HAND = {
  left: (t) => [-0.52, 0.16, -41 + 8 * Math.sin(t * 9.5), 1.72, -0.34], right: (t) => [0.56, 0.17, 42 - 9 * Math.sin(t * 9.5), 1.24],
  slow: (t) => { const q = (t * 0.9) % 1, k = q < 0.35 ? q / 0.35 : 1 - (q - 0.35) / 0.65; return [0.46, 0.62 - 0.30 * k * k * (3 - 2 * k), 74 + 10 * k, 0.86]; }, fast: (t) => [0.20, 0.92, 30 * Math.sin(t * 11), 0.62 + 0.10 * Math.cos(t * 11)],
};

export function baton(gl, head) {
  const P = [], N = [], I = [], turn = (line, w, K = 18) => { const at = P.length / 4; line.forEach(([r, y], i) => { const [a, b] = [line[Math.max(0, i - 1)], line[Math.min(line.length - 1, i + 1)]], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; for (let k = 0; k <= K; k++) { const q = (k / K) * Math.PI * 2, c = Math.cos(q), s = Math.sin(q); P.push(r * c, y, r * s, w); N.push((dy / l) * c, -dx / l, (dy / l) * s); if (i && k) { const n = at + i * (K + 1) + k; I.push(n - K - 2, n - K - 1, n, n - K - 2, n, n - 1); } } }); };
  turn([[0, -0.10], [0.020, -0.09], [0.020, 0.98], [0, 1.0]], 0, 8);
  const R = 0.178, belly = []; for (let i = 0; i <= 12; i++) { const a = (i / 12) * Math.PI; belly.push([0.078 + (R - 0.078) * Math.sin(a) ** 0.72, -0.452 + (0.342 * (1 - Math.cos(a))) / 2]); }
  turn([[0, -0.60], [0.017, -0.595], [0.026, -0.50], [0.010, -0.487], [0.010, -0.480], [0.080, -0.478], [0.084, -0.455], ...belly, [0.084, -0.107], [0.080, -0.084], [0.010, -0.080], [0.009, 0]], 1);
  const prog = program(gl, head, VS, FS, '초롱'), m = mesh(gl, { attrs: { p: { at: 0, size: 4, data: new Float32Array(P) }, n: { at: 1, size: 3, data: new Float32Array(N) } }, index: new Uint16Array(I) }), S = { k: 0, pose: 'left', t: 0, from: [0, 0, 0], dir: [0, 1, 0], side: [1, 0, 0], tip: [0, 0, 0], hang: [0, -1, 0], long: 1, sw: 0, swV: 0, was: 0, glow: 1 };
  return {
    /** 자리를 잡고, 둘레로 번질 빛을 extra에 더한다 */
    aim(pose, seat, right, up, dt, extra, ground, calm, lean = 0) {
      const want = HAND[pose] ? 1 : 0; if (want && S.pose !== pose) { S.pose = pose; if (S.k < 0.3) S.t = 0; } S.t += dt; S.k += (want - S.k) * (1 - Math.exp(-dt / 0.07)); if (S.k < 0.02) return;
      const [x0, y, deg, long, off = 0.10] = HAND[S.pose](calm ? 0.15 : S.t), h = y + 0.1, x = x0 + lean * h * (1 + h * 0.8), a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), back = [right[1] * up[2] - right[2] * up[1], right[2] * up[0] - right[0] * up[2], right[0] * up[1] - right[1] * up[0]];
      // 등은 줄에 매달려 한 박자 늦게 따라 흔들린다
      const tx = x + s * long, push = dt > 0 ? clamp((tx - S.was) / dt, -6, 6) : 0; S.was = tx; S.swV += (-push * 0.9 - S.sw * 70 - S.swV * 4.5) * dt; S.sw = clamp(S.sw + S.swV * dt, -0.7, 0.7); S.long = long; const hs = Math.sin(S.sw), hc = Math.cos(S.sw);
      for (let i = 0; i < 3; i++) { S.dir[i] = right[i] * s + up[i] * c; S.side[i] = right[i] * c - up[i] * s; S.from[i] = seat[i] + right[i] * x + up[i] * y + back[i] * off; S.tip[i] = S.from[i] + S.dir[i] * long * S.k; S.hang[i] = right[i] * hs - up[i] * hc; }
      S.glow = S.pose === 'slow' ? 0.78 : 1; const v = 0.92 * S.k * S.glow; extra.push({ x: S.tip[0] + S.hang[0] * 0.28 * S.k, y: S.tip[1] + S.hang[1] * 0.28 * S.k, z: S.tip[2] + S.hang[2] * 0.28 * S.k, r: 1.15, c: [v, 0.17 * v, 0.055 * v], s: -1, ground });
    },
    draw(lit) { if (S.k < 0.02) return; prog.use({ uFrom: S.from, uDir: S.dir, uSide: S.side, uTip: S.tip, uHang: S.hang, uGrow: [clamp(S.k, 0, 1), S.long], uGlow: S.glow, uLit: lit }); m.draw(); },
  };
}
