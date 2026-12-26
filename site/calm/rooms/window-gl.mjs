// 서린 창. 김의 짙기와 밀려난 물막을 그림판 안에서 셈하고, 그 너머로 밤 사진 한 장을 비춘다.
// 적은 것은 이 그림판 위의 김으로만 있다. 획을 목록으로 남기지 않고, 밖으로 읽어 내는 길도 없다.
import { closeGL, openGL, picture, programs } from './gl.mjs';
import { clamp } from '../room/math.mjs';

const FULL = `#version 300 es
layout(location = 0) in vec2 a; out vec2 uv; void main() { uv = a * .5 + .5; gl_Position = vec4(a, 0., 1.); }`;
const HEAD = `#version 300 es
precision highp float; precision highp sampler2D; in vec2 uv; out vec4 o;
`;

// 손끝이 지나간 자리: 가운데가 1이고 바깥으로 갈수록 0인 결
const HAND_VS = `#version 300 es
layout(location = 0) in vec2 a; layout(location = 1) in vec4 seg; layout(location = 2) in vec2 rad;
uniform vec2 uSize; out vec2 p; flat out vec4 s; flat out vec2 r;
void main() {
  float R = max(rad.x, rad.y) * 1.5 + 1.; vec2 d = seg.zw - seg.xy; float L = length(d);
  vec2 t = L > 1e-4 ? d / L : vec2(1., 0.), n = vec2(-t.y, t.x);
  p = (seg.xy + seg.zw) * .5 + t * a.x * (L * .5 + R) + n * a.y * R; s = seg; r = rad;
  vec2 q = p / uSize * 2. - 1.; gl_Position = vec4(q.x, -q.y, 0., 1.);
}`;
const HAND_FS = `#version 300 es
precision highp float; in vec2 p; flat in vec4 s; flat in vec2 r; out vec4 o;
void main() {
  vec2 d = s.zw - s.xy, q = p - s.xy; float L = dot(d, d), t = L > 1e-6 ? clamp(dot(q, d) / L, 0., 1.) : 0.;
  o = vec4(max(0., 1. - length(q - d * t) / (mix(r.x, r.y, t) * 1.5)), 0., 0., 1.);
}`;

// 한 걸음: 닦이고, 밀려난 물이 가에 모이고, 입김이 서리고, 위에서부터 걷힌다
const STEP_FS = HEAD + `
uniform sampler2D uState, uHand, uNoise; uniform vec2 uSize; uniform float uDt, uFront; uniform vec4 uBreath;
const float BAND = .36;
void main() {
  vec2 p = vec2(uv.x, 1. - uv.y) * uSize, e = 1. / vec2(textureSize(uState, 0));
  vec4 s = texture(uState, uv); float fog = s.r, film = s.g, wet = s.b;
  float mid = texture(uNoise, p / 300. + .37).g, fine = texture(uNoise, p / 74.).g;
  // 한 획은 장마다 토막으로 들어온다. 곱하지 않고 더 맑은 쪽을 남겨야 토막이 겹친 데가 두 번 닦여 구슬처럼 이어지지 않는다
  float w = texture(uHand, uv).r, wo = w + (mid - .5) * .05, wipe = .80 * smoothstep(.27, .37, wo) + .19 * smoothstep(.34, .74, wo);
  float k = (w - .272) / .046, lip = exp(-k * k) * step(.004, w);
  float around = (texture(uState, uv + vec2(e.x, 0.)).g + texture(uState, uv - vec2(e.x, 0.)).g + texture(uState, uv + vec2(0., e.y)).g + texture(uState, uv - vec2(0., e.y)).g) * .25;
  film = mix(film, around, 1. - exp(-uDt * 1.1)); // 물은 제 힘으로 매끈하게 모인다
  film = max(film * (1. - .95 * wipe), lip * fog * smoothstep(.12, .95, fine) * 1.15);
  fog = min(fog, 1. - wipe); wet = max(wet * exp(-uDt / 6.), wipe);
  float big = texture(uNoise, p / 900.).r, d = distance(p, uBreath.xy) * (1. + .55 * (big - .5) + .10 * (mid - .5)) / uBreath.z, m = uBreath.w * exp(-d * d * 3.);
  fog += (1. - fog) * (1. - exp(-uDt * m)); film *= exp(-uDt * m * 1.1); wet *= exp(-uDt * m);
  float y = p.y / uSize.y + (big - .5) * .20 + (mid - .5) * .018, keep = smoothstep(uFront - BAND, uFront, y);
  fog = min(fog, keep); film *= exp(-uDt / mix(1.5, 26., keep));
  o = vec4(fog, film, wet, 1.);
}`;

// 김 너머로 부옇게 번진 밤. 불 켜진 창은 사진에 담긴 것보다 훨씬 밝은 빛이라 번질 때 그만큼 키운다
const NIGHT_FS = HEAD + `
uniform sampler2D uNight; uniform vec4 uCover; uniform vec2 uSize;
void main() {
  vec2 p = vec2(uv.x, 1. - uv.y) * uSize; vec3 c = texture(uNight, (p - uCover.xy) / uCover.zw).rgb;
  float l = dot(c, vec3(.3, .6, .1)); o = vec4(c * (1. + 15. * smoothstep(.14, .60, l)), 1.);
}`;
const BLUR_FS = HEAD + `
uniform sampler2D uFrom; uniform vec2 uWay; uniform float uSigma;
void main() {
  vec3 c = vec3(0.); float n = 0.;
  for (int i = -18; i <= 18; i++) { float g = exp(-.5 * float(i * i) / (uSigma * uSigma)); c += texture(uFrom, uv + uWay * float(i)).rgb * g; n += g; }
  o = vec4(c / n, 1.);
}`;
const COPY_FS = HEAD + `
uniform sampler2D uFrom; void main() { o = vec4(texture(uFrom, uv).rgb, 1.); }`;

// 눈에 보이는 창
const VIEW_FS = HEAD + `
uniform sampler2D uState, uWords, uNight, uNear, uFar, uNoise; uniform vec2 uSize, uSway; uniform vec4 uCover, uBell, uLook; uniform float uShut, uLight, uTime; uniform vec3 uFall;
float edge;
float high(vec2 u) {
  float h = texture(uState, u).g;
  if (uShut < 1.) { float w = texture(uWords, u).r, k = (w - (edge - .061)) / .046; h = max(h, exp(-k * k) * step(.004, w) * smoothstep(.12, .95, texture(uNoise, vec2(u.x, 1. - u.y) * uSize / 74.).g) * 1.15 * (1. - uShut)); }
  return h;
}
// 창밖의 눈: 멀고 가까운 세 겹. 칸마다 많아야 한 송이라 빽빽해지지 않는다. uFall: 흐른 시간, 크기, 짙기
float flakes(vec2 p) {
  float sum = 0.;
  for (int i = 0; i < 3; i++) {
    float z = float(i) * .5, cell = mix(132., 84., z) * uFall.y, r = mix(1.9, .85, z) * uFall.y;
    vec2 q = (p + vec2(7. * sin(uFall.x * .23 + z * 5.), -mix(30., 11., z) * uFall.x) * uFall.y) / cell + z * 7.31, id = floor(q);
    vec4 h = vec4(texelFetch(uNoise, ivec2(mod(id, 256.)), 0).ba, texelFetch(uNoise, ivec2(mod(id + vec2(91., 37.), 256.)), 0).ba);
    if (h.w > .46) continue;
    vec2 c = vec2(.16 + .68 * h.x + .05 * sin(uFall.x * (.5 + h.z) + h.z * 6.3), .12 + .76 * h.y), g = (q - id - c) * cell / (r * (.65 + .7 * h.z));
    sum += exp(-dot(g, g)) * mix(.55, .15, z) * (.45 + .55 * h.z);
  }
  return sum * uFall.z;
}
// 창밖 사진의 자리. 풍경 둘레만 고리를 가운데로 살짝 돌려 흔든다
vec2 beyond(vec2 p) {
  vec2 r = p - uBell.xy; float along = r.y / uBell.z, in_ = smoothstep(1.75, 1.0, abs(r.x) / uBell.w) * smoothstep(.0, .10, along) * smoothstep(1.5, 1.08, along);
  float a = mix(uSway.x, uSway.y, smoothstep(.60, .84, along)) * in_, c = cos(a), s = sin(a);
  return (uBell.xy + vec2(r.x * c + r.y * s, -r.x * s + r.y * c) - uCover.xy) / uCover.zw;
}
void main() {
  vec2 p = vec2(uv.x, 1. - uv.y) * uSize, e = 1. / vec2(textureSize(uState, 0)); vec4 s = texture(uState, uv);
  edge = mix(.333, 1.22, uShut);
  float w = uShut < 1. ? texture(uWords, uv).r : 0., open = .80 * smoothstep(edge - .063, edge + .037, w) + .19 * smoothstep(edge + .007, edge + .407, w);
  vec4 big = texture(uNoise, p / 620.), mid = texture(uNoise, p / 210. + .61), tiny = texture(uNoise, mat2(.82, .57, -.57, .82) * p / 288.);
  tiny.b = .5 + (tiny.b + texture(uNoise, mat2(.34, -.94, .94, .34) * p / 201.).a - 1.) * .72; float streak = texture(uNoise, vec2(p.x / 120., p.y / 1700.)).g;
  float film = high(uv), fog = s.r * (1. - open), wet = max(s.b, open);
  vec2 cell = uSize * e, g = vec2(high(uv + vec2(e.x, 0.)) - high(uv - vec2(e.x, 0.)), high(uv - vec2(0., e.y)) - high(uv + vec2(0., e.y))) * .5 / cell;
  vec2 smear = (vec2(texture(uNoise, p / 90.).g, texture(uNoise, p / 90. + .5).g) - .5) * wet;
  vec3 night = texture(uNight, beyond(p - g * uLook.x + smear * 5.)).rgb, near = texture(uNear, uv).rgb, far = texture(uFar, uv).rgb;
  night = mix(night, near, .86 * open); // 처음 글의 획에는 밤이 흐리게만 비친다. 풍경과 처마 끝이 또렷이 비치면 글자에 얼룩이 묻은 것처럼 보인다
  night += far * .035; if (fog < .9 && uFall.z > 0.) night += vec3(.80, .88, 1.) * flakes(p - g * uLook.x);
  // 김: 한 겹의 아주 작은 물방울이 바깥의 빛을 흩는다. 지붕의 눈과 불 켜진 창이 부옇게 비치고, 얇아질수록 고운 알갱이가 되어 스러진다
  float yy = p.y / uSize.y, x = uv.x * 2. - 1., shape = smoothstep(-.20, .40, yy) * (1. - .70 * smoothstep(.62, 1.04, yy)) * (1. - .20 * x * x);
  float thick = fog * (1. - .7 * min(1., film)); thick = clamp(thick + (tiny.b - .5) * .55 * thick * (1. - thick), 0., 1.);
  float a = 1. - exp(-thick * thick * 3.8);
  vec3 amb = vec3(.80, .90, 1.04) * uLook.y * shape * (.90 + .20 * big.r) * (.975 + .05 * streak);
  vec3 lamp = far * 2.6; lamp /= 1. + .8 * max(0., dot(lamp, vec3(.4, .5, .1)) - .30);
  vec3 veil = (amb + lamp + near * .55 * (1. - .6 * thick)) * (1. + (tiny.b - .5) * uLook.w);
  vec3 c = mix(night, veil, a);
  // 가에 모인 물: 왼쪽 위에서 드는 옅은 빛을 받는 쪽은 밝고 반대쪽은 어둡다. 불 켜진 창 가까이에서는 그 빛을 머금는다
  float lit = dot(-g, vec2(-.51, -.86)); vec3 glow = vec3(.80, .90, 1.) * (.05 + uLook.y * 1.5 * shape) + far * 6.;
  c = c * (1. - .26 * smoothstep(.04, .40, -lit)) + glow * smoothstep(.03, .40, lit) * uLook.z;
  c *= uLight;
  c = mix(c * 12.92, 1.055 * pow(max(c, vec3(1e-5)), vec3(1. / 2.4)) - .055, step(.0031308, c));
  vec4 n = texture(uNoise, gl_FragCoord.xy / 256. + fract(uTime * vec2(.731, .517)));
  o = vec4(c + (n.b - n.a) / 255., 1.); // 어두운 하늘이 층져 보이지 않게 눈에 안 띄는 잡음을 섞는다
}`;

export const SHADERS = [
  [HAND_VS, HAND_FS, 'hand'], [FULL, STEP_FS, 'air'], [FULL, NIGHT_FS, 'night'], [FULL, BLUR_FS, 'blur'], [FULL, COPY_FS, 'copy'], [FULL, VIEW_FS, 'view'],
];

const LOOK = [20, 0.14, 0.34, 0.1]; // 물막에 휘는 정도, 김의 밝기, 가에 모인 물의 밝기, 김의 결
/** 그림마다의 풍경 자리(그림 속 픽셀): 고리의 x와 y, 길이, 반너비. lamp는 불빛의 크기 */
export const NIGHTS = {
  ph: { size: [852, 1846], bell: [553.5, 405, 212, 50], lamp: 133 },
  pc: { size: [1585, 992], bell: [1125.5, 265, 145, 38], lamp: 138 },
};
const MOST = 1024; // 한 장에 문지르는 가장 많은 토막
const CELLS = 1.7e6; // 김을 셈하는 가장 많은 칸

/** 이어 붙여도 이음매가 없는 잡음 한 장. R 큰 얼룩, G 잔 얼룩, B와 A 고운 가루 */
function noise(n = 256) {
  let seed = 20261225;
  const rnd = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) / 4294967296; };
  const ease = (t) => t * t * (3 - 2 * t);
  const layer = (f) => {
    const g = Float32Array.from({ length: f * f }, rnd);
    const at = (k, l) => g[(l % f) * f + (k % f)];
    return (x, y) => {
      const [u, v] = [x / n * f, y / n * f];
      const [i, j] = [Math.floor(u), Math.floor(v)];
      const [a, b] = [ease(u - i), ease(v - j)];
      return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
    };
  };
  const pile = (from, times) => {
    const layers = Array.from({ length: times }, (_, k) => [layer(from << k), 0.5 ** k]);
    return (x, y) => {
      let [v, w] = [0, 0];
      for (const [one, a] of layers) { v += one(x, y) * a; w += a; }
      return clamp(0.5 + (v / w - 0.5) * 1.7);
    };
  };
  const [big, mid] = [pile(4, 4), pile(13, 3)];
  const out = new Uint8Array(n * n * 4);
  for (let y = 0, i = 0; y < n; y += 1) for (let x = 0; x < n; x += 1, i += 4) { out[i] = big(x, y) * 255; out[i + 1] = mid(x, y) * 255; out[i + 2] = rnd() * 255; out[i + 3] = rnd() * 255; }
  return out;
}
let dust = null; // 한 번만 셈한다
/** 방을 열기 전에 해 둘 셈 */
export const warm = () => { dust ||= noise(); };

export class Pane {
  constructor(canvas) {
    const gl = openGL(canvas);
    Object.assign(this, { gl, canvas, pics: {}, asked: {}, art: null, w: 0, h: 0 });
    if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) { closeGL(gl); throw new Error('김을 셈할 수 없는 그림 장치입니다'); }
  }

  async build() {
    const { gl } = this;
    for (const { name, p, u } of await programs(gl, SHADERS)) this[name] = { p, u, name };
    warm();
    const buffer = (data, use) => {
      const b = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, data, use);
      return b;
    };
    const feed = (at, size, stride = 0, from = 0, each = 0) => {
      gl.enableVertexAttribArray(at);
      gl.vertexAttribPointer(at, size, gl.FLOAT, false, stride, from);
      if (each) gl.vertexAttribDivisor(at, each);
    };
    this.whole = gl.createVertexArray();
    gl.bindVertexArray(this.whole);
    buffer(new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    feed(0, 2);
    this.strokes = gl.createVertexArray();
    gl.bindVertexArray(this.strokes);
    buffer(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    feed(0, 2);
    this.segments = buffer(MOST * 24, gl.DYNAMIC_DRAW);
    feed(1, 4, 24, 0, 1);
    feed(2, 2, 24, 16, 1);
    gl.bindVertexArray(null);
    this.dust = this.texture(gl.RGBA8, 256, 256, gl.RGBA, gl.UNSIGNED_BYTE, { data: dust, wrap: gl.REPEAT });
  }

  texture(inner, w, h, format, type, { data = null, wrap = this.gl.CLAMP_TO_EDGE } = {}) {
    const { gl } = this;
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, inner, w, h, 0, format, type, data);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, wrap], [gl.TEXTURE_WRAP_T, wrap]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    return t;
  }

  /** 그릴 수 있는 판 하나(그림과 틀) */
  sheet(w, h, inner = this.gl.RGBA16F, format = this.gl.RGBA, type = this.gl.HALF_FLOAT) {
    const { gl } = this;
    const t = this.texture(inner, w, h, format, type);
    const f = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    return { t, f, w, h };
  }

  discard(sheet) {
    if (!sheet) return;
    this.gl.deleteTexture(sheet.t);
    this.gl.deleteFramebuffer(sheet.f);
  }

  /** 밤 사진 한 장(ph 세로, pc 가로). 창을 잇달아 돌리면 같은 그림을 두 번 청하기도 한다. 하나를 못 받아도 다른 것이 왔거나 오는 중이면 그것을 쓴다 */
  load(art) {
    if (this.pics[art]) return Promise.resolve();
    const mine = this.take(art).catch((error) => {
      if (this.pics[art]) return undefined;
      if (this.asked[art] !== mine) return this.asked[art];
      throw error;
    });
    this.asked[art] = mine;
    return mine;
  }

  async take(art) {
    const image = await picture(`./assets/window/${art}.webp`);
    const { gl } = this;
    if (this.pics[art] || gl.isContextLost()) return;
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, image);
    gl.generateMipmap(gl.TEXTURE_2D);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    image.close?.();
    this.pics[art] = t;
  }

  /** 화면의 크기에 맞춰 판을 새로 짠다. 서려 있던 김과 자국은 그대로 옮긴다. seat는 밤 사진이 놓일 자리(rooms/seats.mjs), sharp는 화면의 점 하나에 김을 몇 칸으로 셈하는지 */
  fit(w, h, art, [x, y, z], sharp) {
    const { gl, now: old } = this;
    Object.assign(this, { w, h, art });
    const k = Math.min(sharp, Math.sqrt(CELLS / (w * h)));
    const [sw, sh] = [Math.round(w * k), Math.round(h * k)];
    const [now, next] = [this.sheet(sw, sh), this.sheet(sw, sh)];
    if (old) {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, old.f);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, now.f);
      gl.blitFramebuffer(0, 0, old.w, old.h, 0, 0, sw, sh, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    }
    for (const sheet of [old, this.next, this.touch, this.words, this.near, this.far]) this.discard(sheet);
    const line = () => this.sheet(sw, sh, gl.R8, gl.RED, gl.UNSIGNED_BYTE);
    Object.assign(this, { now, next, touch: line(), words: line() });
    if (!old) this.forget(1);
    const { size, bell, lamp } = NIGHTS[art];
    const q = clamp(lamp * z / 61, 0.75, 3.4); // 불빛이 화면에 크게 보일수록 그만큼 넓게 번진다. 화면이 커도 같은 빛으로 보인다
    this.near = this.sheet(Math.ceil(w / 4 / q), Math.ceil(h / 4 / q));
    this.far = this.sheet(Math.ceil(w / 8 / q), Math.ceil(h / 8 / q));
    this.cover = [x, y, size[0] * z, size[1] * z];
    this.bell = [x + bell[0] * z, y + bell[1] * z, bell[2] * z, bell[3] * z];
    this.soften();
  }

  bind(unit, t, at) {
    if (at === undefined) return;
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.uniform1i(at, unit);
  }

  /** 이 판에 이 셰이더로 그릴 채비를 한다. 판이 없으면 화면이다 */
  onto(sheet, { p, u }) {
    const { gl, canvas } = this;
    gl.bindFramebuffer(gl.FRAMEBUFFER, sheet ? sheet.f : null);
    gl.viewport(0, 0, sheet ? sheet.w : canvas.width, sheet ? sheet.h : canvas.height);
    gl.disable(gl.BLEND);
    gl.useProgram(p);
    gl.bindVertexArray(this.whole);
    return u;
  }

  fill() { this.gl.drawArrays(this.gl.TRIANGLES, 0, 3); }

  /** 김 너머로 번져 보이는 밤을 미리 흐려 둔다(가까이 번진 것, 멀리 번진 것) */
  soften() {
    const { gl } = this;
    for (const [sheet, sigma] of [[this.near, 11 / 4], [this.far, 40 / 8]]) {
      const spare = this.sheet(sheet.w, sheet.h);
      const u = this.onto(sheet, this.night);
      this.bind(0, this.pics[this.art], u.uNight);
      gl.uniform4f(u.uCover, ...this.cover);
      gl.uniform2f(u.uSize, this.w, this.h);
      this.fill();
      for (let i = 0; i < 4; i += 1) {
        const [from, to, way] = i % 2 ? [spare, sheet, [0, 1 / sheet.h]] : [sheet, spare, [1 / sheet.w, 0]];
        const b = this.onto(to, this.blur);
        this.bind(0, from.t, b.uFrom);
        gl.uniform2f(b.uWay, ...way);
        gl.uniform1f(b.uSigma, sigma);
        this.fill();
      }
      this.discard(spare);
    }
  }

  /** 토막들(x0, y0, x1, y1, r0, r1이 되풀이된다)을 판에 문지른다 */
  rub(sheet, list) {
    const { gl } = this;
    const n = Math.min(MOST, list.length / 6);
    gl.bindFramebuffer(gl.FRAMEBUFFER, sheet.f);
    gl.viewport(0, 0, sheet.w, sheet.h);
    gl.disable(gl.BLEND);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (!n) return;
    gl.useProgram(this.hand.p);
    gl.uniform2f(this.hand.u.uSize, this.w, this.h);
    gl.bindVertexArray(this.strokes);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.segments);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, Float32Array.from(list.slice(-n * 6)));
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.MAX);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
    gl.blendEquation(gl.FUNC_ADD);
    gl.disable(gl.BLEND);
  }

  /** 처음부터 적혀 있는 한마디 */
  write(list) { this.rub(this.words, list); }

  /** 손끝이 남긴 것을 그림 장치에서 모두 지운다. 번갈아 쓰는 판 둘과 문지르던 판, 토막을 담던 자리까지다. fog는 남길 김(1 하얗게 서린 창, 0 다 걷힌 밤) */
  forget(fog) {
    const { gl, now, next, touch } = this;
    if (!now) return;
    for (const [sheet, r] of [[now, fog], [next, fog], [touch, 0]]) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, sheet.f);
      gl.clearColor(r, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.segments);
    gl.bufferData(gl.ARRAY_BUFFER, MOST * 24, gl.DYNAMIC_DRAW);
    this.rubbed = false;
  }

  /** 시간을 dt만큼 넘긴다. hand는 문지른 토막들, front는 걷힌 데까지(0 위, 1 아래), breath는 입김의 x, y, 반지름, 세기 */
  step(dt, { hand, front, breath }) {
    const { gl } = this;
    if (hand.length || this.rubbed) this.rub(this.touch, hand);
    this.rubbed = hand.length > 0;
    const u = this.onto(this.next, this.air);
    this.bind(0, this.now.t, u.uState);
    this.bind(1, this.touch.t, u.uHand);
    this.bind(2, this.dust, u.uNoise);
    gl.uniform2f(u.uSize, this.w, this.h);
    gl.uniform1f(u.uDt, dt);
    gl.uniform1f(u.uFront, front);
    gl.uniform4f(u.uBreath, ...breath);
    this.fill();
    [this.now, this.next] = [this.next, this.now];
  }

  /**
   * shut은 처음 글이 닫힌 정도, sway는 풍경의 종과 물고기가 기운 정도, snow는 창밖 눈의 짙기다.
   * grain은 버거운 기기에서 성기게 그리는 정도(1이면 그대로). 그림판의 크기는 건드리지 않는다. 바꾸는 순간 화면이 비는 브라우저가 있다
   */
  draw({ light, shut, sway, snow, time }, grain = 1) {
    const { gl, canvas } = this;
    const [w, h] = [Math.round(canvas.width * grain), Math.round(canvas.height * grain)];
    const thin = grain < 0.999;
    if (this.small && (!thin || this.small.w !== w || this.small.h !== h)) { this.discard(this.small); this.small = null; }
    if (thin) this.small ||= this.sheet(w, h, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE);
    const u = this.onto(thin ? this.small : null, this.view);
    [[this.now.t, u.uState], [this.words.t, u.uWords], [this.pics[this.art], u.uNight], [this.near.t, u.uNear], [this.far.t, u.uFar], [this.dust, u.uNoise]].forEach(([t, at], i) => this.bind(i, t, at));
    gl.uniform2f(u.uSize, this.w, this.h);
    gl.uniform4f(u.uCover, ...this.cover);
    gl.uniform4f(u.uBell, ...this.bell);
    gl.uniform2f(u.uSway, ...sway);
    gl.uniform4f(u.uLook, ...LOOK);
    gl.uniform1f(u.uShut, shut);
    gl.uniform1f(u.uLight, light);
    gl.uniform1f(u.uTime, time % 97);
    gl.uniform3f(u.uFall, time % 3600, clamp(Math.min(this.w, this.h) / 600, 1, 1.5), snow);
    this.fill();
    if (thin) {
      const c = this.onto(null, this.copy);
      this.bind(0, this.small.t, c.uFrom);
      this.fill();
    }
    gl.bindVertexArray(null);
  }

  destroy() { closeGL(this.gl); }
}
