// 운전석의 젤리 한 알. 앱의 우윳빛 젤리가 차에 폭 끼어 앉아, 커브에서 말랑하게 쏠린다.
// 문장을 알아들으면 그 문형이 까만 글자로 새겨지며 속에서부터 노랗게 켜진다. 못 알아들은 길에서는 불도 글자도 없이 우윳빛이다.
import { mesh, program, texture } from '../../view/gl.mjs';
import { STREET } from '../../view/car.mjs';

const HALF = [0.66, 0.47, 0.38], BASE = [0, 0.66, 0.16], vec = (a) => a.map((v) => v.toFixed(3)).join(', ');          // 반 폭과 반 키와 반 두께, 앉은 자리(차의 자리로 잰 바닥)
const VS = `
layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; out vec3 vP, vN, vL;
uniform mat4 uAt; uniform vec4 uSoft_; uniform float uFlip;   // uSoft_: 옆으로 쏠림, 앞뒤로 끄덕임, 눌림, 바닥 높이
void main() {
  vec3 H = vec3(${vec(HALF)}), p = aP * H, n = normalize(aN / H); float h = p.y / (H.y * 2.); p.xz *= 1.05 - .11 * h; vL = p;          // 제 무게로 아래가 조금 더 퍼진다
  float sq = uSoft_.z, k = h * (.35 + .75 * h); p.y *= 1. + sq; p.xz *= 1. - sq * .55 * (1. - .4 * h); p.x += uSoft_.x * k; p.z += uSoft_.y * k + .07 * h; p.y -= uSoft_.x * aP.x * .30 * h;          // 바닥은 자리에 붙어 있고 위로 갈수록 늦게 따라온다. 쏠린 쪽은 눌리고 반대쪽은 늘어난다
  n = normalize(n + vec3(-uSoft_.x * .6 * n.y, uSoft_.x * .3 * h, -uSoft_.y * .6 * n.y)); vec4 w = uAt * vec4(p + vec3(${vec(BASE)}), 1.); vP = w.xyz; vN = mat3(uAt) * n; if (uFlip > .5) w.y = uSoft_.w * 2. - w.y; gl_Position = uVP * w;
}`;
const FS = `
in vec3 vP, vN, vL; out vec4 o; uniform sampler2D tWord; uniform mat4 uAt; uniform vec3 uWord; uniform float uFill, uFlip;   // uWord: 글자가 차지할 폭과 높이(미터), 보이는 정도  uFill: 노랑이 켜진 정도
${STREET}
const vec3 H = vec3(${vec(HALF)});
/** 몸을 둥근 상자로 보고, p에서 d 쪽으로 겉까지 남은 길이 */
float leave(vec3 p, vec3 d) { vec3 a = (p - vec3(0., H.y, 0.)) / (H * 1.06), b = d / (H * 1.06); a *= min(1., .985 / length(a)); float A = dot(b, b), B = dot(a, b); return (-B + sqrt(max(B * B - A * (dot(a, a) - 1.), 0.))) / A; }
void main() {
  mat3 B = mat3(uAt); vec3 N = normalize(vN), V = normalize(uEye.xyz - vP); { float e = dot(N, V); if (e < .05) N = normalize(N + V * (.05 - e)); } vec3 R = reflect(-V, N), T = refract(-V, N, 1. / 1.34); float nv = clamp(dot(N, V), 0., 1.), F = .038 + .962 * pow(1. - nv, 5.);
  vec3 dl = normalize(transpose(B) * T), mid = vec3(0., H.y * 1.02, 0.); float far = leave(vL, dl), h = vL.y / (H.y * 2.); vec3 out_ = vL + dl * far, nl = normalize(transpose(B) * N);
  // 불이 꺼진 젤리: 달과 가로등을 머금은 젖빛. 위에서 든 빛이 속에서 모여 아래쪽이 환하고, 얇은 가장자리로는 뒤의 밤이 비친다
  vec3 A = around(vP, normalize(mix(N, vec3(0., 1., 0.), .45))); float thick = 1. - exp(-far * 2.6), pool = exp(-dot((out_ - vec3(0., .20, -.10)) / vec3(.52, .24, .40), (out_ - vec3(0., .20, -.10)) / vec3(.52, .24, .40)));
  A = A / (1. + max(max(A.r, A.g), A.b) * .55); vec3 c = A * (.09 + .20 * thick * thick) * mix(.60, 1., smoothstep(-.6, .7, nl.y)) + A * pool * .40 + street(vP, normalize(T + vec3(0., .12, 0.)), .55) * .30 * (1. - thick * .6);
  // 켜진 젤리: 가운데에 불씨가 있고 둘레로 갈수록 꿀처럼 짙다. 불씨는 살 속에 있어 눈이 움직이면 따라 움직인다
  float rise = smoothstep(uFill * 1.62 - .10, uFill * 1.62 - .62, h - .02 + .05 * sin(vL.x * 4. + uEye.w * 1.3)) * smoothstep(0., .10, uFill); vec3 g = vec3(0.);
  if (rise > 0.) { vec3 m = mid - vL; float t = clamp(dot(m, dl), 0., far); vec3 q = (m - dl * t) / vec3(.60, .40, .36); float core = exp(-dot(q, q) * 1.15), edge = pow(1. - nv, 1.7), low = exp(-sq((h - .20) / .22)) * (1. - edge); float k = clamp(.34 + .62 * core + .16 * low - .34 * edge, 0., 1.); g = k < .55 ? mix(vec3(.93, .60, .010), vec3(.996, .816, .153), k / .55) : mix(vec3(.996, .816, .153), vec3(1., .93, .58), (k - .55) / .45); }
  // 글자: 살 속에 잠긴 까만 잉크. 눈길이 겉에서 한 번 꺾여 들어간 자리에서 만난다
  float ink = 0.; { vec3 P0 = vec3(0., H.y * 1.30, H.z * .42), n = vec3(0., .26, .966), u = vec3(0., .966, -.26); float dn = dot(dl, n), t = dn < -.08 ? dot(P0 - vL, n) / dn : -1.; if (t > -.14 && t < 1.4) { vec3 q = vL + dl * max(t, 0.) - P0; vec2 z = vec2(q.x / uWord.x + .5, dot(q, u) / uWord.y + .5); if (all(greaterThan(z, vec2(0.))) && all(lessThan(z, vec2(1.)))) ink = texture(tWord, z).r * uWord.z; } }
  if (uFlip > .5) { o = vec4(vec3(.991, .631, .020) * rise * .7, 1.); return; }
  // 겉의 윤: 지나가는 가로등과 달이 맺힌다
  vec3 gloss = street(vP, R, .02) * (F * 1.5 + .05); { float w = max(dot(R, normalize(vec3(-.30, .92, .24))), 0.); gloss += vec3(uMoon.w * 1.5) * smoothstep(.955, .985, w) * .55 + vec3(uMoon.w) * pow(w, 9.) * .10; }
  gDeep = within(uHere.w); vec3 seen = grade(mist(c * (1. - ink * .97) + gloss, vP, lit(uHere.w)));
  if (rise > 0.) { vec3 s = gloss / (gloss + .55); g = mix(g, vec3(.035), ink); seen = mix(seen, 1. - (1. - g) * (1. - s * vec3(1., .97, .86)), rise); }
  o = vec4(seen, 1.);
}`;

/** 네모난 듯 둥근 알 하나. 여섯 면의 그물을 부풀려 만든다 */
function body(n = 15, e = 3.1) {
  const P = [], N = [], I = [], pow = (v) => Math.sign(v) * Math.abs(v) ** (2 / e); for (const [a, b, c, f] of [[0, 1, 2, 1], [0, 1, 2, -1], [1, 2, 0, 1], [1, 2, 0, -1], [2, 0, 1, 1], [2, 0, 1, -1]]) {
    const at = P.length / 3; for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const u = Math.tan(((i / n) * 2 - 1) * Math.PI / 4), v = Math.tan(((j / n) * 2 - 1) * Math.PI / 4), d = []; d[a] = u; d[b] = v; d[c] = f; const l = Math.hypot(...d), q = d.map((k) => pow(k / l)), g = q.map((k) => Math.sign(k) * Math.abs(k) ** (e - 1)), m = Math.hypot(...g); P.push(q[0], q[1] + 1, q[2]); N.push(...g.map((k) => k / m)); }
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = at + j * (n + 1) + i; I.push(k, k + 1, k + n + 2, k, k + n + 2, k + n + 1); }
  }
  return { P: Float32Array.from(P), N: Float32Array.from(N), I: Uint16Array.from(I) };
}

const WIDE = 512, TALL = 256;
export function jelly(gl, head) {
  const prog = program(gl, head, VS, FS, '젤리'), shape = (d) => mesh(gl, { attrs: { p: { at: 0, size: 3, data: d.P }, n: { at: 1, size: 3, data: d.N } }, index: d.I }), full = shape(body()), small = body(6), thin = shape(small); let word = null, was = null, lines = [''];
  /** 말을 한 줄이나 두 줄로 나눈다. 띄어 쓴 자리에서만 끊고, 두 줄의 길이가 가장 비슷한 데를 고른다 */
  const split = (text) => { const w = text.split(' '); if (w.length < 2 || text.length < 6) return [text]; let best = [text], gap = 99; for (let i = 1; i < w.length; i++) { const a = w.slice(0, i).join(' '), b = w.slice(i).join(' '), k = Math.abs(a.length - b.length); if (k < gap) { gap = k; best = [a, b]; } } return best; };
  return {
    HALF, BASE, cost: small.I.length / 3,          // 다른 차에 앉은 젤리 한 알을 그리는 세모의 수
    /** 젤리 속에 넣을 글자. 다 앉은 뒤에만 바꾼다 */
    write(text, font = 'sans-serif') {
      if (was === text + font) return; was = text + font; lines = split(text); const c = new OffscreenCanvas(WIDE, TALL), x = c.getContext('2d', { willReadFrequently: true }); x.fillStyle = '#000'; x.fillRect(0, 0, WIDE, TALL); x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle';
      const set = (k) => { x.font = `800 ${k}px ${font}`; try { x.letterSpacing = `${-0.035 * k}px`; } catch { /* 자간을 모르는 화면 */ } return Math.max(...lines.map((t) => x.measureText(t).width)); }, top = lines.length > 1 ? 116 : 150, w = set(top), k = Math.min(top, (top * (WIDE - 12)) / Math.max(w, 1)); set(k);
      lines.forEach((t, i) => x.fillText(t, WIDE / 2, TALL / 2 + (i - (lines.length - 1) / 2) * k * 1.10 + k * 0.05)); if (word) gl.deleteTexture(word); word = texture(gl, c, { wrap: 'clamp', aniso: 8 });
    },
    get lines() { return lines; },
    draw(o) { prog.use({ uAt: o.at, uHere: o.here, uGo: o.go, uStop: 0, uSoft_: [o.lean, o.nod, o.squash, o.ground], uFill: o.fill, uFlip: o.how ?? 0, uWord: [1.12, 0.56, o.word], tWord: word, uLit: o.lit }); (o.small ? thin : full).draw(); },
  };
}
