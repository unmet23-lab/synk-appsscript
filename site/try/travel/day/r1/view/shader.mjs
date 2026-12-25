/* 셰이더 글. 종이 모형에 해를 비추는 셈이 모두 여기 있다.
   점마다 적어 둔 것은 다섯 가지다. G는 하늘빛과 면이 보는 쪽, Z는 높이, B는 되비친 빛, H는 위에서 내려다본 높이 지도, V는 잰 그늘.
   다리와 탑처럼 아래가 빈 자리는 U에 밑면과 그 아래 바닥을 따로 적어 빛이 그 사이로 지나간다 */
const TILT = 50 * Math.PI / 180;
export const SIN = Math.sin(TILT);
export const COS = Math.cos(TILT);
/* 물의 높이(킬로미터). 책상은 그보다 낮은 -0.62에 있다 */
export const LOW = -.2;

export const VERT = `#version 300 es
in vec2 p;
void main() { gl_Position = vec4(p, 0., 1.); }`;

const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
out vec4 o;
`;

/* 여덟 비트로 담으면 은은한 그늘에 층이 진다. 점마다 반 단계 안에서 고르게 흩어 층을 지운다 */
const GRAIN = `
float grain(vec2 f) {
  return (fract(52.9829189 * fract(dot(floor(f), vec2(.06711056, .00583715)))) - .5) * .98 / 255.;
}
`;

/* 네 장의 흑백 그림을 한 장으로 */
const PACK = `${HEAD}
uniform sampler2D A, B, C, D;
void main() {
  ivec2 q = ivec2(gl_FragCoord.xy);
  o = vec4(texelFetch(A, q, 0).r, texelFetch(B, q, 0).r, texelFetch(C, q, 0).r, texelFetch(D, q, 0).r);
}`;

const COPY = `${HEAD}
uniform sampler2D A;
void main() { o = vec4(texelFetch(A, ivec2(gl_FragCoord.xy), 0).r); }`;

/* 회색 그림에서 밝기와 비치는 정도만 남긴다 */
const DUO = `${HEAD}
uniform sampler2D A;
void main() {
  vec4 t = texelFetch(A, ivec2(gl_FragCoord.xy), 0);
  o = vec4(t.g, t.a, 0., 1.);
}`;

/* 높이 지도를 적는 말. R은 고른 높이, G는 둘레까지 살핀 가장 높은 곳.
   여덟 비트에 담을 때는 낮은 데를 촘촘히 센다 */
const writeHeight = tight => `
uniform float peak;
const float LOW = ${LOW.toFixed(1)};
float raw(float v) {
  v *= 255.;
  float f = max(0., v - 1.) / 254.;
  return v < .5 ? -.62 : LOW + (peak - LOW) * f * f;
}
vec2 pen(vec2 z) {
  ${tight ? 'return mix((1. + 254. * sqrt(clamp((z - LOW) / (peak - LOW), 0., 1.))) / 255., vec2(0.), lessThan(z, vec2(-.4)));' : 'return z;'}
}
`;
const readHeight = tight => (tight ? `
float dec(float v, float peak) {
  v *= 255.;
  float f = max(0., v - 1.) / 254.;
  return v < .5 ? -.62 : -.2 + (peak + .2) * f * f;
}
` : `
float dec(float v, float peak) { return v; }
`);

const lift = tight => `${HEAD}${writeHeight(tight)}
uniform sampler2D A;
void main() {
  ivec2 q = ivec2(gl_FragCoord.xy), s = textureSize(A, 0) - 1;
  float m = -9.;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    m = max(m, raw(texelFetch(A, clamp(q + ivec2(x, y), ivec2(0), s), 0).r));
  }
  o = vec4(pen(vec2(raw(texelFetch(A, q, 0).r), m)), 0., 1.);
}`;

/* 떠 있는 것의 밑면(R)과 그 아래 바닥(G). 네 점을 하나로 모은다 */
const hollow = tight => `${HEAD}${writeHeight(tight)}
uniform sampler2D A;
void main() {
  ivec2 q = ivec2(gl_FragCoord.xy) * 2;
  vec2 s = vec2(0.);
  for (int i = 0; i < 4; i++) {
    vec4 t = texelFetch(A, q + ivec2(i & 1, i >> 1), 0);
    s += vec2(raw(t.g), raw(t.b));
  }
  o = vec4(pen(s * .25), 0., 1.);
}`;

const halve = tight => `${HEAD}${writeHeight(tight)}${readHeight(tight)}
uniform sampler2D A;
uniform int lod;
void main() {
  ivec2 q = ivec2(gl_FragCoord.xy) * 2;
  float s = 0., m = -9.;
  for (int i = 0; i < 4; i++) {
    vec2 t = texelFetch(A, q + ivec2(i & 1, i >> 1), lod).rg;
    s += dec(t.r, peak);
    m = max(m, dec(t.g, peak));
  }
  o = vec4(pen(vec2(s * .25, m)), 0., 1.);
}`;

/* 점마다 무엇이 적혀 있는지 푸는 말 */
const point = tight => `${readHeight(tight)}
uniform sampler2D G, Z;
uniform vec4 at;
uniform vec2 size;
uniform float peak;
uniform vec3 dir;
const float LOW = ${LOW.toFixed(1)}, SIN = ${SIN.toFixed(8)}, COS = ${COS.toFixed(8)};
float code(ivec2 q) { return texelFetch(Z, q, 0).r * 255.; }
float tall(float v) {
  float h = max(0., v - 1.) / 254.;
  return v < .5 ? -.62 : LOW + (peak - LOW) * h * h;
}
/* 물은 고른 먹색. 물보다 낮은 판의 앞면은 벽으로 읽는다 */
vec3 face(vec4 g, float v) {
  vec3 m = vec3((g.yz * 255. - 128.) / 127., g.w);
  float l = max(length(m), 1e-4), e = l / .3;
  if (v > .5 && v < 1.5 && l < .6) return vec3(0., 0., .0065);
  return m / l * (l < .3 ? .02 * e * e * e : .02 + (l - .3) * 1.4);
}
`;

/* 그늘 재기. 점에서 해 쪽으로 걸어가며 해의 둥근 얼굴이 얼마나 가려지는지 본다. R은 보이는 만큼, G는 잰 점인지 */
const veil = tight => `${HEAD}${point(tight)}
uniform sampler2D H0, H1, U0, U1;
uniform vec2 stride;
uniform float cone, slope, rise;
uniform vec4 box0, box1;
uniform vec2 peaks;
uniform ivec2 deepest;
uniform int beyond, rays, far, table;
uniform vec4 ray[9];
uniform float share[9];
/* 한 칸씩 걸으며 고르게 편 높이를 읽으니 모서리가 반 칸쯤 멀게 보인다. 그만큼 당겨 셈한다 */
const float BACK = .6;
/* 이보다 얇은 틈(킬로미터)은 없는 것으로 본다 */
const float THIN = .012;
/* 위에서 본 높이 h인 자리에서 땅부터 차 있는 높이(x)와 그 위에 뜬 것의 밑면(y). 뜬 것이 없으면 밑면을 아주 높게 둔다 */
vec2 column(sampler2D U, vec2 uv, float m, float h, float top) {
  vec2 t = textureLod(U, uv, max(0., m - 1.)).rg;
  float under = dec(t.r, top), land = dec(t.g, top);
  if (under - land < THIN) return vec2(h, 9.);
  return vec2(min(h, land), h > under ? under : 9.);
}

/* 떠 있는 것 하나(기울기 a에서 b)를 지금까지 본 것에 더한다. 지평선에 닿으면 지평선이 되고, 아니면 허공에 뜬 띠(air)로 남는다 */
void hang(float a, float b, float lo, float hi, inout float hor, inout vec2 air) {
  if (a <= max(hor, lo)) hor = max(hor, b);
  else if (a < hi) {
    bool touch = a <= air.y && b >= air.x;
    if (touch) air = vec2(min(a, air.x), max(b, air.y));
    else if (min(b, hi) - a > min(air.y, hi) - max(air.x, max(hor, lo))) air = vec2(a, b);
  }
  if (air.x <= max(hor, lo)) {
    hor = max(hor, air.y);
    air = vec2(9e3, -9e3);
  }
}

/* 지금까지 본 가장 높은 지평선(기울기)을 hor에 남긴다. 가릴 것이 없는 네모는 통째로 건너뛰고, 멀수록 넓게 뭉뚱그려 본다 */
void walk(sampler2D H, sampler2D U, vec4 box, float top, int deep, vec2 q, float z, vec2 d,
          float lo, float hi, float end, inout float t, inout float hor, inout vec2 air) {
  ivec2 s = textureSize(H, 0);
  vec2 S = vec2(s), id = 1. / (d + vec2(equal(d, vec2(0.))) * 1e-6);
  float px = box.z;
  int L = 1;
  /* 지도 밖에서 떠난 걸음은 지도에 닿는 데까지 건너뛴다 */
  vec2 ta = -q * id, tb = (S - q) * id;
  float enter = max(min(ta.x, tb.x), min(ta.y, tb.y)), leave = min(max(ta.x, tb.x), max(ta.y, tb.y));
  if (leave <= max(t, enter)) return;
  if (enter >= end) { t = end; return; }
  t = max(t, enter + .01);
  for (int i = 0; i < STEPS; i++) {
    if (t >= end) return;
    float low = z + (t - BACK) * px * max(lo, hor);
    /* 이 지도에서는 더 가릴 것이 없다. 밖에 더 높은 산이 있을 수 있어 끝으로 간다 */
    if (low > top) {
      t = max(t, leave);
      return;
    }
    vec2 c = q + d * t;
    if (any(lessThan(c, vec2(0.))) || any(greaterThanEqual(c, S))) return;
    ivec2 k = ivec2(c) >> L;
    if (dec(texelFetch(H, min(k, (s >> L) - 1), L).g, top) <= low) {
      vec2 a = vec2(k << L), e = (a + step(0., d) * float(1 << L) - c) * id;
      t += max(.35, min(e.x, e.y) + .02);
      if (L < deep) L++;
      continue;
    }
    float w = max(1., t * cone), m = log2(w);
    if (L > int(m)) { L--; continue; }
    /* 멀리서는 넓게 뭉뚱그려 보니 먼 건물이 낮아진다. 그 안의 가장 높은 곳을 섞어 되살린다 */
    vec2 e = textureLod(H, c / S, m).rg;
    float h = mix(dec(e.r, top), dec(e.g, top), rise * min(1., m)), r = 1. / ((t - BACK * w) * px), g = (h - z) * r;
    if (g > max(hor, lo)) {
      vec2 u = column(U, c / S, m, h, top);
      hor = max(hor, (u.x - z) * r);
      if (u.y < 8.) hang((u.y - z) * r, g, lo, hi, hor, air);
      if (hor >= hi) return;
    }
    t += w;
  }
}

/* 처마 밑: 위에서 본 높이가 점보다 높으면 지붕이 얇게 덮은 자리다. 카메라가 남쪽에서 본 만큼은 열려 있으니,
   해가 그보다 낮으면 처마를 벗어난 데서부터 잰다 */
float eaves(vec2 q, vec2 S, float z, vec2 sun, inout float t) {
  float a = .5, b = .5, px = box0.z;
  for (int i = 0; i < 28; i++) {
    if (dec(textureLod(H0, (q + vec2(0., a)) / S, 0.).r, peak) < z + a * px * 1.1918) break;
    a += 1.;
  }
  for (int i = 0; i < 28; i++) {
    if (dec(textureLod(H0, (q + sun * b) / S, 0.).r, peak) < z + .006) break;
    b += 1.;
  }
  t = b + .5;
  return 1. - smoothstep(-.3, 1.3, slope * b - 1.1918 * a);
}

float seen(vec3 P, vec2 n) {
  vec2 q = vec2(P.x - box0.x, box0.y - P.y) / box0.z + n * vec2(1., -1.), S = vec2(textureSize(H0, 0));
  float hor = -9., t = 1., open = 1., z = P.z + .001, v = 0.;
  vec2 air = vec2(9e3, -9e3);
  vec4 c = ray[8];
  bool on = all(greaterThanEqual(q, vec2(0.))) && all(lessThan(q, S));
  float over = on ? dec(textureLod(H0, q / S, 0.).r, peak) : -9.;
  if (over > z + .009) {
    /* 밑면을 아는 자리라면 바닥과 밑면 사이에 선 채로 잰다 */
    vec2 u = column(U0, q / S, 0., over, peak);
    if (u.x > z + (u.y < 8. ? .014 : .009) || u.y < z) open = eaves(q, S, z, c.xy, t);
    if (open <= 0.) return 0.;
  }
  /* 지도 밖에서는 갈래마다 지도에 닿는 데가 달라서 첫 걸음을 함께 쓰지 않는다 */
  if (on) walk(H0, U0, box0, peaks.x, deepest.x, q, z, c.xy, c.z, c.w, 16., t, hor, air);
  if (hor >= c.w) return 0.;
  for (int j = 0; j < rays; j++) {
    vec4 r = ray[j];
    float h = hor, u = t;
    vec2 a = air;
    if (h < r.w) {
      walk(H0, U0, box0, peaks.x, deepest.x, q, z, r.xy, r.z, r.w, 1e5, u, h, a);
      if (beyond == 1 && u < 1e5 && h < r.w) {
        vec2 p = (vec2(P.x - box1.x, box1.y - P.y) + n * vec2(1., -1.) * box0.z) / box1.z;
        u *= box0.z / box1.z;
        walk(H1, U1, box1, peaks.y, deepest.y, p, z, r.xy, r.z, r.w, 1e5, u, h, a);
      }
    }
    float shut = max(0., h - r.z) + max(0., min(a.y, r.w) - max(a.x, max(h, r.z)));
    v += share[j] * (1. - min(1., shut / (r.w - r.z)));
  }
  return v * open;
}

void main() {
  vec2 f = gl_FragCoord.xy * stride, n = vec2(0.);
  /* 책상은 여덟 점 칸마다 네 군데를 재고 나중에 고른다. 곧은 그늘이 네 군데에 함께 걸리지 않게 조금씩 어긋나게 둔다 */
  if (table == 1) f += vec2(ivec2(gl_FragCoord.yx) & 1) * 2. - 1.;
  ivec2 q = min(ivec2(f), ivec2(size) - 1);
  f = vec2(q) + .5;
  float v = code(q), z = tall(v), k = size.x / at.z;
  o = vec4(0.);
  if ((far == 1 && v < .5) != (table == 1)) return;
  if (table == 0) {
    vec3 N = face(texelFetch(G, q, 0), v);
    if (dot(N, dir) < .0008) return;
    float s = length(N.xy);
    if (s > .25 * length(N)) n = N.xy / s;
  }
  vec3 P = vec3(at.x + (f.x - size.x * .5) / k, at.y + ((size.y * .5 - f.y) / k - z * COS) / SIN, z);
  o = vec4(seen(P, n), 1., 0., 1.);
}`;

/* 해 비추기. 하늘빛에 해와 되비친 빛을 더하고, 구운 그림과 같은 곡선으로 눌러 담는다 */
const shade = tight => `${HEAD}${GRAIN}${point(tight)}
uniform sampler2D V, B, T;
uniform vec2 grid;
uniform ivec2 last;
uniform int far, table;
uniform float W, wet;
uniform vec3 day, sky, desk;
const vec3 LUM = vec3(.2126, .7152, .0722);

vec3 enc(vec3 x) {
  return mix(1.055 * pow(max(x, 1e-6), vec3(1. / 2.4)) - .055, x * 12.92, lessThanEqual(x, vec3(.0031308)));
}
vec3 tone(vec3 x) {
  float l = dot(x, LUM);
  x = l + (x - l) * .3;
  return enc(mix(W + (.995 - W) * (1. - exp(-(x - 1.) * 1.25)), W * max(x, 0.), lessThanEqual(x, vec3(1.))));
}

/* 둘레 아홉 점의 그늘을 높이가 같은 것끼리 모아 고른다. 지붕과 땅이 섞인 가장자리 점은 두 쪽의 그늘을 섞인 만큼 나눠 가진다 */
float veil(vec2 f, float z) {
  float a[9], b[9], up = -9., dn = 9.;
  vec2 c[9];
  ivec2 k = ivec2(f / grid);
  for (int i = 0; i < 9; i++) {
    ivec2 j = clamp(k + ivec2(i % 3 - 1, i / 3 - 1), ivec2(0), last);
    vec2 p = vec2(j) + .5;
    c[i] = texelFetch(V, j, 0).rg;
    a[i] = tall(code(ivec2(p * grid)));
    p -= f / grid;
    b[i] = exp(-dot(p, p) * .6) * c[i].g;
    if (c[i].g > .5) { up = max(up, a[i]); dn = min(dn, a[i]); }
  }
  if (up < -8.) return 1.;
  float r = up - dn, w = 1. / max(.004, r * .28);
  vec2 h = vec2(0.), l = vec2(0.);
  for (int i = 0; i < 9; i++) {
    float e = (a[i] - up) * w, g = (a[i] - dn) * w;
    h += b[i] * exp(-e * e) * vec2(c[i].r, 1.);
    l += b[i] * exp(-g * g) * vec2(c[i].r, 1.);
  }
  return mix(l.x / max(l.y, 1e-6), h.x / max(h.y, 1e-6), r < .004 ? .5 : smoothstep(.12, .88, (z - dn) / r));
}

/* 책상 한 칸의 그늘. 네 군데 가운데 책상에 놓인 것만 고른다 */
float deskVeil(ivec2 q) {
  vec2 t = vec2(0.);
  for (int i = 0; i < 4; i++) {
    vec2 c = texelFetch(V, q + ivec2(i & 1, i >> 1), 0).rg;
    t += vec2(c.r, 1.) * c.g;
  }
  return t.y > .5 ? t.x / t.y : 1.;
}

/* 검은 건물의 윤기. 구울 때와 같은 거칠기(.42)로 해가 비친다 */
float gloss(vec3 n) {
  const vec3 V = vec3(0., -COS, SIN);
  vec3 h = normalize(V + dir);
  float a = .0325, d = dot(n, h), nv = max(.05, dot(n, V)), nl = max(.0, dot(n, dir));
  d = d * d * (a - 1.) + 1.;
  float edge = .036 + .964 * pow(1. - max(0., dot(V, h)), 5.);
  return a * edge / (4. * nv * d * d) * nl / (nl * .912 + .088) * nv / (nv * .912 + .088);
}

/* 윤기는 면의 기울기에 아주 예민해서, 눌러 담은 그림의 네모난 자국까지 비친다. 같은 면의 둘레를 고르게 펴서 지운다 */
vec3 even(ivec2 q, vec3 n) {
  vec3 s = n;
  for (int i = 0; i < 49; i++) {
    ivec2 p = clamp(q + ivec2(i % 7 - 3, i / 7 - 3) * 2, ivec2(0), ivec2(size) - 1);
    vec3 m = face(texelFetch(G, p, 0), code(p));
    float l = length(m);
    if (l > .008 && l < .05) s += m / l * smoothstep(.94, .985, dot(m / l, n));
  }
  return normalize(s);
}

void main() {
  vec2 f = table == 1 ? (floor(gl_FragCoord.xy) * 8. + 4.5) : gl_FragCoord.xy, uv = f / size;
  ivec2 q = ivec2(f);
  float v = code(q);
  bool onDesk = far == 1 && v < .5;
  if (table == 1 && !onDesk) { o = vec4(0.); return; }
  if (table == 0 && onDesk) {
    vec4 t = texture(T, uv);
    o = vec4(desk + (t.a > .02 ? (t.rgb / t.a - desk) * .42 : vec3(0.)) + grain(f), 1.);
    return;
  }
  vec4 g = texelFetch(G, q, 0);
  vec3 N = face(g, v), b = (texture(B, uv).rgb * 255. - 128.) / 127.;
  b *= abs(b) * vec3(.45, .45, .5);
  /* 벽이 앞 땅에서 받는 몫은 제 크기의 면으로 셈해야 얇은 벽이 끊겨 보이지 않는다 */
  b.z += .35 * (length(N) - N.z);
  float S = g.x * g.x, L = length(N), lit = max(0., dot(N, dir));
  if (lit > 0.) {
    lit *= table == 1 ? deskVeil(ivec2(gl_FragCoord.xy) * 2) : veil(f, tall(v));
  }
  if (lit > 0. && L < .05 && v > 1.5) {
    lit += lit / dot(N, dir) * gloss(even(q, N / L)) * smoothstep(.05, .03, L) * smoothstep(.0085, .011, L);
  }
  vec3 x = sky * S + day * (lit + max(0., dot(b, dir)));
  if (wet > 0.) {
    float road = smoothstep(.715, .68, N.z) * smoothstep(.5, .62, N.z) * step(1.5, v);
    x *= 1. - wet * (.16 * road + (v > .5 && v < 1.5 && L < .02 ? .3 : 0.));
  }
  vec3 y = tone(x);
  if (table == 0) y += grain(f);
  o = vec4(y, 1.);
}`;

const BLUR = `${HEAD}
uniform sampler2D A;
uniform vec2 go;
void main() {
  ivec2 q = ivec2(gl_FragCoord.xy), s = textureSize(A, 0) - 1;
  vec4 c = vec4(0.);
  float w = 0.;
  for (int i = -6; i <= 6; i++) {
    float g = exp(-float(i * i) / (2. * 1.664 * 1.664));
    c += g * texelFetch(A, clamp(q + ivec2(go * float(i)), ivec2(0), s), 0);
    w += g;
  }
  o = c / w;
}`;

/* 화면에 놓기: 낮 위에 밤과 동네 불을 덮는다. K는 동네의 낮, M은 동네의 밤이다 */
const PUT = `${HEAD}${GRAIN}
uniform sampler2D A, N, L0, L1, L2, K0, K1, K2, M0, M1, M2;
uniform vec2 view;
uniform vec4 cam, boxA, box[3];
uniform vec3 desk, warm, near, nearN;
uniform float aty, night, hasN, fade, lamp[9];

/* 줄일 때는 네 군데를 고르고, 키울 때는 부드럽게 휘어 또렷하게 */
vec4 pick(sampler2D X, vec2 uv, float each) {
  vec2 s = vec2(textureSize(X, 0));
  float r = s.x * each;
  if (r > 1.15) {
    vec2 a = vec2(.375, .125) * r / s, b = vec2(-.125, .375) * r / s;
    return .25 * (texture(X, uv + a) + texture(X, uv - a) + texture(X, uv + b) + texture(X, uv - b));
  }
  if (r > .9) return texture(X, uv);
  vec2 p = uv * s - .5, i = floor(p), f = p - i;
  vec2 w0 = f * (-.5 + f * (1. - .5 * f)), w1 = 1. + f * f * (-2.5 + 1.5 * f);
  vec2 w2 = f * (.5 + f * (2. - 1.5 * f)), w3 = f * f * (-.5 + .5 * f);
  vec2 w = w1 + w2, a = (i - .5) / s, b = (i + .5 + w2 / w) / s, c = (i + 2.5) / s;
  vec4 t = texture(X, vec2(b.x, a.y)) * w.x * w0.y + texture(X, vec2(a.x, b.y)) * w0.x * w.y;
  t += texture(X, b) * w.x * w.y;
  t += texture(X, vec2(c.x, b.y)) * w3.x * w.y + texture(X, vec2(b.x, c.y)) * w.x * w3.y;
  return clamp(t / (w.x * w0.y + w0.x * w.y + w.x * w.y + w3.x * w.y + w.x * w3.y), 0., 1.);
}
vec2 on(vec4 b, vec2 p) { return vec2((p.x - b.x) / b.z + .5, .5 - (p.y - b.y) * ${SIN.toFixed(8)} / b.w); }
bool inside(vec2 u) { return all(greaterThan(u, vec2(0.))) && all(lessThan(u, vec2(1.))); }
float edge(vec2 u) {
  if (!inside(u)) return 0.;
  vec2 d = smoothstep(vec2(0.), vec2(.05), min(u, 1. - u));
  return d.x * d.y;
}
float band(float d) {
  d = 1. - clamp(d, 0., 1.);
  return d * d * (3. - 2. * d);
}
vec4 dusky(sampler2D X, vec2 uv, float each, float on) {
  vec4 t = pick(X, uv, each).rrrg;
  t.a *= on;
  return t;
}

void main() {
  vec2 s = vec2(gl_FragCoord.x, view.y - gl_FragCoord.y);
  vec2 p = vec2(cam.x + (s.x - cam.w) / cam.z, cam.y - (s.y - aty) / (cam.z * ${SIN.toFixed(8)}));
  float each = 1. / cam.z;
  vec3 c = desk;
  vec2 u = on(boxA, p), a = on(box[0], p), b = on(box[1], p), d = on(box[2], p);
  bool ok = inside(u);
  if (ok) c = mix(c, pick(A, u, each / boxA.z).rgb, fade);
  vec3 e = vec3(edge(a), edge(b), edge(d));
  if (e.x * near.x > 0.) c = mix(c, pick(K0, a, each / box[0].z).rgb, e.x * near.x);
  if (e.y * near.y > 0.) c = mix(c, pick(K1, b, each / box[1].z).rgb, e.y * near.y);
  if (e.z * near.z > 0.) c = mix(c, pick(K2, d, each / box[2].z).rgb, e.z * near.z);
  if (night > .004) {
    vec3 n = desk;
    if (ok) {
      n = hasN > 0. ? mix(c, pick(N, u, each / boxA.z).rrr + vec3(0., 0., .0012), night * hasN) : c;
      float glow = dot(texture(L0, u).rgb, vec3(lamp[0], lamp[1], lamp[2]));
      glow += dot(texture(L1, u).rgb, vec3(lamp[3], lamp[4], lamp[5]));
      glow += dot(texture(L2, u).rgb, vec3(lamp[6], lamp[7], lamp[8]));
      n = min(n + warm * glow, 1.);
    }
    c = n;
    vec4 x = nearN.x > 0. && e.x > 0. ? dusky(M0, a, each / box[0].z, nearN.x) : vec4(0.);
    vec4 y = nearN.y > 0. && e.y > 0. ? dusky(M1, b, each / box[1].z, nearN.y) : vec4(0.);
    vec4 z = nearN.z > 0. && e.z > 0. ? dusky(M2, d, each / box[2].z, nearN.z) : vec4(0.);
    c = mix(c, x.rgb, x.a);
    c = mix(c, y.rgb, y.a);
    c = mix(c, z.rgb, z.a);
    /* 동네가 여럿이면 서로 밝은 쪽을 살린다 */
    if (nearN.y > 0.) {
      c = mix(c, max(c, x.rgb), x.a);
      c = mix(c, max(c, y.rgb), y.a);
      c = mix(c, max(c, z.rgb), z.a);
    }
  }
  /* 책상에 누운 그림자가 그림 끝에서 뚝 끊기지 않게 가장자리를 책상 색으로 풀어 준다 */
  vec2 q = vec2(u.x * boxA.z, u.y * boxA.w);
  c = mix(c, desk, band(q.x / 3.4));
  c = mix(c, desk, band((boxA.z - q.x) / 3.4));
  c = mix(c, desk, band(q.y / 2.38));
  c = mix(c, desk, band((boxA.w - q.y) / 2.72));
  o = vec4(c + grain(gl_FragCoord.xy), 1.);
}`;

/* tight는 높이 지도를 여덟 비트에 담는 기기, steps는 그늘을 재는 걸음의 끝 */
export const shaders = (tight, steps) => ({
  pack: PACK,
  copy: COPY,
  duo: DUO,
  lift: lift(tight),
  hollow: hollow(tight),
  halve: halve(tight),
  veil: veil(tight).replace('STEPS', steps),
  shade: shade(tight),
  blur: BLUR,
  put: PUT,
});
