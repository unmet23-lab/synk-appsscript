// 젤리의 셰이더. 재질과 빛은 블렌더에서 구운 그림이 다 가지고 있고, 여기서는 그 그림을 휜 몸에 입힌다.
// 실시간으로 더하는 것은 다섯뿐이다: 또렷한 윤곽, 숨을 따라 차오르는 빛, 눌린 자리의 명암, 구슬이 앉은 자리의 빛, 세션에서 아직 오지 않은 숨의 어둠.

/** 세로줄마다 네 칸: [x, 윗윤곽, 바닥선, 위쪽의 쏠림] [그림 A의 가로, 윗줄, 아랫줄, 장] [그림 B의 같은 넷] [B를 섞는 정도, 바닥 빛의 세기] */
export const BODY_VERT = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 aAt;               // 세로줄, 그 안의 차례(0 바닥 밖, 1 바닥선, 2 윗윤곽, 3 위 밖)
uniform sampler2D uRow;
uniform vec4 uView;        // 너비, 높이(css px), 1 기기 px의 css 길이, 바닥 띠를 그리는 중이면 1
uniform vec4 uFloor;       // 바닥 띠의 위와 아래(css px), 그림에서의 위와 아래
uniform vec2 uEnds;        // 이 몸의 첫 세로줄과 끝 세로줄
out vec4 vUv;
out vec4 vAt;              // css 자리, 윗윤곽과 바닥선까지의 거리(기기 px)
out vec4 vPull;            // 겉이 1px 밀릴 때 그림에서 움직이는 길이 [그림 A 가로, 세로, 그림 B 가로, 세로]
out vec2 vMix;
flat out vec2 vSheet;
vec4 row(float i, int k) { return texelFetch(uRow, ivec2(int(clamp(i, uEnds.x, uEnds.y)), k), 0); }
float along(vec4 l, vec4 r, float wide) { return l.w == r.w ? clamp((r.x - l.x) / wide, -0.008, 0.008) : 0.0; }
vec2 edge(vec4 r, bool top) { return top ? vec2(r.x + r.w, r.y) : vec2(r.x, r.z); }
void main() {
  vec4 r = row(aAt.x, 0), a = row(aAt.x, 1), b = row(aAt.x, 2), m = row(aAt.x, 3);
  vMix = m.xy;
  vSheet = vec2(a.w, b.w);
  vPull = vec4(0.0);
  vec2 p;
  if (uView.w > 0.5) {
    float s = aAt.y < 1.5 ? 1.0 : 0.0;
    p = vec2(r.x, mix(uFloor.x, uFloor.y, s));
    float v = mix(uFloor.z, uFloor.w, s);
    vUv = vec4(a.x, v, b.x, v);
    vAt = vec4(p, s, 0.0);
  } else {
    bool top = aAt.y > 1.5, out_ = aAt.y < 0.5 || aAt.y > 2.5;
    p = edge(r, top);
    float tall = (r.z - r.y) / uView.z;
    vec2 t = edge(row(aAt.x + 1.0, 0), top) - edge(row(aAt.x - 1.0, 0), top);
    float len = max(length(t), 1e-4);
    if (out_) p += (top ? vec2(t.y, -t.x) : vec2(-t.y, t.x)) / len * uView.z;
    float slant = abs(t.x) / len;             // 비탈에서는 세로 거리보다 윤곽까지의 거리가 짧다
    vAt = vec4(p, top ? (out_ ? -1.0 : 0.0) : tall * slant, top ? tall * slant : (out_ ? -1.0 : 0.0));
    vUv = vec4(a.x, top ? a.y : a.z, b.x, top ? b.y : b.z);
    float wide = max(row(aAt.x + 1.0, 0).x - row(aAt.x - 1.0, 0).x, 0.01), high = max(r.z - r.y, 4.0);
    vPull = vec4(along(row(aAt.x - 1.0, 1), row(aAt.x + 1.0, 1), wide), (a.z - a.y) / high, along(row(aAt.x - 1.0, 2), row(aAt.x + 1.0, 2), wide), (b.z - b.y) / high);
  }
  gl_Position = vec4(p.x / uView.x * 2.0 - 1.0, 1.0 - p.y / uView.y * 2.0, 0.0, 1.0);
}`;

export const bodyFrag = ({ dents, balls }) => `#version 300 es
precision highp float;
precision highp sampler2D;
precision highp sampler2DArray;
in vec4 vUv;
in vec4 vAt;
in vec4 vPull;
in vec2 vMix;
flat in vec2 vSheet;
uniform sampler2DArray uArt;
uniform vec4 uView;
uniform vec4 uTone;                    // 밝기, 이 몸의 짙기(위에 겹칠 때), 바닥 빛의 세기, 잡음의 씨
uniform vec4 uDent[${dents}];          // 누른 자리(css px), 반지름, 깊이
uniform float uGlow[${dents}];         // 그 자리에서 켜지는 빛
uniform vec4 uBall[${balls}];          // 구슬의 자리와 반지름(css px), 닿은 정도
uniform vec3 uDusk;                    // 어두워지기 시작하는 x와 다 어두워지는 x(css px), 어두운 정도
uniform vec4 uWell;                    // 빛이 고인 바닥선의 y(css px), 1단위의 길이, 빛이 차오른 높이(단위), 위쪽이 깊어지는 정도
out vec4 outColor;
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec3 art(vec2 move) {
  vec4 uv = vUv + vPull * move.xyxy;
  vec3 c = vMix.x < 0.999 ? texture(uArt, vec3(uv.xy, vSheet.x)).rgb : vec3(0.0);
  return vMix.x > 0.001 ? mix(c, texture(uArt, vec3(uv.zw, vSheet.y)).rgb, vMix.x) : c;
}
void main() {
  float grain = (hash(gl_FragCoord.xy + uTone.w) + hash(gl_FragCoord.yx + uTone.w + 17.3) - 1.0) / 255.0;
  float dusk = uDusk.z * smoothstep(uDusk.x, uDusk.y, vAt.x);
  if (uView.w > 0.5) {                 // 바닥에 고인 빛: 젤리에서 멀어질수록 빨리 스러진다
    float s = 1.0 - vAt.z;
    outColor = vec4(art(vec2(0.0)) * s * s * smoothstep(0.0, 0.1, vAt.z) * uTone.z * vMix.y * uTone.y * (1.0 - 0.7 * dusk) + grain, 0.0);
    return;
  }
  float cover = clamp(min(vAt.z, vAt.w) + 0.5, 0.0, 1.0) * uTone.y;
  vec2 move = vec2(0.0);
  float shade = 1.0, glow = 0.0;
  for (int k = 0; k < ${dents}; k++) {
    if (abs(uDent[k].w) < 1e-4 && uGlow[k] < 1e-4) continue;
    vec2 q = (vAt.xy - uDent[k].xy) / uDent[k].z * vec2(1.0, 1.18);
    float r2 = dot(q, q);
    if (r2 > 9.0) continue;
    float g = exp(-r2) * uDent[k].w;
    move += q * uDent[k].z * 0.5 * g;                       // 겉이 손끝으로 끌려 들어간다
    float wall = dot(q, vec2(0.42, 0.9)) * g;               // 빛을 등진 위쪽 벽은 짙고 마주 본 아래쪽 벽은 밝다
    shade *= 1.0 + wall * (wall > 0.0 ? 0.42 : 0.62) - 0.08 * g;
    glow += uGlow[k] * exp(-r2 * 0.42);
  }
  vec3 c = art(move);
  // 속살과 윤기를 나눈다. 조금 아래보다 밝은 만큼이 겉에 맺힌 윤기와 가장자리의 빛이다
  vec3 lit = c;
  c = min(c, art(move + vec2(0.0, min(0.45 * uWell.y, 0.5 * vAt.w * uView.z))));
  vec3 more = lit - c;
  float gloss = min(1.0, 2.2 * max(more.r, max(more.g, more.b)));
  // 빛은 밑동에 고여 위로 갈수록 깊어진다. 숨을 들이쉬면 봉우리까지 차오르고 내쉬면 가라앉는다
  float up = (uWell.x - vAt.y) / uWell.y;
  float deep = uWell.w * smoothstep(uWell.z - 1.7, uWell.z + 1.7, up);
  c = pow(c, vec3(1.0 + 1.1 * deep)) * (1.0 - 0.5 * deep);
  // 아직 오지 않은 숨에서는 봉우리의 윤기가 잠들어 있다가 숨이 다가오면 켜진다
  c = mix(c, lit, gloss * (1.0 - min(1.0, 1.6 * dusk) * smoothstep(2.3, 3.1, up)));
  for (int k = 0; k < ${balls}; k++) {                    // 구슬이 앉은 자리: 닿은 그늘과 되비친 흰빛
    if (uBall[k].w < 0.002) continue;
    vec2 q = (vAt.xy - uBall[k].xy) / uBall[k].z;
    float gap = length(q) - 1.0;
    if (gap > 1.2) continue;
    float mirror = 1.0 - smoothstep(0.0, 1.0, length((q - vec2(0.05, 0.86)) / vec2(1.2, 0.78))); // 젖은 겉에 비친 구슬
    c = mix(c, vec3(0.8, 0.82, 0.83), 0.2 * mirror * uBall[k].w);
    c *= 1.0 - 0.3 * uBall[k].w * exp(-max(gap, 0.0) / 0.075);
  }
  c *= shade * uTone.x;
  dusk *= 1.0 - 0.6 * deep;                                 // 이미 깊은 봉우리는 덜 어둡게 해서 다음 숨의 모양이 읽힌다
  c *= 1.0 - 0.62 * dusk * (1.0 - c);                       // 아직 오지 않은 숨은 짙은 데가 더 짙어져서 빛깔이 남고,
  c /= 1.0 + 1.3 * dusk * max(c.r, max(c.g, c.b));          // 밝은 데일수록 더 눌려서 봉우리의 윤기가 함께 잠든다
  c += c * max(1.0 - c, 0.0) * glow * 1.5 + glow * 0.03;    // 밝은 자리일수록 덜 더해서 하얗게 날아가지 않는다
  outColor = vec4((c + grain) * cover, cover);
}`;

/** 흰 구슬 하나. 정사각형 한 장에 구운 그림을 입히고 둥근 윤곽은 식으로 낸다 */
export const BALL_VERT = `#version 300 es
precision highp float;
in vec2 aAt;
uniform vec4 uView;
uniform vec4 uBallAt;                  // 자리, 반지름(css px), 보이는 정도
uniform vec2 uForm;                    // 가로와 세로로 눌리고 늘어난 정도
out vec2 vQ;
void main() {
  vec2 pad = 1.0 + 1.5 * uView.z / max(uBallAt.z * uForm, vec2(1.0));
  vQ = (vec2(aAt.x, aAt.y) * 2.0 - 1.0) * pad;
  vec2 p = uBallAt.xy + vQ * uBallAt.z * uForm;
  gl_Position = vec4(p.x / uView.x * 2.0 - 1.0, 1.0 - p.y / uView.y * 2.0, 0.0, 1.0);
}`;

export const BALL_FRAG = `#version 300 es
precision highp float;
in vec2 vQ;
uniform sampler2D uPearl;
uniform vec4 uView;
uniform vec4 uBallAt;
uniform vec2 uForm;
uniform vec3 uCell;
uniform float uSeed;
out vec4 outColor;
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
void main() {
  float r = length(vQ);
  float cover = clamp((1.0 - r) * uBallAt.z * min(uForm.x, uForm.y) / uView.z + 0.5, 0.0, 1.0) * uBallAt.w;
  if (cover <= 0.0) discard;
  vec2 at = clamp(vQ / 1.06 * 0.5 + 0.5, vec2(0.01), vec2(0.99));
  vec3 c = mix(texture(uPearl, vec2((at.x + uCell.x) / 4.0, at.y)).rgb, texture(uPearl, vec2((at.x + uCell.y) / 4.0, at.y)).rgb, uCell.z);
  float grain = (hash(gl_FragCoord.xy + uSeed) - 0.5) / 255.0;
  outColor = vec4((c + grain) * cover, cover);
}`;
