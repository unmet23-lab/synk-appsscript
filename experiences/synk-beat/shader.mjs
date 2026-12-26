// 무대, 젤리, 날아가는 글자의 셰이더. 빛과 재질은 블렌더에서 구운 그림이 가지고 있고, 여기서는 조명을 더하고 종이에 잉크를 찍는다.

const COMMON = `#version 300 es
precision highp float;
precision highp sampler2DArray;
vec3 srgb(vec3 c) { c = clamp(c, 0., 1.); return mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(.0031308, c)); }
vec3 tone(vec3 x) { return mix(x, 1. - exp(-(x - .55) / .45) * .45, step(.55, x)); }
// 누른 자리의 노랑(#fed027). 빛으로 더하면 빨강이 먼저 차 주황으로 새므로 화면 값에서 섞는다
// y 얼마나 켜졌나, k 속빛의 두께(얇은 가장자리는 조금 짙은 노랑. 더 어둡게 하면 갈색 테두리가 된다), h 겉에 앉은 흰 윤기
vec3 gold(vec3 c, float y, float k, float h) { return mix(c, mix(vec3(.975, .705, .035), vec3(1., .826, .165), k) + vec3(0., .13, .50) * h, y); }
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
`;

export const FULL_VERT = `#version 300 es
in vec2 aAt; void main() { gl_Position = vec4(aAt, 0., 1.); }`;

export const PACK_FRAG = `${COMMON}
uniform sampler2D u0, u1, u2, u3; uniform vec2 uSize; out vec4 o;
void main() { vec2 p = gl_FragCoord.xy / uSize; o = vec4(texture(u0, p).r, texture(u1, p).r, texture(u2, p).r, texture(u3, p).r); }`;

export const STAGE_FRAG = `${COMMON}
uniform vec4 uScreen;            // 너비, 높이(css px), 1css의 기기 점, 노래의 초
uniform vec4 uFit;               // 가운데 x, y(css px), 배율, 멀미를 줄인 화면이면 1
uniform vec4 uFrame;             // 그림이 담는 자리: 왼쪽, 위, 너비, 높이
uniform vec4 uCam;               // 높이, 뒤로 물러난 거리, sin, cos
uniform vec4 uCam2;              // 초점, 종이까지, 종이 너비, 종이에서 쓰는 높이
uniform vec4 uGainA, uGainB;     // amb key slit up1 | up2 up3 up4 box
uniform vec4 uGainC;             // sky1 sky2 fog1 fog2
uniform vec2 uDrift;             // 안개 두 장이 흘러간 만큼
uniform vec4 uSpot;              // 따라가는 조명이 종이에 앉은 자리: 가운데 x, y(종이에서 0에서 1), 반지름(단위), 세기
uniform sampler2D uPlateA, uPlateB, uPlateC, uPlateD, uGrain, uCombo;
uniform sampler2DArray uSheet;   // 줄마다 한 장: R 글자, G 글자의 번호
uniform sampler2D uGlyph;        // 글자마다: 잉크의 진하기, 번진 정도, 눌린 자국, 틀린 글자
uniform vec4 uRoll;              // 지금 장, 다음 장, 올라간 정도, 종이의 떨림
uniform float uPeek;             // 앞 종이의 아랫단이 미리 걷힌 높이. 그 아래로 다음 종이의 문장과 뜻이 먼저 보인다
uniform vec4 uRoad;              // 줄 수, 길의 반 너비, 치는 선의 밝기, 이어치기 숫자의 밝기
uniform vec3 uTone;              // 종이 세 장이 노랑으로 차오른 높이. 0이면 흰 종이, 1이면 온통 노랑
uniform vec4 uCount;             // 이어치기 숫자가 눕는 자리: 가운데 x, 아래 y, 너비, 높이. x와 너비는 깊이로 나눈 값이라 옆에 놓아도 기울지 않는다
uniform float uLane[7];          // 줄마다 방금 친 빛
uniform vec4 uString[4];         // 치는 선은 현이다. 눌린 자리 x, 깊이, 튕긴 뒤의 초(눌려 있으면 음수), 1이면 온 줄이 함께 눌린다
uniform float uBars[6];
uniform vec2 uShot[7];            // 줄마다 종이로 달려가는 빛: 머리의 자리, 세기
uniform vec4 uTail[8];           // 긴 음과 미끄러지는 음의 띠: 앞 끝의 x, 반 너비, 앞 끝, 뒤 끝
uniform vec4 uBurn[8];           // 띠의 흰 빛, 누르고 있는 노란 빛, 뒤 끝의 x, 이보다 앞은 이미 지나갔다
uniform vec2 uDim;               // 화면 전체의 밝기, 줄 선이 끝나는 자리
out vec4 outColor;
const float GAP = .52;
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.), f.x), f.y); }
// 현의 모양: 누르면 그 자리가 꺾이고, 놓으면 그 꺾임이 두 끝으로 달려갔다가 뒤집혀 돌아온다
float bent(float u, float a, float whole) { float f = u < a ? u / a : (1. - u) / (1. - a); return whole > .5 ? 1. - pow(abs(2. * u - 1.), 5.) : f < .86 ? f : .86 + (f - .86) * .45; }
float odd(float u, float a, float whole) { u = mod(u, 2.); return u <= 1. ? bent(u, a, whole) : -bent(2. - u, a, whole); }
float string_(float x, float half_) {
  float u = clamp((x + half_) / (2. * half_), 0., 1.), y = 0.;
  for (int i = 0; i < 4; i++) { vec4 q = uString[i]; if (q.y < .0005) continue; float a = clamp((q.x + half_) / (2. * half_), .06, .94), c = q.z * 13.; y -= q.y * (q.z < 0. ? bent(u, a, q.w) : .5 * (odd(u - c, a, q.w) + odd(u + c, a, q.w))); }
  return y;
}
// 따라가는 조명의 둥근 자리. 가장자리만 조금 무르다
float pool(vec2 w, float soft) { vec2 d = (w - uSpot.xy) * uCam2.zw; float r = length(d * vec2(1., .94)) / uSpot.z; return (1. - smoothstep(1. - soft, 1. + soft * .5, r)) * (1. - .20 * r * r) * uSpot.w; }
// 종이의 한 자리에 묻은 잉크. x 잉크, y 눌린 자국의 그늘
float fine = 0.;                 // 기기 점 하나에 글자판의 점이 몇 개(2의 몇 제곱) 들어가는지. 성긴 화면에서도 가는 테두리가 끊기지 않게 그만큼 흐린 장에서 읽는다
vec2 sheet(vec2 w, float layer, float lod, float grain) {
  if (w.x <= 0. || w.x >= 1. || w.y <= 0. || w.y >= 1.) return vec2(0.);
  vec2 size = vec2(textureSize(uSheet, 0).xy), uv = vec2(w.x, 1. - w.y);
  float id = texelFetch(uSheet, ivec3(ivec2(uv * size), int(layer)), 0).g * 255.;
  if (id < .5) return vec2(0.);
  vec4 g = texelFetch(uGlyph, ivec2(int(id + .5) - 1, int(layer)), 0);
  float sharp = textureLod(uSheet, vec3(uv, layer), lod + max(fine - .5, 0.)).r, soft = textureLod(uSheet, vec3(uv, layer), 3.2).r;
  float wet = smoothstep(1. - g.y, 1.35 - g.y * .6, soft * 1.25), cover = mix(wet, sharp, smoothstep(.55, 1., g.y));
  // 옅은 글자는 흐린 검정이 아니라 마른 잉크다. 까만 알갱이 사이로 종이가 비친다(흐리게 섞으면 노랑 위에서 갈색이 된다)
  vec2 at = uv * size; float thin = (1. - smoothstep(.34, .74, g.x)), full = smoothstep(-.12, .30, g.x * 1.22 - grain * .62) * min(1., g.x * 1.6), dry = thin > 0. && g.x > .001 ? smoothstep(-.05, .05, g.x * 1.38 - noise(at / 2.6) * .55 - noise(at / 7.) * .45) : 0.;
  float ink = cover * mix(full, dry, thin) * step(.001, g.x);
  // 눌린 자국: 빛이 위에서 오니 위쪽 안벽에 그늘이 지고 아래쪽 안벽이 밝다. 거꾸로 하면 돋은 글자로 보인다
  vec2 d = vec2(.7, 2.1) / size;
  float edge = textureLod(uSheet, vec3(uv - d, layer), 1.2).r - textureLod(uSheet, vec3(uv + d, layer), 1.2).r;
  if (g.w > 2.5) {  // 길게 부르는 글자는 테두리로 앉아, 누르고 있는 만큼 아래에서 잉크가 차오른다. 이때 g.x는 잉크가 닿은 높이다
    float line = g.x + (noise(vec2(uv.x * 52., g.x * 34.)) - .5) * .010, rim = textureLod(uSheet, vec3(uv, layer), 1.35 + lod + fine).r;
    return vec2(mix(smoothstep(.10, .40, rim) * (1. - smoothstep(.52, .86, rim)) * .8, sharp, smoothstep(-.0030, .0030, uv.y - line)), g.z * (edge * .22 - sharp * .13));
  }
  if (g.w > 1.5) { float rim = textureLod(uSheet, vec3(uv, layer), 1.35 + lod + fine).r; return vec2(smoothstep(.10, .40, rim) * (1. - smoothstep(.52, .86, rim)) * g.x, g.z * (edge * .22 - sharp * .13)); }  // 놓친 글자는 테두리만 남는다
  return vec2(ink, g.z * (edge * .22 - sharp * .13));
}
// 넘어가는 앞 종이의 아랫단. 당겨 올릴 때 가운데가 조금 처진다. 넘어가지 않을 때는 종이 아래에 있다
float hem(float x) { float up = uRoll.z + uPeek; return up > .001 ? up - .020 * sin(3.1416 * uRoll.z) * (1. - (2. * x - 1.) * (2. * x - 1.)) : -1.; }
// 젖은 바닥에 비친 글자. 번져서 결도 눌린 자국도 보이지 않으니, 찍힌 글자의 꼴만 흐리게 읽는다
float ghost(vec2 w, float lod) {
  if (w.x <= 0. || w.x >= 1. || w.y <= 0. || w.y >= 1.) return 0.; bool next = w.y < hem(w.x); float layer = next ? uRoll.y : uRoll.x; if (!next) w.y -= uRoll.z; if (w.y <= 0.) return 0.;
  vec2 uv = vec2(w.x, 1. - w.y); float id = texelFetch(uSheet, ivec3(ivec2(uv * vec2(textureSize(uSheet, 0).xy)), int(layer)), 0).g * 255.; if (id < .5) return 0.;
  vec4 g = texelFetch(uGlyph, ivec2(int(id + .5) - 1, int(layer)), 0); return g.w > 1.5 && g.w < 2.5 ? 0. : textureLod(uSheet, vec3(uv, layer), lod).r * (g.w > 2.5 ? .8 : min(1., g.x * 1.3) * g.y);
}
vec4 haze(sampler2D s, vec2 uv, float lod) { vec2 d = exp2(lod) / vec2(textureSize(s, 0)); return (textureLod(s, uv + d * vec2(.31, .81), lod) + textureLod(s, uv + d * vec2(-.81, .31), lod) + textureLod(s, uv + d * vec2(-.31, -.81), lod) + textureLod(s, uv + d * vec2(.81, -.31), lod)) * .25; }
// 앞 종이가 위로 당겨 올라가고, 새 종이는 그 뒤에 가만히 걸려 있다. 새 글이 움직이지 않으니 드러나는 대로 읽힌다
vec2 page(vec2 w, float lod, float grain) { return w.y < hem(w.x) ? sheet(w, uRoll.y, lod, grain) : sheet(vec2(w.x, w.y - uRoll.z), uRoll.x, lod, grain); }
void main() {
  vec2 css = vec2(gl_FragCoord.x / uScreen.z, uScreen.y - gl_FragCoord.y / uScreen.z), ref = (css - uFit.xy) / uFit.z;
  vec3 dir = vec3(ref.x, uCam2.x * uCam.w - ref.y * uCam.z, -uCam2.x * uCam.z - ref.y * uCam.w);
  float tw = (uCam2.y + uCam.y) / dir.y; vec2 w = vec2(ref.x * tw / uCam2.z + .5, (uCam.x + dir.z * tw - GAP) / uCam2.w);
  // 글자가 찍히면 걸린 종이의 아랫자락이 밀렸다가 돌아온다. 위로 갈수록, 자락을 벗어날수록 움직이지 않는다
  float low = 1. - clamp(w.y, 0., 1.), sway = uRoll.w * low * low * smoothstep(-.16, .0, w.y) * step(0., dir.y); w.y += sway * .044;
  vec2 puv = (ref + vec2(0., sway * -.044 * uCam2.w * uCam2.x / (uCam2.y + uCam.y)) - uFrame.xy) / uFrame.zw;
  float tf = dir.z < 0. ? uCam.x / -dir.z : 1e6; vec2 P = vec2(ref.x * tf, dir.y * tf - uCam.y);
  // 젖은 바닥에 비친 종이는 멀수록 번진다. 끝이 또렷하면 안개 속에 판때기가 선 것처럼 보인다
  float veil = dir.z < 0. && dir.y > 0. ? smoothstep(0., 2.4, (uCam2.y - P.y) / dir.y * length(dir)) * 5.4 : 0.;
  vec4 a = texture(uPlateA, puv), b = texture(uPlateB, puv), c3 = texture(uPlateC, puv); if (veil > .05) { a = haze(uPlateA, puv, veil); b = haze(uPlateB, puv, veil); } a *= a; b *= b;
  float light = dot(a, uGainA) + dot(b, uGainB), beam = dot(c3.rg * c3.rg, uGainC.xy), paper = c3.b, mist = texture(uPlateC, puv + vec2(uDrift.x, 0.)).a, mist2 = texture(uPlateD, puv + vec2(uDrift.y, 0.)).r; float fog = mist * mist * uGainC.z + mist2 * mist2 * uGainC.w; light *= 1. + sway * .34 * paper;
  if (uSpot.w > .001 && dir.y > 0.) light += pool(w, .14) * paper * (.34 + .66 * a.g);
  float grain = texture(uGrain, w * vec2(uCam2.z, uCam2.w) * .52).r;
  float dark = light * (tf < 1e5 ? mix(1., mix(.16, 1., smoothstep(-.5, uCam2.y * .92, P.y)), 1. - paper) : 1.) + beam;
  vec3 col = vec3(dark * dark / (dark + .13));      // 종이 밖은 발끝을 눌러 검은 데를 검게 둔다. 길은 앞으로 올수록 어둡고 빛기둥은 끝까지 살아 있다
  float dyed = 0.; vec3 dye = vec3(0.);
  if (paper > .002) {
    fine = log2(max(1., float(textureSize(uSheet, 0).x) * tw / (uCam2.z * uFit.z * uScreen.z))); vec2 k = page(w, 0., grain); float fibre = 1. + (grain - .5) * .085;
    // 앞 종이의 아랫단은 빛을 받아 밝고, 그 바로 밑의 새 종이에는 그늘이 진다
    float cut = (w.y - hem(w.x)) * uCam2.w, behind = 1. - step(0., cut), shade = behind * mix(.62 * exp(min(cut, 0.) * 16.), .52 * exp(min(cut, 0.) * 5.5) + .20 * exp(min(cut, 0.) * 1.3), smoothstep(0., .22, uRoll.z)) /* 아랫단만 걷혔을 때는 바짝 붙어 있어 그늘이 좁다 */, lip = uRoll.z + uPeek > .001 ? (1. - behind) * exp(-max(cut, 0.) * 26.) : 0.; light *= (1. - shade) * (1. + .55 * lip);
    float inked = mix(1., .010 + .016 * grain, clamp(k.x, 0., 1.)) * (1. + clamp(k.y * mix(1., 2.3, smoothstep(.40, 1.05, light)), -.62, .5));
    col = mix(col, vec3((light * fibre + beam * .22) * mix(1., inked, .985) + fog * .45) * vec3(1., .998, .990), paper);
    // 노랑은 어둡게 꺼지면 갈색이 되니 빛으로 물들이지 않고 화면 값으로 바꾼다. 물든 끝은 젖은 종이처럼 고르지 않다
    float mine = uTone[int(behind > .5 ? uRoll.y : uRoll.x)], v = behind > .5 ? w.y : w.y - uRoll.z;
    if (mine > .001) { float edge = mine > .999 ? 9. : mine * 1.12 - .06; if (abs(edge - v) < .07) edge += (noise(vec2(w.x * 7., mine * 4.)) - .5) * .085 + (noise(vec2(w.x * 31., mine * 11.)) - .5) * .026; dyed = paper * smoothstep(0., .010, edge - v) * smoothstep(.45, .92, uDim.x); dye = mix(vec3(.992, .782, .098), vec3(1., .826, .165), smoothstep(.20, .85, light)); dye = mix(mix(mix(dye, vec3(.932, .706, .012), clamp(-k.y * 7., 0., 1.)), vec3(.850, .628, .0), clamp(-k.y * 5. - .85, 0., 1.)), vec3(1., .925, .55), clamp(k.y * 3.2, 0., .8)); dye = mix(dye * (1. + (grain - .5) * .05) * mix(vec3(1.), vec3(.90, .84, .60), min(1., shade * 1.5)) + vec3(0., .07, .28) * lip, vec3(.050), clamp(k.x, 0., 1.) * .985); }
  }
  float burn = 0., thick = 1., wet = 0., num = 0.; vec2 c = vec2((P.x / ((P.y + uCam.y) * uCam.w + uCam.x * uCam.z) - uCount.x) / uCount.z + .5, 1. - (P.y - uCount.y) / uCount.w), cx = clamp(dFdx(c), -.1, .1), cy = clamp(dFdy(c), -.1, .1);      // 기울기는 갈래 밖에서 잰다. 안에서 재면 기기에 따라 점선이 생긴다
  if (paper < .998 && tf < 1e5) {
    float bare = 1. - paper, unit = tf / (uFit.z * uScreen.z), wide = unit * length(dir) / -dir.z;       // 기기 점 하나가 바닥에서 몇 단위인지
    // 젖은 바닥에 비친 글자
    if (P.y < uCam2.y) {
      float tr = (uCam2.y - P.y) / dir.y, rip = noise(P * vec2(1.7, .62)) - .5; vec2 wr = vec2((P.x + dir.x * tr) / uCam2.z + .5 + rip * .010, (-dir.z * tr - GAP) / uCam2.w + rip * .012);
      float away = clamp(tr * length(dir) / 14., 0., 1.); float k = ghost(wr, 3.5 + away * 2.3); if (uSpot.w > .001) col += pool(wr, .95) * bare * .064 * smoothstep(0., 2.2, uCam2.y - P.y) * (1. - .55 * away) * (.86 + .5 * rip); col *= mix(1., .50, clamp(k, 0., 1.) * bare * .9);
    }
    float inRoad = (1. - smoothstep(uRoad.y, uRoad.y + wide, abs(P.x))), half_ = uRoad.y, n = uRoad.x, lane = clamp(floor((P.x + half_) / (2. * half_) * n), 0., n - 1.);
    float near = clamp(1. - P.y / uCam2.y, 0., 1.), body = smoothstep(uDim.y - .5, uDim.y + .3, P.y) * step(P.y, uCam2.y + .2);
    // 줄 사이의 가는 선
    float x = (P.x + half_) / (2. * half_) * n, line = abs(x - floor(x + .5)) * 2. * half_ / n, rim = step(half_ - .02, abs(P.x)), hair = 1. - smoothstep(.45, 1.25, line / unit);
    float ink = hair * step(abs(P.x), half_ + unit) * body * mix(.030, .085, near * near) * mix(1., 2.1, rim);
    for (int i = 0; i < 6; i++) ink += (1. - smoothstep(.45, 1.3, abs(P.y - uBars[i]) / wide)) * inRoad * step(.05, P.y) * step(P.y, uCam2.y) * .035;
    // 방금 친 줄에 서는 빛
    float hit = uLane[int(lane)], mid = 1. - 2. * abs(fract(x) - .5), pad = mid * mid * (3. - 2. * mid) * 1.25;
    ink += hit * inRoad * pad * (P.y > 0. ? exp(-P.y * .55) * .34 : exp(P.y * 3.2) * .34);
    vec2 shot = uShot[int(lane)]; if (shot.y > .002) { float q = shot.x - P.y; ink += shot.y * inRoad * pad * step(0., P.y) * (q > 0. ? exp(-q * .62) : exp(q * 4.)) * .95; }
    // 치는 선
    float d = abs(P.y - (abs(P.y) < .75 ? string_(P.x, half_) : 0.)), core = 1. - smoothstep(.020, .020 + wide * 1.3, d); ink += inRoad * (core * (.74 + .5 * hit) + exp(-d * 9.) * .085 + exp(-d * 2.2) * .020) * uRoad.z;
    // 이어친 수는 바닥에 눕혀 적는다
    if (c.x > 0. && c.x < 1. && c.y > 0. && c.y < 1.) { num = textureGrad(uCombo, c, cx, cy).r * uRoad.w; ink += num; }
    col += fog * bare * mix(1., .10, inRoad * (1. - smoothstep(uCam2.y - 3.4, uCam2.y + .2, P.y))) * mix(.06, 1.20, pow(smoothstep(-1.6, uCam2.y * .98, P.y), 1.7)); float glow = ink;      // 길은 안개 위에 뜬 검은 런웨이다. 먼 끝은 안개 속으로 들어간다
    // 긴 음의 꼬리: 바닥에 누운 우윳빛 띠. 누르고 있으면 노랗게 탄다
    for (int i = 0; i < 8; i++) { vec4 q = uTail[i], b_ = uBurn[i]; if (q.y <= 0.) break; float long_ = max(q.w - q.z, .001), s = clamp((P.y - q.z) / long_, 0., 1.), lean = (b_.z - q.x) / long_ * 6. * s * (1. - s), across = (P.x - mix(q.x, b_.z, s * s * (3. - 2. * s))) * inversesqrt(1. + lean * lean) / (abs(b_.z - q.x) > .01 ? 1. - 1.9 * s * (1. - s) : 1.), r = min(q.y, long_ * .5), sd;      /* 두 젤리를 잇는 띠는 가운데가 잘록하다. 잡아당긴 젤리로 보인다 */ vec2 e = abs(vec2(across, P.y - (q.z + q.w) * .5)) - vec2(q.y, long_ * .5) + r; sd = length(max(e, 0.)) + min(max(e.x, e.y), 0.) - r;
      // 단면이 둥근 젤리 띠: 왼쪽 위의 윤기, 속에서 도는 빛, 어두워지는 옆구리
      float past = smoothstep(-wide, wide, P.y - b_.w), body_ = (1. - smoothstep(-wide, wide, sd)) * past, u = across / q.y, side = u * u, far_ = mix(1., .60, clamp((P.y - q.z) / 6., 0., 1.)), gloss = exp(-pow((u + .52) * 6.5, 2.)) * .30 + exp(-pow((u - .66) * 11., 2.)) * .07, core = .30 - .16 * side * side, tip = exp(-max(q.w - P.y, 0.) * 2.6) * .20 + exp(-abs(P.y - q.z) * 3.2) * .12;
      glow = mix(glow, .006, body_ * .82); glow += body_ * far_ * b_.x * (core + gloss + tip); float lit = b_.y * (body_ + exp(-max(sd, 0.) * 5.) * (1. - body_) * .20 * past); if (lit > burn) { burn = lit; thick = 1. - .80 * side * side * body_; wet = gloss * 2.4 * body_; } }
    col += glow * bare;
  }
  float lit = mix(1., smoothstep(0., .16, min(puv.x, 1. - puv.x)), smoothstep(0., 60., uScreen.x * .5 / uFit.z + uFrame.x)); col = (col * lit + num * (1. - lit)) * uDim.x;      // 그림이 화면보다 좁으면 양옆은 어둠으로 스민다. 옆에 앉은 이어친 수는 그대로 켜져 있다
  vec3 e = mix(srgb(tone(col)), dye, dyed); e += (hash(gl_FragCoord.xy + fract(uScreen.w) * 61.) - .5) / 160.;
  outColor = vec4(gold(e, burn * uDim.x, thick, wet), paper);      // 투명도 칸에는 종이의 자리를 적는다. 젤리가 그 위에 제 자리를 더하고, 날아가는 글자가 읽는다
}`;

export const PAD_VERT = `#version 300 es
in vec2 aAt; uniform vec4 uScreen, uFit, uAt, uBody, uCam, uLong; uniform float uFocal, uLean; out vec2 vAt; out vec3 vOn; out vec2 vTop;
// uAt: 바닥 한가운데(css px), 한 단위의 css 길이, 떠오른 높이 / uBody: 몸의 너비(단위), 줄인 정도, 가로로 늘어난 정도, 세로로 늘어난 정도(긴 젤리는 두께를 음수로 준다)
// uLong: 긴 젤리의 무대 x, 앞 끝과 뒤 끝의 자리, 윗면 한가운데의 높이. 앞 토막과 뒤 토막은 그대로 두고 윗면만 깊이를 따라 늘인다(aAt.y가 0에서 15까지의 줄이다)
void main() {
  float half_ = uBody.x * .5 + .245, deep = 1.; vec2 p = vec2(aAt.x * half_, mix(-.80, .70, aAt.y * .5 + .5)), c; vOn = vec3(p, 0.); vTop = vec2(0.);
  if (uBody.w < 0.) {
    float s = clamp((aAt.y - 1.) / 13., 0., 1.), dy = mix(uLong.y, uLong.z, s) + uCam.y, k; deep = dy * uCam.w + uCam.x * uCam.z; k = uFocal / deep * uFit.z; p.y = aAt.y < .5 ? -.80 : aAt.y > 14.5 ? .70 : uLong.w;
    c = uFit.xy + vec2(uLong.x * k, -(dy * uCam.z - uCam.x * uCam.w) * k) + vec2(p.x * uBody.z, p.y * uBody.w + .16 * (uBody.w + 1.)) * k * uBody.y; vOn = vec3((c - uAt.xy) * vec2(1., -1.) / (uAt.z * uBody.y), s); vTop = vec2(p.x * uBody.y, (uLong.z - uLong.y) * s);
  } else c = uAt.xy + vec2(p.x * uBody.z + uLean * (p.y + .2), -(p.y * uBody.w + uAt.w)) * uAt.z * uBody.y;      // uLean: 바닥을 딛은 채 윗몸만 옆으로 기운다. 비친 모습은 거꾸로 기운다
  vAt = p;
  gl_Position = vec4(c.x / uScreen.x * 2. - 1., 1. - c.y / uScreen.y * 2., 0., 1.) * deep;      // 멀어지는 만큼 좁아지는 면 위에서 글자가 휘지 않게 깊이로 나눈다
}`;

export const PAD_FRAG = `${COMMON}
in vec2 vAt; in vec3 vOn; in vec2 vTop; out vec4 outColor;
uniform vec4 uScreen, uFit, uFrame, uBody;
uniform sampler2DArray uJelly;   // R 위의 빛, G 뒤의 빛, B 가리는 자리, A 밑에서 켜진 빛
uniform sampler2D uLabel, uPlateC;
uniform vec4 uPick;              // 앞 장, 뒤 장, 섞는 정도, 종이 뒤에 있으면 1
uniform vec4 uLight;             // 위, 뒤, 노란 빛, 보이는 정도
uniform vec4 uWord[4];           // 낱말마다 글자판의 자리 x0 y0 x1 y1
uniform vec3 uWordAt[4];         // 낱말마다 가운데의 x, 반 너비, 반 높이
uniform vec2 uInk;               // 낱말의 가운데 높이와 진하기
uniform vec4 uPeak;              // 위, 뒤, 밑빛의 가장 밝은 값, 선에 다가오며 속에서 켜지는 흰 빛
uniform vec3 uBack;              // 긴 젤리의 뒤 끝: 위, 뒤, 노란 빛
uniform vec4 uFace;              // 긴 젤리의 윗면에 눕혀 적는 글자: 가운데의 깊이, 반 너비, 반 깊이, 안으로 달려가는 빛의 자리
uniform vec4 uWaist[3];          // 여럿 가운데 하나만 고르는 젤리의 허리마다: x, 잘록한 정도, 좁기(클수록 홈이 좁다), 가늘게 이어지는 반 길이
uniform float uFull;             // 구운 그림에 담긴 너비(단위). 줄 하나 너비는 1.4, 줄 둘 너비는 2.4
uniform vec3 uEdgeA, uEdgeB;     // 앞 장과 뒤 장의 테두리를 지금 꼴에 맞추는 값: 옆으로 옮길 만큼, 세로 배율, 세로로 옮길 만큼
vec2 place(vec2 p, vec3 e) { float half_ = uBody.x * .5 + .245, l = p.x + half_, r = half_ - p.x, m = 2. * half_ - 1.03, x = m > .02 ? (l < .515 ? l + e.x : r < .515 ? uFull - r - e.x : .515 + e.x + (uFull - 1.03 - 2. * e.x) * (l - .515) / m) : l <= r ? l + e.x : uFull - r - e.x; return vec2((x - uFull * .5) / 2.4 + .5, (.70 - p.y * e.y - e.z) / 1.5); }   // 가운데 토막을 고르게 늘인다. 한 줄만 뽑아 늘이면 세로로 이음매가 보인다
vec4 read(vec2 p, vec2 slope, float soft) { vec2 dx = vec2(max(slope.x, soft) / 2.4, 0.), dy = vec2(0., max(slope.y, soft) / 1.5); vec4 a = textureGrad(uJelly, vec3(place(p, uEdgeA), uPick.x), dx, dy), b = textureGrad(uJelly, vec3(place(p, uEdgeB), uPick.y), dx, dy); return mix(a, b, uPick.z); }
void main() {
  // 그림의 기울기는 모두 여기서 잰다. 갈래 안에서 재면 기기에 따라 젤리 둘레와 글자에 점선이 생긴다
  float slim = 1.; int which = 0; for (int i = 0; i < 3; i++) { vec4 w = uWaist[i]; float d = max(abs(vAt.x - w.x) - w.w, 0.); slim += w.y * exp(-d * d * w.z); if (w.y > 0. && vOn.x > w.x) which = i + 1; }
  vec2 body = vec2(vAt.x, uInk.x + (vAt.y - uInk.x) * slim);      // 구운 그림을 허리에서 위아래로 더 빨리 읽으면, 윤기까지 함께 조여진 한 덩이가 된다
  vec4 seat = uWord[which]; vec3 spot = uWordAt[which]; vec2 slope = vec2(abs(dFdx(vAt.x)), abs(dFdy(vAt.y)) * slim), q = uFace.y > 0. ? vec2(vTop.x, vTop.y - uFace.x) / uFace.yz : (vOn.xy - vec2(spot.x, uInk.x)) / spot.yz, luv = mix(seat.xy, seat.zw, vec2(q.x, -q.y) * .5 + .5), lx = dFdx(luv), ly = dFdy(luv);
  vec4 t = read(body, slope, 0.); float cover = smoothstep(.04, .96, t.b);
  float down = clamp((-.16 - body.y) / .5, 0., 1.), low = (1. - down) * (1. - down) * .30;
  if (cover < .99 && down > 0.) { float s = .012 + down * .16; vec4 m = (read(body + vec2(-s * .8, 0.), slope, s) + read(body + vec2(s * .8, 0.), slope, s) + read(body + vec2(0., s * .5), slope, s)) / 3.; t.rga = mix(m.rga, t.rga, cover); }
  vec3 e = t.rga * t.rga * uPeak.xyz;
  vec3 on = mix(uLight.xyz, uBack, vOn.z), col = vec3(e.x * on.x * mix(low, 1., cover) + e.y * on.y * cover + e.z * uPeak.w * mix(low, 1., cover)) * vec3(.996, .998, 1.);
  // 속에 든 글자는 겉의 윤기 아래에 있다
  float word = 0., shade = 0., run = uFace.y > 0. ? exp(-pow((vTop.y - uFace.w) * 1.1, 2.)) * cover : 0.;
  if (abs(q.x) < 1. && abs(q.y) < 1. && uInk.y > 0.) { word = smoothstep(.22, .78, textureGrad(uLabel, luv, lx, ly).r) * cover * uInk.y; shade = textureLod(uLabel, luv + vec2(0., -.0012), 3.6).r * cover * uInk.y; }
  float shine = smoothstep(.78, .97, t.r) * cover, streak = 0.; if (uBody.w < 0.) { float u = vTop.x / (uBody.x * .5 * uBody.y), ends = smoothstep(.0, .06, vOn.z) * (1. - smoothstep(.90, 1., vOn.z)); streak = (exp(-pow((u + .66) * 8., 2.)) * .46 + exp(-pow((u + .47) * 26., 2.)) * .20 + exp(-pow((u - .80) * 12., 2.)) * .24) * ends * cover; col *= 1. + .16 * (1. - u * u) * cover * step(uLight.z, .001); col = mix(col, vec3(1.02, 1.02, 1.015) * min(1., .45 + .5 * on.x), streak * .85); }      // 긴 젤리의 두 어깨를 따라 흐르는 윤기. 없으면 납작한 색종이로 보인다
  col *= 1. - shade * .20 * (1. - shine); col = mix(col, col * .028 + .004, word * (1. - shine * .30));      // 글자는 속에 잠겨 있어 둘레의 우유에 옅은 그늘을 지운다
  // 누르면 속에서 노랑이 켜진다. 빛으로 더하면 주황으로 새고 어두워지면 갈색이 되므로, 화면 값에서 세 노랑(깊은 데, 몸, 빛이 모인 데) 사이만 오간다. 노랑은 젤리 몸 안에만 있고, 젖은 바닥에는 흰 빛으로 번진다
  float heat = e.z * on.z * .34 * mix(low * 1.6, 1., cover), lamp = smoothstep(.0, .09, heat) * mix(1., .04, word) * smoothstep(.12, .80, cover); vec3 fire = mix(mix(vec3(.955, .756, .015), vec3(.996, .816, .153), smoothstep(.10, .50, heat)), vec3(1., .905, .545), smoothstep(.62, .98, heat) * .85);
  float wet = shine + streak * (1. - word);
  fire = mix(fire, vec3(1., .985, .90), min(1., wet * .90 + run * .32 * (1. - word)));
  float flip = smoothstep(.05, .95, textureLod(uJelly, vec3(place(vec2(body.x, -.40 - body.y), uEdgeA), uPick.x), 4.2).b) * step(body.y, -.12) * (1. - down) * (1. - down);
  float alpha = max(cover, flip * .46);
  if (uPick.w > .5) { vec2 css = vec2(gl_FragCoord.x / uScreen.z, uScreen.y - gl_FragCoord.y / uScreen.z), puv = ((css - uFit.xy) / uFit.z - uFrame.xy) / uFrame.zw; float hide = smoothstep(.10, .55, 1. - textureLod(uPlateC, puv, 0.).b), over = textureLod(uPlateC, puv - vec2(0., .0065), 2.6).b; col *= hide * (1. - .72 * over); alpha *= hide; }
  outColor = vec4(mix(srgb(tone(col)), fire, lamp), max(alpha, lamp)) * uLight.w;
}`;

export const FLY_VERT = `#version 300 es
in vec2 aAt; uniform vec4 uScreen, uAt, uTilt; out vec2 vAt;
uniform float uBlur;
void main() { vAt = vec2(aAt.x, aAt.y > 0. ? 1. : -1. - uBlur * 2.); vec2 p = vec2(aAt.x, vAt.y) * uAt.zw; p = vec2(p.x * uTilt.x - p.y * uTilt.y, p.x * uTilt.y + p.y * uTilt.x); p.y *= uTilt.z; vec2 c = uAt.xy + vec2(p.x, -p.y); gl_Position = vec4(c.x / uScreen.x * 2. - 1., 1. - c.y / uScreen.y * 2., 0., 1.); }`;
export const FLY_FRAG = `${COMMON}
in vec2 vAt; out vec4 outColor; uniform sampler2D uLabel; uniform vec4 uWord, uTint; uniform float uBlur, uHollow, uFlat;
// uBlur: 글자 높이의 몇 배만큼 꼬리가 남나. 글자는 또렷하고, 지나온 자리에만 옅은 꼬리가 진다. uHollow: 길게 부르는 글자는 날아가는 동안 속이 비어 테두리로 앉는다
void main() {
  vec2 uv = mix(uWord.xy, uWord.zw, vec2(vAt.x, -vAt.y) * .5 + .5); float c = smoothstep(.22, .78, texture(uLabel, uv).r) * step(uv.y, uWord.w), d = (uWord.w - uWord.y) * uBlur, trail = 0., all = 0.;
  if (uHollow > 0.) { float rim = uv.y < uWord.w ? textureLod(uLabel, uv, 1.2).r : 0.; c = mix(c, smoothstep(.10, .40, rim) * (1. - smoothstep(.52, .86, rim)), uHollow); }
  if (uBlur > .02) { for (int i = 1; i <= 12; i++) { float q = (float(i) - .5 + hash(gl_FragCoord.xy)) / 12., k = (1. - q) * (1. - q); vec2 p = uv - vec2(0., d * q); all += k; trail += p.y > uWord.y && p.y < uWord.w ? textureLod(uLabel, p, 2.2).r * k : 0.; } trail *= .50 / all; }
  // 판정의 글자(uFlat 1)는 제 색으로 얹는다. 날아가는 글자의 꼬리는 희게 둔다. 노란 꼬리는 어두워지며 갈색이 된다
  outColor = uFlat > .5 ? vec4(uTint.rgb, 1.) * c * uTint.a : vec4(mix(vec3(trail), uTint.rgb, c), c) * uTint.a;
}`;
