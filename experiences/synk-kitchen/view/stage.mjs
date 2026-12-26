// 무대 한 장: 구운 골목과 조리대에 빛을 더해 깔고, 그 위에 음식과 손님과 물건을 차례로 얹는다.
import { Camera, GL, VERT_FULL } from './gl.mjs';
import { GROUPS, Lights, mixer } from './light.mjs';
import { Post } from './post.mjs';
import { grab, spoil } from '../net.mjs';

const HEAD = '#version 300 es\nprecision highp float;\n';
const VS_FIT = `${HEAD}in vec2 p; out vec2 uv; uniform vec4 uBox, uFit; void main(){ uv = p; vec2 n = mix(uBox.xy, uBox.zw, p)*2. - 1.; gl_Position = vec4(n*uFit.xy + uFit.zw, 0., 1.); }`;
/** 냄비 뒤에 놓인 것을 가린다: 그 화소로 가는 눈길이 냄비 테의 둥근 자리를 지나면 냄비가 앞에 있다. q는 판의 자리(0~1) */
export const RIM = `uniform vec3 cE, cR, cU, cF; uniform vec2 cK; uniform vec4 cRim; uniform float cOn;
float clearOfRim(vec2 q){ if (cOn < .5) return 1.; vec2 n = q*2. - 1.; vec3 d = cF + cR*n.x*cK.x + cU*n.y*cK.y; float t = (cRim.z - cE.z)/d.z; float r = length((cE + d*t).xy - cRim.xy), a = fwidth(r)*.75 + 1e-5; return smoothstep(cRim.w - a, cRim.w + a, r); }`;
const DEC = 'vec3 dec(sampler2D t, vec2 u, float m){ return pow(texture(t, u).rgb, vec3(2.4))*m; }';
/** 판 밖에 비치는 것이 판의 가장자리에서 얼마나 안쪽까지인가(옆, 아래). 통이 서기 바로 전까지다. 더 들어가면 창 옆에 커다란 가짜 냄비와 통이 선다 */
export const DEEP = [0.075, 0.040];
// 창이 구운 판보다 넓으면 판 밖을 이어 그린다: 가장자리 조금 안쪽을 되비추어 길게 늘이고, 더 멀리는 그 자리의 빛깔이 이어진다. 멀어질수록 어둡게 한다. 위쪽은 맨 윗줄이 그대로 이어진다(천막의 줄무늬)
const MORE = `uniform float uDark; vec2 more(vec2 u){ const vec2 D = vec2(${DEEP.map((x) => x.toFixed(3))}); vec2 a = max(-u, 0.), k = D*(1. - exp(-a*vec2(.30, .15)/D)); float b = max(u.x - 1., 0.); return max(u, 0.) + k - vec2(b + D.x*(1. - exp(-b*.30/D.x)), 0.)*step(1., u.x); } float dusk(vec2 u){ vec2 d = max(max(-u, u - vec2(1., 1.12)), 0.); return mix(1., uDark, smoothstep(0., .42, d.x + d.y)); }`;
const FS_BG = `${HEAD}in vec2 uv; out vec4 o; uniform sampler2D uA; uniform float uM, uK, uTall; uniform vec2 uShift, uSpan; ${DEC} ${MORE} void main(){ vec2 u = vec2(mix(uSpan.x, uSpan.y, uv.x), uv.y*uTall); o = vec4(dec(uA, more(u) + uShift, uM)*uK*dusk(vec2(u.x, .5)), 1.); }`;
const FS_FG = `${HEAD}in vec2 uv; out vec4 o; uniform sampler2D uA, uB, uC, uD, uAl; uniform vec4 uM, uK; uniform float uTo, uFront; uniform vec4 uCrop; ${DEC} ${MORE}
void main(){
  vec2 w = uCrop.xy + uv*uCrop.zw, u = more(w); vec3 c = dec(uA, u, uM.x)*uK.x; if (uK.y > .002) c += dec(uB, u, uM.y)*uK.y*(1. + uFront*smoothstep(.40, .20, u.y)); if (uK.z > .002) c += dec(uC, u, uM.z)*uK.z; if (uK.w > .002) c += dec(uD, u, uM.w)*uK.w;
  float a = u.y < 1. - uTo ? 1. : texture(uAl, vec2(u.x, (u.y - (1. - uTo))/uTo)).r; o = vec4(c*dusk(w), a);
}`;
// 작은 조각(손잡이, 뚜껑, 도마): 왼쪽 절반이 색, 오른쪽 절반이 가림. 여러 장이면 위에서 아래로 쌓여 있다
const FS_SPR = `${HEAD}in vec2 uv; out vec4 o; uniform sampler2D uA, uB, uC; uniform vec3 uM, uK; uniform float uI, uN, uFade; uniform vec4 uBox; ${DEC} ${RIM}
void main(){ vec2 u = vec2(uv.x*.5, 1. - (uI + 1. - uv.y)/uN); vec3 c = dec(uA, u, uM.x)*uK.x + dec(uB, u, uM.y)*uK.y + dec(uC, u, uM.z)*uK.z; float a = texture(uA, u + vec2(.5, 0.)).r; o = vec4(c, a)*uFade*clearOfRim(mix(uBox.xy, uBox.zw, uv)); }`;
// 통 하나에 내리는 불빛: 구운 알전구 층을 그 자리에만 한 번 더 더한다
const FS_LIT = `${HEAD}in vec2 uv; out vec4 o; uniform sampler2D uB; uniform float uM, uK; uniform vec4 uBox; ${DEC} void main(){ vec2 d = smoothstep(vec2(0.), vec2(.16), uv)*smoothstep(vec2(0.), vec2(.16), 1. - uv); vec3 c = dec(uB, mix(uBox.xy, uBox.zw, uv), uM); o = vec4((c + .007*vec3(1., .78, .48))*uK*d.x*d.y, 0.); }`;
// 알전구: 하얗게 달아오른 속은 가장자리로 갈수록 주황으로 식고, 그 둘레 공기까지 옅게 물든다
const FS_BULB = `${HEAD}in vec2 uv; out vec4 o; uniform sampler2D uB; uniform float uK; uniform vec4 uBox; uniform vec2 uC, uR;
float core(vec2 p){ vec3 c = texture(uB, p).rgb; return smoothstep(.90, .985, min(c.r, min(c.g, c.b))); }
void main(){
  vec2 p = mix(uBox.xy, uBox.zw, uv), d = (p - uC)/uR; float r = dot(d, d), m = r < 3.2 ? core(p) : 0., s = m; if (r < 4.) for (int i = 0; i < 12; i++){ float a = float(i)*.5236, k = i%2 == 0 ? .20 : .36; s += core(p + vec2(cos(a), sin(a))*uR*k); } s /= 13.;
  vec3 hot = mix(vec3(1., .40, .085)*1.5, vec3(1., .78, .48)*8., s*s*s), air = vec3(1., .47, .14)*(.62*exp(-r*1.15) + .085/((1. + r*.20)*(1. + r*.20)))*smoothstep(1., .55, length(uv*2. - 1.));
  o = vec4((hot*m + air)*uK, m*min(1., uK*1.4));
}`;
// 종이컵에 따로 담은 국물: 컵 테를 지나는 눈길에만 보이는 둥근 웅덩이
const FS_POOL = `${HEAD}in vec2 uv; in vec3 vW; out vec4 o; uniform vec3 uCol, uEye, uMouth; uniform float uR, uK; void main(){ vec2 q = uv*2. - 1.; float d = length(q); vec3 e = vW - uEye; vec3 m = uEye + e*((uMouth.z - uEye.z)/e.z); float in_ = smoothstep(uR + .003, uR - .003, length(m.xy - uMouth.xy))*smoothstep(1., .985, d);
  float men = smoothstep(.80, 1., d), a = atan(q.y, q.x), win = smoothstep(.055, .0, abs(d - .74 - .03*sin(a*3.)) - .035)*smoothstep(.62, .20, abs(a - 2.35)) + .35*smoothstep(.045, .0, abs(d - .80) - .02)*smoothstep(.40, .10, abs(a + .75)); vec3 c = uCol*(.74 + .22*q.y)*(1. - .35*men) + vec3(.9)*win*.55 + vec3(.03); o = vec4(c*uK, 1.)*in_; }`;
const FS_FLAME = `${HEAD}in vec2 uv; out vec4 o; uniform sampler2D uA; uniform float uM, uK, uN; uniform vec3 uF; ${DEC}
void main(){ float a = dec(uA, vec2(uv.x, 1. - (uF.x + 1. - uv.y)/uN), 1.).b; vec3 c = mix(dec(uA, vec2(uv.x, 1. - (uF.x + 1. - uv.y)/uN), uM), dec(uA, vec2(uv.x, 1. - (uF.y + 1. - uv.y)/uN), uM), uF.z); o = vec4(c*uK, 0.); }`;
// 그림자 한 덩이: 물건이 닿는 자리
const FS_SHADE = `${HEAD}in vec2 uv; out vec4 o; uniform float uA, uSoft; void main(){ float d = length(uv*2. - 1.); o = vec4(0., 0., 0., uA*smoothstep(1., uSoft, d)); }`;
// 손잡이 곁에 찍힌 불꽃 표시
const FS_ICON = `${HEAD}in vec2 uv; out vec4 o; uniform vec4 uCol;
float leaf(vec2 q){ float t = clamp((q.y + .95)/1.93, 0., 1.), w = .60*pow(max(sin(PI_*pow(t, .60)), 0.), .92), c = .17*sin((t - .12)*4.3)*t; return abs(q.x - c) - w; }
void main(){ vec2 q = uv*2. - 1.; float a = leaf(q), b = leaf((q - vec2(.03, -.50))*vec2(2.05, 2.05)), e = fwidth(a) + .01; float k = smoothstep(e, -e, a)*smoothstep(-e*2., e*2., b); o = vec4(uCol.rgb, 1.)*(k*uCol.a); }`.replaceAll('PI_', '3.14159265');
const VS_QUAD = `${HEAD}in vec2 p; out vec2 uv; out vec3 vW; uniform mat4 uVP; uniform vec4 uFit; uniform vec3 uO, uX, uY; void main(){ uv = p; vec2 q = p*2. - 1.; vW = uO + uX*q.x + uY*q.y; vec4 w = uVP*vec4(vW, 1.); w.xy = w.xy*uFit.xy + uFit.zw*w.w; gl_Position = w; }`;

/** 그림을 색 바꿈 없이 화소 그대로 푼다 */
export const loadBitmap = async (url, get = grab, tries = 4) => { const open = async () => createImageBitmap(await get(url, 'blob', tries), { colorSpaceConversion: 'none', premultiplyAlpha: 'none', imageOrientation: 'flipY' }); return open().catch((e) => { if (e.name !== 'InvalidStateError') throw e; spoil(url); return open(); }); };          // 깨져서 온 그림은 한 번 더 받는다

/** 판 하나를 이루는 그림의 이름. want는 없으면 안 되는 것, extra는 없어도 서는 것 */
export function platesOf(s) {
  const want = ['bg_night', ...GROUPS.map((g) => 'fg_' + g), 'fg_alpha', ...GROUPS.map((g) => 'env_' + g)], extra = [];
  if (s.knobS) for (const g in s.knobS) extra.push('knob_' + g); if (s.flameS) extra.push('flames'); if (s.lidS) for (const n in s.lidS) for (const g in s.lidS[n]) extra.push(`lid_${n}_${g}`);
  for (const n of ['bowl', 'cup', 'board', 'spot']) if (s[n + 'S']) for (const g in s[n + 'S']) extra.push(`${n}_${g}`); return { want, extra };
}

/** 밤의 판 밖이 끝에서 얼마나 남는가 */
const DARK = 0.10;

export class Stage {
  constructor(canvas, day = false, get = grab) {
    this.get = get; this.wait = {};
    const G = this.G = new GL(canvas, { uDay: day ? 1 : 0 }); this.canvas = canvas; this.post = new Post(G); mixer(G);
    this.pr = { bg: G.program(VS_FIT, FS_BG), fg: G.program(VS_FIT, FS_FG), spr: G.program(VS_FIT, FS_SPR), flame: G.program(VS_FIT, FS_FLAME), shade: G.program(VS_QUAD, FS_SHADE), lit: G.program(VS_FIT, FS_LIT), bulb: G.program(VS_FIT, FS_BULB), pool: G.program(VS_QUAD, FS_POOL), icon: G.program(VS_QUAD, FS_ICON) };
    this.black = G.texture(1, 1, { data: new Uint8Array([0, 0, 0, 255]) }); this.hdr = null; this.sets = {}; this.key = null; this.t = 0; this.shift = [0, 0];
  }

  bitmap(b, o = {}) { const { gl } = this.G; const t = this.G.image(b, { ...o, bitmap: true }); void gl; return t; }

  /** 화면 비율 하나의 판을 싣는다. 같은 판을 두 번 받지 않는다 */
  async load(key, base, tries = 4) { return this.sets[key] ?? (this.wait[key] ??= this.fetch(key, base, tries).finally(() => { delete this.wait[key]; })); }
  async fetch(key, base, tries) {
    const s = await this.get(`${base}/${key}.json`, 'json', tries), G = this.G, T = {}, { want, extra } = platesOf(s);
    const bits = await Promise.all([...want, ...extra].map((n) => loadBitmap(`${base}/${key}_${n}.webp`, this.get, tries).catch((e) => { if (e.status && (extra.includes(n) || n.endsWith('fire'))) return null; throw e; })));
    [...want, ...extra].forEach((n, i) => { T[n] = bits[i] ? G.image(bits[i], { flip: false, one: n === 'fg_alpha' }) : this.black; bits[i]?.close?.(); });
    s.T = T; s.cam = new Camera(s); s.lights = new Lights(G, s, { night: T.env_night, bulbs: T.env_bulbs, flame: T.env_flame, fire: T.env_fire });
    return (this.sets[key] = s);
  }

  use(key) {
    const was = this.lights; this.key = key; this.wide = key.endsWith('l'); this.s = this.sets[key]; this.white = this.s.skin === 'level'; this.front = this.white ? 0 : this.wide ? 0.12 : 0.45; this.bgTall = 1.3; this.cam = this.s.cam; this.lights = this.s.lights; if (was) { this.lights.k = was.k; this.lights.bulbK = was.bulbK; } this.panKey = null; const c = this.cam, P = this.s.pan;
    // 흰 부엌: 냄비의 왼쪽 위에 긴 창 하나가 비치도록, 되비친 눈길이 닿는 자리에 창을 둔다
    if ((this.lights.day = this.white)) { const S = [P.x - 0.17, P.y + 0.20, P.floor + 0.085], D = S.map((x, i) => x - c.pos[i]), t = (2.4 - S[2]) / -D[2]; this.lights.win = [S[0] + D[0] * t, S[1] + D[1] * t, 0.40, 0.13]; }
    this.rim = { cE: c.pos, cR: c.r, cU: c.u, cF: c.f, cK: [c.aspect / c.k, 1 / c.k], cRim: [P.x, P.y, P.floor + P.h + 0.006, P.top + 0.014], cOn: 1 };
  }

  /** 화면에 맞춘다. 지킬 네모(keep: 왼쪽, 아래, 오른쪽, 위)가 늘 보이도록 판을 키우거나 줄인다. */
  resize(w, h, dpr, keep = [0, 0, 1, 1], down = 0) {
    const W = Math.round(w * dpr), H = Math.round(h * dpr), { G, canvas } = this; if (canvas.width !== W || canvas.height !== H || !this.hdr) { canvas.width = W; canvas.height = H; G.freeTarget(this.hdr); this.hdr = G.target(W, H, { depth: true, samples: this.samples ?? 4 }); this.post.size(W, H); }
    const a = this.cam.aspect, view = w / h, kw = keep[2] - keep[0], kh = keep[3] - keep[1];
    // 판의 높이가 화면 높이의 몇 배인가. 화면을 채우되, 지킬 네모가 잘리면 채우기를 접고 가장자리를 밤으로 둔다
    const k = Math.min(Math.max(1, view / a), 1 / kh, view / (a * kw));
    const sx = (k * a) / view, sy = k; let ox = 0, oy = 0;
    const lo = (keep[1] * 2 - 1) * sy, hi = (keep[3] * 2 - 1) * sy; if (lo < -1) oy = -1 - lo; if (hi + oy > 1) oy = 1 - hi; if (sy >= 1) oy = Math.max(1 - sy, Math.min(sy - 1, oy));
    const l = (keep[0] * 2 - 1) * sx, r = (keep[2] * 2 - 1) * sx; if (l < -1) ox = -1 - l; if (r + ox > 1) ox = 1 - r; if (sx >= 1) ox = Math.max(1 - sx, Math.min(sx - 1, ox));
    const low = oy - 2 * down / h, E = this.edge = [((-1 - ox) / sx + 1) / 2, ((-1 - low) / sy + 1) / 2, ((1 - ox) / sx + 1) / 2, ((1 - low) / sy + 1) / 2]; this.over = Math.max(0, -E[0], E[2] - 1); this.out = 1 + this.over * 2;          // edge: 창의 네 끝이 판의 어디인가. over: 판 밖으로 옆에 남은 너비(판의 너비가 1), out: 창이 판보다 몇 배 넓은가
    this.base = [sx, sy, ox, low]; this.fit = [...this.base]; this.w = w; this.h = h; this.dpr = dpr; return this.fit;
  }

  /** 화면이 다가간다. k 배로, 세상 자리 at을 붙들고 */
  zoom(k, at) { const b = this.base; if (k <= 1.0005) { this.fit = b; return; } const [u, v] = this.cam.project(at), x = (u * 2 - 1) * b[0] + b[2], y = (v * 2 - 1) * b[1] + b[3]; const f = this.fit = [b[0] * k, b[1] * k, b[2] * k + x * (1 - k), b[3] * k + y * (1 - k)];
    // 다가가도 구운 그림의 가장자리 밖이 드러나지 않게 붙든다
    for (const i of [0, 1]) { f[i + 2] += Math.max(0, Math.min(1, b[i] + b[i + 2]) - f[i] - f[i + 2]); f[i + 2] -= Math.max(0, f[i + 2] - f[i] - Math.max(-1, b[i + 2] - b[i])); } }

  /** 세상 자리 → 화면 CSS 자리 */
  toScreen(p) { const [u, v] = this.cam.project(p), f = this.fit; return [((u * 2 - 1) * f[0] + f[2] + 1) * 0.5 * this.w, (1 - ((v * 2 - 1) * f[1] + f[3])) * 0.5 * this.h]; }
  /** 화면 CSS 자리 → 구운 판의 자리(0~1) */
  toPlate(x, y) { const f = this.fit; return [((x / this.w * 2 - 1 - f[2]) / f[0] + 1) / 2, ((1 - y / this.h * 2 - f[3]) / f[1] + 1) / 2]; }
  toPlateOf(p) { return this.cam.project(p); }
  /** 판의 높이(0 아래, 1 위) → 화면 CSS 높이 */
  rowY(v) { return (1 - ((v * 2 - 1) * this.fit[1] + this.fit[3])) * 0.5 * this.h; }
  onPlane(x, y, z) { return this.cam.onPlane(...this.toPlate(x, y), z); }
  /** 그 자리에서 길이 1이 화면에서 몇 px인가 */
  px(p) { return this.cam.scaleAt(p) * this.fit[1] * this.h; }

  begin(dt) { const { G, s } = this, { gl } = G; this.t += dt; this.light = this.lights.update(this.cam.pos); G.to(this.hdr); if (this.white) gl.clearColor(0.66, 0.66, 0.66, 1); else gl.clearColor(0.0012, 0.0018, 0.004, 1); gl.clearDepth(1); gl.depthMask(true); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.disable(gl.DEPTH_TEST); void s; }

  ks() { const k = this.lights.k; return GROUPS.map((g) => k[g]); }

  drawBack() { const { G, s, pr, fit } = this, { gl } = G, E = this.reach(), low = s.bgBottom ?? 0.55, tall = Math.max(this.bgTall, (E[3] - low) / (1 - low)); gl.disable(gl.BLEND); G.blit(pr.bg, { uA: s.T.bg_night, uM: s.max.bg_night, uK: this.white ? this.lights.k.bulbs * 0.62 + this.lights.k.night * 0.38 : this.lights.k.night, uTall: tall, uDark: this.white ? 1 : DARK, uSpan: [E[0], E[2]], uBox: [E[0], low, E[2], low + (1 - low) * tall], uFit: fit, uShift: this.shift }); }

  /** 그림을 그릴 네모: 판과 창을 모두 덮는다 */
  reach() { const E = this.edge; return [Math.min(0, E[0]), Math.min(0, E[1]), Math.max(1, E[2]), Math.max(1.12, E[3])]; }

  drawFront() { const { G, s, pr, fit } = this, { gl } = G, T = s.T, m = s.max, E = this.reach(); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); G.blit(pr.fg, { uA: T.fg_night, uB: T.fg_bulbs, uC: T.fg_flame, uD: T.fg_fire, uAl: T.fg_alpha, uM: [m.fg_night, m.fg_bulbs, m.fg_flame, m.fg_fire], uK: this.ks(), uTo: s.alphaTo, uFront: this.front, uDark: this.white ? 1 : DARK, uCrop: [E[0], E[1], E[2] - E[0], E[3] - E[1]], uBox: E, uFit: fit }); }

  /** 냄비 둘레의 판만 작은 그림판에 풀어 둔다. 맑은 국물 밑으로 바닥이 비쳐 보이는 데 쓴다 */
  panPlate(box) {
    const { G, s, pr } = this, { gl } = G, key = this.ks().map((x) => x.toFixed(2)).join() + this.key; this.pan ??= G.target(512, 320, { format: 'rgba16f' }); this.panBox = [box[0], box[1], box[2] - box[0], box[3] - box[1]]; if (this.panKey === key) return this.pan; this.panKey = key;
    const T = s.T, m = s.max; G.to(this.pan); gl.disable(gl.BLEND); G.blit(pr.fg, { uA: T.fg_night, uB: T.fg_bulbs, uC: T.fg_flame, uD: T.fg_fire, uAl: T.fg_alpha, uM: [m.fg_night, m.fg_bulbs, m.fg_flame, m.fg_fire], uK: this.ks(), uTo: s.alphaTo, uFront: 0, uDark: 1, uCrop: this.panBox, uBox: [0, 0, 1, 1], uFit: [1, 1, 0, 0] }); return this.pan;
  }

  /** 구운 작은 조각 하나. shift는 판 위에서 옮긴 만큼 */
  sprite(kind, box, meta, { i = 0, shift = [0, 0], fade = 1, rim = false } = {}) {
    const { G, pr, s, fit } = this, { gl } = G, k = this.lights.k, g = ['night', 'bulbs', 'flame'], t = g.map((x) => s.T[`${kind}_${x}`] ?? this.black), m = g.map((x) => meta[x]?.max ?? 0); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    G.blit(pr.spr, { uA: t[0], uB: t[1], uC: t[2], uM: m, uK: g.map((x) => k[x]), uI: i, uN: meta.night.n, uFade: fade, ...(rim ? this.rim : { cOn: 0 }), uBox: [box[0] + shift[0], box[1] + shift[1], box[2] + shift[0], box[3] + shift[1]], uFit: fit });
  }

  /** 판의 네모 자리에 불빛을 더한다(통, 물컵, 손잡이를 짚어 줄 때) */
  spot(box, k) { const { G, s, pr, fit } = this, { gl } = G; if (k <= 0.01) return; gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); G.blitBox(pr.lit, { uB: s.T.fg_bulbs, uM: s.max.fg_bulbs, uK: k, uBox: box, uFit: fit }); }

  /** 매달린 알전구의 빛. 화면에 보이는 둘만 */
  glow() {
    const { G, s, pr, fit, cam } = this, { gl } = G, L = this.lights; if (this.white) return; gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    s.bulbs.slice(0, 2).forEach((b, i) => { const k = L.k.bulbs / 1.42 * L.bulbK[i]; if (k < 0.01) return; const p = cam.project(b.at), h = cam.scaleAt(b.at) * 0.074, w = h / cam.aspect; G.blit(pr.bulb, { uB: s.T.fg_bulbs, uK: k, uC: [p[0], p[1]], uR: [w, h], uBox: [p[0] - w * 7, p[1] - h * 7, p[0] + w * 7, p[1] + h * 7], uFit: fit }); });
  }

  knob(turn) { const { s } = this; if (!s.knobS) return; const x = Math.max(0, Math.min(6, turn / 15)), a = Math.round(x); this.sprite('knob', s.knobBox, s.knobS, { i: a }); }

  flames(k) { const { s, G, pr, fit } = this, { gl } = G; if (!s.flameS || k <= 0.01) return; const f = this.t * 13, a = Math.floor(f) % 8, b = (a + 1) % 8; gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); G.blit(pr.flame, { uA: s.T.flames, uM: s.flameS.max, uK: k, uN: 8, uF: [a, b, f % 1], uBox: s.flameBox, uFit: fit }); }

  /** 바닥 위의 부드러운 그늘. at 가운데, rx·ry 반지름 */
  shade(at, rx, ry, a, { rot = 0, soft = 0.1, wall = false } = {}) { const { G, pr, cam, fit } = this, { gl } = G, c = Math.cos(rot), q = Math.sin(rot); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); G.use(pr.shade, { uVP: cam.vp, uFit: fit, uO: at, uX: wall ? [c * rx, 0, q * rx] : [c * rx, q * rx, 0], uY: wall ? [-q * ry, 0, c * ry] : [-q * ry, c * ry, 0], uA: a, uSoft: soft }); gl.bindVertexArray(G.quad); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }

  /** 상판에 찍힌 불꽃 표시 */
  icon(at, r, col) { const { G, pr, cam, fit } = this, { gl } = G; gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); G.use(pr.icon, { uVP: cam.vp, uFit: fit, uO: at, uX: [r, 0, 0], uY: [0, r * 1.42, 0], uCol: col }); gl.bindVertexArray(G.quad); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }

  /** 컵 속의 국물. at 컵 바닥 가운데, level 찬 높이(0~1) */
  pool(at, level, col) { const { G, pr, cam, fit, lights } = this, { gl } = G, z = 0.03 + 0.125 * level, r = 0.100 + 0.026 * level; gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); G.use(pr.pool, { uVP: cam.vp, uFit: fit, uO: [at[0], at[1], at[2] + z], uX: [r, 0, 0], uY: [0, r, 0], uCol: col, uEye: cam.pos, uMouth: [at[0], at[1], at[2] + 0.1885], uR: 0.1335, uK: 0.35 + 0.65 * lights.k.bulbs }); gl.bindVertexArray(G.quad); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }

  end(o = {}) { this.G.resolve(this.hdr); this.post.run(this.hdr, { t: this.t, ...o }); }
}
