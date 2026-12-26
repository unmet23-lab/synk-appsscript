// 터널 속. 누빈 펠트 천장과 크림빛 천 조각을 이어 댄 벽이고, 양쪽 등이 물결처럼 차례로 켜진다.
import { mesh, program } from './gl.mjs';

export const BORE = { r: 7.35, y: 1.05, lx: 4.9, ly: 6.72, gap: 9 };
const VS = `
layout(location=0) in vec3 aP; layout(location=1) in vec4 aW;   // aW: s, x, 바닥에서의 높이, 둘레를 따라 잰 길이
layout(location=2) in vec3 aN; out vec3 vP, vN; out vec4 vW;
void main() { vP = aP; vN = aN; vW = aW; gl_Position = uVP * vec4(aP, 1.); }`;
const FS = `
in vec3 vP, vN; in vec4 vW; out vec4 o; uniform sampler2D tFelt;
#ifndef BORELAMP
#define BORELAMP vec3(1., .74, .47)
#endif
const vec3 LAMP = BORELAMP;                                     // 터널 등은 거리의 종이등보다 희다. 남빛 펠트가 남빛으로 보인다
void main() {
  float s = vW.x, a = vW.w, h = vW.z, x = vW.y; vec4 f = texture(tFelt, vec2(s, a) * .30), w = texture(tFelt, vec2(s, a) * .06 + .2); vec3 alb; vec2 tilt = vec2(0.);
  float rib = fract(s / 9. + .5) * 9. - 4.5, ring = smoothstep(.50, .40, abs(rib));
  vec2 px = vec2(fwidth(s), fwidth(a)) + 1e-4;
  if (h < 2.5) {                                                          // 아래쪽: 솜을 도톰하게 넣은 크림빛 천을 3m씩 한 장으로 대고, 둘레를 남빛 실로 한 바퀴 돌려 꿰맸다. 그 위로 산호빛 천을 길게 둘렀다. 이음매는 아치 밑에 숨는다
    float top = step(1.92, h), wide = mix(3., 9., top), u = s / wide, id = floor(u);
    vec2 at = vec2(fract(u) * wide, h - mix(.2, 1.92, top)), size = vec2(wide, mix(1.72, .58, top)), near = min(at, size - at), k = clamp(near / mix(vec2(.55, .46), vec2(.24, .20), top), 0., 1.), puff = k * (2. - k), way = sign(size * .5 - at); float in_ = min(near.x, near.y), aa = near.x < near.y ? px.x : px.y;
    tilt = way * 2. * (1. - k) * puff.yx * vec2(.34, .30);
    alb = mix(vec3(.590, .575, .565) * (.93 + .10 * hash(vec2(id, 7.))), vec3(.56, .15, .10), top) * mix(.44, 1., smoothstep(-.6 * aa, .085 + aa, in_));
    float run = (near.x < near.y ? at.y : at.x) / .21, st = smoothstep(.014 + aa, .008, abs(in_ - mix(.150, .100, top))) * smoothstep(.33, .26, abs(fract(run) - .5)) * smoothstep(.09, .02, aa); alb = mix(alb, mix(vec3(.070, .105, .270), vec3(.66, .60, .49), top), st * .80);
  } else {                                                                // 위쪽: 솜을 넣어 길쭉한 마름모로 누빈 남빛 펠트. 땀이 눌린 데는 들어가고 가운데는 부푼다. 실도 천과 같은 남빛이라 등불에 비칠 때만 보인다
    vec2 q = vec2(s / 9. + (a - 12.4) / 4.6, s / 9. - (a - 12.4) / 4.6), e = vec2(px.x / 9. + px.y / 4.6), p = fract(q + .5) - .5, k = .5 - abs(p); float seam = min(k.x, k.y), aa = e.x;
    vec2 g = -8. * p * (1. - 4. * p.yx * p.yx); tilt = vec2((g.x + g.y) / 9., (g.x - g.y) / 4.6) * .40;
    alb = vec3(.028, .060, .205) * (.50 + .62 * smoothstep(.0, .15, seam));
    float run = (k.x < k.y ? q.y : q.x) * 12., st = smoothstep(.0055 + aa, .0025, seam) * smoothstep(.33, .26, abs(fract(run) - .5)) * smoothstep(.05, .008, aa); alb = mix(alb, vec3(.155, .205, .410), st * .85);
  }
  { float d = h - 2.5, cord = smoothstep(.085 + px.y, .070, abs(d)); alb = mix(alb, vec3(.62, .58, .52) * (.80 + .20 * smoothstep(.0, .2, abs(fract(s * 3.4 + d * 4.) - .5))), cord); tilt = mix(tilt, vec2(0., -d * 16.), cord); }          // 벽과 천장이 만나는 데는 꼰 끈으로 마감했다
  alb = mix(alb, vec3(.52, .49, .45), ring) * (.55 + .85 * f.r) * (.8 + .4 * w.r); tilt = mix(tilt + (f.gb - .5) * vec2(.5, -.5), vec2(-rib * 1.5, 0.), ring);
  vec2 nn = normalize(vec2(x, max(h - ${BORE.y}, .02))), ta = vec2(nn.y, -nn.x); vec3 L = uMoon.rgb * .012; float on = lit(s);
  for (int k = 0; k < 3; k++) {
    float i = (floor(s / ${BORE.gap}. + .5) + float(k) - 1.) * ${BORE.gap}., e = max(lit(i), .028), dz = i - s;          // 꺼진 등에도 불씨가 남는다
    for (int j = 0; j < 2; j++) { vec2 d = vec2((j == 0 ? -1. : 1.) * ${BORE.lx} - x, ${BORE.ly} - h); float r2 = dot(d, d) + dz * dz, nl = max((dot(d, -nn) - dot(d, ta) * tilt.y - dz * tilt.x) / sqrt(r2 + .2) * .8 + .26, .05); L += LAMP * uWarm.w * e * nl * 1.45 / (r2 + 1.1); }
  }
  vec3 N = normalize(vN); vec3 c = ALB(alb) * (L + beam(vP, N) * 2.4 + RED(vec3(1., .1, .05), uCar.w) * uTail.x * .02 * exp(-abs(uCar.w - s - 3.) * .3));
  gDeep = 1.; o = vec4(grade(mist(c, vP, on)), 1.); if (hash(gl_FragCoord.xy) > smoothstep(.015, .20, door())) discard;          // 굴은 어귀와 함께 나타난다
}`;

export function tube(gl, head, look = FS) {
  const prog = program(gl, head, VS, look, '터널'); let m = null, row = 0, A = 0, N = 0;
  return {
    build(lap) {
      const z = lap.zones.find((q) => q.id === 'tunnel'); m?.free(); m = null; if (!z || z.from < 0) return; const cut = [[-BORE.r, 0.2]]; for (let i = 0; i <= 28; i++) { const a = Math.PI * (1 - i / 28); cut.push([Math.cos(a) * BORE.r, BORE.y + Math.sin(a) * BORE.r]); } cut.push([BORE.r, 0.2]);
      const per = cut.length, P = [], W = [], NN = [], I = []; A = z.from; N = Math.floor((z.to - z.from) / 2);
      for (let i = 0; i <= N; i++) {
        const s = z.from + i * 2, th = lap.th[s], c = Math.cos(th), n = Math.sin(th), e = i ? (i === N ? 0.46 : 0) : -0.46; let len = 0;          // 두 끝은 어귀 판의 바로 뒤까지 나온다. 모자라면 그 틈으로 바깥이 흰 고리처럼 샌다
        cut.forEach(([x, h], j) => { if (j) len += Math.hypot(x - cut[j - 1][0], h - cut[j - 1][1]); P.push(lap.px[s] + c * x + n * e, lap.y[s] + h, lap.pz[s] + n * x - c * e); W.push(s, x, h, len); const l = Math.hypot(x, Math.max(0, h - BORE.y)); NN.push((-c * x) / l, -Math.max(0, h - BORE.y) / l, (-n * x) / l); });
        if (i < N) for (let j = 0; j < per - 1; j++) { const a = i * per + j, b = a + per; I.push(a, a + 1, b, a + 1, b + 1, b); }
      }
      row = (per - 1) * 6; m = mesh(gl, { attrs: { p: { at: 0, size: 3, data: Float32Array.from(P) }, w: { at: 1, size: 4, data: Float32Array.from(W) }, n: { at: 2, size: 3, data: Float32Array.from(NN) } }, index: Uint32Array.from(I) });
    },
    draw(s, values, far = 460) { if (!m) return; const a = Math.max(0, Math.floor((s - 24 - A) / 2)), b = Math.min(N, Math.floor((s + far - A) / 2)); if (b <= a) return; prog.use(values); m.draw(0, a * row, (b - a) * row); },
  };
}
