// 길 위의 표지판. 나무 문에 까만 에나멜 판이 걸려 있다가, 알아들으면 글자에 노란 불이 든다.
// 갈림길의 이름과 화살표는 처음부터 흰 글자로 읽힌다(진짜 길에도 있다). 나머지는 알아들은 다음에야 글자가 드러난다.
import { mesh, program, texture } from '../../view/gl.mjs';

const VS = `
layout(location=0) in vec3 aP; layout(location=1) in vec4 aU; layout(location=2) in vec4 aK;   // aU: 그림 자리, 판 안의 자리(미터)  aK: 길의 자리, 처음부터 읽히나, 이 판의 말이 켜는 자리(맞는 쪽이 아니면 -1), 판의 반 폭
out vec4 vU; flat out vec4 vK; out vec3 vP; flat out float vHalf; uniform float uFlip, uBase;
void main() { vU = aU; vK = aK; vHalf = abs(aU.w); vec3 w = aP; vP = w; if (uFlip > .5) w.y = uBase * 2. - w.y; gl_Position = uVP * vec4(w, 1.); }`;
const FS = `
in vec4 vU; flat in vec4 vK; in vec3 vP; flat in float vHalf; out vec4 o; uniform sampler2D tText, tFelt; uniform float uFlip;
void main() {
  vec2 p = vU.zw, half_ = vec2(vK.w, vHalf), e = half_ - abs(p); float edge = min(e.x, e.y), corner = length(max(vec2(.13) - e, 0.)), aa = fwidth(p.x) * .8; if (corner > .13) discard;
  float on = clamp(lit(vK.x), 0., 1.), own = vK.z < 0. ? 0. : clamp(lit(vK.z), 0., 1.15), t = texture(tText, vU.xy).r, wide = textureLod(tText, vU.xy, 4.2).r, f = texture(tFelt, p * .35 + vK.x * .1).r;          // on 이 자리의 길이 켜진 정도, own 이 판의 말을 알아들은 정도. 판이 앞말의 자리에 걸려 있으면 앞말만 알아들어도 on은 켜진다
  vec3 gold = vec3(.991, .631, .020), L = uMoon.rgb * uMoon.w * .8 + uWarm.rgb * uWarm.w * on * .05, V = normalize(uEye.xyz - vP);
  vec3 c = vec3(.030) * (.6 + .8 * f) * L + skyAt(reflect(-V, vec3(0., .2, 1.))) * .10; c = mix(c, vec3(.34) * L * (.7 + .6 * f), smoothstep(.052 + aa, .052 - aa, abs(edge - .085)) * .8 + smoothstep(.02, .0, edge) * .5);          // 까만 에나멜 판과 은빛 테 한 줄
  if (vK.y > .5) c = mix(c, vec3(.62) * (.35 + .65 * max(uFwd.w * .8, on)), t * (1. - own));          // 갈림길의 이름은 반사 도료라 언제나 희게 읽힌다
  c += gold * own * (t * 1.9 + wide * .16); if (uFlip > .5) { o = vec4(sqrt(clamp(gold * own * t * .9, 0., 1.)), 1.); return; }
  gDeep = within(vK.x); o = vec4(grade(mist(c, vP, max(on, max(own, vK.y * .55)))), 1.); if (gFog > .985) discard;
}`;

const ROW = 176, WIDE = 768;
export function signs(gl, head, font = 'sans-serif') {
  const prog = program(gl, head, VS, FS, '표지판'); let m = null, tex = null, list = [], n = 0;
  const arrow = (x, cx, cy, way, k) => { x.save(); x.translate(cx, cy); x.rotate(way * 0.62); x.lineWidth = 17 * k; x.lineCap = 'butt'; x.lineJoin = 'miter'; x.beginPath(); x.moveTo(0, 46 * k); x.lineTo(0, -34 * k); x.stroke(); x.beginPath(); x.moveTo(-34 * k, -6 * k); x.lineTo(0, -42 * k); x.lineTo(34 * k, -6 * k); x.stroke(); x.restore(); };
  function print() {
    if (!list.length) return; const c = new OffscreenCanvas(WIDE * 2, ROW * Math.ceil(list.length / 2)), x = c.getContext('2d', { willReadFrequently: true }); x.fillStyle = '#000'; x.fillRect(0, 0, c.width, c.height); x.fillStyle = x.strokeStyle = '#fff'; x.textBaseline = 'middle';
    list.forEach((q, i) => {
      const ox = (i % 2) * WIDE, cy = Math.floor(i / 2) * ROW + ROW / 2, k = (q.w / q.h) / (WIDE / ROW); x.save(); x.translate(ox + WIDE / 2, cy); x.scale(1 / k, 1); const wide = WIDE * k - 60; x.font = `800 92px ${font}`; try { x.letterSpacing = '-4px'; } catch { /* 자간을 모르는 화면 */ }
      if (q.arrow) { const w = q.text ? Math.min(x.measureText(q.text).width, wide - 130) : 0, all = w + (w ? 34 : 0) + 84; if (q.arrow < 0) { arrow(x, -all / 2 + 42, 0, -1, 1); if (w) { x.textAlign = 'left'; x.fillText(q.text, -all / 2 + 84 + 34, 6, wide - 130); } } else { arrow(x, all / 2 - 42, 0, 1, 1); if (w) { x.textAlign = 'right'; x.fillText(q.text, all / 2 - 84 - 34, 6, wide - 130); } } } else { x.textAlign = 'center'; x.fillText(q.text, 0, 6, wide); }
      x.restore();
    });
    if (tex) gl.deleteTexture(tex); tex = texture(gl, c, { wrap: 'clamp', aniso: 8 });
  }
  return {
    build(all) {
      list = all; n = all.length; const rows = Math.ceil(n / 2), P = [], U = [], K = [], I = [];
      all.forEach((q, i) => { const c = Math.cos(q.th), s = Math.sin(q.th), u0 = (i % 2) / 2, v1 = 1 - Math.floor(i / 2) / rows, v0 = v1 - 1 / rows; [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, b]) => { const w = (a * q.w) / 2, h = (b * q.h) / 2; P.push(q.at[0] + c * w - Math.sin(q.th) * -0.24, q.at[1] + h, q.at[2] + s * w + Math.cos(q.th) * 0.24); U.push(a < 0 ? u0 : u0 + 0.5, b < 0 ? v0 : v1, w, h); K.push(q.s, q.open ? 1 : 0, q.ok ? q.lit : -1, q.w / 2); }); I.push(...[0, 1, 2, 0, 2, 3].map((j) => i * 4 + j)); });
      m?.free(); m = n ? mesh(gl, { attrs: { p: { at: 0, size: 3, data: Float32Array.from(P) }, u: { at: 1, size: 4, data: Float32Array.from(U) }, k: { at: 2, size: 4, data: Float32Array.from(K) } }, index: Uint16Array.from(I) }) : null; print();
    },
    letter(f) { font = f; print(); },
    draw(s, values, how = 0) { if (!m) return; let a = 0, b = 0; for (const q of list) { if (q.s < s - 12) a++; if (q.s < s + 240) b++; } if (b > a) { prog.use({ tText: tex, uFlip: how, ...values }); m.draw(0, a * 6, (b - a) * 6); } },
  };
}
