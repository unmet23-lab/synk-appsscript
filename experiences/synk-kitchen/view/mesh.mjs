// 움직이는 물건: 공중의 떡, 숟갈, 국자, 칼, 도마 위의 파. 구운 판과 같은 빛으로 그린다.
import { LIGHT } from './light.mjs';

const HEAD = '#version 300 es\nprecision highp float; precision highp int;\n';
/** 익은 떡과 어묵은 말랑하게 휜다. uBend: 휘는 쪽과 세기(xyz), 세로로도 휘는 몫(w) */
export const BEND = 'uniform vec4 uBend; void bend(inout vec3 q, inout vec3 m){ m -= vec3(2.*q.x, 2.*uBend.w*q.y, 0.)*dot(m, uBend.xyz); q += uBend.xyz*(q.x*q.x + uBend.w*q.y*q.y - .0055); }';

// ───────── 행렬(세로 줄 먼저)
export const M = {
  id: () => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]),
  /** 자리, 돌림(x→y→z 순으로 돈다), 크기 */
  trs(p, r = [0, 0, 0], s = 1) {
    const [a, b, c] = r, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), cc = Math.cos(c), sc = Math.sin(c), [sx, sy, sz] = typeof s === 'number' ? [s, s, s] : s;
    return new Float32Array([cc * cb * sx, sc * cb * sx, -sb * sx, 0, (cc * sb * sa - sc * ca) * sy, (sc * sb * sa + cc * ca) * sy, cb * sa * sy, 0, (cc * sb * ca + sc * sa) * sz, (sc * sb * ca - cc * sa) * sz, cb * ca * sz, 0, p[0], p[1], p[2], 1]);
  },
  mul(a, b) { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o; },
  /** 두 자세 사이. 자리와 크기는 곧게 잇고, 돌림은 축을 섞은 뒤 바로 세운다 */
  blend(a, b, t) {
    const o = new Float32Array(16), len = (m, c) => Math.hypot(m[c], m[c + 1], m[c + 2]) || 1e-6, ax = [0, 4].map((c) => { const p = len(a, c), q = len(b, c); return [0, 1, 2].map((i) => a[c + i] / p * (1 - t) + b[c + i] / q * t); }), unit = (v) => { const l = Math.hypot(...v) || 1e-6; return v.map((x) => x / l); }, x = unit(ax[0]), d = x[0] * ax[1][0] + x[1] * ax[1][1] + x[2] * ax[1][2], y = unit(ax[1].map((v, i) => v - x[i] * d)), z = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]];
    [x, y, z].forEach((v, k) => { const c = k * 4, s = len(a, c) * (1 - t) + len(b, c) * t; for (let i = 0; i < 3; i++) o[c + i] = v[i] * s; }); for (let i = 12; i < 15; i++) o[i] = a[i] + (b[i] - a[i]) * t; o[15] = 1; return o;
  },
  /** 자리만 옮긴 사본 */
  move(m, d) { const o = new Float32Array(m); o[12] += d[0]; o[13] += d[1]; o[14] += d[2]; return o; },
  point: (m, p) => [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]],
};

/** 묶음 파일(models.py가 쓴 것)을 버퍼로 올린다 */
export class Models {
  constructor(G) { this.G = G; this.all = {}; }
  /** 재료 모형을 싣는다. 첫 그림이 보인 뒤에 온다 */
  fill(head, buf) {
    const { gl } = this.G;
    for (const h of head) {
      let o = h.at; const q = new Int16Array(buf, o, h.v * 3), p = new Float32Array(h.v * 3); for (let i = 0; i < p.length; i++) p[i] = q[i] / 32767 * h.s;
      o += (h.v * 6 + 3) & ~3; const n = new Int8Array(buf, o, h.v * 4); o += h.v * 4; const t = new Uint16Array(buf, o, h.v * 2); o += h.v * 4; const c = new Uint8Array(buf, o, h.v * 4); o += h.v * 4; const ix = new Uint16Array(buf, o, h.i);
      let q2 = null, n2 = null; if (h.q != null) { const a = new Int16Array(buf, h.q, h.v * 3); q2 = new Float32Array(h.v * 3); for (let i = 0; i < q2.length; i++) q2[i] = a[i] / 32767 * h.s; n2 = new Int8Array(buf, h.q + ((h.v * 6 + 3) & ~3), h.v * 4); }
      const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
      const put = (loc, data, size, type, norm) => { gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, type, norm, 0, 0); };
      put(0, p, 3, gl.FLOAT, false); put(1, n, 4, gl.BYTE, true); put(2, t, 2, gl.UNSIGNED_SHORT, true); put(3, c, 4, gl.UNSIGNED_BYTE, true); if (q2) { put(4, q2, 3, gl.FLOAT, false); put(5, n2, 4, gl.BYTE, true); }
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ix, gl.STATIC_DRAW); gl.bindVertexArray(null);
      this.all[h.name] = { name: h.name, vao, count: h.i, radius: h.r, lo: h.lo, hi: h.hi, morph: h.q != null };
    }
  }
  get(name) { return this.all[name]; }
}

/** 옆모습 한 줄을 축을 따라 돌린 모형. 점마다 [반지름, 높이, 밝기]. 같은 점을 두 번 적으면 거기서 각이 선다 */
export function lathe(G, name, line, seg = 72) {
  const { gl } = G, m = line.length, P = new Float32Array(m * (seg + 1) * 3), N = new Float32Array(m * (seg + 1) * 3), C = new Uint8Array(m * (seg + 1) * 4), ix = [], same = (a, b) => a && b && a[0] === b[0] && a[1] === b[1];
  line.forEach((q, i) => {
    const a = i && !same(line[i - 1], q) ? line[i - 1] : q, b = line[i + 1] && !same(line[i + 1], q) ? line[i + 1] : q; let nr = b[1] - a[1], nz = a[0] - b[0]; const l = Math.hypot(nr, nz) || 1; nr /= l; nz /= l; if (q[0] < 1e-6) { nr = 0; nz = 1; }
    for (let j = 0; j <= seg; j++) { const g = j / seg * Math.PI * 2, c = Math.cos(g), s = Math.sin(g), k = i * (seg + 1) + j; P.set([q[0] * c, q[0] * s, q[1]], k * 3); N.set([nr * c, nr * s, nz], k * 3); C.set([...(typeof q[2] === 'object' ? q[2] : [q[2] ?? 1, q[2] ?? 1, q[2] ?? 1]).map((x) => Math.round(x * 255)), 255], k * 4); if (i && j < seg && !same(line[i - 1], q)) { const o = k - seg - 1; ix.push(o, o + 1, k + 1, o, k + 1, k); } }
  });
  const vao = gl.createVertexArray(); gl.bindVertexArray(vao); [[0, P, 3, gl.FLOAT, false], [1, N, 3, gl.FLOAT, false], [3, C, 4, gl.UNSIGNED_BYTE, true]].forEach(([loc, d, n, type, norm]) => { gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, type, norm, 0, 0); });
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(ix), gl.STATIC_DRAW); gl.bindVertexArray(null); return { name, vao, count: ix.length, morph: false };
}

const VS = `${HEAD}
in vec3 p; in vec3 n; in vec2 t; in vec4 c; in vec3 p2; in vec3 n2; uniform float uMorph; uniform mat4 uM, uVP; uniform vec4 uFit;
centroid out vec3 vP; centroid out vec3 vN; centroid out vec2 vT; centroid out vec4 vC; centroid out vec3 vO;
${BEND}
void main(){ vec3 g = mix(p, p2, uMorph), h = mix(n, n2, uMorph); bend(g, h); vec4 w = uM*vec4(g, 1.); vP = w.xyz; vN = mat3(uM)*h; vT = t; vC = c; vO = p; vec4 q = uVP*w; q.xy = q.xy*uFit.xy + uFit.zw*q.w; gl_Position = q; }`;
const FS = `${HEAD}
centroid in vec3 vP; centroid in vec3 vN; centroid in vec2 vT; centroid in vec4 vC; centroid in vec3 vO; out vec4 o;
uniform sampler2D uSkin; uniform float uHasSkin, uMetal, uRough, uCoat, uStain, uThick, uWet, uFade, uClipA, uClipB, uClipK, uSpec, uSss, uInner, uBrush, uHor, uSink, uGlow, uRip, uTime, uClear, uWarm, uRaw, uGulp; uniform vec3 uTint, uSauce, uBelow, uTea; uniform mat4 uM;
${LIGHT}
float h3(vec3 p){ uvec3 q = uvec3(ivec3(p))*uvec3(1597334673u, 3812015801u, 2798796415u); return float((q.x ^ q.y ^ q.z)*1597334673u)*(1./4294967295.); }
float vn(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3. - 2.*f); return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z); }
// 아주 밝은 값은 눌러 둔다. 그래야 가장자리를 네 번 찍어 고를 때 흰 톱니가 남지 않는다
vec3 knee(vec3 c){ float m = max(c.r, max(c.g, c.b)); return c/(1. + max(m - 1.1, 0.)*.42); }
// 냄비 뒤에 있는 것은 눈길이 냄비 테의 둥근 자리를 먼저 지나면 가려진다
uniform vec3 cE; uniform vec4 cRim; uniform float cOn;
float clearOfPan(vec3 p){ vec3 d = p - cE; float t = (cRim.z - cE.z)/min(d.z, -1e-4), r = length((cE + d*t).xy - cRim.xy), a = fwidth(r)*.75 + 1e-5; return cOn < .5 || t > 1. ? 1. : smoothstep(cRim.w - a, cRim.w + a, r); }
void main(){
  float cx = vO.x + vO.y*uClipK; bool sunk = uSink > -1. && vN.z < .02; if (cx < uClipA || cx > uClipB || (sunk && vP.z < uSink) || vP.y > uGulp) discard;
  float clear = clearOfPan(vP); if (clear < .004) discard;
  vec3 n = normalize(vN), v = normalize(uEye - vP); if (!gl_FrontFacing) n = -n;
  // 국자에 담긴 국물도 잔물결이 인다
  if (uRip > 0.){ vec2 q = vP.xy; float t = uTime; q += .012*vec2(sin(q.y*31. + t*1.1), sin(q.x*27. - t*.9)); vec2 g = vec2(.94, .34)*cos(dot(q, vec2(.94, .34))*36. + t*2.3) + vec2(-.42, .91)*cos(dot(q, vec2(-.42, .91))*47. - t*2.9)*.8 + vec2(.71, -.70)*cos(dot(q, vec2(.71, -.70))*61. + t*3.4)*.55 + vec2(.12, .99)*cos(dot(q, vec2(.12, .99))*23. + t*1.7)*.9; n = normalize(n + vec3(g*uRip*.21, 0.)); }
  if (uRaw > .001 && uInner < .5){ vec3 r1 = vec3(vn(vO*vec3(26., 40., 40.) + 5.), vn(vO*vec3(26., 40., 40.) + 17.), vn(vO*vec3(26., 40., 40.) + 29.)) - .5, r2 = vec3(vn(vO*110. + 3.), vn(vO*110. + 13.), vn(vO*110. + 31.)) - .5; n = normalize(n + (r1*.20 + r2*.16*(1. - smoothstep(.25, .9, length(fwidth(vO))*110.)))*uRaw); }
  float nv = max(dot(n, v), .02);
  vec3 a = uInner > .5 ? mix(vec3(.985, .985, .93), uTint, vC.r) : vC.rgb*uTint; if (uHasSkin > .5) a *= texture(uSkin, vT*vec2(1., .5) + vec2(0., .5)).rgb; a *= a; if (uInner < .5) a *= mix(vec3(1.), uHasSkin > .5 ? vec3(1.13, 1.30, 1.42) : vec3(1.27, 1.225, 1.10), uRaw*(1. - uDay));          // 통 위의 등 아래에서 본 빛깔
  if (uHasSkin > .5){ vec2 st = vT*vec2(1., .5); float e = 1./220., h0 = texture(uSkin, st).r; vec2 dh = vec2(texture(uSkin, st + vec2(e, 0.)).r - h0, texture(uSkin, st + vec2(0., e*.5)).r - h0)/e; n = normalize(n - (normalize(uM[0].xyz)*dh.x + normalize(uM[1].xyz)*dh.y)*.016*sign(dot(n, uM[2].xyz) + .001)); }
  // 화소보다 잔 굽이는 거칠기로 바꾼다
  vec3 dn = fwidth(n); float ro = sqrt(uRough*uRough + min(dot(dn, dn)*.30, .20)); if (uMetal < .5) nv = max(nv, .10); else ro += (1. - vC.a)*.24; vec3 col, f0;
  if (uMetal > .5){
    float g = vn(vO*vec3(9., 260., 260.)) - .5; ro += g*.10*uBrush; n = normalize(n + (vn(vO*vec3(6., 180., 180.)) - .5)*.05*uBrush*vec3(0., 1., 1.)); f0 = a*.80; vec3 r = reflect(-v, n);
    // 아래로 튄 눈길은 바로 밑의 나무 도마나 국물을 본다
    vec3 under = mix(uBelow, uSauce*1.1, uGlow*exp(-max(vP.z - uSink, 0.)*3.2)), low = under*irradiance(vec3(0., 0., 1.))/PI*1.5; for (int i = 0; i < 3; i++) low += under*orbDiff(vP, vec3(0., 0., 1.), uBulbP[i], uBulbC[i], .2)/PI*1.5; if (uBrush > .5 && uBelow.r > 0.){ float h = clamp((vO.z + .185)/.173, 0., 1.); low *= mix(2.3, 1., smoothstep(.10, .15, h))*mix(1.25, .42, smoothstep(.15, 1., h))*(.86 + .28*vn(vO*vec3(5., 140., 90.))); } else if (uBelow.r > 0.) low *= mix(.16, 1.30, smoothstep(-.92, -.04, r.z)); vec3 env = mix(low, envSpec(r, ro), uBelow.r > 0. ? smoothstep(-.10 - ro, .06 + ro, r.z) : 1.); col = env*fresnel(nv, f0, ro); for (int i = 0; i < 3; i++) col += orbSpec(vP, n, v, uBulbP[i], uBulbC[i], uBulbR, max(ro*ro, .006), f0);
    col += orbSpec(vP, n, v, uFireP, uFireC, .16, max(ro*ro, .02), f0); vec3 e = irradiance(normalize(mix(n, vec3(0., 0., 1.), .35))); for (int i = 0; i < 3; i++) e += orbDiff(vP, n, uBulbP[i], uBulbC[i], .35); col += e*f0*(uBrush > .5 ? .05 + .42*ro : .010 + .07*ro); if (uBelow.r <= 0. && uGlow > 0.) col += low*f0*smoothstep(.15, -.5, r.z)*.9;
    // 국자에 밴 양념: 안쪽 바닥에 고이고 벽에는 흘러내린 자국이 남는다
    vec3 nl = normalize(transpose(mat3(uM))*n); float in1 = smoothstep(-.05, .25, nl.z - dot(nl.xy, vO.xy)*7.); if (uTea.b < .99) col *= mix(vec3(1.), pow(uTea, vec3(mix(.45, 1.15, smoothstep(-.010, -.062, vO.z)))), in1*smoothstep(.004, -.012, vO.z));
    if (uStain > .001){ float rr = length(vO.xy), low1 = smoothstep(.006, -.040, vO.z), bl = vn(vO*vec3(30., 38., 24.) + 7.)*.65 + vn(vO*vec3(74., 66., 50.) + 3.)*.35, k = uStain*in1*clamp(low1*(.24 + .30*bl) + smoothstep(.074, .016, rr + .034*(bl - .5))*.58, 0., 1.); vec3 d1 = irradiance(normalize(mix(n, vec3(0., 0., 1.), .5))); for (int i = 0; i < 3; i++) d1 += orbDiff(vP, vec3(0., 0., 1.), uBulbP[i], uBulbC[i], .3); vec3 fl = uSauce*1.15*d1/PI; col = mix(col*exp(-k*vec3(.16, 1.9, 3.6)), fl + col*.16, smoothstep(.46, 1., k)*.88); }          // 다 쏟은 국자에는 쇠가 비치는 얇은 막이 남고, 두꺼운 데만 불투명하다
  } else {
    a = mix(a, a*vec3(.93, .30, .095), clamp(uStain*(.75 + .5*vn(vO*vec3(15., 24., 24.)))*mix(.22, 1., vC.a), 0., 1.)); float w = vn(vO*vec3(15., 24., 24.) + 2.), film = uCoat*vC.a*(.35 + 1.05*uThick)*(.10 + 2.1*w*w*w + .30*vn(vO*vec3(38., 60., 60.) + 9.))*(1. + .9*(1. - max(n.z, 0.))); a = mix(uSauce, a, exp(-film*vec3(.62, 2.9, 6.4)));
    vec3 nd = normalize(mix(n, vec3(0., 0., 1.), uSss*mix(.55, .18, uDay))), d = irradiance(nd); for (int i = 0; i < 3; i++) d += orbDiff(vP, nd, uBulbP[i], uBulbC[i], .18 + uSss*.2); if (uRaw > .001){ float lum = dot(d, vec3(.34, .40, .26)), hi = dot(irradiance(vec3(0., 0., 1.)), vec3(.34, .40, .26)); for (int i = 0; i < 3; i++) hi += dot(orbDiff(vP, vec3(0., 0., 1.), uBulbP[i], uBulbC[i], .2), vec3(.34, .40, .26)); a *= mix(vec3(1.), mix(vec3(1.), vec3(1.10, .955, .80), 1. - clamp(lum/max(hi, 1e-4), 0., 1.)), uRaw); } d += orbDiff(vP, n, uFireP, uFireC, .3);
    // 속으로 스민 빛: 그늘진 쪽도 따뜻하게 남는다
    vec3 back = irradiance(-n); back = min(back, vec3(dot(back, vec3(.34, .40, .26)))*1.25); d += back*uSss*mix(.35, .16, uDay); if (uRip <= 0.) d *= dayK(n); col = a*d/PI;
    ro = mix(ro, .10, clamp(uWet + film, 0., 1.)); f0 = vec3(.043); vec3 r = reflect(-v, n); float up = mix(1., smoothstep(-.10, .55, r.z), uHor);
    // 푸른 밤빛이 붉은 양념 위에 얹히면 날고기처럼 분홍빛이 된다. 양념 묻은 겉은 따뜻한 비침만 받는다
    vec3 ev = envSpec(r, max(ro, .20*uHor)); vec3 ew = ev/(1. + max(ev.r, max(ev.g, ev.b))*.45); ev = mix(ev, mix(ew, vec3(dot(ew, vec3(.30, .50, .20)))*vec3(1.08, 1., .90), .85), uWarm);
    col += mix(uSauce*irradiance(vec3(0., 0., 1.))*.18, ev, up)*fresnel(nv, f0, ro)*uSpec; for (int i = 0; i < 3; i++) col += orbSpec(vP, n, v, uBulbP[i], uBulbC[i], uBulbR, max(ro*ro, .006), f0)*uSpec;
    col += (orbSpec(vP, n, v, uFireP, uFireC, .16, max(ro*ro, .02), f0) + winSpec(vP, n, v, ro, f0))*uSpec;
    // 맑은 국물은 속이 비치고 테두리만 짙다
    if (uClear > .5){ float rim = pow(1. - max(dot(n, v), 0.), 1.6); o = vec4(knee((col - a*d/PI)*1.4 + d*mix(vec3(.24, .25, .26), uSauce*.62, uWarm)*(.05 + .55*rim)), .06 + .42*rim)*uFade*clear; return; }
  }
  col *= mix(.50, 1., smoothstep(-.004, .036, uGulp - vP.y));          // 털실에 닿은 자리는 그늘진다
  if (sunk) col = mix(uSauce*irradiance(vec3(0., 0., 1.))/PI*.55, col, smoothstep(.0, .016, vP.z - uSink));
  o = vec4(knee(col), 1.)*uFade*clear;
}`;

const DEF = { uMetal: 0, uRough: 0.34, uCoat: 0, uStain: 0, uThick: 0, uWet: 0, uFade: 1, uSpec: 1, uSss: 0.35, uTint: [1, 1, 1], uSauce: [0.45, 0.04, 0.005], uClipA: -9, uClipB: 9, uClipK: 0, uInner: 0, uMorph: 0, uBend: [0, 0, 0, 0], uHasSkin: 0, uBrush: 1, uHor: 0, uBelow: [0, 0, 0], uTea: [1, 1, 1], uSink: -9, uGlow: 0, uRip: 0, uTime: 0, uClear: 0, uWarm: 0, uRaw: 0, uGulp: 99 };

export class Props {
  get pr() { return this.G.propProgram ??= this.G.program(VS, FS, ['p', 'n', 't', 'c', 'p2', 'n2']); }
  constructor(G) { this.G = G; this.white = G.texture(1, 1, { data: new Uint8Array([255, 255, 255, 255]) }); }
  /** items: [{ mesh, m, skin, metal, rough, … }] 가까운 것이 먼 것을 가리도록 깊이 판이 있는 그림판에 그린다. rim은 냄비 뒤에 놓인 것을 그릴 때만 준다 */
  draw(items, cam, fit, light, rim = null) {
    const { G } = this, { gl } = G; if (!items.length) return; gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    G.use(this.pr, { ...light, uVP: cam.vp, uFit: fit, ...(rim ? { cE: rim.cE, cRim: rim.cRim, cOn: 1 } : { cOn: 0 }) });
    for (const q of items) { G.use(this.pr, { ...DEF, ...q.u, uM: q.m, uFit: q.fit ?? fit, uSkin: q.skin ?? this.white, uHasSkin: q.skin ? 1 : 0 }); if (q.front) gl.enable(gl.CULL_FACE); gl.bindVertexArray(q.mesh.vao); gl.drawElements(gl.TRIANGLES, q.mesh.count, gl.UNSIGNED_SHORT, 0); if (q.front) gl.disable(gl.CULL_FACE); }          // front: 앞을 보는 면만(물줄기). 얇은 관의 앞뒷면이 섞이면 가장자리에 톱니가 선다
    gl.disable(gl.DEPTH_TEST);
  }
}
