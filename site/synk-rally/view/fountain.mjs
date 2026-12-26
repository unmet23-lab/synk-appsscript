// 한강 다리의 실 분수. 말을 알아들으면 물결이 지나는 대로 난간에서 색실이 솟아 강으로 넘어간다. 가닥이 촘촘히 붙은 한 장의 커튼이라, 멀리서는 빛의 장막이고 가까이서는 흘러내리는 실이다.
import { mesh, program } from './gl.mjs';
import { place } from '../road.mjs';

const OUT = 9.85, STEP = 2, ROWS = 14;
const VS = `
layout(location=0) in vec4 aP; layout(location=1) in vec3 aD; out vec4 vQ; out vec3 vP; uniform float uFlip;   // aP: 난간의 자리와 길에서의 거리  aD: 바깥쪽(x, z), 물줄기를 따라 간 몫
void main() {
  float on = clamp(lit(aP.w), 0., 1.2), wave = .5 + .5 * sin(aP.w * .19 + uEye.w * 1.1 + aD.x), k = sqrt(on) * (.66 + .36 * wave * wave + .045 * sin(aP.w * .62 - uEye.w * 2.3)), t = aD.z * 1.75;
  vec3 p = aP.xyz + vec3(aD.x, 0., aD.y) * t * (2.9 + .8 * wave) * k; p.y += (10.6 * t - 4.9 * t * t) * mix(1., k, .9); if (uFlip > .5) p.y = (aP.y - .55) * 2. - p.y;
  vQ = vec4(aP.w, aD.z, on, sign(aD.x) * .5); vP = p; gl_Position = uVP * vec4(p, 1.);
}`;
const FS = `
in vec4 vQ; in vec3 vP; out vec4 o; uniform float uFlip;
const vec3 HUE[5] = vec3[5](vec3(1., .13, .075), vec3(1., .46, .05), vec3(.09, .62, .27), vec3(.07, .30, 1.), vec3(.46, .13, .92));
void main() {
  float on = vQ.z, v = vQ.y, d = length(uEye.xyz - vP); if (on < .02) discard;
  float u = vQ.x * 5.2 + sin(v * 7. + vQ.x * 1.3) * .22, i = floor(u), f = abs(fract(u) - .5), e = fwidth(u), fine = smoothstep(.75, .22, e), h = hash1(i + .5), h2 = hash1(i * 1.7 + 9.3), jet = .5 + .5 * sin(vQ.x * 1.57 + vQ.w * 3.);          // 난간의 구멍마다 한 줌씩 솟는다
  float run = fract(v * (3.2 + 1.6 * h) - uEye.w * (1.6 + .9 * h2) + h * 7.), wave = .5 + .5 * sin(v * 12. - uEye.w * 6.4 + vQ.x * .62 + 1.8 * sin(vQ.x * .23)), flow = mix(.34 + .76 * wave, smoothstep(0., .55, run) * smoothstep(1., .80, run), .62 * fine + .06), thread = mix(.56, smoothstep(.30 + e, .06, f) * mix(.35, 1.2, h2), fine) * mix(.62, 1.12, jet), tip = mix(.44, .62, jet) + mix(.18, .36 * h, fine);
  { float b = v * 19. - uEye.w * (4.2 + 1.6 * h2) + h * 5., w = fwidth(v * 19.); thread *= mix(1., mix(.62, smoothstep(.47, .26, abs(fract(b) - .5)) * 1.35, smoothstep(.55, .16, w)), smoothstep(.34, .78, v / tip)); }          // 끝으로 갈수록 실이 구슬로 끊겨 떨어진다
  float q = fract(vQ.x / 132. + uEye.w * .012 + vQ.w * .24) * 5.; int j = int(q); vec3 c = ALB(mix(HUE[j], HUE[(j + 1) % 5], smoothstep(.15, .85, fract(q))));
  float ply = .5 + .5 * sin(v * 260. + f * 8.), a = thread * (.34 + .66 * flow) * pow(clamp(1. - v / tip, 0., 1.), 1.35) * min(on, 1.) * smoothstep(2.5, 11., d) * exp(-sq(d / 165.));
  c = mix(c, vec3(1., .90, .80), .03 + .12 * flow * fine) * (.40 + 1.55 * exp(-v * 4.2)) * mix(1., .74 + .36 * ply, fine * smoothstep(40., 14., d));
  if (uFlip > .5) { o = vec4(sqrt(clamp(c * a * .30, 0., 1.)), 0.); return; } o = vec4(grade(c) * a, a * .36);
}`;

export function fountain(gl, head) {
  const prog = program(gl, head, VS, FS, '분수'); let m = null, D = null, rows = 0, per = 0, from = 0, len = 0, near = 0;
  return {
    build(lap) {
      D = lap.deck; m?.free(); m = null; len = 0; if (!D) return; const P = [], O = [], I = [], p = {}; rows = Math.floor((D.to - D.from - 8) / STEP); per = (ROWS * 2) * 6;
      for (let i = 0; i <= rows; i++) { const s = D.from + 4 + i * STEP, th = lap.th[Math.floor(s)]; for (const side of [-1, 1]) { place(lap, s, side * OUT, p); for (let k = 0; k <= ROWS; k++) { P.push(p.x, p.y + 0.55, p.z, s); O.push(Math.cos(th) * side, Math.sin(th) * side, k / ROWS); } } }
      const W = (ROWS + 1) * 2; for (let i = 0; i < rows; i++) for (const o of [0, ROWS + 1]) for (let k = 0; k < ROWS; k++) { const q = i * W + o + k; I.push(q, q + 1, q + W + 1, q, q + W + 1, q + W); }
      m = mesh(gl, { attrs: { p: { at: 0, size: 4, data: Float32Array.from(P) }, d: { at: 1, size: 3, data: Float32Array.from(O) } }, index: Uint16Array.from(I) });
    },
    /** 보이는 만큼만 추린다. 앞쪽 180m에서 켜진 데까지 */
    gather(s, lit) {
      len = 0; if (!m || s < D.from - 190 || s > D.to + 6) return; const a = Math.max(0, Math.floor((s - 3 - D.from) / STEP)), z = Math.min(rows, Math.ceil((s + 180 - D.from) / STEP)); let b = a, any = 0; for (let i = a; i < z; i++) if ((lit[Math.round((D.from + 4 + i * STEP) / 2)] ?? 0) > 0.02) { any = 1; b = i + 1; } if (!any) return; from = a * per; len = (b - a) * per; near = a;
    },
    draw(values) { if (!len) return; prog.use({ uFlip: 0, ...values }); m.draw(0, from, len); },
    get count() { return len; }, get tris() { return (len / 3) * 2; },          // 제 모습과 비침을 더한 세모의 수
  };
}
