// WORLD 「오늘 한 장」 입체 장면(2026-12-05). 외부 라이브러리 없이 WebGL2만 쓴다.
// 거리 사진을 바닥과 벽 모양에 비추고, 그 위에 진짜 입체 글자를 세운다. 글자마다 빛을 따로 켜고 끌 수 있고,
// 그 빛이 젖은 길과 둘레로 번진다. 글자는 따로 움직여서 떨어지고, 눌리고, 뛰어오른다.
const TIMES = ['dusk', 'morning', 'night', 'snow'];
const N = 10, NYU = 10, HOP = 3;                      // 글자 열, 그리고 류 대신 잠깐 서는 뉴
const LIT_K = '0.80';                                 // 켜진 간판 얼굴의 세기(셰이더에 그대로 들어가는 소수)
const NYU_Y = -0.16, NYU_SIZE = 1.0;                  // 뉴가 설 때: 반걸음 앞으로. 키는 그대로 두어 윗줄 「다」에 닿지 않게

const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2DArray; precision highp sampler2D;
`;
const PLACE = `
uniform vec2 uPlate, uRes; uniform vec4 uCam, uView; uniform vec3 uMove; uniform float uCamH;
// 자리 P를 화면에 놓는다. rest는 사진을 찍은 자리에서 본 위치라서, 시점이 움직여도 사진이 물체에 붙어 있다.
vec4 place(vec3 P, out vec3 rest) {
  float D0 = P.y + uCam.w;
  rest = vec3(uCam.x * D0 + uCam.z / uPlate.x * P.x, uCam.y * D0 - uCam.z / uPlate.y * (P.z - uCamH), D0);
  float D = D0 - uMove.y, k = D / uCam.w;             // 글자가 선 깊이는 제자리에 두고 앞뒤만 어긋나게 한다
  vec2 q = vec2(uCam.x * D + uCam.z / uPlate.x * (P.x - uMove.x + uMove.x * k), uCam.y * D - uCam.z / uPlate.y * (P.z - uCamH - uMove.z + uMove.z * k));
  vec2 s = (q * uPlate * uView.x + uView.yz * D) / uRes * 2.0 - D;
  const float n = 0.35, f = 140.0;
  return vec4(s.x, -s.y, (f + n) / (f - n) * D - 2.0 * f * n / (f - n), D);
}`;
const COLOR = `
vec3 ex(vec3 v) { return -log(max(1.0 - v, 1e-3)); }
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
vec3 show(vec3 x) { vec3 d = 1.0 - exp(-x); d = mix(d * 12.92, 1.055 * pow(max(d, 1e-6), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, d)); return d + (hash(gl_FragCoord.xy) - 0.5) / 255.0; }
`;
const LAMP = `
uniform vec3 uTint[${N}], uHot[${N}]; uniform float uGain[${N}];
float sq(float v) { return v * v * 4.0; }
vec3 hue(int i, float m) { return uTint[i] * m + uHot[i] * max(m - 0.62, 0.0); }      // 아주 센 자리(글자 속)는 흰빛에 가깝게 뜨거워진다
vec3 lamp(int i, float m) { return hue(i, m * max(uGain[i], 0.0)); }                    // 길과 눈에 번진 빛: 켠 만큼 세기만 줄인다
// 글자 속의 빛: 약해질수록 색은 그대로 두고 밝은 자리를 획 가운데로 좁힌다. 옅어진 글자도 흙빛이 아니라 속에 남은 등불로 보인다
vec3 lampIn(int i, float v, float k) { float g = max(uGain[i], 0.0); return hue(i, sq(pow(v, mix(2.4, 1.0, min(g, 1.0)))) * k * sqrt(g)); }
vec3 lampOut(int i, float v, float k) { return hue(i, sq(v) * k * sqrt(max(uGain[i], 0.0))); }   // 둘레로 번지는 빛: 모양은 그대로, 세기는 천천히 준다
`;

const FS_STREET = HEAD + COLOR + LAMP + `
in vec3 vRest; out vec4 o;
uniform sampler2DArray tPlate, tRefl, tAux, tWet, tSnowL; uniform sampler2D tHaze, tWide;
uniform ivec2 uT; uniform float uMix, uF, uTime, uLand; uniform vec4 uW[4]; uniform vec2 uPlate, uRes; uniform vec4 uView; uniform float uPix, uSpark;
void main() {
  vec2 uv = vRest.xy / vRest.z;
  vec2 px = vec2(gl_FragCoord.x, uRes.y * uPix - gl_FragCoord.y) / uPix;
  vec2 suv = (px - uView.yz) / uView.x / uPlate;      // 글자가 선 깊이에서 본 위치: 길에 비친 글자는 이쪽을 따른다
  vec3 plate = mix(texture(tPlate, vec3(uv, uT.x)).rgb, texture(tPlate, vec3(uv, uT.y)).rgb, uMix);
  vec3 x = ex(plate), own = x; vec4 w = mix(uW[uT.x], uW[uT.y], uMix);   // w = 비친 글자, 막힌 자리, 그림자, 젖음
  float fl = smoothstep(uF + 0.002, uF + 0.012, uv.y);
  if (fl > 0.0) {
    float near = clamp((suv.y - uF) / (1.0 - uF), 0.0, 1.0);
    vec2 wob = vec2(sin(suv.y * 260.0 + uTime * 1.7) + sin(suv.y * 97.0 - uTime * 1.1 + suv.x * 40.0), 0.0) * 0.0007 * near * w.w;
    vec2 f = vec2(suv.x, near) + wob, g = vec2(uv.x, (uv.y - uF) / (1.0 - uF));
    float cov = texture(tAux, vec3(f, 0)).r, sh = mix(texture(tAux, vec3(g, 1 + uT.x)).r, texture(tAux, vec3(g, 1 + uT.y)).r, uMix);
    vec3 refl = mix(texture(tRefl, vec3(f, uT.x)).rgb, texture(tRefl, vec3(f, uT.y)).rgb, uMix);
    x *= mix(1.0, sh, w.z * uLand * fl);
    x = x * (1.0 - w.y * cov * uLand * fl) + refl * w.x * uLand * fl;
    vec3 wet = vec3(0.0), sn = vec3(0.0);
    for (int i = 0; i < ${N}; i++) {
      if (uGain[i] < 0.004) continue;
      if (w.w > 0.01) wet += lamp(i, sq(texture(tWet, vec3(f, i)).r) * 0.95);
      if (w.w < 0.99) sn += lamp(i, sq(texture(tSnowL, vec3(g, i)).r) * 0.62);
    }
    x += (wet * w.w + sn * (1.0 - w.w)) * fl;
  }
  vec3 wide = texture(tWide, suv).rgb;
  x += own * wide * 1.2 + texture(tHaze, suv).rgb;
  o = vec4(show(x), 1.0);
}`;
const VS_STREET = HEAD + PLACE + `in vec3 aP; out vec3 vRest; void main() { gl_Position = place(aP, vRest); }`;

const VS_LETTER = HEAD + PLACE + `
in vec4 aQ; in vec4 aN; in vec4 aS; out vec3 vRest, vN, vP, vRoad; out float vM; flat out int vI;
uniform vec3 uLo, uHi, uFoot[11]; uniform vec4 uPose[11], uTurn[11]; uniform float uThick[11], uSnow; uniform int uCap;
void main() {
  int i = int(aQ.w + 0.5); vI = i; vec3 P = uLo + (aQ.xyz + 32768.0) / 65535.0 * (uHi - uLo), n = normalize(aN.xyz), F = uFoot[i];
  vM = aN.w * 127.0;                                  // 재질: 0은 얼굴(우윳빛 아크릴), 1은 테와 옆면(짙은 청동)
  if (uCap == 1) {                                    // 쌓인 눈: 위를 보는 면만 부풀린다(글자굽기.py의 snow_push와 같은 식). 각진 모서리에서 갈라진 점도
    n = normalize(aS.xyz);                            // 같은 고른 방향으로 밀어 덮개에 틈이 생기지 않게 한다
    float t = clamp((n.z - 0.30) / 0.55, 0.0, 1.0), w = t * t * (3.0 - 2.0 * t); vec2 q = P.xy - F.xy;
    P -= n * 0.012 * (1.0 - w); P.z += uThick[i] * uSnow * w * (0.74 + 0.16 * sin(q.x * 9.0 + 1.3) + 0.10 * sin(q.x * 23.0 + q.y * 11.0));
  }
  vec4 skip = place(P, vRest);
  skip = place(vec3(P.x, P.y - 0.35, 0.0), vRoad);    // 이 자리 바로 앞(카메라 쪽) 길이 사진에서 놓인 곳: 길빛을 되받을 때 쓴다
  vec3 p = P - F; vec4 a = uPose[i], r = uTurn[i];
  p.z *= a.w; p.xy /= sqrt(a.w);
  float c = cos(r.x), s = sin(r.x); p.xz = vec2(p.x * c - p.z * s, p.x * s + p.z * c); n.xz = vec2(n.x * c - n.z * s, n.x * s + n.z * c);
  c = cos(r.y); s = sin(r.y); p.xy = vec2(p.x * c - p.y * s, p.x * s + p.y * c); n.xy = vec2(n.x * c - n.y * s, n.x * s + n.y * c);
  vec3 Q = F + p * r.w + a.xyz, none; vN = n; vP = Q;
  gl_Position = r.z < 0.5 ? vec4(9.0, 9.0, 9.0, 1.0) : place(Q, none);
}`;
const FS_LETTER = HEAD + COLOR + LAMP + `
in vec3 vRest, vN, vP, vRoad; in float vM; flat in int vI; out vec4 o;
uniform sampler2DArray tAmb, tLight, tPlate; uniform sampler2D tHaze; uniform ivec2 uT; uniform float uMix, uPix, uCamH; uniform vec4 uR, uView, uCam, uGloss; uniform vec2 uPlate, uRes; uniform vec3 uMove; uniform int uCap;
uniform float uFace[11];                              // 글자마다 고르게 켜진 얼굴의 빛(묶기.py). 없으면 -1이라 빛 그림을 그대로 쓴다
void main() {
  vec2 uv = vRest.xy / vRest.z, l = (uv - uR.xy) / (uR.zw - uR.xy), px = vec2(gl_FragCoord.x, uRes.y * uPix - gl_FragCoord.y) / uPix, suv = (px - uView.yz) / uView.x / uPlate;
  bool nyu = vI == ${NYU}; int me = nyu ? ${HOP} : vI;
  vec3 a = nyu ? texture(tAmb, vec3(l, 4)).rgb : mix(texture(tAmb, vec3(l, uT.x)).rgb, texture(tAmb, vec3(l, uT.y)).rgb, uMix);
  vec3 V = normalize(vec3(uMove.x, -uCam.w + uMove.y, uCamH + uMove.z) - vP), n = normalize(vN), rf = reflect(-V, n);
  // 간판 글자(12-05): 꺼진 모습은 블렌더가 구운 그대로 둔다(우윳빛 아크릴 얼굴, 짙은 청동 테와 옆면). 켜지면 얼굴이 속의 등으로
  // 고르게 차고, 겉에 비치던 하늘빛은 그 빛에 묻힌다. 얼굴 둘레의 깎은 테는 얼굴 쪽으로 기운 만큼 얼굴처럼 켜지고(trim),
  // 옆면은 이웃 글자에서 번진 빛만 받는다. 제 얼굴은 글자마다 하나인 고른 빛 값을 써서 가장자리가 입체 모양 그대로 또렷하다
  bool face = vM < 0.5;
  float trim = uCap == 1 ? 0.0 : face ? 1.0 : 1.0 - smoothstep(-0.85, -0.3, n.y);
  vec3 lit = vec3(0.0);
  for (int i = 0; i < ${N}; i++) if (uGain[i] > 0.004) {
    float v = texture(tLight, vec3(l, nyu && i == ${HOP} ? ${NYU} : i)).r;
    if (i == me && uFace[vI] >= 0.0) v = mix(v, uFace[vI], trim);
    lit += lampIn(i, v, ${LIT_K});
  }
  float on = clamp(uGain[me], 0.0, 1.0);
  if (uCap == 1) { o = vec4(show(ex(a) * mix(0.74, 0.20, sqrt(on)) + lit * 0.42 + texture(tHaze, suv).rgb * 0.55), 1.0); return; }
  // 길빛 되받기(12-05 일곱째): 발치 앞 길(사진 속 진짜 길)의 빛이 아랫단 얼굴과 밑을 향한 테에 번진다. 길의 주황 가로등 줄이 글자로 이어지고,
  // 땅에서 멀어질수록 옅어져 윗줄 글자에는 닿지 않는다. 얼굴은 우윳빛이라 잘 받고 청동 옆면은 조금만 받는다
  vec2 ruv = vRoad.xy / vRoad.z;
  vec3 road = ex(mix(textureLod(tPlate, vec3(ruv, uT.x), 3.5).rgb, textureLod(tPlate, vec3(ruv, uT.y), 3.5).rgb, uMix));
  // 길에 닿는 아랫단의 밑을 향한 깎은 테는 청동 칠이 어두운 젖은 길을 비춰 글자 밑이 검은 선으로 끊겨 보였다(맹검 여섯째, 일곱째).
  // 바로 위 얼굴의 겉빛을 조금 어둡게 이어 받아 얼굴이 길까지 내려와 닿게 한다
  if (!face && n.z < -0.02 && vP.z < 0.15) {
    vec2 up = l - vec2(0.0, 10.0 / float(textureSize(tAmb, 0).y));
    vec3 b = nyu ? texture(tAmb, vec3(up, 4)).rgb : mix(texture(tAmb, vec3(up, uT.x)).rgb, texture(tAmb, vec3(up, uT.y)).rgb, uMix);
    a = mix(a, b * 0.8, smoothstep(0.02, 0.35, -n.z) * (1.0 - smoothstep(0.08, 0.15, vP.z)));
  }
  float wb = 1.4 * exp(-max(vP.z, 0.0) / 0.22) * clamp(0.55 * max(-n.y, 0.0) + max(-n.z, 0.0) + 0.15 * (1.0 - abs(n.z)), 0.0, 1.0);
  vec3 x = (ex(a) + road * wb * (face ? vec3(0.50, 0.47, 0.42) : vec3(0.10, 0.09, 0.08))) * mix(1.0, mix(1.0, 0.25, sqrt(on)), trim);
  float sp = pow(max(dot(rf, normalize(vec3(-0.55, -0.62, 0.56))), 0.0), 90.0) + 0.6 * pow(max(dot(rf, normalize(vec3(0.72, -0.5, 0.35))), 0.0), 120.0);
  x += uGloss.rgb * sp * (face ? 0.2 : 0.8);          // 시점이 움직이면 가로등이 테와 옆면 칠에 가는 선으로 미끄러진다
  // 사진에 녹이기(12-05 여덟째, 맹검 「글자를 사진 위에 얹은 티」): 사진 속 물건은 윤곽이 뒤 배경의 빛을 조금 머금고(빛 감싸기),
  // 겉에 사진과 같은 고운 잔결이 있다. 꺼진 글자의 윤곽 두세 픽셀에 바로 뒤 거리의 흐린 빛을 얹고, 겉에는 글자에 붙은 잔결을 입힌다
  vec2 tl = 1.0 / vec2(textureSize(tLight, 0).xy); float inside = 0.0;
  for (int k = 0; k < 8; k++) inside += texture(tLight, vec3(l + vec2(cos(float(k) * 0.7854), sin(float(k) * 0.7854)) * 2.4 * tl, ${N + 1})).r;
  float rim = clamp(1.0 - inside / 8.0, 0.0, 1.0) * (1.0 - on) * (uCap == 1 ? 0.0 : 1.0);
  vec3 behind = ex(mix(textureLod(tPlate, vec3(uv, uT.x), 4.5).rgb, textureLod(tPlate, vec3(uv, uT.y), 4.5).rgb, uMix));
  x = mix(x, x * 0.7 + behind * 0.75, rim * 0.6);
  vec2 gq = floor(l * vec2(textureSize(tAmb, 0).xy));
  x *= 1.0 + (fract(sin(dot(gq, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.035 * (1.0 - on);
  o = vec4(show(x + lit * mix(0.3, 1.0, trim) + texture(tHaze, suv).rgb * 0.55), 1.0);   // 옆면은 불투명한 금속이라 속의 빛을 조금만 받는다
}`;

const VS_FULL = HEAD + `out vec2 v; void main() { vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0); v = p * 0.5 + 0.5; gl_Position = vec4(p, 0.0, 1.0); }`;
const FS_GLOW = HEAD + LAMP + `
in vec2 v; out vec4 o; uniform sampler2DArray tLight; uniform vec4 uR; uniform int uNyu;
void main() { vec2 uv = vec2(v.x, 1.0 - v.y), l = (uv - uR.xy) / (uR.zw - uR.xy); vec3 c = vec3(0.0);
  if (all(greaterThan(l, vec2(0.0))) && all(lessThan(l, vec2(1.0)))) { float A = texture(tLight, vec3(l, ${N + 1})).r;
    for (int i = 0; i < ${N}; i++) if (uGain[i] > 0.004) c += lampOut(i, texture(tLight, vec3(l, uNyu == 1 && i == ${HOP} ? ${NYU} : i)).r, 0.30) * A; }
  o = vec4(c, 1.0); }`;
const FS_BLUR = HEAD + `
in vec2 v; out vec4 o; uniform sampler2D t; uniform vec2 d; uniform float s;
void main() { vec3 c = vec3(0.0); float k = 0.0; for (int i = -8; i <= 8; i++) { float w = exp(-float(i * i) / (2.0 * s * s)); c += texture(t, v + d * float(i)).rgb * w; k += w; } o = vec4(c / k, 1.0); }`;
const CUBIC = `
vec3 cub(sampler2D t, vec2 u) {                      // 작은 판을 크게 펴도 네모가 안 보이게
  vec2 z = vec2(textureSize(t, 0)), p = u * z - 0.5, i = floor(p), f = p - i;
  vec2 w0 = (1.0 - f) * (1.0 - f) * (1.0 - f) / 6.0, w1 = (4.0 - 6.0 * f * f + 3.0 * f * f * f) / 6.0, w3 = f * f * f / 6.0, w2 = 1.0 - w0 - w1 - w3;
  vec2 g0 = w0 + w1, g1 = w2 + w3, h0 = (i - 1.0 + w1 / g0 + 0.5) / z, h1 = (i + 1.0 + w3 / g1 + 0.5) / z;
  return (texture(t, vec2(h0.x, h0.y)).rgb * g0.x + texture(t, vec2(h1.x, h0.y)).rgb * g1.x) * g0.y + (texture(t, vec2(h0.x, h1.y)).rgb * g0.x + texture(t, vec2(h1.x, h1.y)).rgb * g1.x) * g1.y;
}`;
const FS_MIX = HEAD + CUBIC + `
in vec2 v; out vec4 o; uniform sampler2D a, b, c; uniform vec3 k;
void main() { vec2 u = vec2(v.x, 1.0 - v.y); o = vec4(cub(a, u) * k.x + cub(b, u) * k.y + cub(c, u) * k.z, 1.0); }`;
const FS_COPY = HEAD + `in vec2 v; out vec4 o; uniform sampler2D t; void main() { o = vec4(texture(t, v).rgb, 1.0); }`;

// 날짜 줄의 젤리: 판 없이 장면 위에 얕게 파인 홈과, 그 안에서 미끄러지는 손잡이. 손잡이는 오늘 켠 빛을 조금 머금는다.
const VS_GLASS = HEAD + `uniform vec4 uBox; uniform vec2 uRes; uniform float uGrow; out vec2 vP;
void main() { vec2 c = vec2(gl_VertexID == 1 || gl_VertexID == 2 || gl_VertexID == 4 ? 1.0 : 0.0, gl_VertexID >= 2 && gl_VertexID != 3 ? 1.0 : 0.0);
  vP = uBox.xy - uGrow + c * (uBox.zw + 2.0 * uGrow); vec2 n = vP / uRes * 2.0 - 1.0; gl_Position = vec4(n.x, -n.y, 0.0, 1.0); }`;
const FS_GLASS = HEAD + `
in vec2 vP; out vec4 o; uniform sampler2D tScene; uniform vec4 uBox; uniform vec2 uRes; uniform float uR, uKind, uPix, uLevel;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float sd(vec2 p, vec2 b) { vec2 q = abs(p) - b + uR; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - uR; }
vec3 tap(vec2 p, float l) { return textureLod(tScene, vec2(p.x, uRes.y - p.y) / uRes, l).rgb; }
vec3 frost(vec2 p, float r, float l) { vec3 c = vec3(0.0); float j = hash(gl_FragCoord.xy) * 6.28; for (int i = 0; i < 14; i++) { float a = float(i) * 2.39996 + j, q = sqrt((float(i) + 0.5) / 14.0) * r; c += tap(p + vec2(cos(a), sin(a)) * q, l); } return c / 14.0; }
void main() {
  vec2 b = uBox.zw * 0.5, p = vP - uBox.xy - b; float d = sd(p, b), cover = clamp(0.5 - d * uPix, 0.0, 1.0);
  vec2 n = normalize(vec2(sd(p + vec2(0.7, 0.0), b) - sd(p - vec2(0.7, 0.0), b), sd(p + vec2(0.0, 0.7), b) - sd(p - vec2(0.0, 0.7), b)) + 1e-5);
  float lod = log2(uPix) + 1.0;
  if (uKind < 2.5) {                                  // 홈: 장면 위에 얕게 파인 자리. 흐린 거리를 조금 어둡게 비춘다
    float t = clamp(1.0 + d / 14.0, 0.0, 1.0); vec3 c = frost(vP, 14.0, lod + 2.6) * 0.42 + vec3(0.010, 0.012, 0.020);
    c += vec3(1.0) * max(n.y, 0.0) * pow(t, 12.0) * 0.22;
    o = vec4(mix(vec3(0.0), c, cover), cover * (0.62 + 0.18 * pow(t, 3.0) * max(-n.y, 0.0)));
  } else {                                            // 홈 속 젤리 손잡이: 얇게 빛나는 테, 속에는 오늘 켠 빛
    float e = min(b.y, 20.0), t = clamp(1.0 + d / e, 0.0, 1.0); vec2 q = vP - n * t * t * 18.0; vec3 c = frost(q, 12.0, lod + 2.2);
    float lv = max(uLevel, 0.0), quiet = uLevel < 0.0 ? 0.25 : 1.0;   // 음수: 다 말한 뒤 「내일」에 눈을 넘기고 비켜 선다(일곱째 맹검: 0.45면 「오늘」도 골라 둔 것처럼 읽혔다)
    c = c * 0.55 + vec3(0.115, 0.120, 0.135) + vec3(1.0, 0.56, 0.20) * lv * (0.10 + 0.30 * pow(clamp(1.0 - length(p / b) , 0.0, 1.0), 1.2));
    c += vec3(1.0) * pow(t, 9.0) * (0.05 + 0.20 * max(-n.y, 0.0)); float y = d > 0.0 ? exp(-d * d / 70.0) * 0.22 * clamp(0.5 + n.y, 0.0, 1.0) : 0.0;
    o = vec4(mix(vec3(0.0), c, cover), max(cover, y) * quiet);
  }
}`;

// 비와 눈: 멀고 가까운 자리에서 성기게 내린다. 켜진 글자 가까이에서는 그 빛을 받는다.
const VS_FALL = HEAD + PLACE + `
in vec4 aR; out vec2 vU; out float vA; out vec2 vS; uniform float uTime, uKind;
void main() {
  vec2 c = vec2(gl_VertexID == 1 || gl_VertexID == 2 || gl_VertexID == 4 ? 1.0 : -1.0, gl_VertexID >= 2 && gl_VertexID != 3 ? 1.0 : -1.0); vU = c;
  vec3 b = vec3(aR.x * 9.0 - 4.5, aR.y * 10.0 - 2.6, 0.0), none; float H = 4.6;
  float sp = uKind < 0.5 ? 5.2 + aR.w * 1.6 : 0.42 + aR.w * 0.34;
  b.z = fract(aR.z - uTime * sp / H) * H;
  if (uKind > 0.5) { b.x += sin(uTime * (0.5 + aR.w) + aR.z * 40.0) * 0.16; b.y += cos(uTime * (0.4 + aR.x) + aR.w * 30.0) * 0.10; }
  vec3 b2 = b; b2.z += uKind < 0.5 ? 0.20 : 0.0;
  vec4 p0 = place(b, none), p1 = place(b2, none); vec4 p = c.y > 0.0 ? p1 : p0; vec2 pxl = 2.0 / uRes;
  float r = uKind < 0.5 ? 0.6 : clamp(uCam.z * uView.x * (0.010 + 0.010 * aR.w) / p.w, 0.8, 6.5);
  p.xy += (uKind < 0.5 ? vec2(c.x * r, 0.0) : c * r) * pxl * p.w; vA = uKind < 0.5 ? 0.17 : mix(0.75, 0.34, smoothstep(2.5, 6.5, r));
  vS = p.xy / p.w * vec2(0.5, -0.5) + 0.5; gl_Position = b.z < 0.02 ? vec4(9.0) : p;
}`;
const FS_FALL = HEAD + COLOR + `
in vec2 vU, vS; in float vA; out vec4 o; uniform sampler2D tHaze; uniform vec2 uRes, uPlate; uniform vec4 uView; uniform float uKind, uAlpha;
void main() { float a = uKind < 0.5 ? (1.0 - abs(vU.x)) * smoothstep(1.0, 0.1, abs(vU.y)) : smoothstep(1.0, 0.25, length(vU)); vec2 suv = (vS * uRes - uView.yz) / uView.x / uPlate;
  vec3 g = texture(tHaze, suv).rgb; vec3 c = (uKind < 0.5 ? vec3(0.50, 0.58, 0.74) : vec3(0.74, 0.78, 0.92)) + g * 5.0; o = vec4(show(c), a * vA * uAlpha); }`;

const AMBER = { tint: [1.0, 0.36, 0.07], hot: [0.10, 0.15, 0.11] }, CORAL = { tint: [1.0, 0.17, 0.12], hot: [0.10, 0.18, 0.14] }, WHITE = { tint: [0.74, 0.80, 0.92], hot: [0.10, 0.10, 0.11] };
export const HUES = { amber: AMBER, coral: CORAL, white: WHITE };
// 시간대마다: 길에 비친 글자, 글자가 가린 빛, 그림자, 젖은 정도 / 겉에 도는 빛
const FLOOR = { dusk: [1, 0.86, 0.48, 1], morning: [1, 0.52, 0.78, 1], night: [1, 0.88, 0.30, 1], snow: [0, 0, 0.85, 0] };
const GLOSS = { dusk: [0.060, 0.050, 0.060], morning: [0.16, 0.14, 0.11], night: [0.030, 0.026, 0.026], snow: [0.030, 0.032, 0.045] };

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;

class Spring {                                        // 말랑하게 따라오는 값
  constructor(x, k = 170, c = 16) { this.x = x; this.to = x; this.v = 0; this.k = k; this.c = c; }
  step(dt) { const n = Math.ceil(dt / 0.008); for (let i = 0; i < n; i++) { const h = dt / n; this.v += ((this.to - this.x) * this.k - this.v * this.c) * h; this.x += this.v * h; } return this.x; }
  set(x) { this.x = this.to = x; this.v = 0; }
  get still() { return Math.abs(this.v) < 0.002 && Math.abs(this.to - this.x) < 0.0015; }
}

export async function makeScene(canvas, base, { reduced = false, onProgress = () => {} } = {}) {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, powerPreference: 'high-performance', preserveDrawingBuffer: !!window.__keep });
  if (!gl) return null;
  const J = await (await fetch(base + 'scene.json')).json();
  const [PW, PH] = J.plate, cam = J.cam, T = J.tiles;
  const half = gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float');

  // ── 셰이더 ──
  const prog = (vs, fs) => {
    const p = gl.createProgram();
    for (const [k, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const h = gl.createShader(k); gl.shaderSource(h, s); gl.compileShader(h);
      if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw new Error('셰이더 ' + gl.getShaderInfoLog(h) + '\n' + s.split('\n').map((l, i) => (i + 1) + ' ' + l).join('\n').slice(0, 4000));
      gl.attachShader(p, h);
    }
    ['aP', 'aQ', 'aN', 'aR', 'aS'].forEach((n, i) => gl.bindAttribLocation(p, [0, 0, 1, 2, 3][i], n)); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('셰이더 잇기 ' + gl.getProgramInfoLog(p));
    const u = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i), nm = a.name.replace('[0]', ''); u[nm] = gl.getUniformLocation(p, a.name); }
    return { p, u };
  };
  const pStreet = prog(VS_STREET, FS_STREET), pLetter = prog(VS_LETTER, FS_LETTER), pGlow = prog(VS_FULL, FS_GLOW), pBlur = prog(VS_FULL, FS_BLUR), pMix = prog(VS_FULL, FS_MIX), pFall = prog(VS_FALL, FS_FALL), pCopy = prog(VS_FULL, FS_COPY), pGlass = prog(VS_GLASS, FS_GLASS);

  // ── 그림 ──
  let got = 0; const want = 8, tick = () => onProgress(Math.min(1, ++got / want));
  const pic = async name => { const r = await fetch(`${base}${name}.webp`); if (!r.ok) throw new Error(name + ' ' + r.status); return r.blob(); };
  const bmp = (b, ...a) => createImageBitmap(b, ...a, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }).catch(() => createImageBitmap(b, ...a));
  const array = (w, h, n, fmt, mip) => {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.texStorage3D(gl.TEXTURE_2D_ARRAY, mip ? Math.floor(Math.log2(Math.max(w, h))) + 1 : 1, fmt, w, h, n);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); return t;
  };
  const put = (t, layer, img, red) => { gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, layer, img.width, img.height, 1, red ? gl.RED : gl.RGBA, gl.UNSIGNED_BYTE, img); };
  const strip = async (name, [w, h, n]) => { const b = await pic(name), t = array(w, h, n, gl.R8, false), im = await Promise.all(Array.from({ length: n }, (_, i) => bmp(b, 0, i * h, w, h))); im.forEach((m, i) => { put(t, i, m, true); m.close?.(); }); tick(); return t; };
  const tPlate = array(...T.plate, 4, gl.SRGB8_ALPHA8, true), tAmb = array(...T.amb, 5, gl.SRGB8_ALPHA8, true), tRefl = array(...T.refl, 4, gl.SRGB8_ALPHA8, false);
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, tPlate); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT);      // 시점이 움직여 사진 밖이 보이면 거울처럼 이어진다
  const have = [false, false, false, false];
  const loadTime = async i => {
    const t = TIMES[i], [a, b, c] = await Promise.all([pic('plate_' + t).then(b => bmp(b)), pic('amb_' + t).then(b => bmp(b)), i < 3 ? pic('refl_' + t).then(b => bmp(b)) : null]);
    put(tPlate, i, a); put(tAmb, i, b); if (c) put(tRefl, i, c);
    for (const x of [tPlate, tAmb]) { gl.bindTexture(gl.TEXTURE_2D_ARRAY, x); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); }
    [a, b, c].forEach(m => m?.close?.()); have[i] = true; tick(); S.dirty = true;
  };
  const S = { dirty: true, time: 0, a: 0, b: 0, mix: 0, move: [new Spring(0, 22, 9), 0, new Spring(0, 22, 9)], land: new Spring(0, 30, 10), panels: [] };
  const [tLight, tWet, tAux, bin] = await Promise.all([strip('light', T.light), strip('wet', T.wet), strip('aux', T.aux), fetch(base + 'mesh.json').then(r => r.json()).then(j => Uint8Array.from(atob(j.mesh), c => c.charCodeAt(0)).buffer), loadTime(0)]);
  let tSnowL = array(...T.snowl, gl.R8, false);
  const rest = (async () => { const b = await pic('snowl'), [w, h, n] = T.snowl; for (let i = 0; i < n; i++) put(tSnowL, i, await bmp(b, 0, i * h, w, h), true); await loadTime(1); await loadTime(2); await loadTime(3); put(tAmb, 4, await bmp(await pic('amb_nyu'))); gl.bindTexture(gl.TEXTURE_2D_ARRAY, tAmb); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); })();

  // ── 글자 입체 모양 ──
  const M = J.mesh, vaoL = gl.createVertexArray(); gl.bindVertexArray(vaoL);
  const ST = M.stride || 12;                          // 점마다 16바이트: 자리, 겉 방향과 재질, 눈 덮개용 고른 방향(옛 12바이트 판은 겉 방향을 함께 쓴다)
  const vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, new Uint8Array(bin, 0, M.verts * ST), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.SHORT, false, 8, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.BYTE, true, 4, M.verts * 8);
  gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 4, gl.BYTE, true, 4, M.verts * (ST === 16 ? 12 : 8));
  const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint8Array(bin, M.verts * ST), gl.STATIC_DRAW);

  // ── 거리 모양: 바닥은 평평하게, 건물과 정류장은 제 깊이에 세운다 ──
  const [vpx, hor, f, d, h] = [cam.vpx, cam.horizon, cam.f, cam.d, cam.h];
  const ray = (u, v, D) => [(u - vpx) * PW / f * D, D - d, h - (v - hor) * PH / f * D];
  const walls = PH > PW ? [[-0.06, 6.6], [0.0, 7.3], [0.20, 24], [0.30, 60], [0.72, 60], [0.80, 13.5], [1.06, 11.5]] : [[-0.06, 12], [0.0, 13], [0.19, 17], [0.26, 60], [0.80, 60], [0.86, 14], [1.06, 12]];
  const wallD = u => { let i = 0; while (i < walls.length - 2 && u > walls[i + 1][0]) i++; const [a, A] = walls[i], [b, B] = walls[i + 1], t = clamp((u - a) / (b - a), 0, 1); return 1 / lerp(1 / A, 1 / B, t); };
  const cols = 73, gr = 16, V = [], I = [];
  for (let j = 0; j < cols; j++) {
    const u = lerp(-0.22, 1.22, j / (cols - 1)), D = wallD(u), vb_ = hor + f * h / (PH * D); V.push(...ray(u, -0.05, D), ...ray(u, vb_, D));
    for (let k = 1; k <= gr; k++) { const v = vb_ + (1.03 - vb_) * (k / gr) ** 1.7; V.push(...ray(u, v, f * h / (PH * (v - hor)))); }
  }
  const R_ = gr + 2; for (let j = 0; j < cols - 1; j++) for (let k = 0; k < R_ - 1; k++) { const a = j * R_ + k; I.push(a, a + 1, a + R_, a + R_, a + 1, a + R_ + 1); }
  const vaoS = gl.createVertexArray(); gl.bindVertexArray(vaoS); const sb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, sb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(V), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0); const si = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, si); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(I), gl.STATIC_DRAW);

  const DROPS = 90, vaoF = gl.createVertexArray(); gl.bindVertexArray(vaoF); const fb_ = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, fb_);
  let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647; gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(Array.from({ length: DROPS * 4 }, rnd)), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(2, 1); gl.bindVertexArray(null);
  const none = gl.createVertexArray();

  // ── 빛 번짐 판 ──
  const rt = (w, hh) => {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, half ? gl.RGBA16F : gl.RGBA8, w, hh, 0, gl.RGBA, half ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    const b = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, b); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return { t, b, w, h: hh };
  };
  const q = PH > PW ? [256, 384] : [384, 256], at = k => rt(q[0] / k, q[1] / k);
  const e0 = at(1), g3 = at(1), m3 = at(1), g2 = at(4), m2 = at(4), g1 = at(16), m1 = at(16), haze = at(2), wide = at(4);
  const big = { msaa: gl.createFramebuffer(), col: gl.createRenderbuffer(), dep: gl.createRenderbuffer(), out: gl.createFramebuffer(), t: null, w: 0, h: 0 };
  const sizeBig = (w, hh) => {
    if (big.w === w && big.h === hh) return; Object.assign(big, { w, h: hh }); const n = Math.min(4, gl.getParameter(gl.MAX_SAMPLES));
    gl.bindRenderbuffer(gl.RENDERBUFFER, big.col); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, gl.RGBA8, w, hh); gl.bindRenderbuffer(gl.RENDERBUFFER, big.dep); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, gl.DEPTH_COMPONENT24, w, hh);
    gl.bindFramebuffer(gl.FRAMEBUFFER, big.msaa); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, big.col); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, big.dep);
    if (big.t) gl.deleteTexture(big.t); big.t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, big.t); gl.texStorage2D(gl.TEXTURE_2D, Math.floor(Math.log2(Math.max(w, hh))) + 1, gl.RGBA8, w, hh);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.bindFramebuffer(gl.FRAMEBUFFER, big.out); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, big.t, 0);
  };
  const use = (p, map) => { gl.useProgram(p.p); let n = 0; for (const [k, t, kind] of map) { gl.activeTexture(gl.TEXTURE0 + n); gl.bindTexture(kind, t); gl.uniform1i(p.u[k], n++); } };
  const A2 = gl.TEXTURE_2D_ARRAY, T2 = gl.TEXTURE_2D;
  const into = r => { gl.bindFramebuffer(gl.FRAMEBUFFER, r ? r.b : null); gl.viewport(0, 0, r ? r.w : canvas.width, r ? r.h : canvas.height); };
  const full = () => { gl.bindVertexArray(none); gl.drawArrays(gl.TRIANGLES, 0, 3); };

  // ── 글자 상태 ──
  const L = Array.from({ length: 11 }, () => ({ z: new Spring(0, 130, 17), x: new Spring(0, 130, 17), y: new Spring(0, 120, 15), sq: new Spring(1, 320, 15), roll: new Spring(0, 150, 13), yaw: new Spring(0, 120, 14), size: new Spring(1, 200, 20), gain: new Spring(0, 60, 14), show: true, fall: null, hue: AMBER, tint: AMBER.tint.slice(), hot: AMBER.hot.slice() }));
  L[NYU].show = false;
  const lamps = { tint: new Float32Array(30), hot: new Float32Array(30), gain: new Float32Array(10) };
  const bindLamps = p => { gl.uniform3fv(p.u.uTint, lamps.tint); gl.uniform3fv(p.u.uHot, lamps.hot); gl.uniform1fv(p.u.uGain, lamps.gain); };
  const view = { W: 1, H: 1, S: 1, x: 0, y: 0, pix: 1 };

  const glow = () => {                                // 켜진 글자의 빛을 세 겹으로 번지게 한다
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    into(e0); use(pGlow, [['tLight', tLight, A2]]); gl.uniform4fv(pGlow.u.uR, J.R); gl.uniform1i(pGlow.u.uNyu, L[NYU].show ? 1 : 0); bindLamps(pGlow); full();
    const blur = (src, dst, tmp, s) => { for (const [a, b, dx, dy] of [[src, tmp, 1, 0], [tmp, dst, 0, 1]]) { into(b); use(pBlur, [['t', a.t, T2]]); gl.uniform2f(pBlur.u.d, dx / dst.w, dy / dst.h); gl.uniform1f(pBlur.u.s, s); full(); } };
    blur(e0, g3, m3, 2.0); blur(g3, g2, m2, 2.3); blur(g2, g1, m1, 2.4);
    for (const [r, k] of [[haze, [0.24, 0.15, 0.085]], [wide, [0, 0.12, 0.88]]]) { into(r); use(pMix, [['a', g3.t, T2], ['b', g2.t, T2], ['c', g1.t, T2]]); gl.uniform3f(pMix.u.k, ...k); full(); }
  };

  function layout(W, H, free) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2), pix = Math.min(dpr, Math.sqrt(3.4e6 / (W * H))); canvas.width = Math.round(W * pix); canvas.height = Math.round(H * pix);
    const bx = J.letters.slice(0, 10).map(l => l.box), x0 = Math.min(...bx.map(b => b[0])), x1 = Math.max(...bx.map(b => b[2])), y0 = Math.min(...bx.map(b => b[1])), y1 = Math.max(...bx.map(b => b[3]));
    const cover = Math.max(W / PW, H / PH) * 1.012, fitW = W * (free.w || 0.92) / ((x1 - x0) * PW), fitH = (free.bottom - free.top) / ((y1 - y0) * PH), s = Math.max(cover, Math.min(fitW, fitH, cover * 1.16));
    const cx = free.cx == null ? W / 2 : free.cx, Y = clamp((free.top + free.bottom) / 2 - (y0 + y1) / 2 * PH * s, H - PH * s, 0);
    let X = clamp(cx - (free.cx == null ? (x0 + x1) / 2 : 0.5) * PW * s, W - PW * s, 0);
    if (free.clear) {                                 // 오른쪽 아래 덩어리 자리(clear.x 오른쪽, clear.y 아래)에 닿는 글자가 있으면 닿은 만큼 왼쪽으로 비킨다. 왼쪽 여백과 판이 화면을 덮는 것은 지킨다
      const need = Math.max(0, ...bx.map(b => Y + b[3] * PH * s > free.clear.y ? X + b[2] * PW * s - free.clear.x : 0));
      if (need > 0) X = clamp(Math.max(X - need, (free.left ?? 18) - x0 * PW * s), W - PW * s, 0);
    }
    Object.assign(view, { W, H, S: s, x: X, y: Y, pix: canvas.width / W }); S.dirty = true;
  }
  const common = p => { const u = p.u; gl.uniform2f(u.uPlate, PW, PH); gl.uniform2f(u.uRes, view.W, view.H); gl.uniform4f(u.uCam, vpx, hor, f, d); gl.uniform4f(u.uView, view.S, view.x, view.y, 0); gl.uniform3f(u.uMove, S.move[0].x, S.move[1], S.move[2].x); gl.uniform1f(u.uCamH, h); if (u.uPix) gl.uniform1f(u.uPix, view.pix); };

  const W4 = new Float32Array(TIMES.flatMap(t => FLOOR[t])), pose = new Float32Array(44), turn = new Float32Array(44), foot = new Float32Array(33), thick = new Float32Array(11);
  const FACE = new Float32Array(Array.from({ length: 11 }, (_, i) => J.face?.[i] ?? -1));
  const LIFT = Array.from({ length: 11 }, (_, i) => (PH > PW && J.letters[i].foot[2] > 1.2 ? 0.04 : 0));   // 세로 판: 윗줄 「다음」을 조금 올려 둘째 줄과 맞닿지 않게
  J.letters.forEach((c, i) => { foot.set(c.foot, i * 3); thick[i] = c.thick; });
  let seen = '', drawnAt = -1, nyuWas = null;
  function frame(dt) {                                // 바뀐 것이 있을 때만 그린다. 그렸으면 true
    S.time += dt; let moving = S.dirty, lampMove = S.dirty;
    for (const s of [S.move[0], S.move[2], S.land]) { s.step(dt); if (!s.still) moving = true; }
    if (S.turn) {                                     // 글자가 앞으로 나와 반 바퀴 돌며 다른 글자로 바뀐다. 뉴는 한 걸음 앞에 조금 크게 선다
      moving = true; const T_ = S.turn, to = L[T_.on ? NYU : HOP], from = L[T_.on ? HOP : NYU]; T_.t += dt / 0.52;
      if (T_.t < 0.5) { const a = (T_.t * 2) ** 2; from.yaw.set(a * Math.PI / 2); from.y.set(lerp(T_.y0, -0.40, a)); } else {
        if (!T_.done) { T_.done = true; from.show = false; from.yaw.set(0); from.y.set(0); to.show = true; L[NYU].size.set(T_.on ? NYU_SIZE : 1); S.onTurn?.(T_.on); }
        const a = 1 - (1 - clamp((T_.t - 0.5) * 2, 0, 1)) ** 3; to.yaw.set(-Math.PI / 2 * (1 - a)); to.y.set(lerp(-0.40, T_.on ? NYU_Y : 0, a)); if (T_.t >= 1) { to.yaw.set(0); to.sq.v -= 2.4; S.turn = null; }
      }
    }
    L.forEach((l, i) => {
      if (l.fall) {                                   // 하늘에서 떨어져 말랑하게 내려앉는다
        moving = true; l.fall.wait -= dt; l.show = l.fall.wait < 0;
        if (l.show) { l.fall.v += 15 * dt; l.z.set(l.z.x - l.fall.v * dt); if (l.z.x <= 0) { l.z.set(0); l.sq.v = -l.fall.v * 1.5; l.roll.v = l.fall.roll; const v = l.fall.v; l.fall = null; S.onLand?.(i, v); } }
      } else { l.z.step(dt); if (!l.z.still) moving = true; }
      for (const k of ['x', 'y', 'sq', 'roll', 'yaw', 'size', 'gain']) { l[k].step(dt); if (!l[k].still) { moving = true; if (k === 'gain') lampMove = true; } }
      for (let c = 0; c < 3; c++) {
        const a = l.hue.tint[c] - l.tint[c], b = l.hue.hot[c] - l.hot[c];
        if (Math.abs(a) + Math.abs(b) > 2e-4) { l.tint[c] += a * Math.min(1, dt * 12); l.hot[c] += b * Math.min(1, dt * 12); lampMove = true; } else { l.tint[c] = l.hue.tint[c]; l.hot[c] = l.hue.hot[c]; }
      }
      if (!Number.isFinite(l.gain.x)) l.gain.set(0);
      if (i < 10) { lamps.tint.set(l.tint, i * 3); lamps.hot.set(l.hot, i * 3); lamps.gain[i] = Math.max(0, l.gain.x); }
    });
    if (L[NYU].show !== nyuWas) { nyuWas = L[NYU].show; lampMove = true; }
    const ta = have[S.a] ? S.a : 0, tb = have[S.b] ? S.b : ta, mx = S.mix;
    const snow = (ta === 3 ? 1 - mx : 0) + (tb === 3 ? mx : 0), rain = (ta === 2 ? 1 - mx : 0) + (tb === 2 ? mx : 0), wet = lerp(FLOOR[TIMES[ta]][3], FLOOR[TIMES[tb]][3], mx);
    let key = `${ta} ${tb} ${mx.toFixed(4)} ${S.move[1].toFixed(4)}`; for (const p of S.panels) key += ` ${p.x.toFixed(1)} ${p.y.toFixed(1)} ${p.w.toFixed(1)} ${p.h.toFixed(1)} ${(p.level || 0).toFixed(3)}`;
    if (key !== seen) { seen = key; moving = true; }
    // 멈춰 있으면 쉬고, 젖은 길의 잔물결만 있을 때는 초당 24번만 그린다(휴대폰 열과 배터리)
    if (!moving && !lampMove && (reduced || (rain < 0.02 && snow < 0.02 && (wet < 0.01 || S.time - drawnAt < 1 / 24)))) return false;
    drawnAt = S.time; S.dirty = false;
    if (lampMove) glow(); sizeBig(canvas.width, canvas.height); gl.bindFramebuffer(gl.FRAMEBUFFER, big.msaa); gl.viewport(0, 0, big.w, big.h); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT); gl.disable(gl.BLEND);
    // 거리
    use(pStreet, [['tPlate', tPlate, A2], ['tRefl', tRefl, A2], ['tAux', tAux, A2], ['tWet', tWet, A2], ['tSnowL', tSnowL, A2], ['tHaze', haze.t, T2], ['tWide', wide.t, T2]]); common(pStreet); bindLamps(pStreet);
    { const u = pStreet.u; gl.uniform2i(u.uT, ta, tb); gl.uniform1f(u.uMix, mx); gl.uniform1f(u.uF, J.F); gl.uniform1f(u.uTime, reduced ? 0 : S.time); gl.uniform1f(u.uLand, clamp(S.land.x, 0, 1)); gl.uniform4fv(u.uW, W4); }
    gl.bindVertexArray(vaoS); gl.drawElements(gl.TRIANGLES, I.length, gl.UNSIGNED_SHORT, 0);
    // 글자, 그리고 쌓인 눈
    const gloss = [0, 1, 2].map(c => lerp(GLOSS[TIMES[ta]][c], GLOSS[TIMES[tb]][c], mx));
    use(pLetter, [['tAmb', tAmb, A2], ['tLight', tLight, A2], ['tPlate', tPlate, A2], ['tHaze', haze.t, T2]]); common(pLetter); bindLamps(pLetter);
    const u = pLetter.u;
    L.forEach((l, i) => { const p = i * 4; pose[p] = l.x.x; pose[p + 1] = l.y.x; pose[p + 2] = l.z.x + LIFT[i]; pose[p + 3] = clamp(l.sq.x, 0.55, 1.5); turn[p] = l.roll.x; turn[p + 1] = l.yaw.x; turn[p + 2] = l.show ? 1 : 0; turn[p + 3] = l.size.x; });
    gl.uniform2i(u.uT, ta, tb); gl.uniform1f(u.uMix, mx); gl.uniform3fv(u.uLo, M.lo); gl.uniform3fv(u.uHi, M.hi); gl.uniform3fv(u.uFoot, foot); gl.uniform4fv(u.uPose, pose); gl.uniform4fv(u.uTurn, turn); gl.uniform1fv(u.uThick, thick);
    gl.uniform4fv(u.uR, J.R); gl.uniform4f(u.uGloss, ...gloss, 0); gl.uniform1i(u.uCap, 0); gl.uniform1f(u.uSnow, snow); gl.uniform1fv(u.uFace, FACE); gl.bindVertexArray(vaoL); gl.drawElements(gl.TRIANGLES, M.index, gl.UNSIGNED_SHORT, 0);
    if (snow > 0.02) { gl.uniform1i(u.uCap, 1); gl.drawElements(gl.TRIANGLES, J.letters[10].i[0], gl.UNSIGNED_SHORT, 0); }
    // 비와 눈
    if (!reduced && (rain > 0.02 || snow > 0.02)) {
      gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); use(pFall, [['tHaze', haze.t, T2]]); common(pFall); gl.uniform1f(pFall.u.uTime, S.time); gl.bindVertexArray(vaoF);
      for (const [k, a, n] of [[0, rain, DROPS], [1, snow, 64]]) if (a > 0.02) { gl.uniform1f(pFall.u.uKind, k); gl.uniform1f(pFall.u.uAlpha, a); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, n); }
      gl.depthMask(true); gl.disable(gl.BLEND);
    }
    // 화면으로 옮기고 유리판을 얹는다
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, big.msaa); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, big.out); gl.blitFramebuffer(0, 0, big.w, big.h, 0, 0, big.w, big.h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.bindTexture(gl.TEXTURE_2D, big.t); gl.generateMipmap(gl.TEXTURE_2D); gl.disable(gl.DEPTH_TEST); into(null); use(pCopy, [['t', big.t, T2]]); full();
    if (S.panels.length) {
      gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); use(pGlass, [['tScene', big.t, T2]]); const g = pGlass.u; gl.uniform2f(g.uRes, view.W, view.H); gl.uniform1f(g.uPix, view.pix); gl.bindVertexArray(none);
      for (const p of S.panels) { gl.uniform4f(g.uBox, p.x, p.y, p.w, p.h); gl.uniform1f(g.uR, Math.min(p.r, p.h / 2, p.w / 2)); gl.uniform1f(g.uKind, p.kind); gl.uniform1f(g.uLevel, p.level || 0); gl.uniform1f(g.uGrow, 26); gl.drawArrays(gl.TRIANGLES, 0, 6); }
      gl.disable(gl.BLEND);
    }
    return true;
  }

  const spot = (i, at = 0.5) => { const b = J.letters[i].box, X = u => u * PW * view.S + view.x, Y = v => v * PH * view.S + view.y; return { x0: X(b[0]), y0: Y(b[1]), x1: X(b[2]), y1: Y(b[3]) }; };
  return {
    J, L, S, view, rest, layout, frame, spot, HUES, have,
    hit(x, y) { for (let i = 0; i < 10; i++) { const b = spot(i); if (x > b.x0 && x < b.x1 && y > b.y0 && y < b.y1) return i; } return -1; },
    drop(order, gap = 0.085, high = 2.1) { order.forEach((i, k) => { const l = L[i]; l.show = false; l.z.set(high); l.fall = { wait: k * gap, v: 0.4, roll: (k % 2 ? 1 : -1) * (0.5 + (k * 7 % 5) * 0.16) }; }); },
    press(i, v = -3.2) { L[i].sq.v += v; L[i].roll.v += (i % 2 ? 0.5 : -0.5); },
    light(i, g, hue) { if (!Number.isFinite(g)) return; L[i].gain.to = g; if (hue) L[i].hue = HUES[hue]; },
    flip(on) {                                         // 류를 뉴로(on), 다시 류로(off)
      const rest = v => { L[NYU].show = v; L[HOP].show = !v; for (const k of [HOP, NYU]) L[k].yaw.set(0); L[HOP].y.set(0); L[NYU].y.set(v ? NYU_Y : 0); L[NYU].size.set(v ? NYU_SIZE : 1); };
      if (reduced) { rest(on); return; }
      if (S.turn) { const t = S.turn; S.turn = null; rest(t.on); }
      if (L[NYU].show !== on) S.turn = { t: 0, on, y0: L[on ? HOP : NYU].y.x };
    },
    look(x, z) { S.move[0].to = x; S.move[2].to = z; },
    time(a, b, mix) { S.a = a; S.b = b; S.mix = mix; },
  };
}
