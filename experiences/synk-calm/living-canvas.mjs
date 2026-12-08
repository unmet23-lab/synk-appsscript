// SYNK Calm 공간 장면 렌더러 v6
// 한 장의 WebGL2 캔버스가 화면 전체를 그린다.
// - 장면 판 4장(고해상도)과 깊이 지도 1장(RGBA = 장면 4개의 깊이, 1 = 가까움)으로 2.5D 공간을 만든다.
// - 장면마다 셰이더 프로그램을 따로 만든다. 한 프로그램에 장면 넷을 다 넣으면 Windows(D3D) 셰이더 번역이
//   수십 초 동안 화면을 멈춘다. 처음에는 가벼운 사진 프로그램이 바로 장면을 띄우고, 장면 프로그램이
//   뒤에서(가능하면 병렬로) 다 만들어지면 살아 있는 움직임이 부드럽게 스며든다.
// - 장면 바꾸기는 두 번 그려 겹친다. 지금 장면 위에 새 장면을 먼 곳부터 가까운 곳 순서의 알파로 얹는다.
// - 홈 아래 작은 창 4개는 가벼운 따로 된 프로그램이 그 자리에만 얹는다.
// - 장면마다 실제 움직임: 밤바다는 너울이 앞으로 밀려오고 마루가 숨에 맞춰 오르내린다, 빛줄기는 공기 속 흐름과 세기가 숨을 따른다,
//   숲 호수는 수면 반사가 일렁이고 안개가 흐른다, 한지 방은 촛불 온기가 천천히 일렁여 방 전체를 다시 비춘다.
// - 금지: 고리, 동심원, 구멍, 빽빽한 점, 큰 회전. 움직임은 화면 높이의 2% 안쪽.

const VERT_SRC = `#version 300 es
layout(location = 0) in vec2 a_pos;
out vec2 v_uv;
void main() {
  v_uv = vec2(a_pos.x * 0.5 + 0.5, 0.5 - a_pos.y * 0.5);
  gl_Position = vec4(a_pos, 0.0, 1.0);
}`;

const NOISE_GLSL = `
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash12(i);
  float b = hash12(i + vec2(1.0, 0.0));
  float c = hash12(i + vec2(0.0, 1.0));
  float d = hash12(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

// 4옥타브 (5옥타브 때와 같은 값 범위로 맞춤)
float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 r = mat2(0.8, -0.6, 0.6, 0.8);
  for (int i = 0; i < 4; i++) {
    v += a * vnoise(p);
    p = r * p * 2.03 + vec2(11.7, 3.1);
    a *= 0.5;
  }
  return v * 1.0333;
}

// 비틀린 fbm: 결이 있는 안개 자락 (점 무늬가 아니라 흐르는 면)
float mist(vec2 p, float t) {
  vec2 q = vec2(fbm(p + vec2(0.0, t * 0.6)), fbm(p + vec2(5.2, 1.3) - vec2(t * 0.4, 0.0)));
  return fbm(p + 1.7 * q);
}

float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
`;

// 장면 하나만 담는 프로그램 (WORLD 0..3), WORLD 4는 움직임 없는 사진 프로그램
const WORLD_FUNCS_GLSL = `
#if WORLD == 0
// 밤바다: 앞으로 밀려오는 너울, 숨에 맞춰 오르내리는 마루, 수평선 물안개
vec3 world(vec2 uv, float d, float lod, float amp, float br, float t, float live) {
  float water = smoothstep(0.05, 0.15, d) * smoothstep(0.445, 0.50, uv.y);
  float persp = mix(0.10, 1.0, smoothstep(0.08, 0.95, d));

  // 1) 원근을 따르는 너울: 멀리서 가까이로 밀려온다
  float z = 1.0 / (0.10 + d);
  float ph = z * 2.3 + t * 0.58 + sin(uv.x * 2.6 + t * 0.06) * 0.7;
  float swell = sin(ph) * 0.0050 * persp + sin(ph * 1.85 + uv.x * 3.3 + t * 0.31) * 0.0018 * persp;

  // 2) 숨: 가운데 마루가 들숨에 오르고 날숨에 가라앉는다
  float crest = exp(-pow((uv.x - 0.50) / 0.21, 2.0)) * exp(-pow((uv.y - 0.50) / 0.075, 2.0));
  float lift = (br - 0.5) * 0.020 * crest * live;

  vec2 suv = uv;
  suv.y += (swell * amp + lift) * water;

  // 3) 수면 결 흐름: 사진의 물결 결이 천천히 앞으로 흘러온다 (두 위상 이류)
  float n = vnoise(uv * vec2(6.0, 10.0));
  float p0 = fract(t * 0.055 + n * 0.5);
  float p1 = fract(p0 + 0.5);
  float L = 0.026 * persp * amp * water;
  vec2 fdir = vec2(0.10, 1.0);
  vec3 c0 = plate(suv - fdir * L * (p0 - 0.5), lod);
  vec3 c1 = plate(suv - fdir * L * (p1 - 0.5), lod);
  vec3 col = mix(c0, c1, abs(p0 - 0.5) * 2.0);

  // 4) 달빛 길의 반짝임: 있던 빛만 일렁인다 (새 점을 찍지 않음)
  float lum = luma(col);
  float path = exp(-pow((uv.x - 0.50) / 0.10, 2.0)) * smoothstep(0.46, 0.52, uv.y) * (1.0 - smoothstep(0.64, 0.80, uv.y));
  float tw = vnoise(vec2(uv.x * 34.0, uv.y * 150.0 + t * 1.25));
  col += col * smoothstep(0.16, 0.42, lum) * path * (tw - 0.42) * 1.1 * amp;

  // 5) 수평선 물안개 두 겹 (먼 겹이 느리다)
  float band = exp(-pow((uv.y - 0.468) / 0.090, 2.0));
  float m1 = mist(vec2(uv.x * 2.5 - t * 0.018, uv.y * 6.5), t * 0.05);
  float m2 = mist(vec2(uv.x * 4.0 - t * 0.032 + 3.0, uv.y * 8.5 + 1.7), t * 0.07);
  float dens = smoothstep(0.40, 0.84, m1) * 0.62 + smoothstep(0.44, 0.86, m2) * 0.38;
  dens *= band * (0.78 + 0.32 * br + 0.15 * u_energy);
  col = mix(col, vec3(0.34, 0.45, 0.58), dens * 0.30);

  // 6) 들숨에 차가운 달빛이 수면 전체를 조금 더 밝힌다
  col *= 1.0 + (br - 0.5) * 0.12 * live * water;
  return col;
}
#elif WORLD == 1
// 빛줄기 방: 공기 속을 흘러내리는 빛, 숨을 따르는 세기, 바닥 빛 웅덩이
vec3 world(vec2 uv, float d, float lod, float amp, float br, float t, float live) {
  // 벽에 떨어진 빛줄기 중심선 x = 0.230 + 0.298 y (실측)
  vec2 a = vec2(0.230, 0.0);
  vec2 dir = normalize(vec2(0.298, 1.0));
  vec2 rel = uv - a;
  float along = dot(rel, dir);
  float across = rel.x * dir.y - rel.y * dir.x;
  float beamW = 0.027;
  float inBeam = smoothstep(-0.02, 0.05, uv.y) * (1.0 - smoothstep(0.74, 0.785, uv.y));
  float core = exp(-pow(across / beamW, 2.0)) * inBeam;
  float halo = exp(-pow(across / (beamW * 4.2), 2.0)) * inBeam;

  // 빛 속 공기 일렁임 (아주 작게)
  float sh = vnoise(vec2(along * 36.0 - t * 0.7, across * 50.0)) - 0.5;
  vec2 suv = uv + vec2(dir.y, -dir.x) * sh * 0.0011 * halo * amp;
  vec3 col = plate(suv, lod);

  // 구름이 지나가듯 아주 느린 해의 세기 + 숨
  float sun = 0.95 + 0.05 * sin(t * 0.047) + 0.03 * sin(t * 0.113 + 1.7);
  float inten = sun * (0.86 + 0.30 * mix(0.5, br, live) + 0.06 * u_energy);
  col *= mix(1.0, inten, core);

  // 빛줄기를 따라 흘러내리는 먼지 없는 빛 안개
  float haze = fbm(vec2(along * 5.5 - t * 0.085, across * 20.0 + t * 0.015));
  haze = smoothstep(0.30, 0.92, haze);
  col += vec3(0.60, 0.70, 0.86) * halo * (0.030 + 0.070 * haze) * inten * (0.6 + 0.4 * amp);

  // 바닥 빛 웅덩이와 되비침
  float pool = exp(-pow((uv.x - 0.452) / 0.075, 2.0)) * exp(-pow((uv.y - 0.772) / 0.030, 2.0));
  col += vec3(0.70, 0.80, 0.96) * pool * 0.12 * (inten - 0.78);
  float bounce = smoothstep(0.72, 1.0, uv.y) * exp(-pow((uv.x - 0.46) / 0.36, 2.0));
  col *= 1.0 + bounce * (inten - 0.86) * 0.35;
  return col;
}
#elif WORLD == 2
// 숲 호수: 일렁이는 수면 반사, 흐르는 안개 두 겹, 숨 쉬는 안개 높이
vec3 world(vec2 uv, float d, float lod, float amp, float br, float t, float live) {
  vec2 sp = (uv - vec2(0.50, 0.505)) / vec2(0.218, 0.112);
  float stone = (1.0 - smoothstep(0.86, 1.04, length(sp))) * (1.0 - smoothstep(0.602, 0.626, uv.y));
  float water = smoothstep(0.455, 0.53, uv.y) * (1.0 - stone);
  float persp = mix(0.15, 1.0, smoothstep(0.15, 0.95, d));

  // 반사 일렁임: 가로 결이 천천히 흐른다 (동그란 물결 없음)
  float wob = sin(uv.y * 190.0 - t * 1.05 + vnoise(uv * vec2(9.0, 40.0)) * 3.2);
  vec2 suv = uv;
  suv.x += wob * 0.0012 * water * amp * persp;
  suv.y += (vnoise(vec2(uv.x * 12.0 - t * 0.12, uv.y * 55.0 - t * 0.35)) - 0.5) * 0.0020 * water * amp * persp;

  // 바람결 흐름: 수면 결이 옆으로 아주 천천히 밀린다
  float p0 = fract(t * 0.035 + vnoise(uv * 5.0) * 0.5);
  float p1 = fract(p0 + 0.5);
  float L = 0.016 * water * amp;
  vec3 c0 = plate(suv - vec2(1.0, 0.12) * L * (p0 - 0.5), lod);
  vec3 c1 = plate(suv - vec2(1.0, 0.12) * L * (p1 - 0.5), lod);
  vec3 col = mix(c0, c1, abs(p0 - 0.5) * 2.0);
  col *= 1.14;

  // 먼 숲 기슭 안개 (느림)
  float far = exp(-pow((uv.y - 0.40) / 0.11, 2.0));
  float m1 = mist(vec2(uv.x * 2.2 - t * 0.012, uv.y * 5.0), t * 0.04);
  col = mix(col, vec3(0.27, 0.36, 0.33), smoothstep(0.42, 0.86, m1) * far * 0.34);

  // 물 위에 깔린 낮은 안개: 숨에 맞춰 조금 오르내린다
  float lowY = 0.505 - (br - 0.5) * 0.020 * live;
  float low = exp(-pow((uv.y - lowY) / 0.050, 2.0));
  float m2 = mist(vec2(uv.x * 3.4 - t * 0.022 + 7.0, uv.y * 9.0), t * 0.06);
  float dens = smoothstep(0.45, 0.88, m2) * low * (0.80 + 0.30 * br + 0.12 * u_energy);
  col = mix(col, vec3(0.30, 0.40, 0.37), dens * (1.0 - stone * 0.6) * 0.36);

  // 바위에 닿는 빛이 숨에 맞춰 조금 밝아진다
  col *= 1.0 + stone * (br - 0.5) * 0.08 * live;
  return col;
}
#elif WORLD == 3
// 한지 방: 느리게 일렁이는 촛불 온기가 한지와 마루를 다시 비춘다
vec3 world(vec2 uv, float d, float lod, float amp, float br, float t, float live) {
  // 한지 결의 작은 티는 한 단계 부드럽게 (빛이 번진 종이로 보이게)
  vec2 pp = (uv - vec2(0.301, 0.468)) / vec2(0.157, 0.333);
  float paperSoft = 1.0 - smoothstep(0.90, 1.0, max(abs(pp.x), abs(pp.y)));
  vec3 col = plate(uv, lod + 1.35 * paperSoft);

  // 깜빡임 없는 느린 일렁임 (초당 0.3번 안쪽)
  float fl = 0.5
    + 0.26 * sin(t * 1.05)
    + 0.15 * sin(t * 1.83 + 1.3)
    + 0.10 * (vnoise(vec2(t * 0.9, 3.7)) - 0.5) * 2.0;
  float inten = 0.90 + 0.17 * fl * mix(0.6, 1.0, amp) + (br - 0.5) * 0.06 * live + 0.05 * u_energy;
  inten *= mix(1.0, 0.72, u_progress * live);

  vec2 hp = vec2(0.3175 + 0.006 * sin(t * 0.83), 0.643 + 0.004 * sin(t * 1.21 + 0.6));
  float paper = 1.0 - smoothstep(0.94, 1.02, max(abs(pp.x), abs(pp.y)));
  vec2 dh = (uv - hp) * vec2(1.0, 0.72);
  float hot = exp(-dot(dh, dh) / 0.030);

  col *= mix(1.0, inten, paper * (0.55 + 0.45 * hot));
  col += vec3(0.98, 0.62, 0.30) * paper * hot * (inten - 0.92) * 0.55;

  // 마루로 번지는 빛과 방 안의 온기
  float floorW = smoothstep(0.80, 0.90, uv.y) * exp(-pow((uv.x - 0.34) / 0.30, 2.0));
  col *= 1.0 + floorW * (inten - 0.95) * 0.9;
  float room = exp(-pow((uv.x - 0.32) / 0.42, 2.0)) * exp(-pow((uv.y - 0.55) / 0.55, 2.0));
  col += vec3(0.55, 0.30, 0.13) * room * (inten - 0.88) * 0.05;
  return col;
}
#else
// 사진 프로그램: 장면 프로그램이 준비되기 전에 바로 보이는 정지 장면 (같은 구도, 같은 빛)
vec3 world(vec2 uv, float d, float lod, float amp, float br, float t, float live) {
  return plate(uv, lod);
}
#endif
`;

const WORLD_MAIN_GLSL = `
vec2 coverScale(float boxA, float zoom) {
  float pa = u_plateSize.x / max(u_plateSize.y, 1.0);
  return (boxA > pa ? vec2(1.0, pa / boxA) : vec2(boxA / pa, 1.0)) / zoom;
}

// 글 뒤 그늘: 지금 글이 있는 자리에 맞춘, 안쪽이 고른 넓은 타원.
// 어두운 곳은 살짝만, 빛줄기나 한지처럼 밝은 곳은 밝기 상한까지 눌러 흰 글이 늘 또렷하게 읽힌다.
vec3 textShade(vec3 col, vec2 s, vec4 box, float amt, float capL) {
  vec2 q = (s - box.xy) / max(box.zw + vec2(0.05, 0.05), vec2(0.02));
  float d2 = dot(q, q);
  float tm = exp(-d2 * d2 * 0.85) * amt;
  float l = max(luma(col), 1e-4);
  float cap = l > capL ? capL / l : 1.0;
  col *= mix(1.0, cap, tm);
  return col * (1.0 - tm * 0.16);
}

void main() {
  vec2 s = v_uv;
  vec2 px = s * u_res;
  float aspect = u_res.x / max(u_res.y, 1.0);
  float sess = u_session;
  float t = u_time;
  float motion = u_motion;
  float amp = mix(0.62, 1.0, sess) * motion;
  float br = mix(u_idleBreath, u_breath, sess);

  vec2 shift = u_pointer * vec2(0.011, 0.007) * motion;
  float dolly = (0.010 + 0.022 * br * sess) * motion;
  float zoom = mix(1.0, 1.035, sess);
  float lodBias = u_done * 3.4;

  vec2 sc = coverScale(aspect, zoom);
  vec2 halfW = sc * 0.5;
  vec2 c = clamp(u_selfFocal, halfW, vec2(1.0) - halfW);
  vec2 uv0 = c + (s - 0.5) * sc;

  // 깊이에 따른 카메라 (고정점 반복으로 역사상)
  vec2 uv = uv0;
  for (int k = 0; k < 3; k++) {
    float dk = depthSelf(uv);
    uv = c + (uv0 - c - shift * sc * (dk - 0.30)) / (1.0 + dolly * dk);
  }
  float d = depthSelf(uv);
  float lod = max(0.0, log2(u_plateSize.x * sc.x / max(u_res.x, 1.0))) + lodBias;

  vec3 col = world(uv, d, lod, amp, br, t, sess);
  if (u_liveAmt < 0.999) col = mix(plate(uv, lod), col, u_liveAmt);

  // 장면 바꾸기: 위에 얹히는 새 장면은 먼 곳부터 가까운 곳으로 드러난다
  float alpha = 1.0;
  if (u_overlay > 0.5) {
    vec2 cO = clamp(u_otherFocal, halfW, vec2(1.0) - halfW);
    float dO = depthOther(cO + (s - 0.5) * sc);
    float x = 1.0 - mix(dO, d, 0.5);
    alpha = smoothstep(0.22, 0.78, u_mix * 1.5 - 0.25 + x * 0.5);
  }
  col *= 1.0 - 0.14 * sin(3.14159265 * u_mix);

  // 노출: 홈은 어둡게 가라앉고, 회복실에서 살아난다
  float expo = mix(0.72, 1.0, sess);
  expo *= mix(1.0, 0.50, u_done);
  expo *= mix(1.0, u_fade, sess);
  col *= expo;

  // 가장자리 어둠 (홈이 더 깊다)
  float vig = 1.0 - smoothstep(0.18, 1.02, length((s - vec2(0.5, 0.47)) * vec2(1.04, 1.22)));
  col *= mix(mix(0.26, 1.0, vig), mix(0.60, 1.0, vig), sess);

  // 글 뒤 그늘 두 자리: 큰 글(질문, 안내)과 작은 글(홈의 장면 이름과 설명). 작은 글은 더 낮게 누른다.
  if (u_textAmt > 0.003) col = textShade(col, s, u_textBox, u_textAmt, 0.30);
  if (u_textAmt2 > 0.003) col = textShade(col, s, u_textBox2, u_textAmt2, 0.24);

  // 위아래 조작 글자 뒤의 그늘 (영화 화면처럼 가장자리만)
  float bottomShade = smoothstep(0.66, 1.0, s.y);
  float topShade = 1.0 - smoothstep(0.0, 0.15, s.y);
  col *= 1.0 - bottomShade * bottomShade * mix(0.42, 0.50, sess) - topShade * 0.26;

  // 직접 호흡: 손끝 자리의 부드러운 빛 하나
  if (u_touchPower > 0.003) {
    vec2 dT = (s - u_touch) * vec2(aspect, 1.0);
    float rad = mix(0.15, 0.34, u_breath);
    float gl = exp(-dot(dT, dT) / (rad * rad)) * u_touchPower;
    col += u_accent * gl * 0.15;
  }

  // 아주 고운 필름 결 (색 띠 방지)
  float g = hash12(px + fract(t * 7.13) * 431.0) - 0.5;
  col += g * 0.016;
  outColor = vec4(clamp(col, 0.0, 1.0), alpha);
}
`;

const WORLD_UNIFORMS = [
  'u_plate', 'u_depth', 'u_selfMask', 'u_selfFocal', 'u_otherMask', 'u_otherFocal',
  'u_res', 'u_plateSize', 'u_time', 'u_motion', 'u_session', 'u_done', 'u_breath', 'u_idleBreath',
  'u_progress', 'u_energy', 'u_fade', 'u_pointer', 'u_touch', 'u_touchPower', 'u_accent',
  'u_mix', 'u_overlay', 'u_liveAmt', 'u_textBox', 'u_textAmt', 'u_textBox2', 'u_textAmt2',
];

const PLAIN = 4;

function worldFragSrc(w) {
  return `#version 300 es
precision highp float;
precision highp int;
#define WORLD ${w}

in vec2 v_uv;
out vec4 outColor;

uniform sampler2D u_plate;
uniform sampler2D u_depth;
uniform vec4 u_selfMask;
uniform vec2 u_selfFocal;
uniform vec4 u_otherMask;
uniform vec2 u_otherFocal;

uniform vec2 u_res;
uniform vec2 u_plateSize;
uniform float u_time;
uniform float u_motion;
uniform float u_session;
uniform float u_done;
uniform float u_breath;
uniform float u_idleBreath;
uniform float u_progress;
uniform float u_energy;
uniform float u_fade;
uniform vec2 u_pointer;
uniform vec2 u_touch;
uniform float u_touchPower;
uniform vec3 u_accent;
uniform float u_mix;
uniform float u_overlay;
uniform float u_liveAmt;
uniform vec4 u_textBox;
uniform float u_textAmt;
uniform vec4 u_textBox2;
uniform float u_textAmt2;

vec3 plate(vec2 uv, float lod) { return textureLod(u_plate, clamp(uv, vec2(0.001), vec2(0.999)), lod).rgb; }
float depthSelf(vec2 uv) { return dot(textureLod(u_depth, clamp(uv, vec2(0.001), vec2(0.999)), 0.0), u_selfMask); }
float depthOther(vec2 uv) { return dot(textureLod(u_depth, clamp(uv, vec2(0.001), vec2(0.999)), 0.0), u_otherMask); }
${NOISE_GLSL}
${WORLD_FUNCS_GLSL}
${WORLD_MAIN_GLSL}`;
}

// 홈 아래 작은 창은 무대를 그대로 줄이지 않는다. 장면마다 피사체 가까이 다시 잡은 구도와 밝기를 쓴다.
// fx, fy: 피사체 중심(원본 그림 기준), fyFocus: 고른 넓은 창에서의 세로 중심, crop: 창에 보이는 원본 높이 비율,
// expo: 창 밝기(어두운 돌은 올리고 밝은 빛은 내린다)
// 창마다 피사체가 창을 채우게 잡는다: 파도 마루, 바닥에 닿는 빛줄기, 이끼 바위, 불빛이 번지는 한지 면.
// 고른 넓은 창(fyFocus, cropFocus)에서는 빛줄기와 한지 쪽으로 조금 다가가, 넓어진 창의 빈 어둠 대신 피사체가 가운데를 채운다.
// 한지는 문 아래쪽 절반과 원근이 보이는 마루를 잡아, 액자 속 액자나 색 견본이 아니라 불 켜진 방으로 읽히게 한다.
// minW: 휴대폰의 정사각 창처럼 좁은 창에서도 보일 원본 폭의 하한(바위는 바위 전체가 들어온다).
export const TILE_FRAME = Object.freeze([
  Object.freeze({ fx: 0.50, fy: 0.50, fyFocus: 0.50, crop: 0.34, cropFocus: 0.34, minW: 0, expo: 1.10 }),
  Object.freeze({ fx: 0.41, fy: 0.68, fyFocus: 0.66, crop: 0.40, cropFocus: 0.30, minW: 0, expo: 0.95 }),
  Object.freeze({ fx: 0.50, fy: 0.50, fyFocus: 0.50, crop: 0.36, cropFocus: 0.36, minW: 0.40, expo: 1.45 }),
  Object.freeze({ fx: 0.34, fy: 0.80, fyFocus: 0.82, crop: 0.36, cropFocus: 0.30, minW: 0, expo: 1.00 }),
]);
const glslFloat = (v) => (Number.isInteger(v) ? `${v}.0` : String(v));
const TILE_FRAME_GLSL = `const vec2 TFOCAL[4] = vec2[4](${TILE_FRAME.map((f) => `vec2(${glslFloat(f.fx)}, ${glslFloat(f.fy)})`).join(', ')});
const float TFYF[4] = float[4](${TILE_FRAME.map((f) => glslFloat(f.fyFocus)).join(', ')});
const float TCROP[4] = float[4](${TILE_FRAME.map((f) => glslFloat(f.crop)).join(', ')});
const float TCROPF[4] = float[4](${TILE_FRAME.map((f) => glslFloat(f.cropFocus)).join(', ')});
const float TMINW[4] = float[4](${TILE_FRAME.map((f) => glslFloat(f.minW)).join(', ')});
const float TEXPO[4] = float[4](${TILE_FRAME.map((f) => glslFloat(f.expo)).join(', ')});`;

// 창 크기(가로 세로 비)에 맞춘 잘라 보기: 보이는 높이를 고정해 창이 넓어져도 피사체 크기가 튀지 않는다.
// 창이 아주 넓어 원본 폭을 넘으면 폭에 맞춘다.
export function tileCropSize(frame, boxAspect, plateAspect) {
  let w = (frame.crop * boxAspect) / plateAspect;
  let h = frame.crop;
  if (frame.minW && w < frame.minW) {
    w = frame.minW;
    h = (frame.minW * plateAspect) / boxAspect;
  }
  if (w > 1) {
    w = 1;
    h = plateAspect / boxAspect;
  }
  return { w, h };
}

// 홈 아래 작은 창 4개: 사진 한 번 읽기와 사인 몇 개뿐인 가벼운 프로그램
const TILES_FRAG_SRC = `#version 300 es
precision highp float;
precision highp int;

in vec2 v_uv;
out vec4 outColor;

uniform sampler2D u_plate0;
uniform sampler2D u_plate1;
uniform sampler2D u_plate2;
uniform sampler2D u_plate3;
uniform vec2 u_res;
uniform vec2 u_plateSize;
uniform float u_dpr;
uniform float u_time;
uniform float u_motion;
uniform float u_idleBreath;
uniform vec4 u_tiles[4];
uniform float u_tileFocus[4];
uniform float u_tileAlpha;
uniform float u_tileRadius;

${TILE_FRAME_GLSL}

float sdRoundBox(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

vec3 plateOf(int i, vec2 uv, float lod) {
  vec2 c = clamp(uv, vec2(0.001), vec2(0.999));
  if (i == 0) return textureLod(u_plate0, c, lod).rgb;
  if (i == 1) return textureLod(u_plate1, c, lod).rgb;
  if (i == 2) return textureLod(u_plate2, c, lod).rgb;
  return textureLod(u_plate3, c, lod).rgb;
}

void main() {
  vec2 px = v_uv * u_res;
  float t = u_time;
  float keep = 1.0;
  int hit = -1;
  float hitM = 0.0;
  float hitD = 0.0;
  float hitF = 0.0;
  vec4 hitR = vec4(0.0);
  vec2 hitC = vec2(0.5);
  float hitCrop = 0.5;
  float hitMinW = 0.0;
  float hitExpo = 1.0;
  for (int i = 0; i < 4; i++) {
    vec4 r = u_tiles[i];
    if (r.z < 2.0 || r.w < 2.0) continue;
    float dd = sdRoundBox(px - (r.xy + r.zw * 0.5), r.zw * 0.5, u_tileRadius);
    keep *= 1.0 - (1.0 - smoothstep(-6.0 * u_dpr, 30.0 * u_dpr, dd)) * 0.55 * u_tileAlpha;
    float m = 1.0 - smoothstep(-0.8, 0.8, dd);
    if (m > hitM) {
      hit = i;
      hitM = m;
      hitD = dd;
      hitR = r;
      hitF = u_tileFocus[i];
      hitC = vec2(TFOCAL[i].x, mix(TFOCAL[i].y, TFYF[i], hitF));
      hitCrop = mix(TCROP[i], TCROPF[i], hitF);
      hitMinW = TMINW[i];
      hitExpo = TEXPO[i];
    }
  }
  if (hit < 0) {
    outColor = vec4(0.0, 0.0, 0.0, 1.0 - keep);
    return;
  }

  float fi = float(hit);
  vec2 sl = (px - hitR.xy) / hitR.zw;
  float boxA = hitR.z / max(hitR.w, 1.0);
  float pa = u_plateSize.x / max(u_plateSize.y, 1.0);
  float ch = hitCrop / (1.0 + 0.014 * u_idleBreath * u_motion);
  vec2 sc = vec2(ch * boxA / pa, ch);
  if (sc.x < hitMinW) sc = vec2(hitMinW, hitMinW * pa / boxA);
  if (sc.x > 1.0) sc = vec2(1.0, pa / boxA);
  vec2 halfW = sc * 0.5;
  vec2 drift = vec2(sin(t * 0.11 + fi * 1.7), cos(t * 0.083 + fi * 2.3)) * 0.008 * u_motion * (sc.y / 0.5);
  vec2 c = clamp(hitC + drift, halfW, vec2(1.0) - halfW);
  vec2 uv = c + (sl - 0.5) * sc;
  float lod = max(0.0, log2(u_plateSize.x * sc.x / max(hitR.z, 1.0)));
  vec3 col = plateOf(hit, uv, lod);

  // 장면마다 작은 숨 (값싼 움직임)
  float mo = u_motion;
  if (hit == 0) {
    float path = exp(-pow((uv.x - 0.50) / 0.10, 2.0)) * smoothstep(0.46, 0.52, uv.y);
    col *= 1.0 + path * 0.12 * sin(uv.y * 44.0 - t * 1.3) * mo;
  } else if (hit == 1) {
    vec2 rel = uv - vec2(0.230, 0.0);
    float across = rel.x * 0.9584 - rel.y * 0.2856;
    float core = exp(-pow(across / 0.05, 2.0));
    col *= 1.0 + core * (u_idleBreath - 0.5) * 0.30 * mo;
  } else if (hit == 2) {
    float water = smoothstep(0.455, 0.53, uv.y);
    col *= 1.0 + water * 0.06 * sin(uv.x * 7.0 - t * 0.45) * mo;
  } else {
    float fl = 0.26 * sin(t * 1.05) + 0.15 * sin(t * 1.83 + 1.3);
    col *= 1.0 + fl * 0.12 * mo;
  }

  vec3 tc = col * hitExpo * mix(0.80, 1.12, hitF);
  tc *= mix(0.72, 1.0, 1.0 - smoothstep(0.25, 0.95, length((sl - 0.5) * vec2(1.0, 1.15))));
  float rim = 1.0 - smoothstep(0.0, 1.2 * u_dpr, abs(hitD + 0.7 * u_dpr));
  float topL = 1.0 - smoothstep(0.0, 0.6, sl.y);
  tc += vec3(1.0) * rim * (0.05 + 0.15 * topL) * mix(0.55, 1.0, hitF);
  float a = hitM * u_tileAlpha;
  outColor = vec4(tc * a, 1.0 - keep * (1.0 - a));
}`;

const TILE_UNIFORMS = [
  'u_plate0', 'u_plate1', 'u_plate2', 'u_plate3', 'u_res', 'u_plateSize', 'u_dpr', 'u_time', 'u_motion',
  'u_idleBreath', 'u_tiles[0]', 'u_tileFocus[0]', 'u_tileAlpha', 'u_tileRadius',
];

// 임계 감쇠에 가까운 스프링 (값, 속도 보존 = 도중에 바꿔도 끊기지 않는다)
function makeSpring(value, stiffness = 90, dampingRatio = 1) {
  return { value, velocity: 0, target: value, k: stiffness, z: dampingRatio };
}
function stepSpring(sp, dt) {
  const c = 2 * Math.sqrt(sp.k) * sp.z;
  const steps = Math.max(1, Math.ceil(dt / (1 / 120)));
  const h = dt / steps;
  for (let i = 0; i < steps; i++) {
    const a = sp.k * (sp.target - sp.value) - c * sp.velocity;
    sp.velocity += a * h;
    sp.value += sp.velocity * h;
  }
  if (Math.abs(sp.target - sp.value) < 1e-4 && Math.abs(sp.velocity) < 1e-4) {
    sp.value = sp.target;
    sp.velocity = 0;
  }
  return sp.value;
}

const easeInOut = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

// 장면마다 화면 가운데에 둘 자리. 숲 호수는 돌이 글 아래로 오도록 조금 위를 비춘다(넓은 화면에서만 효과).
export const WORLD_FOCAL = Object.freeze([[0.5, 0.5], [0.4, 0.46], [0.5, 0.45], [0.36, 0.5]]);
const FOCAL_BUF = WORLD_FOCAL.map((f) => new Float32Array(f));
const MASK_BUF = [0, 1, 2, 3].map((i) => {
  const m = new Float32Array(4);
  m[i] = 1;
  return m;
});
const ACCENT_BUF = [
  new Float32Array([0.42, 0.62, 0.96]),
  new Float32Array([0.74, 0.82, 0.96]),
  new Float32Array([0.44, 0.78, 0.64]),
  new Float32Array([0.98, 0.66, 0.36]),
];
const LIVE_FADE_MS = 900;

/**
 * @param {HTMLCanvasElement} canvas
 * @param {{ plates: {small: string[], large: string[]}, depth: string }} assets
 */
export function createLivingCanvasEngine(canvas, assets) {
  let gl = null;
  let ctx2d = null;
  let usingWebGL = false;
  let parallelExt = null;
  let aniso = null;
  let rafId = null;
  let destroyed = false;
  let frameCount = 0;
  let lastMs = performance.now();
  const startMs = performance.now();

  const isSmallScreen = Math.max(window.innerWidth, window.innerHeight) * Math.min(window.devicePixelRatio || 1, 2) < 1900;
  const plateUrls = (isSmallScreen ? assets.plates.small : assets.plates.large) || assets.plates.large;
  const plateImages = [null, null, null, null];
  const plateTextures = [null, null, null, null];
  let depthTexture = null;
  let depthBitmap = null;
  let plateSize = [2048, 1530];
  let loadedCount = 0;
  let depthLoaded = false;

  const programs = { plain: null, tiles: null, worlds: [null, null, null, null] };
  let worldsQueued = false;
  const liveAmt = [0, 0, 0, 0];

  const reduceMotion = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const st = {
    worldA: 0,
    worldB: 0,
    worldMix: 0,
    mixStart: 0,
    mixDur: 1100,
    mixing: false,
    pending: -1,
    breath: 0.2,
    smoothBreath: 0.2,
    progress: 0,
    energy: 0,
    fade: 1,
    smoothFade: 1,
    ptrX: 0,
    ptrY: 0,
    ptrTX: 0,
    ptrTY: 0,
    touchX: 0.5,
    touchY: 0.5,
    touchTarget: 0,
    touchPower: 0,
    tileFocusIdx: 0,
    motion: reduceMotion ? 0.25 : 1,
    dprScale: 1,
    slowFrames: 0,
    fastFrames: 0,
    // 글 그늘 두 자리: 0은 큰 글(질문, 안내), 1은 작은 글(홈의 장면 이름과 설명)
    textZones: [
      { box: new Float32Array([0.5, 0.36, 0.2, 0.04]), seen: false, amt: 0 },
      { box: new Float32Array([0.5, 0.80, 0.1, 0.03]), seen: false, amt: 0 },
    ],
  };
  let textProvider = null;

  const session = makeSpring(0, 26, 1);
  const done = makeSpring(0, 30, 1);
  const tileAlpha = makeSpring(1, 40, 1);
  const tileFocus = [makeSpring(1, 70, 0.9), makeSpring(0, 70, 0.9), makeSpring(0, 70, 0.9), makeSpring(0, 70, 0.9)];
  let tileProvider = null;
  const tileBuf = new Float32Array(16);
  const tileFocusBuf = new Float32Array(4);
  let tileRadiusCss = 16;

  // ---------------------------------------------------------------- 프로그램: 만들기는 바로, 확인은 끝난 뒤에만
  function createProgramEntry(fsSrc, names) {
    const vs = gl.createShader(gl.VERTEX_SHADER);
    gl.shaderSource(vs, VERT_SRC);
    gl.compileShader(vs);
    const fs = gl.createShader(gl.FRAGMENT_SHADER);
    gl.shaderSource(fs, fsSrc);
    gl.compileShader(fs);
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    return { prog, vs, fs, names, locs: null, state: 'compiling', startMs: performance.now(), readyMs: 0 };
  }

  // 병렬 번역이 있으면 끝났는지만 묻고(멈추지 않음), 끝났을 때만 결과를 확인한다.
  function pollProgram(entry, force = false) {
    if (!entry || entry.state !== 'compiling') return;
    if (!force && parallelExt && !gl.getProgramParameter(entry.prog, parallelExt.COMPLETION_STATUS_KHR)) return;
    if (!gl.getProgramParameter(entry.prog, gl.LINK_STATUS)) {
      console.warn('SYNK Calm shader:', gl.getShaderInfoLog(entry.fs) || gl.getProgramInfoLog(entry.prog));
      entry.state = 'failed';
      return;
    }
    entry.locs = {};
    for (const n of entry.names) entry.locs[n] = gl.getUniformLocation(entry.prog, n);
    gl.deleteShader(entry.vs);
    gl.deleteShader(entry.fs);
    entry.state = 'ready';
    entry.readyMs = performance.now();
  }

  function pollPrograms() {
    if (!parallelExt) return;
    pollProgram(programs.plain);
    pollProgram(programs.tiles);
    for (const e of programs.worlds) pollProgram(e);
  }

  // 장면 프로그램은 첫 화면을 그린 뒤에 만든다. 지금 장면이 먼저다.
  function queueWorldPrograms() {
    if (worldsQueued || !gl) return;
    worldsQueued = true;
    const order = [st.worldA, ...[0, 1, 2, 3].filter((w) => w !== st.worldA)];
    if (parallelExt) {
      for (const w of order) programs.worlds[w] = createProgramEntry(worldFragSrc(w), WORLD_UNIFORMS);
      return;
    }
    // 병렬 번역이 없는 브라우저: 하나씩 짧게 나눠 만든다
    let k = 0;
    const next = () => {
      if (destroyed || !gl || !usingWebGL || k >= order.length) return;
      const w = order[k++];
      if (!programs.worlds[w]) {
        programs.worlds[w] = createProgramEntry(worldFragSrc(w), WORLD_UNIFORMS);
        pollProgram(programs.worlds[w], true);
      }
      setTimeout(next, 350);
    };
    setTimeout(next, 120);
  }

  function makeTexture(rgba) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(rgba));
    return tex;
  }

  function initWebGL() {
    try {
      if (!gl) {
        gl = canvas.getContext('webgl2', {
          alpha: false,
          antialias: false,
          premultipliedAlpha: false,
          powerPreference: 'high-performance',
          preserveDrawingBuffer: true,
        });
      }
      if (!gl) return false;
      parallelExt = gl.getExtension('KHR_parallel_shader_compile');
      aniso = gl.getExtension('EXT_texture_filter_anisotropic') || gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic');

      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

      for (let i = 0; i < 4; i++) plateTextures[i] = makeTexture([0, 0, 0, 255]);
      depthTexture = makeTexture([0, 0, 0, 0]);

      programs.plain = createProgramEntry(worldFragSrc(PLAIN), WORLD_UNIFORMS);
      programs.tiles = createProgramEntry(TILES_FRAG_SRC, TILE_UNIFORMS);
      programs.worlds = [null, null, null, null];
      worldsQueued = false;
      for (let i = 0; i < 4; i++) liveAmt[i] = 0;
      if (!parallelExt) {
        // 가벼운 두 프로그램은 바로 확인해도 짧다
        pollProgram(programs.plain, true);
        pollProgram(programs.tiles, true);
      }
      return true;
    } catch (err) {
      console.warn('SYNK Calm WebGL:', err);
      return false;
    }
  }

  usingWebGL = initWebGL();
  if (!usingWebGL) ctx2d = canvas.getContext('2d');

  function uploadPlate(i, img) {
    if (!usingWebGL || !gl) return;
    gl.activeTexture(gl.TEXTURE0 + i);
    gl.bindTexture(gl.TEXTURE_2D, plateTextures[i]);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.BROWSER_DEFAULT_WEBGL);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
  }

  function uploadDepth(img) {
    if (!usingWebGL || !gl) return;
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D, depthTexture);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.BROWSER_DEFAULT_WEBGL);
  }

  plateUrls.forEach((url, i) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      plateImages[i] = img;
      plateSize = [img.naturalWidth || plateSize[0], img.naturalHeight || plateSize[1]];
      uploadPlate(i, img);
      loadedCount++;
    };
    img.src = url;
  });

  function loadDepth() {
    if (!assets.depth) return;
    // 깊이 판은 RGBA 네 통로가 서로 다른 장면이다. 알파를 곱하지 않도록 ImageBitmap으로 읽는다.
    if (depthBitmap) {
      uploadDepth(depthBitmap);
      return;
    }
    fetch(assets.depth)
      .then((r) => r.blob())
      .then((b) => (typeof createImageBitmap === 'function'
        ? createImageBitmap(b, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' })
        : null))
      .then((bmp) => {
        if (bmp) {
          depthBitmap = bmp;
          uploadDepth(bmp);
          depthLoaded = true;
        }
      })
      .catch(() => { /* 깊이가 없으면 평면으로 그린다 */ });
  }
  loadDepth();

  function currentDpr() {
    const base = Math.min(window.devicePixelRatio || 1, isSmallScreen ? 1.6 : 1.5);
    return Math.max(0.6, base * st.dprScale);
  }

  function resize() {
    const dpr = currentDpr();
    const w = Math.max(1, Math.round(window.innerWidth * dpr));
    const h = Math.max(1, Math.round(window.innerHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    if (usingWebGL && gl) gl.viewport(0, 0, w, h);
    return dpr;
  }

  function drawFallback2D() {
    if (!ctx2d) return;
    const w = canvas.width;
    const h = canvas.height;
    ctx2d.fillStyle = '#000';
    ctx2d.fillRect(0, 0, w, h);
    const drawCover = (img, x, y, bw, bh, alpha) => {
      if (!img) return;
      const ia = img.naturalWidth / img.naturalHeight;
      const ba = bw / bh;
      let sw = img.naturalWidth;
      let sh = img.naturalHeight;
      if (ba > ia) sh = sw / ba; else sw = sh * ba;
      const sx = (img.naturalWidth - sw) / 2;
      const sy = (img.naturalHeight - sh) / 2;
      ctx2d.globalAlpha = alpha;
      ctx2d.drawImage(img, sx, sy, sw, sh, x, y, bw, bh);
      ctx2d.globalAlpha = 1;
    };
    // 작은 창: GPU 판과 같은 구도(피사체 가까이)와 밝기
    const drawTile = (img, frame, x, y, bw, bh, alpha, focus) => {
      if (!img) return;
      const W = img.naturalWidth;
      const H = img.naturalHeight;
      const { w: fw, h: fh } = tileCropSize({ crop: frame.crop + (frame.cropFocus - frame.crop) * focus, minW: frame.minW }, bw / bh, W / H);
      const sw = fw * W;
      const sh = fh * H;
      const fy = frame.fy + (frame.fyFocus - frame.fy) * focus;
      const sx = Math.min(W - sw, Math.max(0, frame.fx * W - sw / 2));
      const sy = Math.min(H - sh, Math.max(0, fy * H - sh / 2));
      ctx2d.globalAlpha = alpha;
      ctx2d.filter = `brightness(${frame.expo})`;
      ctx2d.drawImage(img, sx, sy, sw, sh, x, y, bw, bh);
      ctx2d.filter = 'none';
      ctx2d.globalAlpha = 1;
    };
    const target = st.worldMix > 0.5 ? st.worldB : st.worldA;
    drawCover(plateImages[target], 0, 0, w, h, 0.55 + 0.4 * session.value);
    if (tileAlpha.value > 0.05) {
      for (let i = 0; i < 4; i++) {
        const o = i * 4;
        if (tileBuf[o + 2] < 2) continue;
        drawTile(plateImages[i], TILE_FRAME[i], tileBuf[o], tileBuf[o + 1], tileBuf[o + 2], tileBuf[o + 3], tileAlpha.value * (0.78 + 0.22 * tileFocus[i].value), tileFocus[i].value);
      }
    }
  }

  function pollTiles(dpr) {
    if (!tileProvider) return;
    const rects = tileProvider();
    for (let i = 0; i < 4; i++) {
      const r = rects && rects[i];
      const o = i * 4;
      if (r && r.width > 1 && r.height > 1) {
        tileBuf[o] = r.left * dpr;
        tileBuf[o + 1] = r.top * dpr;
        tileBuf[o + 2] = r.width * dpr;
        tileBuf[o + 3] = r.height * dpr;
      } else {
        tileBuf[o + 2] = 0;
        tileBuf[o + 3] = 0;
      }
    }
  }

  // 글 자리를 따라간다 (장면이 바뀌거나 글 줄 수가 바뀌어도 그늘이 부드럽게 옮겨 간다).
  // 알려 주는 쪽은 사각형 하나나 [큰 글, 작은 글] 둘을 준다.
  function pollTextZone(dt) {
    const raw = textProvider ? textProvider() : null;
    const rects = Array.isArray(raw) ? raw : [raw];
    const W = Math.max(1, window.innerWidth);
    const H = Math.max(1, window.innerHeight);
    for (let z = 0; z < st.textZones.length; z++) {
      const zone = st.textZones[z];
      const r = rects[z];
      let target = 0;
      if (r && r.right - r.left > 1 && r.bottom - r.top > 1) {
        const next = [
          (r.left + r.right) / 2 / W,
          (r.top + r.bottom) / 2 / H,
          Math.max(0.01, (r.right - r.left) / 2 / W),
          Math.max(0.01, (r.bottom - r.top) / 2 / H),
        ];
        const k = zone.seen ? 1 - Math.exp(-dt * 8) : 1;
        for (let i = 0; i < 4; i++) zone.box[i] += (next[i] - zone.box[i]) * k;
        zone.seen = true;
        target = 1;
      }
      zone.amt += (target - zone.amt) * (1 - Math.exp(-dt * 4));
    }
  }

  function adaptResolution(dtMs) {
    if (dtMs > 26) st.slowFrames++; else st.slowFrames = Math.max(0, st.slowFrames - 1);
    if (dtMs < 13) st.fastFrames++; else st.fastFrames = 0;
    if (st.slowFrames > 45 && st.dprScale > 0.55) {
      st.dprScale = Math.max(0.55, st.dprScale - 0.12);
      st.slowFrames = 0;
    } else if (st.fastFrames > 240 && st.dprScale < 1) {
      st.dprScale = Math.min(1, st.dprScale + 0.08);
      st.fastFrames = 0;
    }
  }

  function startWorldMix(target, nowMs, fast) {
    st.worldB = target;
    st.worldMix = 0;
    st.mixStart = nowMs;
    st.mixDur = fast ? 620 : 1050;
    st.mixing = true;
  }

  // ---------------------------------------------------------------- 그리기
  function drawWorldPass(w, other, overlay, t, idleBreath) {
    const own = programs.worlds[w];
    const e = own && own.state === 'ready' ? own : programs.plain;
    const L = e.locs;
    gl.useProgram(e.prog);
    gl.uniform1i(L.u_plate, w);
    gl.uniform1i(L.u_depth, 4);
    gl.uniform4fv(L.u_selfMask, MASK_BUF[w]);
    gl.uniform2fv(L.u_selfFocal, FOCAL_BUF[w]);
    const o = other >= 0 ? other : w;
    gl.uniform4fv(L.u_otherMask, MASK_BUF[o]);
    gl.uniform2fv(L.u_otherFocal, FOCAL_BUF[o]);
    gl.uniform1f(L.u_overlay, overlay);
    gl.uniform1f(L.u_liveAmt, e === own ? liveAmt[w] : 1);
    gl.uniform2f(L.u_res, canvas.width, canvas.height);
    gl.uniform2f(L.u_plateSize, plateSize[0], plateSize[1]);
    gl.uniform1f(L.u_time, t);
    gl.uniform1f(L.u_motion, st.motion);
    gl.uniform1f(L.u_session, clamp01(session.value));
    gl.uniform1f(L.u_done, clamp01(done.value));
    gl.uniform1f(L.u_breath, st.smoothBreath);
    gl.uniform1f(L.u_idleBreath, idleBreath);
    gl.uniform1f(L.u_progress, st.progress);
    gl.uniform1f(L.u_energy, st.energy);
    gl.uniform1f(L.u_fade, st.smoothFade);
    gl.uniform2f(L.u_pointer, st.ptrX, st.ptrY);
    gl.uniform2f(L.u_touch, st.touchX, st.touchY);
    gl.uniform1f(L.u_touchPower, st.touchPower);
    gl.uniform3fv(L.u_accent, ACCENT_BUF[st.worldA]);
    gl.uniform1f(L.u_mix, st.mixing ? st.worldMix : 0);
    gl.uniform4fv(L.u_textBox, st.textZones[0].box);
    gl.uniform1f(L.u_textAmt, st.textZones[0].amt);
    gl.uniform4fv(L.u_textBox2, st.textZones[1].box);
    gl.uniform1f(L.u_textAmt2, st.textZones[1].amt);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  function drawTilesPass(t, dpr, idleBreath) {
    const e = programs.tiles;
    if (!e || e.state !== 'ready') return;
    // 작은 창과 그림자 자리만 그린다
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (let i = 0; i < 4; i++) {
      const o = i * 4;
      if (tileBuf[o + 2] < 2) continue;
      x0 = Math.min(x0, tileBuf[o]);
      y0 = Math.min(y0, tileBuf[o + 1]);
      x1 = Math.max(x1, tileBuf[o] + tileBuf[o + 2]);
      y1 = Math.max(y1, tileBuf[o + 1] + tileBuf[o + 3]);
    }
    if (!Number.isFinite(x0)) return;
    const margin = 34 * dpr;
    const sx = Math.max(0, Math.floor(x0 - margin));
    const sTop = Math.max(0, Math.floor(y0 - margin));
    const sx1 = Math.min(canvas.width, Math.ceil(x1 + margin));
    const sBottom = Math.min(canvas.height, Math.ceil(y1 + margin));
    if (sx1 <= sx || sBottom <= sTop) return;
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(sx, canvas.height - sBottom, sx1 - sx, sBottom - sTop);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    const L = e.locs;
    gl.useProgram(e.prog);
    gl.uniform1i(L.u_plate0, 0);
    gl.uniform1i(L.u_plate1, 1);
    gl.uniform1i(L.u_plate2, 2);
    gl.uniform1i(L.u_plate3, 3);
    gl.uniform2f(L.u_res, canvas.width, canvas.height);
    gl.uniform2f(L.u_plateSize, plateSize[0], plateSize[1]);
    gl.uniform1f(L.u_dpr, dpr);
    gl.uniform1f(L.u_time, t);
    gl.uniform1f(L.u_motion, st.motion);
    gl.uniform1f(L.u_idleBreath, idleBreath);
    gl.uniform4fv(L['u_tiles[0]'], tileBuf);
    gl.uniform1fv(L['u_tileFocus[0]'], tileFocusBuf);
    gl.uniform1f(L.u_tileAlpha, clamp01(tileAlpha.value));
    gl.uniform1f(L.u_tileRadius, tileRadiusCss * dpr);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.BLEND);
  }

  function drawGL(t, dpr, idleBreath) {
    if (!programs.plain || programs.plain.state !== 'ready') {
      gl.disable(gl.BLEND);
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      return;
    }
    for (let i = 0; i < 4; i++) {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, plateTextures[i]);
    }
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D, depthTexture);

    gl.disable(gl.BLEND);
    drawWorldPass(st.worldA, -1, 0, t, idleBreath);
    if (st.mixing && st.worldMix > 0.001) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      drawWorldPass(st.worldB, st.worldA, 1, t, idleBreath);
      gl.disable(gl.BLEND);
    }
    if (tileAlpha.value > 0.003) drawTilesPass(t, dpr, idleBreath);
  }

  function frame(nowMs) {
    if (destroyed) return;
    rafId = requestAnimationFrame(frame);
    if (document.hidden) { lastMs = nowMs; return; }
    const dtMs = Math.min(100, Math.max(0, nowMs - lastMs));
    lastMs = nowMs;
    const dt = dtMs / 1000;
    if (frameCount > 30) adaptResolution(dtMs);
    const dpr = resize();
    frameCount++;
    const t = (nowMs - startMs) / 1000;

    // 장면 바꾸기 (먼 곳부터)
    if (st.mixing) {
      const raw = clamp01((nowMs - st.mixStart) / st.mixDur);
      st.worldMix = easeInOut(raw);
      if (raw >= 1) {
        st.worldA = st.worldB;
        st.worldMix = 0;
        st.mixing = false;
        if (st.pending >= 0 && st.pending !== st.worldA) {
          const next = st.pending;
          st.pending = -1;
          startWorldMix(next, nowMs, true);
        } else {
          st.pending = -1;
        }
      }
    }

    stepSpring(session, dt);
    stepSpring(done, dt);
    stepSpring(tileAlpha, dt);
    for (let i = 0; i < 4; i++) {
      tileFocus[i].target = i === st.tileFocusIdx ? 1 : 0;
      tileFocusBuf[i] = clamp01(stepSpring(tileFocus[i], dt));
    }

    const follow = 1 - Math.exp(-dt * 7.5);
    st.smoothBreath += (st.breath - st.smoothBreath) * follow;
    st.touchPower += (st.touchTarget - st.touchPower) * (1 - Math.exp(-dt * 6));
    st.smoothFade += (st.fade - st.smoothFade) * (1 - Math.exp(-dt * 3.5));
    const pf = 1 - Math.exp(-dt * 3.2);
    st.ptrX += (st.ptrTX - st.ptrX) * pf;
    st.ptrY += (st.ptrTY - st.ptrY) * pf;
    // 홈의 미리보기 숨: 0.1Hz(10초) 공명 리듬
    const idleBreath = st.motion < 0.5 ? 0.5 : 0.5 - 0.5 * Math.cos((2 * Math.PI * t) / 10);

    pollTiles(dpr);
    pollTextZone(dt);

    if (usingWebGL && gl) {
      if (frameCount >= 2) queueWorldPrograms();
      pollPrograms();
      for (let i = 0; i < 4; i++) {
        const e = programs.worlds[i];
        if (e && e.state === 'ready' && liveAmt[i] < 1) liveAmt[i] = Math.min(1, liveAmt[i] + dtMs / LIVE_FADE_MS);
      }
      drawGL(t, dpr, idleBreath);
    } else {
      drawFallback2D();
    }
  }

  function onContextLost(e) {
    e.preventDefault();
    if (rafId !== null) cancelAnimationFrame(rafId);
    rafId = null;
    programs.plain = null;
    programs.tiles = null;
    programs.worlds = [null, null, null, null];
  }
  function onContextRestored() {
    usingWebGL = initWebGL();
    plateImages.forEach((img, i) => { if (img) uploadPlate(i, img); });
    loadDepth();
    if (rafId === null && !destroyed) rafId = requestAnimationFrame(frame);
  }
  canvas.addEventListener('webglcontextlost', onContextLost, false);
  canvas.addEventListener('webglcontextrestored', onContextRestored, false);

  rafId = requestAnimationFrame(frame);

  const stateOf = (e) => (e ? e.state : 'none');
  const msOf = (e) => (e && e.readyMs ? Math.round(e.readyMs - e.startMs) : null);

  return {
    isWebGL: () => usingWebGL,
    getLoadedCount: () => loadedCount,
    isDepthLoaded: () => depthLoaded,
    getFrameCount: () => frameCount,
    getTransition: () => session.value,
    getWorld: () => ({ a: st.worldA, b: st.worldB, mix: st.worldMix, mixing: st.mixing }),
    getResolutionScale: () => st.dprScale,
    getMotion: () => st.motion,
    /** 셰이더 준비 상태 (점검용) */
    getRenderStatus: () => ({
      parallel: Boolean(parallelExt),
      plain: stateOf(programs.plain),
      tiles: stateOf(programs.tiles),
      worlds: programs.worlds.map(stateOf),
      worldMs: programs.worlds.map(msOf),
      plainMs: msOf(programs.plain),
      live: liveAmt.slice(),
    }),

    setTileProvider(fn, radiusCss = 16) {
      tileProvider = typeof fn === 'function' ? fn : null;
      tileRadiusCss = radiusCss;
    },

    /** 글 자리를 알려 주는 함수 (화면 좌표의 left, right, top, bottom 또는 없으면 null) */
    setTextZoneProvider(fn) {
      textProvider = typeof fn === 'function' ? fn : null;
    },

    setTileFocus(idx) {
      st.tileFocusIdx = Math.max(0, Math.min(3, idx | 0));
    },

    /** 무대에 세울 장면을 바꾼다. 바꾸는 중이면 끝난 뒤 바로 이어서 바꾼다. */
    setWorld(idx, { immediate = false } = {}) {
      const target = Math.max(0, Math.min(3, idx | 0));
      if (immediate) {
        st.worldA = target;
        st.worldB = target;
        st.worldMix = 0;
        st.mixing = false;
        st.pending = -1;
        return;
      }
      if (st.mixing) {
        if (target === st.worldB) { st.pending = -1; return; }
        st.pending = target;
        return;
      }
      if (target === st.worldA) return;
      startWorldMix(target, performance.now(), false);
    },

    setSessionPresence(on, { immediate = false } = {}) {
      session.target = on ? 1 : 0;
      tileAlpha.target = on ? 0 : 1;
      if (immediate) {
        session.value = session.target;
        session.velocity = 0;
        tileAlpha.value = tileAlpha.target;
        tileAlpha.velocity = 0;
      }
    },

    setDone(on, { immediate = false } = {}) {
      done.target = on ? 1 : 0;
      if (immediate) {
        done.value = done.target;
        done.velocity = 0;
      }
    },

    setPointer(nx, ny) {
      st.ptrTX = Math.max(-1, Math.min(1, nx * 2 - 1));
      st.ptrTY = Math.max(-1, Math.min(1, ny * 2 - 1));
    },

    setReducedMotion(on) {
      st.motion = on ? 0.25 : 1;
    },

    updateSession({ breathValue = 0, progress = 0, lowEnergy = 0, fadeGain = 1 } = {}) {
      st.breath = clamp01(breathValue);
      st.progress = clamp01(progress);
      st.energy = clamp01(lowEnergy);
      st.fade = clamp01(fadeGain);
    },

    setTouchGlow(on, clientX, clientY) {
      st.touchTarget = on ? 1 : 0;
      if (on && typeof clientX === 'number' && typeof clientY === 'number') {
        st.touchX = clamp01(clientX / Math.max(1, window.innerWidth));
        st.touchY = clamp01(clientY / Math.max(1, window.innerHeight));
      }
    },

    destroy() {
      destroyed = true;
      if (rafId !== null) cancelAnimationFrame(rafId);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      canvas.removeEventListener('webglcontextrestored', onContextRestored);
    },
  };
}
