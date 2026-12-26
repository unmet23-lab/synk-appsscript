// 차. 칠에는 지나가는 등불이 진짜로 비쳐, 달리면 빛이 몸 위를 앞에서 뒤로 흐른다.
import { mesh, program, texture } from './gl.mjs';
import { LAMP } from './light.mjs';

// 재질: 0 칠, 1 크롬, 2 고무, 3 펠트, 4 나무, 5 앞등, 6 뒷등, 7 유리, 8 이름판, 9 크림빛 고무
const VS = `
layout(location=0) in vec4 aP; layout(location=1) in vec4 aN; layout(location=2) in vec4 aM;   // aM: 재질, 그늘(0..255), 색 번호, 움직이는 뼈
uniform mat4 uAt; uniform vec4 uPose, uSway; uniform float uScale;   // uPose: 꺾은 바퀴, 구른 각, 위아래, 옆 쏠림  uSway: 앞뒤 끄덕임, 안테나, 크기
out vec3 vP, vN, vL; flat out int vM; out float vA; flat out float vT;
vec2 spin(vec2 p, float a) { float c = cos(a), s = sin(a); return vec2(p.x * c - p.y * s, p.x * s + p.y * c); }
void main() {
  vec3 p = aP.xyz * uScale, n = aN.xyz; vL = p; vM = int(aM.x + .5); vA = aM.y / 255.; vT = aM.z; int b = int(aM.w + .5);
  if (b > 0 && b < 5) {
    vec3 c = vec3((b == 1 || b == 3 ? -1. : 1.) * (b < 3 ? .80 : .82), .36, b < 3 ? -1.10 : 1.10); p -= c;
    p.yz = spin(p.yz, -uPose.y); n.yz = spin(n.yz, -uPose.y); if (b < 3) { p.xz = spin(p.xz, uPose.x); n.xz = spin(n.xz, uPose.x); } p += c;
  } else {
    if (b == 5) { float k = max(p.y - .8, 0.); p.x += uSway.y * k * k; }
    p.y += uPose.z + uPose.w * p.x * .34 + uSway.x * p.z * (p.z < 0. ? .62 : .20);          // 튀어 나갈 때는 코가 번쩍 들리고 꽁무니는 살짝만 주저앉는다
     p.x += uPose.w * p.y * .32; n = normalize(n + vec3(-uPose.w * .3, 0., 0.));
  }
  vec4 w = uAt * vec4(p, 1.); vP = w.xyz; vN = mat3(uAt) * n; gl_Position = uVP * w;
}`;
/** 칠에 비치는 거리(street)와 몸에 닿는 빛(around). 차에 탄 것도 이 빛을 받으면 같은 거리에 앉아 보인다 */
export const STREET = `
uniform vec4 uHere, uGo; uniform float uStop;   // uHere, uGo: 이 차의 자리와 보는 쪽
/** 겉에서 튕긴 눈길이 등불 줄에 닿는 자리. 등불은 도톰한 한지 등이라 비친 모습도 동그랗다 */
vec3 street(vec3 p, vec3 r, float rough) {
  float dn = smoothstep(.02, -.02, r.y), here = lit(uHere.w); r.y = abs(r.y); rough += dn * .06;          // 아래를 보는 겉에는 젖은 길에 한 번 비친 거리가 다시 비친다
  vec3 c = skyAt(r) * (1.5 + 1.2 * smoothstep(.2, .9, r.y)) + mix(vec3(.030, .042, .075), vec3(.30, .20, .13), min(here, 1.)) * exp(-sq((r.y - .055) / (.050 + rough * .3)));          // 지평선에 낀 도시의 불빛 한 줄
  vec2 f = uGo.xz, q = vec2(-f.y, f.x); float up = max(r.y, .02), t = (${(LAMP.high + 0.28).toFixed(2)} - (p.y - uHere.y)) / up;
  vec2 h = p.xz - uHere.xz + r.xz * t; float x = dot(h, q), z = dot(h, f) + uHere.w, far = exp(-t * .030);
  for (int k = 0; k < 2; k++) {
    float side = k == 0 ? -1. : 1., ph = k == 0 ? 0. : ${LAMP.gap / 2}.; float i = floor((z - ph) / ${LAMP.gap}. + .5) * ${LAMP.gap}. + ph; vec2 d = vec2(x - side * ${LAMP.reach}, (z - i) * .72); float w = .50 + rough * 3.4 + t * .015, e = dot(d, d) / (w * w);
    c += uWarm.rgb * lit(i) * (exp(-e * e) * mix(.7, 5.2, uHigh.w) / (1. + rough * 22.) + exp(-e * .22) * .22) * far;          // 움직임을 줄이면(uHigh.w 0) 등불이 또렷이 맺혀 스치지 않고 뭉근하게만 비친다
  }
  // 옆으로 비치는 거리: 창불의 띠와 지붕 선
  float e = asin(clamp(r.y, -1., 1.)), sd = abs(dot(r.xz, q)), s = uHere.w + dot(r.xz, f) / max(sd, .12) * 9.7, cell = floor(s / 9.), win = smoothstep(.16, .22, fract(s / 9.)) * smoothstep(.78, .70, fract(s / 9.));
  c += vec3(1., .60, .30) * lit(s) * win * exp(-sq((e - .17) / (.10 + rough * .5))) * smoothstep(.10, .45, sd) * (1.05 / (1. + rough * 3.)) * (.6 + .6 * hash1(cell));
  return mix(c, c * (.10 + .34 * smoothstep(.02, .55, r.y)) + vec3(.004, .005, .008), dn);
}
vec3 around(vec3 p, vec3 n) {
  vec3 L = uMoon.rgb * uMoon.w * (.34 + .66 * max(n.y * .8 + .2, 0.)); vec2 f = uGo.xz, q = vec2(-f.y, f.x);
  for (int k = -1; k < 2; k++) for (int j = 0; j < 2; j++) {
    float side = j == 0 ? -1. : 1., ph = j == 0 ? 0. : ${LAMP.gap / 2}., i = (floor((uHere.w - ph) / ${LAMP.gap}. + .5) + float(k)) * ${LAMP.gap}. + ph;
    vec2 xz = uHere.xz + f * (i - uHere.w) + q * (side * ${LAMP.reach}); vec3 l = vec3(xz.x, uHere.y + ${(LAMP.high + 0.2).toFixed(2)}, xz.y) - p; float r2 = dot(l, l); l /= sqrt(r2);
    L += uWarm.rgb * uWarm.w * lit(i) * max(dot(n, l) * .82 + .18, 0.) * mix(17. / (r2 + 60.), 10. / (r2 + 7.), uHigh.w);
  }
  L += vec3(1., .62, .34) * lit(uHere.w) * .12 * (1.1 - n.y * .6);
  float bk = max(dot(n, vec3(-f.x, 0., -f.y)), 0.); return L + RED(vec3(1., .12, .05), uHere.w) * uStop * .02 * bk;
}
`;
const FS = `
in vec3 vP, vN, vL; flat in int vM; in float vA; flat in float vT; out vec4 o;
uniform sampler2D tFelt, tName; uniform vec3 uPaint, uTrim, uCloth; uniform float uGhost;
${STREET}
#ifdef NOIR
uniform mat4 uAt; uniform float uGlow;          // 운전석의 젤리가 켜진 정도
/** 젤리의 불이 반질한 칠에 맺힌 모습과, 가까운 데에 번진 빛 */
vec3 heart(vec3 r, vec3 n) { vec3 d = vec3(0., 1.18, .16) - vL, q = transpose(mat3(uAt)) * r; float along = dot(d, q), miss = dot(d, d) - along * along, near_ = max(dot(normalize(d), transpose(mat3(uAt)) * n) * .7 + .3, 0.) / (1. + dot(d, d) * 5.); return vec3(.991, .631, .020) * uGlow * vec3(step(0., along) * exp(-miss * miss / .040), near_, 0.).x + vec3(.991, .631, .020) * uGlow * near_ * .06; }
#endif
void main() {
  vec3 N = normalize(vN), V = normalize(uEye.xyz - vP); if (dot(N, V) < 0. && vM != 7) N = -N; vec3 R = reflect(-V, N); float nv = clamp(dot(N, V), 0., 1.), ao = vA, one = 1.; vec3 c;
  vec3 A = around(vP, N) * ao; float F = .045 + .955 * pow(1. - nv, 5.);
  if (vM == 0) {
    float aa = fwidth(vL.x), sx = abs(vL.x), band = smoothstep(.088 + aa, .088 - aa, sx), pin = smoothstep(.011 + aa, .011 - aa, abs(sx - .112)); if (vL.y < .40) band = pin = 0.;          // 코에서 꼬리까지 크림색 한 줄과 가는 줄 둘
    vec3 p = mix(uPaint, uTrim, max(band, pin)); vec3 deep = p * (.75 + .5 * nv);                       // 두껍게 올린 에나멜: 정면은 깊고 가장자리는 하늘이 비친다
    c = deep * A + street(vP, R, .02) * (F * 1.55 + .040) * mix(.35, 1., ao) + street(vP, normalize(R + N * .35), .45) * p * .55 * ao;
    float mo = max(dot(R, normalize(vec3(.40, .40, -.82))), 0.); c += uMoon.rgb * (pow(mo, 120.) * 1.6 + pow(mo, 14.) * .055) * ao;                          // 도톰한 칠 위에 달이 맺힌다
  }
  else if (vM == 1) c = street(vP, R, .05) * vec3(.95, .93, .90) * 1.15 * mix(.25, 1., ao) + A * .05;
  else if (vM == 2) c = vec3(.016, .017, .022) * A * 2.2 + street(vP, R, .5) * .018 * ao;
  else if (vM == 9) c = vec3(.62, .55, .43) * A * .9;
  else if (vM == 3) { float t = texture(tFelt, vL.xz * 1.3 + vL.y).r; c = uCloth * (.5 + .8 * t) * A + uCloth * A * pow(1. - nv, 3.) * .5; }
  else if (vM == 4) { float g = .5 + .5 * sin(vL.x * 60. + sin(vL.y * 21.) * 2.); c = ALB(mix(vec3(.24, .12, .05), vec3(.38, .21, .09), g)) * A + street(vP, R, .25) * .04; }
  else if (vM == 5) { float r = length(vec2(abs(vL.x) - .645, vL.y - .615)) / .14, rib = .5 + .5 * cos(vL.x * 130.); c = ALB(mix(vec3(1., .60, .26), vec3(1., .90, .70), smoothstep(1., .15, r))) * (.30 + .16 * rib + 2.1 * exp(-r * r * 5.)) * (.4 + .6 * uGo.w) + street(vP, R, .04) * F; }      // 골이 진 앞등 유리
  else if (vM == 6) c = RED(vec3(1., .065, .03), uHere.w) * (.42 + uStop * 2.6 + .5 * pow(nv, 3.)) + street(vP, R, .05) * F;
  else if (vM == 8) { vec2 u = vL.xy - vec2(0., .56); float edge = smoothstep(.215, .222, abs(u.x)) + smoothstep(.066, .073, abs(u.y)); float ink = texture(tName, vec2(.5 + u.x / .43, .5 + u.y / .132)).r; c = ALB(mix(vec3(.86, .80, .66), vec3(.05, .07, .16), clamp(ink + edge * .85, 0., 1.))) * (A * 1.1 + uWarm.rgb * .16); }
  else { c = street(vP, R, .03) * (F * 1.6 + .01); one = clamp(F * 1.1 + dot(c, vec3(.4)) * .8, 0., .85); c /= max(one, .08); }
  if (uGhost > 0.) {                                                  // 지난번의 나: 살을 대고 한지를 바른 자동차 등. 속불이 아래에서 비치고 가장자리는 종이가 겹쳐 진하다
    float e = pow(1. - nv, 1.6), t = texture(tFelt, vL.xz * .9 + vL.y * .7).r, rib = smoothstep(.10, .05, abs(fract(vL.z * 2.6 + .5) - .5)) * step(.42, vL.y), q = length((vL - vec3(0., .50, .2)) * vec3(.80, 1.2, .30)), in_ = exp(-q * q * 1.1);
#ifdef NOIR
    // 흑백의 밤에서는 속이 비치는 유리다. 노랑은 지금 달리는 나의 것이다
    float edge = pow(1. - nv, 1.7); c = vec3(.96, .95, .92) * (.22 + .95 * edge + .45 * in_ * in_ * t) + (vM == 6 ? vec3(.5) : vec3(0.)); if (vM == 2) c *= .35;
    o = vec4(grade(c), uGhost * clamp(.16 + .22 * in_ + .85 * edge + (vM == 6 ? .35 : 0.), 0., 1.)); return;
#else
    c = mix(vec3(1., .26, .045), vec3(1., .56, .19), in_) * (.24 + 1.02 * in_) * (.70 + .55 * t) * (1. - .40 * rib) * (1. - .30 * e) + (vM == 6 ? vec3(.8, .06, .03) : vec3(0.)); if (vM == 2) c *= .22;
    o = vec4(grade(c), clamp(uGhost * 1.02 + (hash(gl_FragCoord.xy) - .5) * .10, 0., 1.)); return;
#endif
  }
#ifdef NOIR
  if (vM != 7) c += heart(R, N) * (vM == 0 ? F * 2.2 + .10 : vM == 1 ? .8 : vM == 3 ? .35 : .06) * ao;
#endif
  gDeep = within(uHere.w); o = vec4(grade(mist(c, vP, lit(uHere.w))), one);
}`;

const PIVOT = { L: -0.38, R: 0.39, y: 0.64, z: 0.18 };          // 두 자리의 가운데

/** 이름판의 글자를 그림으로 만든다. 글꼴이 늦게 오면 다시 부른다. */
export function nameplate(gl, text, font = 'sans-serif') {
  const c = new OffscreenCanvas(256, 80), x = c.getContext('2d', { willReadFrequently: true }); x.fillStyle = '#000'; x.fillRect(0, 0, 256, 80); x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = `800 54px ${font}`; x.fillText(text, 128, 43); return texture(gl, c, { wrap: 'clamp' });
}

/** 모형의 꼭짓점을 grain(미터)만 한 칸마다 하나로 묶어 더 성기게 한다. 꼭짓점은 그대로 두고 잇는 차례만 새로 적는다 */
function coarse(d, grain) {
  const seat = new Map(), to = Array.from({ length: d.P.length / 4 }, (_, i) => { const key = [0, 1, 2].map((k) => Math.round(((d.P[i * 4 + k] / 32767) * d.scale) / grain)).join() + d.M.subarray(i * 4, i * 4 + 1); return seat.get(key) ?? (seat.set(key, i), i); }), I = [], had = new Set();
  for (let i = 0; i < d.I.length; i += 3) { const [a, b, c] = [to[d.I[i]], to[d.I[i + 1]], to[d.I[i + 2]]], key = [a, b, c].sort((x, y) => x - y).join(); if (a === b || b === c || a === c || had.has(key)) continue; had.add(key); I.push(a, b, c); }
  return { ...d, I };
}
/** bare면 안테나를 뗀다(글자가 새겨지는 젤리 앞을 가로지른다). grain을 주면 아주 먼 차가 쓸 모형을 하나 더 만든다 */
export function car(gl, head, d, less, least = less, { bare = false, grain = 0 } = {}) {
  const prog = program(gl, head, VS, FS, '차'), at = new Float32Array(16);
  const shape = (d) => { const solid = [], glass = []; for (let i = 0; i < d.I.length; i += 3) if (!bare || d.M[d.I[i] * 4 + 3] !== 5) (d.M[d.I[i] * 4] === 7 ? glass : solid).push(d.I[i], d.I[i + 1], d.I[i + 2]); return { solid: solid.length, glass: glass.length, m: mesh(gl, { attrs: { p: { at: 0, size: 4, data: d.P, norm: true }, n: { at: 1, size: 4, data: d.N, norm: true }, m: { at: 2, size: 4, data: d.M } }, index: Uint16Array.from([...solid, ...glass]) }) }; };
  const full = shape(d), thin = shape(less), dot = least === less ? thin : shape(least), rough = grain ? coarse(least, grain) : least, mote = grain ? shape(rough) : dot, pick = (o) => (o.mote ? mote : o.dot ? dot : o.far ? thin : full);          // 멀리 있는 차는 성긴 모형으로 그린다
  const aim = (P, yaw, lift = 0, into = at) => { const a = P.th + yaw, c = Math.cos(a), s = Math.sin(a); into.set([c, 0, s, 0, s * P.slope * -1, 1, c * P.slope, 0, -s, -P.slope, c, 0, P.x, P.y + lift, P.z, 1]); return into; };
  const values = (o) => ({ uAt: o.at ?? at, uHere: o.here, uGo: o.go, uStop: o.stop, uGhost: o.ghost ?? 0, uScale: d.scale, uPose: [o.steer, o.roll, o.lift, o.lean], uSway: [o.nod, o.sway, 0, 0], uPaint: o.paint ?? [0.008, 0.105, 0.120], uTrim: o.trim ?? [0.75, 0.68, 0.52], uCloth: o.cloth ?? [0.70, 0.60, 0.44], tFelt: o.felt, ...(o.name ? { tName: o.name } : {}), ...(o.glow === undefined ? {} : { uGlow: o.glow }), uLit: o.lit });
  return {
    at, PIVOT, aim, cost: { thin: less.I.length / 3, dot: least.I.length / 3, mote: rough.I.length / 3 },          // 친구 차 한 대를 그리는 세모의 수
    seat(side, M = at) { const x = side < 0 ? PIVOT.L : PIVOT.R; return [0, 1, 2].map((k) => M[k] * x + M[4 + k] * PIVOT.y + M[8 + k] * PIVOT.z + M[12 + k]); },
    draw(o) { const q = pick(o); prog.use(values(o)); q.m.draw(0, 0, q.solid); },
    glass(o) { const q = pick(o); prog.use(values(o)); q.m.draw(0, q.solid, q.glass); },
  };
}
