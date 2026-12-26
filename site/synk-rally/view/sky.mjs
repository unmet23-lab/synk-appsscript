// 하늘. 펠트로 오린 달과 구름과 별, 먼 서울의 창불, 언덕 아래의 동네, 한강과 유람선. 두 옷이 함께 쓴다.
import { mesh, program } from './gl.mjs';
import { place } from '../road.mjs';

const VS = `layout(location=0) in vec2 aP; out vec2 vQ; void main() { vQ = aP; gl_Position = vec4(aP, .99999, 1.); }`;
const FS = `
in vec2 vQ; out vec4 o; uniform mat3 uRay; uniform sampler2D tCity, tFelt; uniform vec3 uCity; uniform float uDim, uPuffs, uBrim; uniform vec4 uBoat;   // uCity: 도시에 켜진 불의 몫, 강물이 보이는 정도, 강변(오른쪽에만 강물이 보인다)  uBoat: 배의 방위각, 물에 닿은 높이각, 배 길이의 절반이 차지하는 각, 보이는 정도  uBrim: 먼 땅의 윗선(높이각)
vec4 town(float a, float e, float soft) {                            // 먼 서울. 위 절반은 달빛에 잠긴 모습, 아래 절반은 창불
  vec2 uv = vec2(a / 6.2831853 * 3., clamp(e / .36, 0., 1.)); vec4 c = textureLod(tCity, vec2(uv.x, .5 + uv.y * .498 + .001), soft); vec3 w = textureLod(tCity, vec2(uv.x, uv.y * .498 + .001), soft).rgb;
  float h = hash1(floor(uv.x * 46.)); return vec4(ALB(c.rgb) * .62 + w * w * 2.2 * smoothstep(h - .12, h + .12, uCity.x * 1.15), c.a);
}
vec3 cut_(vec2 p, vec4 r) {                                          // 펠트로 오린 구름의 가장자리까지 거리, 그 자리를 따라 잰 길이(실땀용), 겉의 기울기
  vec2 m = vec2(9., 0.); float up = 0.; for (int i = 0; i < 5; i++) { float k = float(i) - 2., R = (.40 + .20 * fract(r.x * 7.31 + float(i) * .618)) * (1. - .13 * k * k * .5); vec2 q = p - vec2(k * .52, .10 + .24 * fract(r.y * 5.17 + float(i) * .382) - .07 * k * k); float l = length(q) - R; if (l < m.x) { m = vec2(l, atan(q.y, q.x) * R + float(i) * .37); up = q.y / R; } }
  { vec2 b = abs(p - vec2(0., -.10)) - vec2(.98, .06); float l = length(max(b, 0.)) + min(max(b.x, b.y), 0.) - .16; if (l < m.x) { m = vec2(l, p.x); up = -.6; } }
  float flat_ = -(p.y + .26); if (flat_ > m.x) { m = vec2(flat_, p.x); up = -1.; } return vec3(m, up);
}
/** 언덕 아래로 펼쳐진 동네. 펠트로 오린 지붕과 나무가 줄줄이 서 있고, 먼 줄일수록 밤안개에 잠긴다 */
vec3 below(vec3 c, float a, float e, float wool) {
  float x = max(-e, 0.), top = floor(2. * log2(1. + x / .030));
  for (int j = 1; j < 5; j++) {                                      // 먼 줄부터 가까운 줄로 덮어 그린다
    float i = top + float(j), E = .030 * (exp2(i * .5) - 1.), b = .062 + .80 * E, n = max(floor(6.2831853 / (b * .86)), 3.), u = (a / 6.2831853 + .5) * n + fract(i * .618) * 7., k = floor(u), v = mod(k, n) + i * 31.; vec4 h = vec4(hash1(v), hash1(v * 1.7 + 3.1), hash1(v * 2.3 + 8.7), hash1(v * .7 + 5.3));
    vec2 p = vec2((u - k - .5) * .86 + (h.w - .5) * .08, (e + E) / b); if (p.y > .52) continue; float aa = max(fwidth(e) / b * 1.2, .004), near = smoothstep(.004, .070, E - .006), d, light = 0., seam = 0.;
    vec3 cloth = (h.y < .4 ? vec3(.0230, .0330, .0720) : h.y < .75 ? vec3(.0150, .0370, .0530) : vec3(.0360, .0270, .0560)) * (.50 + .95 * wool);
    if (h.x < .30) { d = min(length(p - vec2(-.10, .19 + .05 * h.z)) - .165, length(p - vec2(.11, .16)) - .150); d = min(d, length(p - vec2(.01, .31 + .05 * h.z)) - .120); cloth = vec3(.0110, .0330, .0330) * (.40 + 1.2 * wool); }          // 둥근 나무
    else {
      float w = .24 + .09 * h.z, t = .14 + .10 * h.w, eave = w + .075, rise = p.y - t, r = clamp(rise / .14, 0., 1.); d = min(max(abs(p.x) - w, rise), max(abs(p.x) - eave * mix(1., .56, sqrt(r)), max(-rise - .014, rise - .14)));
      if (rise > -.014) { cloth *= .74 + .5 * r; seam = smoothstep(.014 + aa, .004, abs(rise - .118)) * step(abs(p.x), eave * .58) * smoothstep(.36, .28, abs(fract(p.x * 14.) - .5)); }          // 기와지붕과 용마루의 땀
      else { cloth *= .58; vec2 g = vec2(abs(p.x) - w * .46, p.y - t * .52); float win = smoothstep(aa, -aa, max(abs(g.x) - w * .21, abs(g.y) - t * .25)); light = win * step(hash1(v * 3.1 + step(0., p.x) * 9.), .22 + .56 * uCity.x); cloth *= 1. - .8 * win; }
    }
    float in_ = p.y < 0. ? 1. : smoothstep(aa, -aa, d); if (in_ < .004) continue;
    vec3 w3 = cloth + uMoon.rgb * .052 * smoothstep(-.045, -.006, d) * step(0., p.y) * smoothstep(.05, .35, p.y) + vec3(.060, .085, .150) * seam + vec3(1., .54, .22) * light * (.42 + .45 * h.z); c = mix(c, mix(uLow.rgb * 1.05, w3, mix(.26, .92, near)), in_);
  }
  return c;
}
void clouds(inout vec3 c, float a, float e, float n, float lo, float seed, float size, vec3 tint) {
  float u = a / 6.2831853 * n + seed, i = floor(u), j = mod(i, n); vec4 r = vec4(hash1(j + seed * 13.), hash1(j * 1.7 + 4.1 + seed), hash1(j * 2.3 + 9.7 + seed), hash1(j * 3.1 + 2.2 + seed)); if (r.w < .22) return;
  float k = size * (.74 + .42 * r.z), sway = sin(uEye.w * (.30 + .16 * r.x) + r.z * 6.28); vec2 p = vec2((u - i - .5 - (r.x - .5) * .16) * 6.2831853 / n + sway * .0045, e - lo - .17 * r.y - (1. - sway * sway) * .0012) / k;
  if (p.y > .2 && abs(p.x) < 1.) { float q = min(abs(p.x + .52 - sway * p.y * .012), abs(p.x - .46 - sway * p.y * .012)), w = fwidth(p.x); c = mix(c, tint * 2.6 + vec3(.012, .016, .030), smoothstep(w * 1.5, w * .4, q) * .62 * smoothstep(5.2, 2.2, p.y)); }          // 무대 위에서 내려온 실 두 가닥
  if (abs(p.x) > 1.9 || abs(p.y) > 1.2) return;
  float sh = cut_(p + vec2(.05, .09), r).x; c *= 1. - .30 * smoothstep(.10, -.06, sh); vec3 q = cut_(p, r); float aa = fwidth(p.y) * 1.2, wool = texture(tFelt, p * .42 + r.xy).r;
  float seam = smoothstep(.016 + aa, .008, abs(q.x + .080)) * smoothstep(.33, .25, abs(fract(q.y * 6.4) - .5)); vec3 w = tint * (.60 + .75 * wool) * (1. + .55 * q.z * smoothstep(-.34, 0., q.x)); w += uMoon.rgb * .050 * smoothstep(-.10, -.005, q.x) * max(q.z, 0.) + vec3(1., .52, .26) * .034 * uCity.x * smoothstep(.25, -.9, q.z) * smoothstep(-.42, -.02, q.x) * wool; w = mix(w, vec3(.080, .100, .165), seam * .70);
  c = mix(c, w, smoothstep(aa, -aa, q.x + (wool - .5) * .035));
}
float slab(vec2 p, vec2 c, vec2 b, float r) { vec2 q = abs(p - c) - b + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
/** 강 한가운데를 천천히 지나는 유람선 한 척. 펠트로 오려 꿰맸고 창마다 불이 들었다. 배 길이의 절반을 1로 잰다 */
vec3 boat(vec3 c, vec2 p, float aa, float k, float wool) {
  if (p.y < 0.) { float i = floor(p.y * 10.), f = fract(p.y * 10.), x = p.x + .045 * sin(i * 2.1 + uEye.w * 1.2); return c + vec3(1., .56, .24) * k * .34 * smoothstep(.36, .20, abs(fract(x * 5.5) - .5)) * smoothstep(.44, .28, abs(f - .5)) * smoothstep(.90, .60, abs(x + .08)) * exp(p.y * 1.7); }          // 창불은 물 위에 짧은 실땀으로 늘어진다
  float deck = .17 + .075 * smoothstep(.45, 1., p.x), hull = max(abs(p.x) - .84 - p.y * .95, p.y - deck), one = slab(p, vec2(-.09, .270), vec2(.70, .105), .04), two = slab(p, vec2(-.18, .425), vec2(.49, .080), .035), helm = slab(p, vec2(.15, .550), vec2(.11, .065), .03), d = min(min(hull, one), min(two, helm)); if (d > aa) return c;
  vec3 w = (hull < 0. ? vec3(.170, .042, .028) : vec3(.165, .148, .118)) * (.55 + .9 * wool); w = mix(w, vec3(.040, .058, .125), hull < 0. ? 0. : smoothstep(aa, -aa, min(abs(p.y - .362), abs(p.y - .492)) - .016));          // 층마다 남빛 지붕을 한 줄 얹었다
  w = mix(w, vec3(.34, .30, .23), (hull < 0. ? 1. : 0.) * smoothstep(.012 + aa, .004, abs(p.y - deck + .045)) * smoothstep(.34, .24, abs(fract(p.x * 13.) - .5)));
  float a1 = max(abs(fract((p.x + .09) * 7.8) - .5) / 7.8 - .040, max(abs(p.y - .262) - .046, abs(p.x + .09) - .64)), a2 = max(abs(fract((p.x + .18) * 7.8) - .5) / 7.8 - .040, max(abs(p.y - .420) - .036, abs(p.x + .18) - .44)), pane = min(min(a1, a2), slab(p, vec2(.165, .553), vec2(.07, .030), .01));
  w = mix(ALB(w), vec3(1., .60, .27) * (.80 + .25 * wool), hull < 0. ? 0. : smoothstep(aa, -aa, pane)); return mix(c, mix(uLow.rgb, w, .94), smoothstep(aa, -aa, d) * k);
}
void main() {
  vec3 d = normalize(uRay * vec3(vQ, 1.)); vec3 c = skyAt(d); float a = atan(d.x, -d.z), e = d.y;
  if (uDim > .985) { o = vec4(grade(vec3(.004, .005, .010)), 1.); return; }          // 굴 한가운데서는 하늘이 없다. 나가는 구멍이 보이기 시작하면 밤하늘이 돌아온다
  float wool = textureLod(tFelt, vec2(a * 2.2281692, e * 2.6), 1.).r; c *= .84 + .32 * wool;
  vec3 m = normalize(vec3(.40, .40, -.82)); float q = acos(clamp(dot(d, m), -1., 1.)); vec3 mx = normalize(cross(vec3(0., 1., 0.), m)), my = cross(m, mx); vec2 mp = vec2(dot(d, mx), dot(d, my)) / .062;
  c += uMoon.rgb * (exp(-q * 7.) * .13 + exp(-q * 26.) * .28); float mr = length(mp);
  if (mr < 1.03) {                                                    // 펠트로 오린 달. 가장자리를 한 땀씩 꿰맸다
    float f = texture(tFelt, mp * .55 + .3).r, st = smoothstep(.030, .018, abs(mr - .84)) * smoothstep(.30, .24, abs(fract(atan(mp.y, mp.x) * 4.14) - .5)), cr = smoothstep(.26, .22, length(mp - vec2(-.28, .22))) + smoothstep(.17, .13, length(mp - vec2(.30, -.18))) + smoothstep(.11, .08, length(mp - vec2(.06, .48)));
    vec3 k = vec3(1., .93, .78) * (.72 + .40 * f) * (1. - .13 * cr) * mix(.82, 1.06, smoothstep(1., -1., mp.x * .6 - mp.y * .5)); k = ALB(mix(k, vec3(.93, .72, .48), st * .8)); c = mix(c, k * .98, smoothstep(1.02, .985, mr));
  }
  vec2 g = vec2(a * 21.963383, e * 25.), id = floor(g), f2 = fract(g) - .5; float h = hash(id); vec2 off = (vec2(hash(id + 7.3), hash(id + 3.1)) - .5) * .56, p = abs(f2 - off); // 별: 열십자로 놓은 작은 땀
  float cross = min(max(p.x * 7., p.y), max(p.y * 7., p.x)); c += vec3(.88, .92, 1.) * step(.905, h) * smoothstep(.085 + .05 * hash(id + 1.7), .03, cross) * smoothstep(.09, .30, e) * (.45 + .55 * hash(id + 9.1));
  if (e > .08 && uPuffs > .01) { vec3 bare = c; clouds(c, a, e, 11., .17 + .07 * uCity.y, .37, .092 - .018 * uCity.y, vec3(.0118, .0195, .0500)); clouds(c, a, e, 9., .31 + .17 * uCity.y, .81, .128 - .042 * uCity.y, vec3(.0150, .0245, .0585)); c = mix(bare, c, uPuffs); }          // 오려 꿰맨 구름 두 켜. 다리 위에서는 높이 물러나 아치와 탑에 자리를 내준다
  if (e > -.004) { vec4 t = town(a, e + .012, 0.); c = mix(c, mix(t.rgb, uLow.rgb, .16 + .74 * exp(-max(e, 0.) / .022)), t.a); }          // 아랫단은 밤안개에 녹는다
  if (e < .030 && uCity.y < .99) c = mix(below(c, a, e, textureLod(tFelt, vec2(a * 4.2, e * 4.4), 0.).r), c, uCity.y);
  c = mix(c, uLow.rgb, smoothstep(uBrim + .058, uBrim + .006, e) * (1. - uCity.y));          // 안개에 묻힌 먼 땅과 맞닿은 동네는 같은 안개에 잠긴다. 안 그러면 땅의 윗선이 집들을 칼로 자른 네모가 된다
  float sea_ = e < 0. ? max(uCity.y, uCity.z * smoothstep(.03, .24, dot(d.xz, vec2(-uFwd.z, uFwd.x)) / max(length(d.xz), .01))) : 0.;
  if (sea_ > .001) {                                      // 한강. 도시의 불과 달이 물결에 길게 늘어진다
    float q = -log2(max(-e, .0025)) * 6.4, w = q + .30 * sin(a * 27. + q * 1.7 + uEye.w * .55) + .16 * sin(a * 61. - q * 2.3 - uEye.w * .8), i = floor(w), k = fract(w), ew = fwidth(q) * 1.3, fine = smoothstep(.62, .22, ew), wool2 = textureLod(tFelt, vec2(a * 5.1, w * .23), 1.).r;
    vec3 sea = mix(vec3(.0072, .0150, .0400), vec3(.0125, .0260, .0610), hash1(i + 11.)) * (.62 + .76 * wool2) * mix(1., mix(.60, 1.16, smoothstep(1., .25, k)), fine);          // 펠트를 물결 모양으로 오려 겹겹이 깔았다
    float hem = smoothstep(.12 + ew, .05, abs(k - .20)) * smoothstep(.34, .27, abs(fract(a * 34. + hash1(i) * 7. + uEye.w * .05 * (hash1(i + 3.) - .5)) - .5)); sea = mix(sea, vec3(.050, .078, .150), hem * .75 * fine);
    float b = a * 44. + .13 * sin(i * 2.4 + uEye.w * 1.1), j = floor(b), h1 = hash1(j + .5), h2 = hash1(j * 1.7 + 3.1), dash = smoothstep(.36, .27, abs(fract(b) - .5 + (hash1(i * 1.3 + j) - .5) * .20)) * mix(.55, smoothstep(.40, .30, abs(k - .55)), fine);
    sea += mix(vec3(1., .54, .22), mix(vec3(1., .36, .24), vec3(1., .82, .52), h2), .55) * dash * step(h1, .10 + .34 * uCity.x) * exp(e / (.030 + .055 * h2)) * (.22 + .62 * uCity.x) * (.55 + .7 * wool2);          // 도시의 불은 물 위에 짧은 실땀으로 늘어진다
    float mo = exp(-sq((a - .454) / (.026 - e * .22))), md = smoothstep(.42, .30, abs(k - .5)) * smoothstep(.46, .34, abs(fract(a * 26. + hash1(i + 5.) * 3.) - .5)); sea += uMoon.rgb * mo * mix(.35, md, fine) * .34;
    c = mix(c, mix(sea, uLow.rgb, .75 * exp(e / .012)), sea_);
  }
  { vec2 p = vec2(mod(a - uBoat.x + 3.14159265, 6.2831853) - 3.14159265, e - uBoat.y) / uBoat.z; float aa = fwidth(e) / uBoat.z; if (uBoat.w > .01 && abs(p.x) < 1.15 && p.y < .70 && p.y > -1.9) c = boat(c, p, aa, uBoat.w * max(uCity.y, smoothstep(.03, .24, dot(d.xz, vec2(-uFwd.z, uFwd.x)) / max(length(d.xz), .01))), wool); }
  o = vec4(grade(c * (1. - uDim)), 1.);
}`;

const FAR = 240, Q = {};          // 길을 그리는 끝(ground.mjs의 draw)
/** 눈에서 본 먼 땅의 윗선(높이각의 사인) */
export function brim(lap, s, eye) { let top = -1; for (let i = s + 40; i <= Math.min(s + FAR, lap.length); i += 10) { place(lap, i, 0, Q); const x = Q.x - eye[0], y = Q.y - eye[1], z = Q.z - eye[2]; top = Math.max(top, y / Math.hypot(x, y, z)); } return top; }

export function sky(gl, head) {
  const prog = program(gl, head, VS, FS, '하늘'), quad = mesh(gl, { attrs: { p: { at: 0, size: 2, data: new Float32Array([-1, -1, 3, -1, -1, 3]) } } });
  return { draw(values) { prog.use(values); quad.draw(); } };
}
