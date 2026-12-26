// 굴을 품은 산. 어귀 위로 봉긋 솟은 펠트 언덕이고, 층층이 덧댄 천의 끝을 한 땀씩 꿰맸다. 나무는 길가의 판을 그 위에 심는다.
import { mesh, program } from './gl.mjs';

const ease = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
/** 어귀에서 옆으로 x, 속으로 d만큼 들어간 자리의 높이. 어귀 바로 위는 담 꼭대기에서, 양옆은 땅에서 솟는다 */
export function mound(x, d) {
  const top = 17.5 * Math.exp(-((x - 5) ** 2) / 980) + 3.4 * Math.exp(-((x + 17) ** 2) / 70) - 1.6 * Math.exp(-((x - 21) ** 2) / 50), foot = 8.7 * (1 - ease(8.3, 10.4, Math.abs(x)));
  return foot + (top - foot) * (1 - Math.exp(-Math.max(0, d) / 7.5)) * ease(62, 40, Math.abs(x));
}

const VS = `
layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec3 aW; out vec3 vP, vN, vW;   // aW: 옆, 깊이, 높이
void main() { vP = aP; vN = aN; vW = aW; gl_Position = uVP * vec4(aP, 1.); }`;
const FS = `
in vec3 vP, vN, vW; out vec4 o; uniform sampler2D tFelt; uniform float uAt, uSeen, uSoft;
/** a만큼만 비친다. 한 점을 여러 조각으로 나눠 찍는 화면(uSoft)이면 조각의 수로 옅게 하고, 아니면 점을 흩는다 */
float veil(float a) { float g = hash(gl_FragCoord.xy); if (uSoft < .5) { if (g > a) discard; return 1.; } if (a < .002) discard; return a > .998 ? 1. : a + (g - .5) * .24; }
void main() {
  vec3 shape = uLow.rgb * mix(1., .36, smoothstep(1., 13., vW.z));          // 안개 위로 솟은 산 그림자. 밑동은 안개와 같은 빛이다
  if (vW.y < 0.) { o = vec4(grade(shape), veil(uSeen * (1. - smoothstep(.015, .20, door())))); return; }          // 굴속이 드러나기 전에 어귀를 막아 둔 그림자. 이것이 없으면 산에 뚫린 구멍으로 먼 도시의 불빛이 보인다
  vec4 f = texture(tFelt, vW.xy * .17 + vW.z * vec2(.06, .13)), w = texture(tFelt, vW.xz * .029 + .4); vec3 N = normalize(vN + vec3(f.g - .5, 0., f.b - .5) * .8);
  float t = vW.z / 2.5 + (w.r - .5) * 1.1 + sin(vW.x * .31) * .16, k = fract(t), i = floor(t), e = fwidth(t) + 1e-4;
  vec3 alb = mix(vec3(.030, .072, .046), vec3(.062, .108, .050), hash1(i + 3.)) * (.40 + 1.15 * f.r) * mix(.42, 1., smoothstep(0., .34, k)) * (1. + .5 * smoothstep(.86, 1., k));          // 윗단이 아랫단에 그늘을 드리우고, 천의 끝은 도톰하다
  float run = (vW.x + vW.y * .6) * 1.15 + i * .37, st = smoothstep(.055 + e, .028, abs(k - .82)) * smoothstep(.34, .27, abs(fract(run) - .5)) * smoothstep(.22, .06, e); alb = mix(alb, vec3(.42, .43, .33), st * .75);
  float on = lit(uAt - 6.); vec3 L = uMoon.rgb * uMoon.w * (.30 + .85 * max(dot(N, vec3(-.36, .82, .44)), 0.));
  for (int j = 0; j < 2; j++) { vec3 d = vec3((j == 0 ? -5.8 : 5.8) - vW.x, 6.4 - vW.z, -5.5 - vW.y); L += uWarm.rgb * uWarm.w * on * 2.1 * max(dot(N, normalize(vec3(d.x, d.y, -d.z))) * .7 + .3, 0.) / (6. + dot(d, d) * .62); }          // 어귀 앞의 등불이 비탈을 물들인다
  vec3 c = mist(ALB(alb) * L, vP, on); float gone = smoothstep(.80, .985, gFog);          // 불이 꺼진 길에서도 산은 그림자로 남아, 어귀가 갑자기 튀어나오지 않는다
  o = vec4(grade(mix(c, shape, gone)), veil(mix(1., uSeen, gone)));
}`;

export function hill(gl, head) {
  const prog = program(gl, head, VS, FS, '산'), soft = gl.getParameter(gl.SAMPLES) > 1 ? 1 : 0; let m = null, at = 0, open = 0;
  return {
    build(lap) {
      const z = lap.zones.find((q) => q.id === 'tunnel'); m?.free(); m = null; if (!z || z.from < 0) return; at = z.from; open = at; while (open > 0 && open > at - 235 && Math.abs(lap.th[open - 1] - lap.th[at]) < 0.12) open--;          // 산 그림자는 길이 곧아진 다음에만 선다. 먼저 보이면 앞의 커브가 어느 쪽인지 들킨다
      const th = lap.th[at], c = Math.cos(th), n = Math.sin(th), D = [0.7, 1.6, 2.8, 4.4, 6.6, 9.6, 13.6, 19, 27, 38], X = []; for (let x = -62; x <= 62; x += Math.abs(x) < 13 ? 2 : 4) X.push(x);
      const P = [], N = [], W = [], I = [], h = (x, d) => mound(x, d - 0.7);
      D.forEach((d, j) => X.forEach((x, i) => {
        const y = h(x, d), gx = (h(x + 0.6, d) - h(x - 0.6, d)) / 1.2, gd = (h(x, d + 0.4) - h(x, d - 0.4)) / 0.8, l = Math.hypot(gx, 1, gd), a = -gx / l, b = 1 / l, e = -gd / l;
        P.push(lap.px[at] + c * x + n * d, lap.y[at] + y, lap.pz[at] + n * x - c * d); N.push(c * a + n * e, b, n * a - c * e); W.push(x, d, y);
        if (i && j) { const q = j * X.length + i; I.push(q - X.length - 1, q - X.length, q, q - X.length - 1, q, q - 1); }
      }));
      { const q = P.length / 3; for (const [x, y] of [[-9, -1], [9, -1], [9, 9], [-9, 9]]) { P.push(lap.px[at] + c * x + n * 1.5, lap.y[at] + y, lap.pz[at] + n * x - c * 1.5); N.push(0, 1, 0); W.push(x, -1, y); } I.push(q, q + 1, q + 2, q, q + 2, q + 3); }
      m = mesh(gl, { attrs: { p: { at: 0, size: 3, data: Float32Array.from(P) }, n: { at: 1, size: 3, data: Float32Array.from(N) }, w: { at: 2, size: 3, data: Float32Array.from(W) } }, index: Uint16Array.from(I) });
    },
    draw(s, values) { if (!m) return; if (s < at - 235 || s > at + 6) return; prog.use({ ...values, uAt: at, uSoft: soft, uSeen: Math.max(0, Math.min(1, (s - open - 6) / 40)) }); gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE); m.draw(); gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE); },
  };
}
