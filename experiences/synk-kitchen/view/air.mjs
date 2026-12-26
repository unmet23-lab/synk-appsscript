// 공기: 김, 연기, 손님이 뿜는 불, 튀는 국물 방울, 골목의 눈.
import { LIGHT } from './light.mjs';

/** 맑은 국물의 빛깔. 이 빛깔의 방울은 속이 비친다 */
export const CLEAR = [0.38, 0.30, 0.17];
const HEAD = '#version 300 es\nprecision highp float; precision highp int;\n';
const NOISE = `
float h2(vec2 p){ uvec2 q = uvec2(ivec2(p))*uvec2(1597334673u, 3812015801u); return float((q.x ^ q.y)*1597334673u)*(1./4294967295.); }
float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*f*(f*(f*6. - 15.) + 10.); return mix(mix(h2(i), h2(i + vec2(1,0)), f.x), mix(h2(i + vec2(0,1)), h2(i + vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float a = .5, s = 0.; for (int i = 0; i < 4; i++){ s += a*n2(p); p = mat2(1.62, 1.18, -1.18, 1.62)*p + 11.3; a *= .5; } return s; }`;
const VS_BOX = `${HEAD}in vec2 p; out vec2 uv; uniform vec4 uBox, uFit; void main(){ uv = p; vec2 n = mix(uBox.xy, uBox.zw, p)*2. - 1.; gl_Position = vec4(n*uFit.xy + uFit.zw, 0., 1.); }`;
// 김: 뭉게 조각 넷을 미리 그려 두고, 조각마다 느리게 돌며 피어올라 커지고 옅어진다
const FS_WISP = `${HEAD}in vec2 uv; out vec4 o; uniform float uN; ${NOISE}
void main(){ vec2 g = uv*2., c = floor(g), q = fract(g)*2. - 1.; float s = c.x + c.y*2.; vec2 p = q*1.35 + s*7.3; vec2 w = vec2(fbm(p + 3.1), fbm(p + 9.7)) - .47; float r = length(q + w*.55);
  float body = smoothstep(.92, .05, r), curl = fbm(p*1.7 + w*2.6 + 4.), a = body*smoothstep(.16, .78, curl*.95 + body*.28); a *= smoothstep(1., .80, max(abs(q.x), abs(q.y))); o = vec4(a, fbm(p*.9 + 20.), 0., 1.); }`;
const VS_WISP = `${HEAD}in vec2 p; out vec2 uv; out vec4 vC; uniform vec4 uFit; uniform float uAsp; uniform vec4 uP[24]; uniform vec4 uQ[24]; uniform vec3 uCol, uCol2;
void main(){ vec4 a = uP[gl_InstanceID], b = uQ[gl_InstanceID]; vec2 q = p*2. - 1.; float c = cos(b.x), s = sin(b.x); q = vec2(q.x*c - q.y*s, q.x*s + q.y*c)*vec2(1., 1.18); vec2 w = a.xy + q*vec2(a.z/uAsp, a.z); uv = (p*.98 + .01 + vec2(mod(b.y, 2.), floor(b.y/2.)))*.5; vC = vec4(mix(uCol, uCol2, b.z)*(1. - b.w), a.w); gl_Position = vec4((w*2. - 1.)*uFit.xy + uFit.zw, 0., 1.); }`;
const FS_WISP2 = `${HEAD}in vec2 uv; in vec4 vC; out vec4 o; uniform sampler2D uT; void main(){ vec2 t = texture(uT, uv).rg; float a = t.r*vC.a*(.7 + .5*t.g); o = vec4(vC.rgb*a, a*.80); }`;
// 불: 정수리에서 솟는 불기둥. 속은 희고 겉은 붉다
const FS_FIRE = `${HEAD}in vec2 uv; out vec4 o; uniform float uT, uK, uAsp, uGain; ${NOISE}
void main(){
  float y = uv.y, x = (uv.x - .5)*2.*uAsp; float t = uT*2.1; vec2 q = vec2(x*2.1, y*2.2 - t);
  float n = fbm(q + vec2(fbm(q*1.7 + vec2(0., -t*.4)) - .5, 0.)*.9), m = fbm(q*2.3 + vec2(4., -t*.9));
  float top = uK*(.62 + .30*n2(vec2(uT*3.1, 2.)) + .10*sin(uT*17.)), wd = mix(.10, .34, smoothstep(0., .30, y))*(1. - smoothstep(.25, 1.05, y/max(top, .05)))*(1. + .35*sin(uT*9. + y*8.)*.4);
  float sway = (n2(vec2(uT*1.7, y*1.4)) - .5)*.36*y; float d = 1. - abs(x - sway + (n - .48)*.52*smoothstep(.02, .5, y))/max(wd, .001);
  float f = clamp(d*1.25 + (m - .5)*.95 - y/max(top, .05)*.55 + .18, 0., 1.6)*smoothstep(-.01, .05, y)*step(.02, uK)*smoothstep(.012, .055, wd);          // 끝이 실처럼 남지 않게
  vec3 c = vec3(2.0, .50, .010)*pow(f, 1.2) + vec3(2.3, 1.75, .12)*pow(max(f - .40, 0.), 1.3)*1.9 + vec3(1.0, 1.1, .6)*pow(max(f - 1.05, 0.), 1.5)*1.4; o = vec4(c*uGain, clamp(f*.70, 0., .9));          // 겉은 붉고 속은 노랗다. 너무 밝으면 분홍으로 바랜다
}`;
const VS_DROP = `${HEAD}in vec2 p; out vec2 q; out vec3 vC; out vec3 vP; out float vL; uniform mat4 uVP; uniform vec4 uFit; uniform vec3 uR, uU; uniform vec4 uD[48]; uniform vec4 uV[48];
void main(){ vec4 d = uD[gl_InstanceID], v = uV[gl_InstanceID]; q = p*2. - 1.; vC = v.rgb; vL = v.a < 0. ? 1. : 0.; vec3 w = d.xyz + (uR*q.x + uU*q.y*(1. + abs(v.a)))*d.w; vP = w; vec4 c = uVP*vec4(w, 1.); c.xy = c.xy*uFit.xy + uFit.zw*c.w; gl_Position = c; }`;
const FS_DROP = `${HEAD}in vec2 q; in vec3 vC; in vec3 vP; in float vL; out vec4 o; uniform vec3 uR, uU, uF; ${LIGHT}
void main(){ float d = dot(q, q); if (d > 1.) discard; float z = sqrt(1. - d); vec3 n = normalize(uR*q.x + uU*q.y - uF*z), v = normalize(uEye - vP); vec3 e = irradiance(n); for (int i = 0; i < 3; i++) e += orbDiff(vP, n, uBulbP[i], uBulbC[i], .3);
  vec3 c = vC*e/PI*1.15 + envSpec(reflect(-v, n), .08)*fresnel(max(dot(n, v), 0.), vec3(.04), .08); for (int i = 0; i < 3; i++) c += orbSpec(vP, n, v, uBulbP[i], uBulbC[i], uBulbR, .012, vec3(.04)); float a = smoothstep(1., .82, d); if (vL > .5){ float rim = pow(1. - z, 1.6); c = c*.12 + e*vec3(.24, .25, .26)*(.10 + rim) + (c - vC*e/PI*1.15)*1.5; o = vec4(max(c, 0.)*a, a*(.06 + .42*rim)); return; } o = vec4(c*a, a); }`;
// 눈: 성기고 느리게. 초점이 나가 부드럽다
const VS_SNOW = `${HEAD}in vec2 p; out vec2 q; out float vA; uniform vec4 uBox, uFit; uniform float uT, uAsp, uPx;
float h(float n){ return fract(sin(n*91.345 + 4.7)*47453.545); }
void main(){ float i = float(gl_InstanceID), a = h(i), b = h(i + 31.), c = h(i + 77.), z = .35 + .65*c; q = p*2. - 1.; vec2 s = vec2(a + sin(uT*(.16 + .2*b) + i)*.030 + uT*.004*z, 1.06 - fract(b + uT*(.016 + .022*z))*1.12); s.x = fract(s.x); float r = mix(.0028, .0062, z*z);
  s = mix(uBox.xy, uBox.zw, s) + q*vec2(r/uAsp, r); vA = .20 + .45*(1. - z); gl_Position = vec4((s*2. - 1.)*uFit.xy + uFit.zw, 0., 1.); }`;
const FS_SNOW = `${HEAD}in vec2 q; in float vA; out vec4 o; uniform vec3 uCol; void main(){ float d = length(q), a = smoothstep(1., .35, d)*vA; o = vec4(uCol*a, a*.5); }`;

export class Air {
  /** live가 참이 되기 전에는 아무것도 그리지 않는다(scene.fill이 켠다) */
  constructor(st) { this.st = st; this.live = false; this.drops = []; this.wisps = []; this.t = 0; }
  get pr() { const { G } = this.st; return this.made ??= { wisp: G.program(VS_WISP, FS_WISP2), fire: G.program(VS_BOX, FS_FIRE), drop: G.program(VS_DROP, FS_DROP), snow: G.program(VS_SNOW, FS_SNOW), puff: G.program(`${HEAD}in vec2 p; out vec2 uv; void main(){ uv = p; gl_Position = vec4(p*2. - 1., 0., 1.); }`, FS_WISP) }; }
  /** 김 조각의 생김을 한 번 그려 둔다 */
  start() { const { G } = this.st, T = this.atlas = G.target(512, 512, { format: 'rgba8', mips: true }); G.to(T); G.gl.disable(G.gl.BLEND); G.blit(this.pr.puff, { uN: 0 }); G.mipmap(T); this.live = true; }

  update(dt) {
    this.t += dt; for (const d of this.drops) { d.v[2] -= 9.2 * dt; for (let i = 0; i < 3; i++) d.p[i] += d.v[i] * dt; d.t += dt; if (d.floor != null && d.p[2] < d.floor && d.v[2] < 0) { d.dead = true; d.land?.(d); } } this.drops = this.drops.filter((d) => !d.dead && d.t < 1.4);
    for (const w of this.wisps) { w.t += dt / w.life; w.x += (w.vx + 0.010 * Math.sin(this.t * 0.9 + w.ph)) * dt; w.y += w.vy * dt * (1 - 0.35 * w.t); w.a += w.va * dt; } this.wisps = this.wisps.filter((w) => w.t < 1);
  }
  /** 김 한 조각: 판의 자리, 반지름(판 높이로), 짙기 */
  wisp(x, y, r, k, { life = 2.4, vy = 0.085, vx = 0, grow = 1.5, dark = 0 } = {}) { if (this.wisps.length >= 24) return; this.wisps.push({ x, y, r, k, life, vy, vx, grow, dark, a: Math.random() * 6.28, va: (Math.random() - 0.5) * 0.7, i: Math.floor(Math.random() * 4), mix: Math.random(), ph: Math.random() * 6.28, t: 0 }); }
  /** 끓는 냄비나 막 담은 그릇에서 고르게 피어오른다. rate는 1초에 몇 조각 */
  rising(name, dt, rate, make) { this.pace ??= {}; let v = (this.pace[name] ?? 0) + dt * rate; while (v >= 1) { v -= 1; make(); } this.pace[name] = v; }
  /** 방울이 튄다. 자리, 개수, 빛깔, 세기 */
  splash(at, n, color, k = 1, floor = 0) { for (let i = 0; i < n && this.drops.length < 40; i++) { const a = Math.random() * 6.283, s = (0.18 + 0.55 * Math.random()) * k; this.drops.push({ p: [at[0] + Math.cos(a) * 0.05, at[1] + Math.sin(a) * 0.05, at[2]], v: [Math.cos(a) * s, Math.sin(a) * s, (0.9 + 1.3 * Math.random()) * k], r: 0.007 + 0.011 * Math.random(), c: color, t: 0, floor }); } }
  /** 훅 피어오르는 김 한 덩이(불을 끈 뒤의 연기는 dark) */
  puff(x, y, r, k = 0.8, n = 6, dark = 0) { for (let i = 0; i < n; i++) this.wisp(x + (Math.random() - 0.5) * r * 1.3, y + (Math.random() - 0.3) * r * 0.6, r * (0.55 + 0.4 * Math.random()), k * (0.7 + 0.5 * Math.random()), { life: 1.1 + 0.7 * Math.random(), vy: 0.10 + 0.09 * Math.random(), vx: (Math.random() - 0.5) * 0.10, grow: 1.9, dark }); }

  snow(k = 1, n = 22) { if (!this.live) return; const { st, pr, t } = this, { G } = st, { gl } = G; if (k <= 0) return; gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); G.use(pr.snow, { uBox: [-0.02, 0.60, 1.02, 1.02], uFit: st.fit, uT: t, uAsp: st.cam.aspect, uCol: [0.30 * k, 0.36 * k, 0.50 * k] }); gl.bindVertexArray(G.quad); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n); }

  /** 피어오른 조각을 모두 얹는다. 한낮에는 김이 옅다(짙으면 음식이 뿌옇게 뜬다) */
  steam() {
    if (!this.live || !this.wisps.length) return; const { st, pr, wisps } = this, { G } = st, { gl } = G; const L = st.lights.k, b = 0.05 + 0.50 * L.bulbs, white = st.white, warm = white ? [1.30, 1.30, 1.30] : [b * 1.0, b * 0.83, b * 0.62], cool = white ? [0.92, 0.94, 0.98] : [0.03 + b * 0.66 + L.flame * 0.02, 0.031 + b * 0.575 + L.flame * 0.03, 0.036 + b * 0.455 + L.flame * 0.05], P = new Float32Array(96), Q = new Float32Array(96);
    wisps.forEach((w, i) => { const t = w.t, a = Math.min(1, t * 4.5) * (1 - t) ** 1.35, r = w.r * (0.62 + w.grow * t); P.set([w.x, w.y, r, w.k * a * (white ? 0.40 : 1)], i * 4); Q.set([w.a, w.i, w.mix, w.dark], i * 4); });
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); G.use(pr.wisp, { uFit: st.fit, uAsp: st.cam.aspect, uT: this.atlas, uP: P, uQ: Q, uCol: warm, uCol2: cool }); gl.bindVertexArray(G.quad); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, wisps.length);
  }

  fire(box, k, fat = 1) { if (!this.live) return; const { st, pr } = this, { G } = st, { gl } = G; if (k <= 0.02) return; gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); G.blitBox(pr.fire, { uBox: box, uFit: st.fit, uT: this.t, uK: k, uGain: 1.15, uAsp: (box[2] - box[0]) * st.cam.aspect / (box[3] - box[1]) / fat }); }

  drawDrops() { if (!this.live || !this.drops.length) return; const { st, pr, drops } = this, { G, cam } = st, { gl } = G; const D = new Float32Array(192), V = new Float32Array(192); drops.slice(0, 48).forEach((d, i) => { D.set([...d.p, d.r], i * 4); const lo = d.long ?? Math.min(0.8, Math.abs(d.v[2]) * 0.22); V.set([...d.c, d.c === CLEAR ? -lo - 0.001 : lo], i * 4); }); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); G.use(pr.drop, { ...st.light, uVP: cam.vp, uFit: st.fit, uR: cam.r, uU: cam.u, uF: cam.f, uD: D, uV: V }); gl.bindVertexArray(G.quad); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, Math.min(48, drops.length)); }
}
