// 젤리와 젖은 잉크의 셰이더. 빛과 재질은 블렌더에서 구운 그림이 가지고 있고, 여기서는 눌림 사이를 잇고 속의 글자와 노란 빛, 손자국을 더한다.
// 자리의 원점은 젤리가 딛고 선 바닥 한가운데, x는 오른쪽, y는 위쪽이다(css px).

export const PAD_VERT = `#version 300 es
precision highp float;
in vec2 aAt;                 // -1..1
uniform vec4 uView;          // 너비, 높이(css px), 1 기기 px의 css 길이
uniform vec4 uBox;           // 바닥 한가운데(css px), 1단위의 css 길이, 몸의 너비
uniform vec4 uForm;          // 가로와 세로로 늘어난 정도, 기운 정도(css px) x와 y
uniform vec4 uMove;          // 떠오른 높이(css px), 옆으로 출렁임, 가운데 출렁임, 바닥이 붙들린 정도
out vec2 vAt;
void main() {
  float half_ = uBox.w * .5 + .36 * uBox.z, up = 1.14 * uBox.z, down = .96 * uBox.z;
  vec2 at = vec2(aAt.x * half_, aAt.y > 0. ? aAt.y * up : aAt.y * down);
  vAt = at;
  float tall = smoothstep(-.62 * uBox.z, .5 * uBox.z, vAt.y);                      // 바닥 0, 윗면 1
  float side = clamp(vAt.x / (uBox.w * .5), -1.15, 1.15), waist = sin(3.14159 * clamp(tall, 0., 1.));
  vec2 p = at * uForm.xy;
  p.x += uForm.z * (tall - .25) + uMove.y * (tall - .35) - side * waist * uMove.w * .16 * uBox.z;
  p.y += uForm.w * (tall - .25) + uMove.z * (1. - side * side) * tall + uMove.w * .30 * uBox.z * tall;
  vec2 c = uBox.xy - vec2(0., uMove.x) + vec2(p.x, -p.y);
  gl_Position = vec4(c.x / uView.x * 2. - 1., 1. - c.y / uView.y * 2., 0., 1.);
}`;

export const PAD_FRAG = `#version 300 es
precision highp float;
precision highp sampler2DArray;
in vec2 vAt;
uniform sampler2DArray uArt;  // 눌림마다 두 장: [잉크 위, 종이 위, 밑빛, 덮임] [윤기, 기울기 x, 기울기 y, -]
uniform sampler2DArray uSoft; // 눌림마다 한 장: [번진 밑빛, 번진 기울기 y]
uniform sampler2D uWord;      // R 또렷한 글자, G 조금 흐린 글자, B 넓게 번진 그늘
uniform vec4 uView;
uniform vec4 uBox;
uniform vec4 uForm;
uniform vec4 uArtSize;        // 한 장의 너비, 높이(점), 1단위의 점, 왼쪽 끝의 폭(점)
uniform vec4 uLook;           // 눌림 0..1, 노란 빛, 종이 위인 정도, 보이는 정도
uniform vec4 uTouch;          // 손끝의 자리(css px), 반지름, 깊이
uniform vec4 uWordBox;        // 글자판의 너비와 높이(css px), 글자의 가운데 y, 글자의 진하기
uniform vec3 uFilm;           // 잉크 막이 흘러내린 정도(0 덮임, 1 다 벗음), 잡음의 씨, 보여도 되는 맨 위(css px. 잠긴 젤리는 종이 위로 비치지 않는다)
out vec4 outColor;
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec3 lin(vec3 c) { return c * c * (c * .305306 + .682171) + c * .012522; }
vec3 srgb(vec3 c) { c = clamp(c, 0., 1.); return mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(.0031308, c)); }
// 눌림마다 다른 윤곽: 그림의 왼쪽 끝에서 몸까지, 몸의 위 끝, 아래 끝(단위). 두 그림을 섞기 전에 지금의 윤곽으로 맞춰 겹쳐 보이지 않게 한다
uniform vec3 uEdge[2];
vec2 place(vec2 at, vec3 now, vec3 own) {
  float k = uArtSize.z / uBox.z, half_ = uBox.w * .5 + .36 * uBox.z, cap = uArtSize.w, slip = (own.x - now.x) * uArtSize.z;
  float l = (at.x + half_) * k + slip, r = (half_ - at.x) * k + slip;                // 양 끝에서 잰 점
  float x = l < cap && l <= r ? l : r < cap ? uArtSize.x - r : uArtSize.x * .5;
  float y = mix(own.z, own.y, (at.y / uBox.z - now.z) / (now.y - now.z));
  return vec2(x / uArtSize.x, (1.14 - y) * uArtSize.z / uArtSize.y);
}
void main() {
  vec2 at = vAt, own = vec2(0.);
  float shade = 1., near = 0.;
  if (uTouch.w > .001) {                                                           // 손끝이 닿은 자리는 움푹 끌려 들어간다
    vec2 q = (at - uTouch.xy) / uTouch.z * vec2(1., 1.2);
    float r2 = dot(q, q);
    near = exp(-r2) * uTouch.w;
    at += q * uTouch.z * .42 * near; own = q * uTouch.z * .27 * near;               // 글자는 몸보다 덜 끌려가 읽힌다
    float wall = dot(q, vec2(-.42, -.9)) * near;
    shade = 1. + wall * (wall > 0. ? .5 : .62) - .10 * near;
  }
  float s = clamp(uLook.x, 0., 1.) * 2., i = min(floor(s), 1.), f = s - i;
  vec3 e0 = uEdge[0], e1 = uEdge[1], e = mix(e0, e1, f);
  vec2 u0 = place(at, e, e0), u1 = place(at, e, e1);
  vec2 k = vec2(1., -1.) * uArtSize.z / uBox.z / uArtSize.xy, gx = dFdx(at) * k, gy = dFdy(at) * k;   // 세 토막의 이음새에서 그림이 튀지 않게 기울기를 직접 준다
  vec4 a = mix(textureGrad(uArt, vec3(u0, i * 2.), gx, gy), textureGrad(uArt, vec3(u1, i * 2. + 2.), gx, gy), f);
  vec4 b = mix(textureGrad(uArt, vec3(u0, i * 2. + 1.), gx, gy), textureGrad(uArt, vec3(u1, i * 2. + 3.), gx, gy), f);
  vec4 d = mix(textureLod(uSoft, vec3(u0, i), 0.), textureLod(uSoft, vec3(u1, i + 1.), 0.), f);
  vec2 n = b.yz * 2. - 1.;
  vec3 t = lin(a.rgb);
  float glow = lin(d.rrr).r;                                                       // 속으로 번진 빛은 겉의 꺾임보다 부드럽다
  // 쉴 때는 우윳빛이고, 왼쪽 위에서 든 빛이 몸을 지나 오른쪽 아래에 레몬빛으로 고인다. 쥐면 그 자리부터 노란 빛이 온몸에 차오른다
  float front = smoothstep(-.05, 1.05, 1. - d.g * 2.), pool = pow(glow, 2.2), back = smoothstep(.1, 1., n.y);
  float hh = clamp((at.y / uBox.z + .62) / 1.5, 0., 1.), xx = at.x / (uBox.w * .5), px = (xx - .30) / .82, py = (hh - .23) / .33;
  float pond = exp(-px * px - py * py), shy = smoothstep(.40, 1., hh) * (.66 - .34 * xx);
  float milk = mix(min(.25 + t.r * .90 + pow(glow, 1.7) * .32 + pond * .54 - shy * .17, 1.03), t.g * 1.08 * (1. - .08 * front) + pool * .05, uLook.z);
  vec3 c = vec3(milk) * mix(vec3(.984, .993, 1.010), vec3(1.0, .925, .47), pond * .92 * (1. - uLook.z));
  // 쥔 젤리는 꿀이다. 빛이 두꺼운 가운데를 지날수록 파랑과 초록을 잃어 짙은 노랑(#fed027)이 되고, 얇은 가장자리는 맑다
  float rim = 1. - sqrt(max(0., 1. - dot(n, n))), away = clamp(dot(n, vec2(.62, -.89)), -1., 1.), slant = .5 * xx - hh + .5, thick = mix(1.32, .62, smoothstep(.02, .62, rim)) - .20 * max(away, 0.) - .09 * slant;
  vec3 honey = exp(-vec3(.012, .34, 3.1) * thick) * (.985 + .09 * away + .05 * slant - .10 * smoothstep(.45, .95, rim)) + vec3(.27, .285, .30) * pow(rim, 2.4) * smoothstep(-.05, .8, n.y);
  vec3 lit = honey * mix(.93 + pool * .30 - .10 * front, 1., uLook.z) + back * .03 * (1. - uLook.z);   // 검은 잉크 위에서는 밑에 고인 빛이 조금 더 밝다
  float fill = smoothstep(-.18, .18, uLook.y * 1.36 - .18 - (at.y / uBox.z + .62) / 1.55);
  c = mix(c, lit, fill);
  c *= shade * (1. + dot(n, uForm.zw) * .012);
  c += vec3(.26, .166, .004) * near * fill;
  // 속에 잠긴 글자. 겉이 기운 만큼 꺾여 보이고, 눌릴수록 또렷하고 진해진다. 그늘은 글자보다 깊은 바닥에 져서 떠 있는 것처럼 보인다
  vec2 w = (at - own + n * vec2(-.085, -.05) * uBox.z * (1. - .55 * uLook.x) - vec2(0., uWordBox.z)) / uWordBox.xy + .5;
  if (uWordBox.w > .001 && w.x > 0. && w.x < 1. && w.y > 0. && w.y < 1.) {
    float deep = 1. - clamp(uLook.x, 0., 1.);
    vec3 word = texture(uWord, vec2(w.x, 1. - w.y)).rgb;
    float under = texture(uWord, vec2(w.x, 1. - w.y) - vec2(.075, .115) * uBox.z * deep / uWordBox.xy).b;
    float sharp = clamp(.92 + .5 * uLook.x, 0., 1.), ink = clamp(mix(word.g * 1.28, word.r, sharp), 0., 1.);
    c *= 1. - (.30 * deep + .06) * under * uWordBox.w;
    c = mix(c, vec3(.0055), ink * uWordBox.w);
  }
  c += lin(vec3(b.x)) * mix(1.05, .8, uLook.z);
  // 잉크에서 막 솟았을 때는 검은 막에 덮여 있다가 위에서부터 벗겨진다
  float film = 0.;
  if (uFilm.x < .999) {
    float y = (at.y / uBox.z + .66) / 1.64, wave = .055 * sin(at.x / uBox.z * 1.7 + uFilm.y) + .022 * sin(at.x / uBox.z * 3.9 - uFilm.y * 1.7), line = y + wave - 1.25 + uFilm.x * 1.55;
    film = 1. - smoothstep(-.035, .035, line);
    c = mix(c, vec3(.004) + lin(vec3(b.x)) * 1.2 + t.r * .035, film);
    float lip = (line + .045) / .030; c += vec3(.075) * exp(-lip * lip) * smoothstep(0., .5, film);
  }
  float cover = a.a * uLook.w * step(uFilm.z, uView.y - gl_FragCoord.y * uView.z);
  if (cover < .002) discard;
  float grain = (hash(gl_FragCoord.xy + uFilm.y) - .5) / 190.;
  outColor = vec4((srgb(c) + grain) * cover, cover);
}`;

/** 종이 위에 지는 그림자. 높이 뜰수록 멀고 흐리다 */
export const SHADE_FRAG = `#version 300 es
precision highp float;
in vec2 vQ;
uniform vec4 uView;
uniform vec4 uAt;             // 가운데(css px), 반 너비, 반 높이
uniform vec4 uSoft;           // 둥글기, 흐림, 진하기, 종이가 끝나는 y
uniform float uTint;          // 0은 그냥 그늘, 1은 노란 젤리를 지나 꿀빛으로 물든 빛
uniform float uGlow;          // 1이면 그늘이 아니라, 젤리를 지난 빛이 아래의 검은 잉크에 옅게 고인다
out vec4 outColor;
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
void main() {
  vec2 p = vQ - uAt.xy, q = abs(p) - uAt.zw + uSoft.x;
  float d = length(max(q, 0.)) + min(max(q.x, q.y), 0.) - uSoft.x;
  if (uGlow > .5) {
    float g = 1. - smoothstep(-uSoft.y, uSoft.y, d), at = vQ.y - uSoft.w; g = uSoft.z * g * g * smoothstep(1.5, 9., at);
    outColor = vec4(mix(vec3(.80, .83, .87), vec3(1., .70, .10), uTint) * g + (hash(gl_FragCoord.xy) - .5) / 200. * step(.0005, g), 0.); return;
  }
  float a = uSoft.z * (1. - smoothstep(-uSoft.y, uSoft.y * 1.25, d)) * step(vQ.y, uSoft.w);
  a = mix(a * a, a * 1.2, uTint);
  outColor = vec4(mix(vec3(.02), vec3(.985, .745, .10), uTint) * a, a);
}`;

/** 네모 한 장. 화면의 자리를 그대로 넘긴다 */
export const QUAD_VERT = `#version 300 es
precision highp float;
in vec2 aAt;
uniform vec4 uView;
uniform vec4 uRect;           // 왼쪽, 위, 오른쪽, 아래(css px)
out vec2 vQ;
void main() { vQ = mix(uRect.xy, uRect.zw, aAt * .5 + .5); gl_Position = vec4(vQ.x / uView.x * 2. - 1., 1. - vQ.y / uView.y * 2., 0., 1.); }`;

/** 젖은 잉크판. 바로 위 흰 종이가 낮게 비치고, 젤리가 닿고 떠날 때 되직한 물결이 한 번 번진다 */
export const inkFrag = (rings) => `#version 300 es
precision highp float;
in vec2 vQ;
uniform vec4 uView;
uniform vec4 uInk;            // 종이가 끝나는 y, 비친 빛의 세기, 잡음의 씨, 옆으로 흐르는 결
uniform vec2 uSheet;          // 종이의 왼쪽과 오른쪽 끝
uniform vec4 uRing[${rings}]; // 자리(css px), 지난 시간(초), 세기
out vec4 outColor;
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) { vec2 i = floor(p), f = p - i; f = f * f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
void main() {
  vec2 slope = vec2(0.);
  float dip = 0.;
  for (int k = 0; k < ${rings}; k++) {
    vec4 r = uRing[k];
    if (r.w < .001) continue;
    vec2 q = (vQ - r.xy) / vec2(1., .72); q.x -= clamp(q.x, -92. * r.w, 92. * r.w); // 고리로 보이지 않게 젤리의 옆으로 긴 몸을 따라 넓게 한 번만 부푼다
    float d = length(q) + .001, front = 20. + 190. * (1. - exp(-r.z * 2.6)), w = 46. + 60. * r.z;
    float x = (d - front) / w, a = r.w * exp(-x * x) * exp(-r.z * 3.1);
    slope += q / d * a * -sin(x * 2.4) * 1.0;
    dip += a * cos(x * 2.4);
  }
  float y = vQ.y - uInk.x, roll = noise(vec2(vQ.x * .012 + uInk.w, vQ.y * .055)) - .5;
  float at = max(y + slope.y * 46. + roll * 3.2 * smoothstep(2., 40., y), 0.);
  float over = smoothstep(uSheet.x - 26., uSheet.x + 10., vQ.x) * (1. - smoothstep(uSheet.y - 10., uSheet.y + 26., vQ.x)), on = step(uSheet.x, vQ.x) * step(vQ.x, uSheet.y);
  float c = .038 + over * uInk.y * (.30 * exp(-at / 5.) + .085 * exp(-at / 34.) + .045 * exp(-at / 150.)) + slope.y * -.030 * uInk.y - dip * .005;
  float grain = (hash(gl_FragCoord.xy + uInk.z) - .5) / 128.;
  c = max(c, .022) + grain;
  // 종이의 두께와 잉크에 닿은 어두운 줄
  float cut_ = max(3. * uView.z, 2.2);
  c = mix(c, .012, on * (1. - smoothstep(cut_ + .4, cut_ + 2.2, y)));
  c = mix(c, mix(.90, .60, clamp(y / cut_, 0., 1.)) + (hash(vec2(floor(vQ.x * 1.7), 3.)) - .5) * .06, on * (1. - smoothstep(cut_ - uView.z, cut_, y)));
  outColor = vec4(vec3(c) * vec3(1., 1.005, 1.02), 1.);
}`;

/** 구운 한 장(회색 일곱 줄, 눌림 세 칸)을 겹 그림으로 펼친다. 자바스크립트로 점마다 옮기지 않아 처음 뜨는 때가 짧다 */
export const UNPACK_FRAG = `#version 300 es
precision highp float;
uniform sampler2D uAll;
uniform vec4 uCell;           // 한 칸의 너비, 높이, 눌림 칸, 첫 줄(0 빛, 4 겉)
out vec4 outColor;
float at(float row) { return texelFetch(uAll, ivec2(uCell.z * uCell.x, row * uCell.y) + ivec2(gl_FragCoord.xy), 0).r; }
void main() { outColor = vec4(at(uCell.w), at(uCell.w + 1.), at(uCell.w + 2.), uCell.w < 1. ? at(3.) : 1.); }`;

/** 속으로 번진 밑빛과 앞뒤 기울기만 작게 흐려 둔다 */
export const SOFT_FRAG = `#version 300 es
precision highp float;
precision highp sampler2DArray;
uniform sampler2DArray uArt;
uniform vec4 uCell;           // 나갈 그림의 너비, 높이, 눌림 칸
out vec4 outColor;
vec3 at(vec2 o) { vec2 uv = (gl_FragCoord.xy + o * 3.) / uCell.xy; vec4 a = textureLod(uArt, vec3(uv, uCell.z * 2.), 3.); return vec3(a.b, textureLod(uArt, vec3(uv, uCell.z * 2. + 1.), 3.).b * a.a, a.a); }
void main() {
  vec3 s = at(vec2(0.)) * 4. + (at(vec2(1., 0.)) + at(vec2(-1., 0.)) + at(vec2(0., 1.)) + at(vec2(0., -1.))) * 2. + at(vec2(1.)) + at(vec2(-1.)) + at(vec2(1., -1.)) + at(vec2(-1., 1.));
  outColor = vec4(s.xy / max(s.z, 1e-3), 0., 1.);
}`;
