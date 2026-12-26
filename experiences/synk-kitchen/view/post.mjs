// 마지막 한 장: 밝은 데가 살짝 번지고, 블렌더와 같은 색감(AgX)으로 화면에 낸다.
import { VERT_FULL } from './gl.mjs';

const HEAD = '#version 300 es\nprecision highp float; precision highp sampler3D;\n';
const FS_DOWN = `${HEAD}in vec2 uv; out vec4 o; uniform sampler2D uS; uniform vec2 uPx; uniform float uFirst;
vec3 s(vec2 d){ vec3 c = min(texture(uS, uv + d*uPx).rgb, vec3(24.)); return uFirst > .5 ? c/(1. + max(c.r, max(c.g, c.b))*.12) : c; }
void main(){ o = vec4(s(vec2(0.))*.25 + (s(vec2(-1.,-1.)) + s(vec2(1.,-1.)) + s(vec2(-1.,1.)) + s(vec2(1.,1.)))*.1875, 1.); }`;
const FS_UP = `${HEAD}in vec2 uv; out vec4 o; uniform sampler2D uS, uB; uniform vec2 uPx; uniform float uW;
vec3 s(vec2 d){ return texture(uS, uv + d*uPx).rgb; }
void main(){ vec3 c = s(vec2(0.))*.25 + (s(vec2(-1.,0.)) + s(vec2(1.,0.)) + s(vec2(0.,-1.)) + s(vec2(0.,1.)))*.125 + (s(vec2(-1.,-1.)) + s(vec2(1.,-1.)) + s(vec2(-1.,1.)) + s(vec2(1.,1.)))*.0625; o = vec4(mix(texture(uB, uv).rgb, c, uW), 1.); }`;
const FS_OUT = `${HEAD}in vec2 uv; out vec4 o; uniform sampler2D uS, uG, uQ, uQQ; uniform sampler3D uLut; uniform float uGlow, uEv, uN, uT, uVig, uDim; uniform vec2 uRes, uPx; uniform vec4 uAA, uAB; uniform vec3 uNear;
// 냄비와 그릇 안에서만 가장자리를 다듬는다. 결을 따라 양쪽을 섞어 재료와 국물 사이의 톱니를 지운다
vec3 s(vec2 d){ vec3 c = texture(uS, uv + d*uPx).rgb; return c/(1. + max(c.r, max(c.g, c.b))); }
float lu(vec3 c){ return sqrt(dot(c, vec3(.30, .59, .11))); }
bool in_(vec4 e){ vec2 q = (uv - e.xy)/max(e.zw, vec2(1e-5)); return e.z > 0. && dot(q, q) < 1.; }
vec3 fine(){
  vec3 m = s(vec2(0.)); if (!in_(uAA) && !in_(uAB)) return m;
  float M = lu(m), a = lu(s(vec2(-1., 1.))), b = lu(s(vec2(1., 1.))), c = lu(s(vec2(-1., -1.))), d = lu(s(vec2(1., -1.))), lo = min(M, min(min(a, b), min(c, d))), hi = max(M, max(max(a, b), max(c, d))); if (hi - lo < max(.030, hi*.10)) return m;
  vec2 r = vec2(-((a + b) - (c + d)), (a + c) - (b + d)); r = clamp(r/(min(abs(r.x), abs(r.y)) + max((a + b + c + d)*.03, .008)), -6., 6.);
  vec3 A = .5*(s(r*(1./3. - .5)) + s(r*(2./3. - .5))), B = A*.5 + .25*(s(r*-.5) + s(r*.5)); float k = lu(B); return k < lo || k > hi ? A : B;
}
// 앞에 놓인 것이 사진처럼 흐려진다. 크게 흐릴수록 더 작은 그림에서 읽어, 겹선과 잔점 없이 매끈하다
vec3 soft(float r){ float q = smoothstep(1.5, 4.5, r), qq = smoothstep(4., 8.5, r); vec3 a = vec3(0.); for (int i = 0; i < 26; i++){ float f = sqrt((float(i) + .5)/26.)*r, t = float(i)*2.39996; vec2 u = uv + vec2(cos(t), sin(t))*f*uPx; vec3 c = vec3(0.); if (q < 1.) c = min(texture(uS, u).rgb, vec3(9.))*(1. - q); if (q > 0.){ vec3 e = mix(texture(uQ, u).rgb, texture(uQQ, u).rgb, qq); c += min(e/max(1. - .12*max(e.r, max(e.g, e.b)), .1), vec3(9.))*q; } a += c; } return a/26.; }
float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)) + uT)*43758.5453); }
void main(){
  float nr = uNear.x > 0. ? uNear.x*uRes.y*(1. - smoothstep(uNear.z, uNear.y, uv.y)) : 0.; vec3 c; if (nr > .7) c = soft(nr); else { c = fine(); c /= max(1. - max(c.r, max(c.g, c.b)), 1e-3); }
  c = mix(c, texture(uG, uv).rgb, uGlow); vec2 q = (uv - .5)*vec2(min(uRes.x/uRes.y, 1.), 1.); c *= 1. - uVig*smoothstep(.10, .62, dot(q, q)*1.6); c *= uEv*mix(uDim, 1., smoothstep(1.4, 4., max(c.r, max(c.g, c.b))));          // 어두워져도 알전구 같은 빛은 빛으로 남는다
  vec3 l = clamp((log2(max(c, vec3(1e-6))) + 11.)/15.5, 0., 1.); vec3 r = texture(uLut, l*(uN - 1.)/uN + .5/uN).rgb;
  float d = h(gl_FragCoord.xy) + h(gl_FragCoord.xy + 71.7) - 1.; o = vec4(r + d/255., 1.);
}`;

export class Post {
  constructor(G) {
    this.G = G; this.down = G.program(VERT_FULL, FS_DOWN); this.up = G.program(VERT_FULL, FS_UP); this.out = G.program(VERT_FULL, FS_OUT); this.levels = [];
  }
  /** 색 표를 싣는다 */
  tone(lut) {
    const { gl } = this.G, n = Math.round(Math.cbrt(lut.length / 3)); this.n = n; this.lut = { tex: gl.createTexture() }; gl.bindTexture(gl.TEXTURE_3D, this.lut.tex); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGB8, n, n, n, 0, gl.RGB, gl.UNSIGNED_BYTE, lut); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_3D, k, v);
  }
  size(w, h) { const { G } = this; for (const x of this.levels) { G.freeTarget(x.a); G.freeTarget(x.b); } this.levels = []; let a = w >> 1, b = h >> 1; for (let i = 0; i < 6 && Math.min(a, b) > 8; i++) { a = Math.max(2, a >> 1); b = Math.max(2, b >> 1); this.levels.push({ a: G.target(a, b), b: G.target(a, b) }); } }
  run(src, { glow = 0.05, ev = 1, vig = 0.35, dim = 1, t = 0, to = null, edge = [], near = null } = {}) {
    const { G, levels: L } = this, { gl } = G; gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); let s = src;
    L.forEach((l, i) => { G.to(l.a); G.blit(this.down, { uS: s, uPx: [1 / s.w, 1 / s.h], uFirst: i ? 0 : 1 }); s = l.a; });
    for (let i = L.length - 2; i >= 0; i--) { G.to(L[i].b); G.blit(this.up, { uS: s, uB: L[i].a, uPx: [1 / s.w, 1 / s.h], uW: 0.62 }); s = L[i].b; }
    G.to(to); G.blit(this.out, { uS: src, uG: s, uQ: L[0]?.a ?? s, uQQ: L[1]?.a ?? L[0]?.a ?? s, uLut: this.lut, uGlow: L.length ? glow : 0, uEv: ev, uN: this.n, uT: (t * 13.7) % 10, uVig: vig, uDim: dim, uRes: [gl.drawingBufferWidth, gl.drawingBufferHeight], uPx: [1 / src.w, 1 / src.h], uAA: edge[0] ?? [0, 0, 0, 0], uAB: edge[1] ?? [0, 0, 0, 0], uNear: near ?? [0, 0, 0] });
  }
}
