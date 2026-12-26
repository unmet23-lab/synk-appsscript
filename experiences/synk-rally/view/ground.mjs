// 길바닥. 한 바퀴를 한 장의 띠로 지어 놓고 보이는 만큼만 그린다. 젖은 비침, 등불 웅덩이, 실땀 차선이 여기서 나온다.
import { mesh, program } from './gl.mjs';
import { LAMP } from './light.mjs';

// 길의 자른 면: 옆 거리와 높이, 재질(0 길, 1 연석, 2 보도, 3 땅, 4 다리 옆면)
const WAY = [[-9.4, .3, 2], [-6.52, .3, 2], [-6.44, .36, 1], [-6.26, .47, 1], [-6.0, .47, 1], [-5.8, .34, 1], [-5.72, 0, 1], [-5.72, 0, 0], [0, .05, 0], [5.72, 0, 0], [5.72, 0, 1], [5.8, .34, 1], [6.0, .47, 1], [6.26, .47, 1], [6.44, .36, 1], [6.52, .3, 2], [9.4, .3, 2]];
const LAND = [[-30, -1.2, 3], [-13, .1, 3], ...WAY, [13, .1, 3], [30, -1.2, 3]], DECK = [[-9.2, -2.2, 4], [-9.62, .28, 4], ...WAY, [9.62, .28, 4], [9.2, -2.2, 4]];

const VS = `
layout(location=0) in vec4 aPos;   // 세상 자리, w 재질
layout(location=1) in vec4 aWay;   // s, x, 앞쪽 방향(x, z)
out vec3 vP; out vec4 vW; out float vM;
void main() { vP = aPos.xyz; vW = aWay; vM = aPos.w; gl_Position = uVP * vec4(aPos.xyz, 1.); }`;

const FS = `
in vec3 vP; in vec4 vW; in float vM; out vec4 o;
uniform sampler2D tRefl, tFelt; uniform float uLanes, uRail; uniform vec4 uShade[6];   // uRail: 가로지르는 철길의 자리  uShade: 길 위에 있는 것의 그늘(자리 x, z, 반지름, 세기)
float cell(ivec2 p) { uint h = uint(p.x) * 374761393u + uint(p.y) * 668265263u; h = (h ^ (h >> 13u)) * 1274126177u; return float((h ^ (h >> 16u)) & 65535u) / 65535.; }   // 정수로 셈해야 먼 거리에서도 칸과 칸이 이어진다
float vn(vec2 p) { vec2 i = floor(p), f = p - i; ivec2 q = ivec2(i); f = f * f * (3. - 2. * f); return mix(mix(cell(q), cell(q + ivec2(1, 0)), f.x), mix(cell(q + ivec2(0, 1)), cell(q + ivec2(1, 1)), f.x), f.y); }
#ifdef NOIR
uniform vec4 uMarks[8], uPuddle;   // uMarks: 길에 켜지는 표시(자리, 꼴, 쪽, 켜는 자리)  uPuddle: 길을 덮은 고인 물(자리 s, x, 크기, 물결)
float band(float d, float w, float aa) { return smoothstep(w + aa, w - aa, d); }
/** 길에 비추는 큰 표시. 1 왼쪽이나 오른쪽 화살표, 2 천천히(가로줄 넷), 3 빨리(앞으로 난 꺾쇠), 4 횡단보도. 낮은 눈에서도 읽히게 화살표와 꺾쇠는 진짜 길 표시처럼 앞뒤로 길게 늘인다 */
float stampAt(vec2 p, vec4 k, vec2 aa) {
  vec2 q = vec2(p.x, p.y - k.x); float kind = k.y;
  if (kind < 1.5) {
    q = vec2(q.x * k.z + .55, q.y / 2.7); vec2 e = vec2(aa.x, aa.y / 2.7), c = clamp(dot(q - vec2(0., .1), vec2(.68, .62)) / .8468, 0., 1.) * vec2(.68, .62) + vec2(0., .1), h = q - vec2(1.86, .92); float m = max(e.x, e.y * .6), along = dot(h, vec2(.985, .172)), side = abs(dot(h, vec2(-.172, .985)));
    return max(max(band(abs(q.x), .17, e.x) * smoothstep(-1.9 - e.y, -1.9 + e.y, q.y) * step(q.y, .1), band(length(q - c), .17, m)), smoothstep(m, -m, max(max(along, -along - 1.02), (side + along * .62) * .85)));
  }
  if (kind < 2.5) { float r = 0.; for (int i = 0; i < 4; i++) r = max(r, band(abs(q.y - float(i) * (1.7 - float(i) * .16)), .27, aa.y)); return r * band(abs(q.x), 2.3, aa.x); }
  if (kind < 3.5) { float r = 0.; for (int i = 0; i < 3; i++) r = max(r, band(abs(q.y - float(i) * 3.4 + abs(q.x) * 1.9), .55, aa.y + aa.x)); return r * band(abs(q.x), 1.5, aa.x); }
  return band(abs(q.y), 1.9, aa.y) * smoothstep(.0, .05, abs(fract(q.x / 1.24 + .5) - .5) * 1.24 - .31) * band(abs(q.x), 5.2, aa.x);
}
#endif
/** 한쪽 가로등 두 개가 바닥에 만드는 빛 웅덩이 */
float pools(float s, float x, float side, float ph) {
  float a = floor((s - ph) / ${LAMP.gap}.) * ${LAMP.gap}. + ph, e = 0.;
  for (int k = 0; k < 2; k++) { float q = a + float(k) * ${LAMP.gap}.; vec2 d = vec2(x - side * ${LAMP.reach}, s - q); float r = 1. + dot(d, d) / ${(LAMP.high * LAMP.high * 0.62).toFixed(2)}; e += lit(q) / (r * sqrt(r)); }
  return e;
}
#ifdef NOIR
#define ROUGH 2.7          // 노란 불 하나만 비치는 흑백의 길에서는 결의 점이 모래처럼 튀어 보여, 더 부드럽게 읽는다
#else
#define ROUGH 1.5
#endif
/** 비침. 물이 고인 데는 거울처럼 또렷하고, 거친 데는 세로로 길게 번진다 */
vec3 mirror(vec2 uv, vec2 bend, float calm, float grain) {
  float j = grain, spread = mix(.120, .030, calm); vec3 a = vec3(0.); float w = 0.;
  for (int i = 0; i < 6; i++) { float t = (float(i) + j) / 3. - 1., g = exp(-t * t * 1.8); vec3 q = textureLod(tRefl, uv + bend + vec2(bend.x * t, t * spread - spread * .25), mix(ROUGH, 1.0, calm)).rgb; a += q * q * g; w += g; }
  return a / w * 4.;
}
void main() {
  float s = vW.x, x = vW.y, ax = abs(x), on = lit(s), deep = within(s); vec2 f = vW.zw, r = vec2(-f.y, f.x);
  vec3 N = vec3(0., 1., 0.); int m = int(vM + .5);
  vec4 felt = texture(tFelt, vec2(x, s) * .40), wide = texture(tFelt, vec2(x, s) * .043 + .37);
  vec2 g = (felt.gb - .5) * 2.;
  vec3 alb; float wet = 0., calm = 0., pool = 0., shine_ = 0., print = 0.;
  if (m == 0) {
    alb = vec3(.022, .026, .046) * (.55 + .90 * felt.r) * (.80 + .40 * wide.r);
    // 실땀: 가운데 점선과 가장자리 한 줄, 그리고 숫자를 말할 때의 세 자리
    float u = fract(s / 3.2), dash = smoothstep(.0, .03, u) * smoothstep(.56, .53, u);
    float c = smoothstep(.13, .09, abs(x - .0)) * dash, e = smoothstep(.075, .05, abs(ax - 5.25)) * (smoothstep(.0, .05, fract(s / .9)) * smoothstep(.72, .66, fract(s / .9)));
    float l = (smoothstep(.06, .04, abs(ax - 2.55)) + smoothstep(.06, .04, abs(ax - 4.1))) * smoothstep(.0, .05, fract(s / .7)) * smoothstep(.45, .4, fract(s / .7)) * uLanes;
    float th = max(max(c, e), l * .8), ply = .5 + .5 * sin((s * 14. + x * 26.)); alb = mix(alb, vec3(.62, .55, .42) * (.62 + .5 * ply), th);
    float pud = vn(vec2(x * .40 + 3., s * .13)) * .62 + vn(vec2(x * 1.05, s * .42)) * .30 + (felt.r - .5) * .11; calm = smoothstep(.44, .64, pud) * (1. - deep);   // 고인 물: 길을 따라 길쭉하고 가장자리가 무르다. 굴속에는 비가 들지 않아 고이지 않는다
    vec2 rip = vec2(0.);
#ifdef NOIR
    { vec2 aa = vec2(fwidth(x), fwidth(s)) * .75 + .012; for (int i = 0; i < 8; i++) if (uMarks[i].w > .01 && abs(s - uMarks[i].x - 1.) < 10.) { float a = stampAt(vec2(x, s), uMarks[i], aa); if (uMarks[i].y > 3.5) { alb = mix(alb, vec3(.55) * (.45 + .7 * felt.r), a * .9); th = max(th, a); } else print = max(print, a * smoothstep(.15, .85, lit(uMarks[i].w))); } }          // 횡단보도는 늘 칠해져 있고, 나머지는 그 문장을 알아들어야 켜진다. 앞 문장을 놓쳐 어두운 길에서도 표시는 스스로 빛난다
    if (uPuddle.w > 0.) { vec2 d = vec2((x - uPuddle.y) / 4.5, (s - uPuddle.x) / uPuddle.z); float e = length(d) + (vn(vec2(x, s) * .7 + 3.) - .5) * .42 + (vn(vec2(x, s) * 2.1) - .5) * .12, t = uEye.w, u = vn(vec2(x * 1.1 + t * .5, s * 2.6 - t * .8)), w = vn(vec2(x * 2.7 - t * .7, s * 6.4 - t * 1.3)); pool = smoothstep(1.02, .96, e); calm = max(calm, pool); th *= 1. - pool; rip = (vec2(u, w) - .5) * (.030 + .050 * uPuddle.w) * pool; alb = mix(alb, vec3(.004), pool); shine_ = smoothstep(.58, .74, u * .55 + w * .45) + .55 * smoothstep(.90, 1.0, e); }          // 바람이 지난 잔물결에 달빛이 가로로 반짝이고, 가장자리에는 빛이 한 줄 맺힌다
#endif
    wet = uAir.z * mix(.62, 1., calm) * (1. - th * .6); float k = mix(.105, .014, calm), near = smoothstep(16., 5., length(uEye.xyz - vP));
    // 지나온 바퀴 자국: 물이 밀려나 결이 눌리고, 미끄러진 데는 검게 짓눌린다
    if (s < uCar.w - .7 && s > uCar.w - 60.) { vec4 T = texture(uLit, vec2((s * .5 + .5) / 4096., .5)); float tx = ((T.g * 255. + T.a * .99609375) / 256. - .5) * 16., q = abs(abs(x - tx) - .81), old = smoothstep(60., 14., uCar.w - s), tr = smoothstep(.115, .080, q) * old, tread = mix(1., .55 + .45 * smoothstep(.30, .42, abs(fract(s * 3.4 + q * 2.2) - .5)), near), sk = tr * smoothstep(.05, .5, T.b); alb *= 1. - .24 * tr * tread * (1. - calm) - .50 * sk * tread; wet *= 1. - .26 * tr * tread - .24 * sk; k *= 1. - .6 * tr; }
    k *= 1. - .45 * near;
    { vec2 e = g * k + rip; N = normalize(vec3(e.x * r.x + e.y * f.x, 1., e.x * r.y + e.y * f.y)); } alb *= mix(.92, .48, calm);
  } else if (m == 1) {
    // 꼰 실 연석: 산호빛과 크림빛 두 가닥이 돌아간다
    float side = sign(x), t = (ax - 6.12) * 2.4, tw = s * 1.55 + t * 1.25, k = fract(tw); float ply = abs(k - .5) * 2.;
    alb = mix(vec3(.56, .13, .085), vec3(.70, .62, .47), smoothstep(.47, .53, fract(tw * .5))) * (.55 + .6 * felt.r) * mix(.42, 1.12, smoothstep(.0, .38, ply < .5 ? k : 1. - k));
    N = normalize(vec3(r.x * t * .9 * side, .75, r.y * t * .9 * side) + vec3(f.x, 0., f.y) * (k - .5) * .9);
    wet = uAir.z * .10;
  } else if (m == 2) { alb = vec3(.150, .148, .172) * (.45 + .95 * felt.r) * (.75 + .5 * wide.r); N = normalize(vec3(g.x * .3, 1., g.y * .3)); float sm = smoothstep(.05, .02, abs(fract(s / 2.6) - .5) * 2.6 - 1.25); alb *= 1. - .35 * sm; wet = uAir.z * .20 * wide.r; }
  else if (m == 4) { alb = vec3(.09, .10, .15) * (.5 + .8 * felt.r); N = vec3(r.x * sign(x), .2, r.y * sign(x)); }
  else { alb = vec3(.045, .075, .058) * (.35 + 1.2 * felt.r) * (.6 + .8 * wide.r); N = normalize(vec3(g.x * .5, 1., g.y * .5)); }

  // 건널목: 나무 널을 깐 바닥에 놋쇠빛 철길 두 줄
  if (uRail > 0. && abs(s - uRail) < 2.2 && m < 3) {
    float q = s - uRail, rl = smoothstep(.10, .06, abs(abs(q) - .72)), wd = smoothstep(1.55, 1.5, abs(q)), pl = smoothstep(.0, .04, abs(fract(q / .36) - .5) * .36 - .01);
    alb = mix(alb, vec3(.17, .10, .055) * (.6 + .7 * felt.r) * mix(.35, 1., pl), wd); alb = mix(alb, vec3(.55, .42, .24), rl); wet = mix(wet, .30, wd); calm = mix(calm, .5, rl);
  }
  alb = ALB(alb); vec3 V = normalize(uEye.xyz - vP); float nv = clamp(dot(N, V), 0., 1.);
  vec3 light = uMoon.rgb * uMoon.w * (.55 + .45 * N.y);
  float p = pools(s, x, -1., 0.) + pools(s, x, 1., ${LAMP.gap / 2}.);
  light += uWarm.rgb * uWarm.w * p * (.55 + .45 * N.y);
  // 가게 불빛이 보도 쪽에서 흘러든다
  light += vec3(1., .62, .34) * on * (.20 * exp(-max(9.4 - ax, 0.) / 2.6) + .03);
  light += beam(vP, N) * (m == 0 ? 9. : 4.);
  // 차 밑의 그늘과 뒷불
  vec3 q = vP - uCar.xyz; vec2 cz = vec2(dot(q.xz, vec2(-uFwd.z, uFwd.x)), dot(q.xz, uFwd.xz));
  float shade = exp(-pow(abs(cz.x) / 1.02, 4.) - pow(abs(cz.y) / 1.9, 4.)); light *= 1. - .93 * shade; for (int i = 0; i < 6; i++) { vec4 k = uShade[i]; if (k.w > .0) { vec2 e = (vP.xz - k.xy) / k.z; float d = dot(e, e); light *= 1. - k.w * exp(-d * d); } }
  float back = max(-cz.y - 1.5, 0.); light += RED(vec3(1., .10, .05), uCar.w) * uTail.x * smoothstep(0., 1.6, back) * exp(-back * .5) * exp(-sq(cz.x / (1.0 + back * .3))) * 1.7;
  vec3 c = alb * light;
  // 젖은 길의 비침: 등불과 간판만 거꾸로 그린 그림을 결대로 흔들어 읽는다
  float fres = .035 + .965 * pow(1. - nv, 5.); vec2 uv = gl_FragCoord.xy / uSize.xy;
  if (wet > .02) {
    vec2 bend = vec2(dot(N.xz, vec2(-uFwd.z, uFwd.x)), dot(N.xz, uFwd.xz)) * vec2(.12, .20); float far = length(uEye.xyz - vP), g2 = texture(tFelt, vec2(x, s) * 1.9 + .13).r, gl = mix(.42 + 1.25 * smoothstep(.40, .78, g2 * .6 + felt.r * .4), 1., clamp(calm + far * .012 + .62 * smoothstep(15., 5., far), 0., 1.)); vec3 refl = mirror(uv, bend, calm, m == 0 ? fract(g2 * mix(1.1, 3.7, smoothstep(5., 16., far)) + felt.r * 2.3 * smoothstep(4., 14., far) + hash(gl_FragCoord.xy) * .8) : hash(gl_FragCoord.xy)) * gl;
    float k = wet * clamp(fres * 4.2 + mix(.10, .20, calm) + .34 * pool, 0., 1.); c = c * (1. - k * .55) + (refl + mix(skyAt(vec3(0., .12, 0.)), uWarm.rgb * .030 * on, deep) * mix(.5, .95 + .35 * smoothstep(9., 30., far), calm)) * k * (1. - shade);
  }
#ifdef NOIR
  c += (uMoon.rgb * (.006 + pow(1. - nv, 3.) * (.030 + .34 * shine_)) * pool + vec3(.991, .631, .020) * print * (.30 + 1.1 * felt.r * mix(1., wide.r * 1.6, .6)) * 1.1) * (1. - shade);          // 고인 물은 밤하늘을 은빛으로 되비추고, 켜진 표시는 아스팔트의 결 위에 내려앉은 빛이다
#endif
  gDeep = deep * step(ax, 9.9); o = vec4(grade(mist(c, vP, on)), 1.);          // 굴 바깥의 땅은 굴속이 아니다
}`;
// 강둑: 다리 양 끝에서 물로 내려가는 돌 비탈
const BANK_VS = `layout(location=0) in vec3 aP; layout(location=1) in vec2 aQ; out vec3 vP; out vec2 vQ; void main() { vP = aP; vQ = aQ; gl_Position = uVP * vec4(aP, 1.); }`;
const BANK_FS = `
in vec3 vP; in vec2 vQ; out vec4 o; uniform sampler2D tFelt; uniform float uAt;
void main() {
  vec2 q = vec2(vQ.x / 1.7 + floor(vQ.y / .9) * .5, vQ.y / .9), k = fract(q); float gap = smoothstep(.0, .08, k.x) * smoothstep(1., .92, k.x) * smoothstep(.0, .13, k.y) * smoothstep(1., .87, k.y); vec4 f = texture(tFelt, vQ * .3);
  vec3 alb = vec3(.115, .118, .150) * (.55 + .8 * f.r) * (.8 + .4 * hash(floor(q))) * mix(.35, 1., gap); float on = lit(uAt);
  vec3 L = uMoon.rgb * uMoon.w * .9 + uWarm.rgb * uWarm.w * on * .10 * exp(-abs(vQ.x) / 26.) * exp(-vQ.y / 9.); o = vec4(grade(mist(ALB(alb) * L, vP, on)), 1.);
}`;

export function ground(gl, head) {
  const prog = program(gl, head, VS, FS, '길'), bank = program(gl, head, BANK_VS, BANK_FS, '강둑'); let m = null, N = 0, banks = []; const per = LAND.length;
  return {
    build(lap) {
      m?.free(); for (const q of banks) q.m.free(); const step = 2; N = Math.floor(lap.length / step); const pos = new Float32Array((N + 1) * per * 4), way = new Float32Array((N + 1) * per * 4), idx = [], B = lap.deck ?? { from: -1, to: -1 };
      for (let i = 0; i <= N; i++) {
        const s = Math.min(i * step, lap.length), th = lap.th[s], fx = Math.sin(th), fz = -Math.cos(th), rx = Math.cos(th), rz = Math.sin(th), cut = B.from >= 0 && s >= B.from && s <= B.to + 1 ? DECK : LAND;
        cut.forEach(([x, h, mt], j) => { const o = (i * per + j) * 4; pos.set([lap.px[s] + rx * x, lap.y[s] + h, lap.pz[s] + rz * x, mt], o); way.set([s, x, fx, fz], o); });
      }
      for (let i = 0; i < N; i++) for (let j = 0; j < per - 1; j++) { const a = i * per + j, b = a + per; idx.push(a, a + 1, b, a + 1, b + 1, b); }
      m = mesh(gl, { attrs: { p: { at: 0, size: 4, data: pos }, w: { at: 1, size: 4, data: way } }, index: Uint32Array.from(idx) }); banks = [];
      if (B.from >= 0) for (const [s, dir] of [[B.from - 1, 1], [B.to + 2, -1]]) {
        const i = Math.min(lap.length, s), th = lap.th[i], fx = Math.sin(th) * dir, fz = -Math.cos(th) * dir, rx = Math.cos(th), rz = Math.sin(th), P = [], Q = [];
        for (const [x, h, d] of [[-190, -.4, 0], [190, -.4, 0], [190, -13, 15], [-190, -13, 15]]) { P.push(lap.px[i] + rx * x + fx * d, lap.y[i] + h, lap.pz[i] + rz * x + fz * d); Q.push(x, d * 1.31); }
        banks.push({ s, m: mesh(gl, { attrs: { p: { at: 0, size: 3, data: Float32Array.from(P) }, q: { at: 1, size: 2, data: Float32Array.from(Q) } }, index: new Uint16Array([0, 1, 2, 0, 2, 3]) }) });
      }
    },
    draw(s, values, far = 240) {
      const row = (per - 1) * 6, a = Math.max(0, Math.floor((s - 26) / 2)), b = Math.min(N, Math.floor((s + far) / 2)); prog.use(values); m.draw(0, a * row, (b - a) * row);
      for (const q of banks) if (q.s > s - 30 && q.s < s + far) { bank.use({ uLit: values.uLit, tFelt: values.tFelt, uAt: q.s }); q.m.draw(); }
    },
  };
}
