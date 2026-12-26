// 물 한 그릇의 칠. 청자 바닥, 그 바닥에 흰 흙으로 박은 글, 바닥에 어리는 빛무늬, 물낯에 비친 달을 한 장에 겹친다.
// 1) 물낯: 성긴 셈을 매끈한 면으로 잇고 기울기를 구한다  2) 빛무늬: 물낯을 지난 달빛이 바닥에 모이는 자리를 그물로 떨군다  3) 화면
import { BED } from './bowl.mjs';

const FULL_VS = `#version 300 es
in vec2 a; out vec2 v; void main() { v = a * 0.5 + 0.5; gl_Position = vec4(a, 0.0, 1.0); }`;

const NOISE = `
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}`;

// 세제곱 매듭으로 이어 물낯의 기울기까지 매끈하다. 칸이 비치면 달이 각져 보인다
const TOP_FS = `#version 300 es
precision highp float;
uniform highp sampler2D uSim; uniform sampler2D uBed; uniform vec2 uCells, uMean, uDom, uWave; uniform float uStep, uTime; uniform vec2 uRun;       // uRun: 물이 옆으로, 위아래로 움직이는 정도
in vec2 v; out vec4 o;
${NOISE}
// 물이 쏠리는 쪽으로 이는 물결. 옆으로 쏠리면 세로로 선 물마루가, 위아래로 쏠리면 가로로 누운 물마루가 간다. 마루는 굽이치고, 이는 자리는 얼룩지듯 떠다닌다
// 긴 물결이 크고 짧은 물결은 작아야 비친 달이 구겨지지 않고 말랑하게 일그러진다
vec2 ripple(vec2 p) {
  float bend = 0.24 * (noise(p * 1.3 + 3.0) - 0.5) + 0.08 * (noise(p * 3.1 - 5.0) - 0.5);
  float patchy = 0.35 + 0.65 * smoothstep(0.26, 0.68, noise(p * 1.5 + vec2(7.0, uTime * 0.20)));
  vec2 g = vec2(0.0), d;
#define GO(x, y, k, w, at, size) d = vec2(x, y); g += d * size * dot(uRun, d * d) * cos((dot(p, d) + bend) * k + uTime * w + at);
  GO(0.985, 0.174, 13.0, -4.4, 0.0, 1.00) GO(0.921, -0.391, 21.0, 5.6, 1.9, 0.62) GO(0.875, 0.485, 33.0, -7.0, 4.2, 0.34) GO(0.970, -0.242, 52.0, 8.6, 0.8, 0.16)
  GO(0.105, 0.995, 12.0, -4.1, 2.7, 1.00) GO(-0.407, 0.914, 20.0, 5.4, 0.6, 0.62) GO(0.500, 0.866, 32.0, -6.8, 5.2, 0.34) GO(-0.208, 0.978, 50.0, 8.4, 3.3, 0.16)
  return patchy * g;
}
void main() {
  vec2 g = v * uCells - 0.5, b = floor(g), f = g - b;
  vec2 f2 = f * f, f3 = f2 * f;
  vec4 wx = vec4(1.0 - 3.0*f.x + 3.0*f2.x - f3.x, 4.0 - 6.0*f2.x + 3.0*f3.x, 1.0 + 3.0*f.x + 3.0*f2.x - 3.0*f3.x, f3.x) / 6.0;
  vec4 wy = vec4(1.0 - 3.0*f.y + 3.0*f2.y - f3.y, 4.0 - 6.0*f2.y + 3.0*f3.y, 1.0 + 3.0*f.y + 3.0*f2.y - 3.0*f3.y, f3.y) / 6.0;
  vec4 dx = vec4(-1.0 + 2.0*f.x - f2.x, -4.0*f.x + 3.0*f2.x, 1.0 + 2.0*f.x - 3.0*f2.x, f2.x) / 2.0;
  vec4 dy = vec4(-1.0 + 2.0*f.y - f2.y, -4.0*f.y + 3.0*f2.y, 1.0 + 2.0*f.y - 3.0*f2.y, f2.y) / 2.0;
  ivec2 top = ivec2(uCells) - 1;
  vec4 r = vec4(0.0);
  for (int j = 0; j < 4; j++) for (int i = 0; i < 4; i++) {
    vec2 s = texelFetch(uSim, clamp(ivec2(b) + ivec2(i - 1, j - 1), ivec2(0), top), 0).rg;
    float w = wx[i] * wy[j];
    r += vec4(s.r * w, s.r * dx[i] * wy[j] / uStep, s.r * wx[i] * dy[j] / uStep, s.g * w);
  }
  // 물낯 전체의 기울기는 달을 옮기고, 물결은 달을 흩뜨린다. 아주 가파른 물마루는 눕혀 읽는다
  vec2 wave = r.yz - uMean;
  wave *= uWave.x / (1.0 + length(wave) * 22.0);
  // 얇은 물은 바닥에 붙어 잔물결이 일지 않는다. 물가로 갈수록 매끈해진다
  float deep = smoothstep(0.012, 0.075, r.x - texture(uBed, v).z);
  wave *= 0.35 + 0.65 * deep;
  if (uRun.x + uRun.y > 0.004) wave += ripple((v * 2.0 - 1.0) * uDom) * uWave.y * deep;
  o = vec4(r.x, uMean + wave, r.w);
}`;

// 달빛이 물낯에서 꺾여 바닥의 어디로 가는지를 그물의 매듭마다 셈한다. 매듭 사이가 좁아진 만큼 밝다
const NET_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec2 a;
uniform sampler2D uTop; uniform vec2 uDom, uMean; uniform vec3 uShore; uniform float uBend;
out float bright;
${BED}
vec2 shift(vec2 p) {
  vec4 t = textureLod(uTop, p / uDom * 0.5 + 0.5, 0.0);
  vec2 g = t.yz - uMean * 0.8;                                 // 그릇째 기운 몫은 거의 빼서, 크게 기울여도 빛무늬가 한쪽으로 쏠려 나가지 않는다
  return g / (1.0 + length(g) * 14.0) * max(0.0, t.x - bed(p)) * uBend;   // 큰 출렁임은 눕혀 읽어 빛의 끝이 접히지 않는다
}
void main() {
  vec2 p = a * uDom;
  const float e = 0.016;                                       // 네 이웃을 고르게 섞어 그물의 매듭이 톱니로 보이지 않게 한다
  vec2 l = shift(p - vec2(e, 0)), r = shift(p + vec2(e, 0)), d = shift(p - vec2(0, e)), u = shift(p + vec2(0, e));
  vec2 x = (r - l) / (2.0 * e), y = (u - d) / (2.0 * e);
  bright = 1.0 / max(abs((1.0 + x.x) * (1.0 + y.y) - x.y * y.x), 0.28);
  gl_Position = vec4((p + (l + r + d + u) * 0.25) / uDom, 0.0, 1.0);
}`;
const NET_FS = `#version 300 es
precision highp float;
in float bright; out vec4 o;
void main() { o = vec4(bright, 0.0, 0.0, 1.0); }`;

const TWIG = `
uniform vec4 uTwigAt; uniform sampler2D uTwig;       // 가지 그림의 자리: 가운데 x, y, 반 너비, 반 높이
float twig(vec2 p, float lod) {        // 1이면 빛이 지나가고 0이면 가지가 막는다. 그림은 좌우를 뒤집어 오른쪽 위에서 들어온다
  vec2 u = (p - uTwigAt.xy) / uTwigAt.zw;
  if (abs(u.x) > 1.0 || abs(u.y) > 1.0) return 1.0;
  return textureLod(uTwig, vec2(0.5 - u.x * 0.5, 0.5 + u.y * 0.5), lod).r;
}`;

// 바닥: 유약이 고인 청자에 달빛이 고인 자리와 가지 그늘. 움직이지 않으므로 칠해 두고 다시 쓴다.
// 그런데 기기가 잠깐 멎는 사이 칠한 것의 일부가 사라져 검은 덩어리로 끝까지 남은 적이 있다(가상 아이폰 18). 칠하는 일은 가벼우니 FRESH초마다 새로 칠해 저절로 낫게 한다
const FRESH = 2.5;
const FLOOR_FS = `#version 300 es
precision highp float;
uniform vec2 uDom; uniform vec3 uShore;
uniform vec4 uBeam;                    // 달빛이 고인 자리 x, y, 좁은 정도, 세기
in vec2 v;
layout(location = 0) out vec4 oLit; layout(location = 1) out vec4 oAir; layout(location = 2) out vec4 oBed;
${BED}${NOISE}${TWIG}
const vec3 MOON = vec3(1.0, 0.985, 0.94);
const vec3 L = vec3(0.300, 0.370, 0.879);   // 달빛이 오는 쪽(오른쪽 위)
// 물낯에 비칠 옅은 구름. 움직이지 않으므로 바닥과 함께 칠해 두고 꺼내 쓴다. 층마다 돌려 네모진 결이 안 보이게 한다
float clouds(vec2 r) {
  vec2 k = vec2(r.x * 0.86 + r.y * 0.51, r.y * 0.86 - r.x * 0.51), k2 = vec2(k.x * 0.80 - k.y * 0.60, k.x * 0.60 + k.y * 0.80);
  return smoothstep(0.34, 0.80, noise(k * vec2(1.4, 2.6) + vec2(2.3, 7.1)) * 0.58 + noise(k2 * vec2(3.1, 4.3) - 1.7) * 0.28 + noise(k * vec2(6.1, 9.7) + 4.4) * 0.14);
}
void main() {
  vec2 q = (v * 2.0 - 1.0) * uDom;
  const float e = 0.004;
  float z = bed(q);
  vec2 s = vec2(bed(q + vec2(e, 0)) - bed(q - vec2(e, 0)), bed(q + vec2(0, e)) - bed(q - vec2(0, e))) / (2.0 * e);
  vec3 n = normalize(vec3(-s * 1.9, 1.0));                     // 얕은 그릇이라 벽의 그늘을 조금 짙게 읽는다
  float pool = smoothstep(0.05, -0.105, z);
  vec3 body = mix(vec3(0.120, 0.142, 0.142), vec3(0.074, 0.128, 0.127), pool);
  float cloud = noise(q * 2.6 + 3.1) * 0.6 + noise(q * 6.3 - 1.7) * 0.28 + noise(q * 17.0) * 0.12;
  body *= 0.84 + 0.32 * cloud;
  float shade = mix(0.12, 1.0, twig(q + vec2(0.060, 0.085), 4.2));
  vec2 b = q - uBeam.xy;                                       // 달빛은 오른쪽 위에서 비껴 들어 비스듬히 길게 고이고, 그 밖은 어둠에 잠긴다
  b = vec2(b.x * 0.906 - b.y * 0.423, b.x * 0.423 + b.y * 0.906) * vec2(1.12, 0.70);
  float beam = exp(-pow(dot(b, b), 1.10) * uBeam.z);
  oLit = vec4(body * MOON * max(dot(n, L), 0.0) * shade * (0.006 + beam) * uBeam.w, mix(0.62, 1.0, shade) * (0.58 + 0.34 * beam));   // 넷째 칸은 흰 흙으로 박은 글의 밝기
  oAir = vec4(body * vec3(0.020, 0.034, 0.046) * (0.55 + 0.45 * n.y) * (0.34 + 0.66 * beam), clouds(q));
  oBed = vec4(s, z, 1.0);
}`;

const VIEW_FS = `#version 300 es
precision highp float;
uniform sampler2D uTop, uLight, uMoon, uWordA, uWordB, uLit, uAir, uBed;
uniform vec2 uHalf, uDom, uMoonAt, uLean, uWordFade, uWordLoose, uWordRide;
uniform float uPx, uMoonR, uDawn, uTime, uLook, uLens, uSky, uCloud, uRough, uGlow;
uniform sampler2D uStones; uniform int uStoneN;
uniform vec4 uStoneAt[8], uStoneIs[8];                       // 자리 x, y, 반 길이, 돌아간 정도 / 생김새, 드러난 정도, 떠 있는 정도, 밝힌 정도
in vec2 v; out vec4 o;
${NOISE}${TWIG}
const vec3 MOON = vec3(1.0, 0.985, 0.94);
const vec3 L = vec3(0.300, 0.370, 0.879);

// 숨을 따라 글에 빛이 드는 정도. at은 읽는 차례(첫 글자 0, 끝 글자 1)다. ride가 0~1이면 들숨이 간 만큼 첫 글자부터 차고, 2~3이면 날숨이 간 만큼 첫 글자부터 빠진다. 음수면 다 밝다
float lit(float at, float ride) {
  if (ride < 0.0) return 1.0;
  float away = step(1.5, ride), k = clamp(((ride - 2.0 * away) * 1.30 - at) / 0.30, 0.0, 1.0);
  return mix(0.26, 1.0, mix(k, 1.0 - k, away));
}
// 바닥에 새긴 글(R은 글자, G는 읽는 차례). 풀릴 때(loose)는 물살에 더 크게 밀리며 흐려진다. 흐린 그림을 네 번 엇갈려 읽어 네모지게 뭉개지지 않는다
float word(sampler2D t, vec2 p, vec2 push, float loose, float ride) {
  vec2 u = (p + push * loose * 2.6) / uHalf * 0.5 + 0.5;
  if (loose < 0.02) { vec2 w = textureLod(t, u, 0.0).rg; return w.r * lit(w.g, ride); }
  float l = loose * 3.0; vec2 e = exp2(l) * 0.75 / vec2(textureSize(t, 0));
  vec2 w = 0.25 * (textureLod(t, u + e * vec2(0.4, 0.9), l).rg + textureLod(t, u + e * vec2(-0.9, 0.4), l).rg + textureLod(t, u + e * vec2(-0.4, -0.9), l).rg + textureLod(t, u + e * vec2(0.9, -0.4), l).rg);
  return w.r * lit(w.g, ride);
}
float words(vec2 p, vec2 push) {
  float a = uWordFade.x > 0.0 ? word(uWordA, p, push, uWordLoose.x, uWordRide.x) * uWordFade.x : 0.0;
  float b = uWordFade.y > 0.0 ? word(uWordB, p, push, uWordLoose.y, uWordRide.y) * uWordFade.y : 0.0;
  return clamp(a + b, 0.0, 1.0);
}
// 하늘: 달과, 얇은 구름에 번진 달빛, 그 앞을 지나는 가지. 가지는 물가의 말려 오른 물낯을 빼고 비춘다(k0). 그대로 비추면 물가에서 가지가 되꺾여 갈고리처럼 보인다
vec3 sky(vec2 r, vec2 k0, float lod) {
  vec2 m = (r - uMoonAt) / uMoonR;
  float d = length(m);
  vec3 c = vec3(0.0);
  if (lod > 2.0) {                                              // 유약에 어린 흐린 달은 그림 대신 부드러운 둥근 빛으로 그린다
    float b = exp2(lod) / 190.0;
    c = vec3(0.70, 0.69, 0.65) * (1.0 - smoothstep(1.0 - min(b, 0.95), 1.0 + b, d)) / (1.0 + b * b * 0.6);
  } else if (d < 1.06) { vec4 t = textureLod(uMoon, m * 0.47 + 0.5, lod); c = t.rgb * t.a * 0.90; }
  float haze = 0.120 * exp(-d * 1.05) + 0.0045 * exp(-d * 0.22);
  c += vec3(0.86, 0.95, 1.0) * haze * uSky;
  // 달빛 받은 옅은 구름. 물이 고요하면 희미하게 비치고, 물낯이 굽으면 함께 굽어 물의 겉이 보인다
  c += vec3(0.62, 0.78, 0.84) * texture(uAir, r / uDom * 0.5 + 0.5).a * (0.010 + 0.034 * exp(-d * 0.42)) * uCloud;
  return c * mix(0.05, 1.0, twig(k0, max(1.0, lod)));
}
float shine(vec2 p) { vec2 b = (p - vec2(0.02, 0.10)) * vec2(0.98, 0.66); return exp(-dot(b, b) * 1.2); }
// 바닥에 놓인 조약돌. 달빛은 오른쪽 위에서 오므로 그늘은 왼쪽 아래로 진다. 가라앉는 동안에는 돌이 조금 크고 그늘이 멀고 흐리다가, 놓이면서 돌 밑으로 모인다
vec3 stone(float kind, vec2 m, float part, float lod) {        // m: 돌의 가장 긴 반 길이가 1. part: 0은 색, 2는 테두리. 칸 밖은 비어 있다
  if (max(abs(m.x), abs(m.y)) > 1.20) return vec3(0.0);
  float col = mod(kind, 4.0), row = floor(kind / 4.0) + part;
  return textureLod(uStones, vec2(col + 0.5 + m.x * 0.40, 3.5 - row + m.y * 0.40) / 4.0, lod).rgb;
}
vec3 pebbles(vec3 c, vec2 q, float light, float moon) {
  for (int i = 0; i < uStoneN; i++) {
    vec4 at = uStoneAt[i], is = uStoneIs[i];
    vec2 d = q - at.xy; float r = at.z * (1.0 + 0.20 * is.z);
    if (dot(d, d) > r * r * 5.0) continue;
    mat2 turn = mat2(cos(at.w), -sin(at.w), sin(at.w), cos(at.w));
    vec2 off = vec2(0.77, 0.64) * r * (0.17 + 0.95 * is.z);
    float shade = stone(is.x, turn * (d + off) / (r * 1.03), 2.0, 3.0 + 1.6 * is.z).r;
    c *= 1.0 - shade * is.y * mix(0.80, 0.34, is.z);
    float lod = max(0.0, log2(uPx * 102.4 / r) - 0.35), on = stone(is.x, turn * d / r, 2.0, lod).r * is.y;
    vec3 s = stone(is.x, turn * d / r, 0.0, lod);
    c = mix(c, s * (MOON * mix(1.0, light, 0.85) * (0.05 + 0.62 * moon * moon) * (1.0 + (is.w > 0.0 ? 1.3 : 0.62) * is.w) + vec3(0.012, 0.020, 0.026)), on);
  }
  return c;
}
vec3 ground(vec2 q, vec2 push, float light, float wet) {
  vec2 u = q / uDom * 0.5 + 0.5;
  vec4 lit = texture(uLit, u);
  vec3 c = (lit.rgb * light * uGlow + texture(uAir, u).rgb) * (1.0 - 0.16 * wet);
  if (uStoneN > 0) c = pebbles(c, q, light, lit.a);
  return mix(c, vec3(0.90, 0.891, 0.8225) * lit.a * light, words(q, push));
}
void main() {
  vec2 p = (v * 2.0 - 1.0) * uHalf, at = p / uDom * 0.5 + 0.5;
  vec4 t = texture(uTop, at);
  vec3 floor_ = texture(uBed, at).xyz;
  vec2 sb = floor_.xy, lie = t.yz;
  float h = t.x - floor_.z;
  float away = h / max(length(lie - sb), 0.02);                // 물가까지의 거리
  float water = clamp(away / uPx + 0.5, 0.0, 1.0);
  vec2 up = normalize(sb + 1e-5);
  float face = dot(up, -normalize(L.xy));                      // 달을 마주 보는 물가(왼쪽 아래)에서 1

  vec3 c = vec3(0.0);
  if (water < 1.0) {                                           // 물 밖으로 드러난 유약. 젖은 데는 달이 더 또렷이 어린다
    float wet = t.w;
    c = ground(p, vec2(0.0), 1.0, wet);
    vec2 r = p - (sb + uLean * 0.10) * uLook;
    c += sky(r, r, mix(7.3, 6.2, wet)) * vec3(0.66, 0.90, 0.90) * mix(0.02, 0.085, wet * wet);
  }
  if (water > 0.0) {
    float d = max(h, 0.0);
    float rim = exp(-max(away, 0.0) / 0.0095);
    vec2 g = lie + up * rim * 0.44;                           // 물가에서 물낯이 벽을 타고 살짝 오른다
    vec2 q = p + g * d * uLens;
    vec2 lq = q / uDom * 0.5 + 0.5, le = 1.25 * exp2(uRough * 2.6) / vec2(textureSize(uLight, 0));   // 빛이 실처럼 가늘게 모이면 점선으로 끊긴다. 이웃과 섞어 붓자국만 하게 편다
    float soft = uRough * 2.6;                                                  // 물이 거칠게 뒤집히는 동안에는 빛무늬를 풀어, 접힌 끝이 칼로 자른 듯 보이지 않게 한다
    float light = (textureLod(uLight, lq, soft).r * 2.0 + textureLod(uLight, lq + vec2(le.x, 0), soft).r + textureLod(uLight, lq - vec2(le.x, 0), soft).r + textureLod(uLight, lq + vec2(0, le.y), soft).r + textureLod(uLight, lq - vec2(0, le.y), soft).r) / 6.0;
    light = min(light, 2.6);
    light = mix(1.0, light, 0.92) + (0.06 + 0.75 * max(face, 0.0)) * exp(-pow((away - 0.020) / 0.0060, 2.0));
    vec3 w = ground(q, q - p, light, 0.0) * exp(-d * vec3(4.2, 1.10, 0.90));
    w *= 1.0 - 0.42 * rim * rim;
    vec3 above = sky(p - (lie + up * rim * 0.07) * uLook, p - lie * uLook, 0.6);
    w = w * (1.0 - 0.85 * smoothstep(0.10, 0.55, above.g)) + above;                // 밝은 달이 비친 자리에서는 바닥이 묻힌다
    float glint = exp(-pow((away - 0.0034) / 0.0021, 2.0));
    w += MOON * glint * (0.022 + 0.80 * pow(max(face, 0.0), 3.0)) * mix(0.25, 1.0, shine(p));
    c = mix(c, w, water);
  }
  c *= uDawn;
  c = c * 1.12 / (1.0 + c * 0.12);
  c = pow(max(c, 0.0), vec3(1.0 / 2.2));
  c += (hash(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5) / 170.0;
  o = vec4(c, 1.0);
}`;

/** 셰이더를 그림 장치에 맡기기만 한다. 곧바로 결과를 물으면 다 지을 때까지 화면이 통째로 굳는다 */
const start = (gl, vs, fs) => {
  const p = gl.createProgram(), parts = [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].map(([type, src]) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s);
    return s;
  });
  gl.bindAttribLocation(p, 0, 'a'); gl.linkProgram(p);
  return { p, at: {}, parts };
};
/** 다 지었다는 신호를 틈틈이 살피고, 그 뒤에야 결과와 값의 자리를 묻는다. 신호를 모르는 기기에서는 하나 물을 때마다 화면을 한 번 놓아준다 */
const finish = async (gl, sign, made) => {
  for (const { p, at, parts } of made) {
    const until = performance.now() + 20000;
    do await new Promise((k) => setTimeout(k, 8)); while (sign && performance.now() < until && !gl.isContextLost() && !gl.getProgramParameter(p, sign.COMPLETION_STATUS_KHR));
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error([...parts.map((s) => gl.getShaderInfoLog(s)), gl.getProgramInfoLog(p)].filter(Boolean).join('\n') || 'webgl2');
    for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const u = gl.getActiveUniform(p, i); at[u.name] = gl.getUniformLocation(p, u.name); }
  }
};

export const LOOK = {
  lens: 3.4,      // 물속 글이 일렁이는 정도(물이 깊을수록, 기울수록 비껴 보인다)
  look: 2.35,     // 물낯의 기울기에 달이 흩어지는 정도
  bend: 27,       // 빛무늬가 모이는 정도. 물결에 꺾인 달빛이 바닥에서 실처럼 굽이쳐 모인다
  wave: [3.4, 0.0130],                  // 물결이 달을 흩뜨리는 정도: 셈한 물결, 그 위의 잔물결
  sky: 1,
  cloud: 1.8,     // 물낯에 비친 옅은 구름의 밝기
  glow: 1,        // 바닥에 고인 달빛의 밝기. 고요해지면 구름이 걷히며 밝아진다
  beam: [0.02, 0.08, 9.0, 1.75],        // 달빛이 고인 자리, 좁은 정도, 세기
  moon: [0.135, -0.235, 0.205],         // 달이 비치는 자리와 반지름(짧은 변이 1)
  twig: [0.20, 0.10, 0.70, 1.05],       // 가지 그림의 자리
};

export class Picture {
  constructor(canvas, water, shape) {
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    if (!gl) throw new Error('webgl2');
    this.half = !!gl.getExtension('EXT_color_buffer_float') || !!gl.getExtension('EXT_color_buffer_half_float');
    if (!this.half) throw new Error('float');
    Object.assign(this, { gl, canvas, water, shape, sign: gl.getExtension('KHR_parallel_shader_compile'), built: null, able: false, stale: true, baked: 0 });
    this.quad = gl.createVertexArray(); gl.bindVertexArray(this.quad);
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.empty = this.tex(gl.R8, 1, 1, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array([0]), gl.LINEAR);
    this.white = this.tex(gl.R8, 1, 1, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array([255]), gl.LINEAR);
    this.black = this.tex(gl.RGBA8, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 0]), gl.LINEAR);
    this.pics = { moon: this.black, twig: this.white, a: this.empty, b: this.empty, stones: this.black };
    this.stoneAt = new Float32Array(32); this.stoneIs = new Float32Array(32);
    this.floor = start(gl, FULL_VS, FLOOR_FS);              // 맡기는 것은 맨 끝에 한다. 짓는 동안 다른 일을 시키면 그 일이 다 지을 때까지 화면을 붙든다
    this.top = start(gl, FULL_VS, TOP_FS);
    this.net = start(gl, NET_VS, NET_FS);
    this.view = start(gl, FULL_VS, VIEW_FS);
  }

  /** 셰이더가 다 지어지면 그림판을 짜고 풀린다. 그 전에는 draw()를 부르지 않는다 */
  ready() { return this.built ||= finish(this.gl, this.sign, [this.floor, this.top, this.net, this.view]).then(() => { this.able = true; this.pour(this.water, this.shape); }); }

  tex(inner, w, h, format, type, data, filter) {
    const gl = this.gl, t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, inner, w, h, 0, format, type, data);
    for (const [k, f] of [[gl.TEXTURE_MIN_FILTER, filter], [gl.TEXTURE_MAG_FILTER, filter], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, f);
    return t;
  }

  /** 그림 하나를 올린다. kind: moon(색과 투명), stones(돌의 색과 테두리), twig(밝기), a와 b(글 두 벌. 글자와 읽는 차례) */
  put(kind, source) {
    const gl = this.gl;
    const old = this.pics[kind];
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    if (kind === 'moon' || kind === 'stones') gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, source);
    else if (kind === 'twig') gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, source);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, gl.RG, gl.UNSIGNED_BYTE, source);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (![this.empty, this.white, this.black].includes(old)) gl.deleteTexture(old);
    this.pics[kind] = t;
    if (kind === 'twig') this.stale = true;
  }

  /** 물의 셈이 바뀌면(화면 크기가 달라지면) 그림판을 새로 짠다 */
  pour(water, shape) {
    const gl = this.gl;
    this.water = water; this.shape = shape;
    if (!this.able) return;                                  // 여는 동안 화면을 돌리면 새 크기만 받아 두고, 짜는 일은 ready()가 한다
    for (const k of ['sim', 'topTex', 'lightTex']) if (this[k]) gl.deleteTexture(this[k]);
    const { nx, ny } = water;
    this.sim = this.tex(gl.RG32F, nx, ny, gl.RG, gl.FLOAT, null, gl.NEAREST);
    this.topSize = [nx * 3, ny * 3];
    this.topTex = this.tex(gl.RGBA16F, ...this.topSize, gl.RGBA, gl.HALF_FLOAT, null, gl.LINEAR);
    this.lightSize = [Math.round(shape.dx * 2 * 340), Math.round(shape.dy * 2 * 340)];
    this.lightTex = this.tex(gl.R16F, ...this.lightSize, gl.RED, gl.HALF_FLOAT, null, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.generateMipmap(gl.TEXTURE_2D);
    this.topFb ||= gl.createFramebuffer(); this.lightFb ||= gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.topFb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.topTex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.lightFb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.lightTex, 0);
    // 움직이지 않는 바닥 석 장: 달빛을 받은 색, 하늘빛을 받은 색, 바닥의 기울기와 높이
    for (const t of this.floors || []) gl.deleteTexture(t);
    this.floorSize = [Math.round(shape.dx * 2 * 480), Math.round(shape.dy * 2 * 480)];
    this.floors = [0, 1, 2].map(() => this.tex(gl.RGBA16F, ...this.floorSize, gl.RGBA, gl.HALF_FLOAT, null, gl.LINEAR));
    this.floorFb ||= gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, this.floorFb);
    this.floors.forEach((t, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0));
    gl.drawBuffers([0, 1, 2].map((i) => gl.COLOR_ATTACHMENT0 + i));
    this.stale = true;
    // 빛을 떨굴 그물
    const mx = Math.round(nx * 1.7), my = Math.round(ny * 1.7), at = new Float32Array((mx + 1) * (my + 1) * 2), id = new Uint32Array(mx * my * 6);
    for (let j = 0, k = 0; j <= my; j++) for (let i = 0; i <= mx; i++) { at[k++] = i / mx * 2 - 1; at[k++] = j / my * 2 - 1; }
    for (let j = 0, k = 0; j < my; j++) for (let i = 0; i < mx; i++) { const a = j * (mx + 1) + i, b = a + mx + 1; id[k++] = a; id[k++] = a + 1; id[k++] = b; id[k++] = b; id[k++] = a + 1; id[k++] = b + 1; }
    if (this.mesh) gl.deleteVertexArray(this.mesh);
    this.mesh = gl.createVertexArray(); gl.bindVertexArray(this.mesh);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, at, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, id, gl.STATIC_DRAW);
    this.meshCount = id.length;
    gl.bindVertexArray(null);
  }

  bake(time) {
    const { gl, shape } = this, { p, at } = this.floor;
    gl.bindVertexArray(this.quad); gl.bindFramebuffer(gl.FRAMEBUFFER, this.floorFb); gl.viewport(0, 0, ...this.floorSize);
    gl.useProgram(p); this.bind(0, this.pics.twig, at.uTwig);
    gl.uniform2f(at.uDom, shape.dx, shape.dy); gl.uniform3f(at.uShore, shape.sx, shape.sy, shape.up);
    gl.uniform4f(at.uTwigAt, ...LOOK.twig); gl.uniform4f(at.uBeam, ...LOOK.beam);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    this.stale = false; this.baked = time;
  }

  bind(unit, tex, loc) { const gl = this.gl; gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(loc, unit); }

  /** s: { stones [{ x, y, r, turn, kind, show, lift, glow }], dawn 0~1, lean [x,y], fade [a,b], loose [a,b], ride [a,b], wave [셈한 물결, 잔물결], time } */
  draw(s) {
    const { gl, water, shape, canvas } = this;
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.sim);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, water.nx, water.ny, gl.RG, gl.FLOAT, water.out);
    gl.disable(gl.BLEND);
    if (this.stale || Math.abs(s.time - this.baked) > FRESH) this.bake(s.time);

    gl.bindVertexArray(this.quad);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.topFb); gl.viewport(0, 0, ...this.topSize);
    gl.useProgram(this.top.p); this.bind(0, this.sim, this.top.at.uSim); this.bind(1, this.floors[2], this.top.at.uBed);
    gl.uniform2f(this.top.at.uCells, water.nx, water.ny); gl.uniform1f(this.top.at.uStep, water.d);
    gl.uniform2f(this.top.at.uMean, water.meanX, water.meanY); gl.uniform2f(this.top.at.uDom, shape.dx, shape.dy);
    gl.uniform1f(this.top.at.uTime, s.time % 600); gl.uniform2f(this.top.at.uRun, ...s.run); gl.uniform2f(this.top.at.uWave, ...s.wave);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.lightFb); gl.viewport(0, 0, ...this.lightSize);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    gl.useProgram(this.net.p); this.bind(0, this.topTex, this.net.at.uTop);
    gl.uniform2f(this.net.at.uDom, shape.dx, shape.dy); gl.uniform3f(this.net.at.uShore, shape.sx, shape.sy, shape.up);
    gl.uniform1f(this.net.at.uBend, LOOK.bend); gl.uniform2f(this.net.at.uMean, water.meanX, water.meanY);
    gl.bindVertexArray(this.mesh); gl.drawElements(gl.TRIANGLES, this.meshCount, gl.UNSIGNED_INT, 0);
    gl.disable(gl.BLEND);
    if (s.rough > 0) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.lightTex); gl.generateMipmap(gl.TEXTURE_2D); }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, canvas.width, canvas.height);
    gl.bindVertexArray(this.quad);
    const { p, at } = this.view;
    gl.useProgram(p);
    this.bind(0, this.topTex, at.uTop); this.bind(1, this.lightTex, at.uLight); this.bind(2, this.pics.moon, at.uMoon);
    this.bind(3, this.pics.twig, at.uTwig); this.bind(4, this.pics.a, at.uWordA); this.bind(5, this.pics.b, at.uWordB);
    this.bind(6, this.floors[0], at.uLit); this.bind(7, this.floors[1], at.uAir); this.bind(8, this.floors[2], at.uBed);
    this.bind(9, this.pics.stones, at.uStones);
    const some = this.pics.stones === this.black ? [] : s.stones.filter((e) => e.show > 0.003).slice(0, 8);
    some.forEach((e, i) => { this.stoneAt.set([e.x, e.y, e.r, e.turn], i * 4); this.stoneIs.set([e.kind, e.show, e.lift, e.glow], i * 4); });
    gl.uniform1i(at.uStoneN, some.length); gl.uniform4fv(at['uStoneAt[0]'], this.stoneAt); gl.uniform4fv(at['uStoneIs[0]'], this.stoneIs);
    gl.uniform2f(at.uHalf, shape.hx, shape.hy); gl.uniform2f(at.uDom, shape.dx, shape.dy);
    gl.uniform2f(at.uMoonAt, LOOK.moon[0], LOOK.moon[1]); gl.uniform1f(at.uMoonR, LOOK.moon[2]);
    gl.uniform4f(at.uTwigAt, ...LOOK.twig);
    gl.uniform2f(at.uLean, ...s.lean); gl.uniform2f(at.uWordFade, ...s.fade); gl.uniform2f(at.uWordLoose, ...s.loose); gl.uniform2f(at.uWordRide, ...s.ride);
    gl.uniform1f(at.uPx, 2 * shape.hx / canvas.width); gl.uniform1f(at.uDawn, s.dawn); gl.uniform1f(at.uTime, s.time % 64);
    gl.uniform1f(at.uLook, LOOK.look); gl.uniform1f(at.uLens, LOOK.lens); gl.uniform1f(at.uSky, LOOK.sky); gl.uniform1f(at.uCloud, LOOK.cloud); gl.uniform1f(at.uRough, s.rough); gl.uniform1f(at.uGlow, LOOK.glow);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
  }
}
