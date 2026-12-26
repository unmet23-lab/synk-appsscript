// 차에 탄 친구들. 정본 모형을 각도마다 찍어 둔 그림에서 지금 보이는 각도를 골라 세운다. 눌리고 늘어나는 몸짓은 네모를 휘어 만든다.
import { mesh, program } from './gl.mjs';

const VS = `
layout(location=0) in vec2 aP; layout(location=1) in vec4 iA; layout(location=2) in vec4 iUV; layout(location=3) in vec4 iB; layout(location=4) in vec4 iC;
// iA: 앉은 자리, 크기  iUV: 그림의 자리  iB: 네모의 반폭, 반높이, 가운데의 옆과 위  iC: 옆 기움, 눌림(굴속이면 10을 더한다), 왼쪽 등불, 오른쪽 등불
out vec2 vUV; out vec4 vC; out vec3 vP; uniform vec3 uRight, uUp;
void main() {
  vec2 q = vec2(aP.x * iB.x + iB.z, aP.y * iB.y + iB.w) * iA.w; float h = max(q.y + .1, 0.);
  float sq_ = mod(iC.y, 10.); q.y *= sq_; q.x *= 1. / sqrt(sq_); q.x += iC.x * h * (1. + h * .8);
  vec3 w = iA.xyz + uRight * q.x + uUp * q.y; vUV = mix(iUV.xy, iUV.zw, aP * .5 + .5); vC = iC; vP = w; gl_Position = uVP * vec4(w, 1.);
}`;
const FS = `
in vec2 vUV; in vec4 vC; in vec3 vP; out vec4 o; uniform sampler2D tBase, tLight; uniform vec3 uSkyFill;
void main() {
  vec4 b = texture(tBase, vUV); if (b.a < .05) discard; vec3 I = texture(tLight, vUV).rgb; I *= I * 4.;
  vec3 L = uSkyFill * I.r + uWarm.rgb * vec3(1., 1., 1.42) * (I.g * vC.z + I.b * vC.w); vec3 c = b.rgb * L;          // 친구들에게 닿는 등불은 조금 희다. 산호색은 산호색으로, 레몬빛은 레몬빛으로 보인다
  gDeep = step(5., vC.y); vec3 k = grade(mist(c, vP, clamp((vC.z + vC.w) * .7, 0., 1.))); o = vec4(k, clamp((b.a - .10) * 1.3, 0., 1.) * melt());
}`;

export function cast(gl, head, sheet, base, light, max = 12) {
  const prog = program(gl, head, VS, FS, '친구'), A = new Float32Array(max * 4), U = new Float32Array(max * 4), B = new Float32Array(max * 4), C = new Float32Array(max * 4);
  const m = mesh(gl, { attrs: { p: { at: 0, size: 2, data: new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]) }, a: { at: 1, size: 4, data: A, each: 1 }, u: { at: 2, size: 4, data: U, each: 1 }, b: { at: 3, size: 4, data: B, each: 1 }, c: { at: 4, size: 4, data: C, each: 1 } }, index: new Uint16Array([0, 1, 2, 0, 2, 3]) });
  // 이름마다, 몸짓마다 각도 순으로 늘어놓는다
  const book = {}; for (const [who, list] of Object.entries(sheet.modules)) for (const q of list) { const [, pose, deg] = /^([a-z]+)([\d.]+)$/.exec(q.key); ((book[who] ??= {})[pose] ??= []).push({ ...q, deg: +deg % 360 }); }
  const near = (list, deg) => { let best = null, gap = 999; for (const q of list) { const d = Math.abs(((q.deg - deg + 540) % 360) - 180); if (d < gap) { gap = d; best = q; } } return [best, gap]; };
  let n = 0;
  return {
    has: (who) => !!book[who], begin() { n = 0; },
    /** deg: 0이면 얼굴이 눈을 마주 보고 180이면 뒤통수가 보인다 */
    add(who, pose, deg, at, { scale = 1, lean = 0, squash = 1, left = 0, right = 0, deep = false } = {}) {
      const w = book[who]; if (!w || n >= max) return; deg = ((deg % 360) + 360) % 360; let [q, gap] = near(w[pose] ?? [], deg); if (!q || gap > 14) [q] = near(w.sit ?? w.open ?? Object.values(w)[0], deg);
      A.set([...at, scale], n * 4); U.set(q.uv, n * 4); B.set([q.w / 2, q.h / 2, q.off[0], q.off[1] + q.c[1]], n * 4); C.set([lean, squash + (deep ? 10 : 0), left, right], n * 4); n++;
    },
    draw(values) { if (!n) return; m.put('a', A, n * 4); m.put('u', U, n * 4); m.put('b', B, n * 4); m.put('c', C, n * 4); prog.use({ tBase: base, tLight: light, ...values }); m.draw(n); },
  };
}
