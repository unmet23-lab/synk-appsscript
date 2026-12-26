// 길가. 블렌더에서 면마다 찍어 온 판을 모아 한 채로 세우고, 보이는 것만 골라 한꺼번에 그린다.
import { mesh, program } from './gl.mjs';
import { clamp } from '../road.mjs';

const VS = `
layout(location=0) in vec3 aP; layout(location=1) in vec2 aUV; layout(location=2) in vec4 aN;   // aN.w가 1이면 늘 눈 쪽으로 도는 판(xy는 판 안의 자리). 거기에 2씩 더한 값은 한데 묶은 모형에서 몇 번째 것인지다
layout(location=3) in vec4 iA;   // 자리, 도는 각
layout(location=4) in vec4 iB;   // 길에서의 거리(음수면 늘 켜져 있다), 씨앗(2가 넘으면 말린 천, 3이 넘으면 축을 돌려 세운 봉), 크기(16씩 더한 값은 묶음에서 고른 번호), 밝기 바꿈
out vec2 vUV; out vec3 vP, vN; out vec4 vI; flat out float vOn, vDye; uniform float uFlip;   // uFlip이 1이면 길바닥을 거울 삼아 뒤집는다
void main() {
  float pick = floor(iB.z / 16.), big = iB.z - pick * 16., turn = aN.w - floor(aN.w * .5) * 2.; if (abs(floor(aN.w * .5) - pick) > .5) { gl_Position = vec4(2., 2., 2., 1.); vUV = vec2(0.); vP = vN = vec3(0.); vI = vec4(0.); vOn = vDye = 0.; return; }          // 묶음에서 고르지 않은 것은 접어 둔다
  vOn = iB.x < 0. ? 1. : lit(iB.x); float c = cos(iA.w), s = sin(iA.w); vec3 p = aP * big, w; vec3 n = aN.xyz;
  if (iB.y > 3.) { float a = (iB.y - 3.) * 1.5708, k = cos(a), q = sin(a); p.xy = vec2(p.x * k + p.y * q, p.y * k - p.x * q); }
  else if (iB.y > 1.5 && p.y < 0.) { float k = min(vOn, 1.) ; p.y *= .06 + .94 * k * k * (3. - 2. * k) + max(vOn - 1., 0.) * .7; }          // 막대에 말린 현수막. 불이 들어오면 풀려 내려온다
  if (turn > .5) {
    vec3 at = vec3(p.x * c + p.z * s, p.y, -p.x * s + p.z * c) + iA.xyz; vec2 to = normalize(uEye.xz - at.xz);
    w = at + vec3(to.y, 0., -to.x) * aN.x * big + vec3(0., aN.y * big, 0.); n = vec3(to.x, .25, to.y);
  } else { w = vec3(p.x * c + p.z * s, p.y, -p.x * s + p.z * c) + iA.xyz; n = vec3(n.x * c + n.z * s, n.y, -n.x * s + n.z * c); }
  if (uFlip > .5) { float up = w.y - iA.y + .3; w.y = iA.y - .3 - up * 1.5; }
  if (iB.y > 3. && dot(n, uEye.xyz - w) < 0.) n = -n; vDye = turn > .1 || iB.y > 1. ? 0. : max(0., floor(iB.y * 9.) - 1.); vUV = aUV; vP = w; vN = n; vI = iB; gl_Position = uVP * vec4(w, 1.);
}`;
const FS = `
in vec2 vUV; in vec3 vP, vN; in vec4 vI; flat in float vOn, vDye; out vec4 o;
uniform sampler2D tBase, tLight; uniform vec3 uShop; uniform float uGlow, uDye, uSoft;   // uDye: 가게의 천 빛깔을 씨앗마다 바꾸나, uSoft: 비침에서 번지는 정도
/** 같은 가게라도 차양과 간판의 천은 집마다 다른 색이다. 펠트 가게에서 고른 일곱 빛깔이고, 흰 글자와 흰 줄은 그대로 둔다 */
const vec3 CLOTH[7] = vec3[7](vec3(1., .17, .10), vec3(1., .47, .06), vec3(.12, .52, .21), vec3(.07, .43, .48), vec3(.07, .16, .52), vec3(.40, .19, .55), vec3(1., .36, .40));
vec3 dye(vec3 c) { float hi = max(c.r, max(c.g, c.b)), lo = min(c.r, min(c.g, c.b)), k = smoothstep(.38, .62, (hi - lo) / max(hi, .02)) * step(.5, vDye) * uDye; return k <= 0. ? c : mix(c, CLOTH[(int(vDye) - 1) % 7] * clamp(hi, .10, .80), k); }
void main() {
  vec4 b = texture(tBase, vUV, uSoft); if (b.a < .08) discard; b.rgb = ALB(dye(b.rgb));
  vec3 I = texture(tLight, vUV, uSoft).rgb; I *= I * 4.;
  float on = clamp(vOn, 0., 1.4), late = smoothstep(.55, 1., on);
  if (uGlow > .5) { if (b.a < .5 && uSoft < .5) discard; vec3 g = b.rgb * (uWarm.rgb * I.g * on * .9 + uShop * I.b * late * vI.w); o = vec4(sqrt(clamp(g * exp(-length(vP - uEye.xyz) / 90.) / 4., 0., 1.)), 1.); return; }
  vec3 L = uMoon.rgb * uMoon.w * I.r * 1.15 + uWarm.rgb * I.g * on * .9 + uShop * I.b * late * vI.w;
  vec3 B = beam(vP, normalize(vN)) * (.35 + I.r) * 3.1, c = b.rgb * (L + B / (1. + 1.25 * B.r));          // 전조등은 가까운 흰 것을 하얗게 태우지 않는다
  gDeep = vI.x > 0. ? within(vI.x) : 0.; vec3 k = grade(mist(c, vP, on)); if (gFog > .985) discard; o = vec4(k, clamp((b.a - .12) * 1.35, 0., 1.) * melt());
}`;
const HALO_VS = `
layout(location=0) in vec2 aP; layout(location=1) in vec4 iA; layout(location=2) in vec4 iB; layout(location=3) in vec2 iG;   // 자리와 크기 / 색과 길에서의 거리 / 바닥 높이, 꺼져 있을 때도 남는 불씨
out vec2 vQ; out vec3 vC; uniform float uFlip;
void main() {
  vec3 at = iA.xyz; if (uFlip > .5) at.y = iG.x * 2. - at.y; vec3 to = uEye.xyz - at; float d = length(to); vec2 r = normalize(vec2(to.z, -to.x)); vec3 up = normalize(cross(to / d, vec3(r.x, 0., r.y)));
  float on = iB.w < 0. ? 1. : max(clamp(lit(iB.w), 0., 1.3), iG.y * smoothstep(190., 90., d)); vec3 w = at + (vec3(r.x, 0., r.y) * aP.x * mix(1., .62, uFlip) + up * aP.y * mix(1., 2.6, uFlip)) * iA.w;
  vC = iB.rgb * on * exp(-d / 150.) * (iB.w < 0. ? 1. : smoothstep(mix(6., 2., uHigh.w), mix(40., 7., uHigh.w), d)); vQ = aP; gl_Position = uVP * vec4(w, 1.); vec4 n = uVP * vec4(w + to / d * min(1.1, d * .3), 1.); gl_Position.z = n.z / n.w * gl_Position.w;          // 등의 판에 반쯤 가려 사선이 생기지 않게, 깊이만 눈 쪽으로 당긴다
}`;
const HALO_FS = `
in vec2 vQ; in vec3 vC; out vec4 o; uniform float uGlow;
void main() { float r = length(vQ); float a = exp(-r * r * 9.) * .55 + exp(-r * r * 90.) * 1.2 + .055 / (1. + r * r * 26.) * smoothstep(1., .3, r); vec3 c = vC * a * smoothstep(1., .82, r); o = vec4(uGlow > .5 ? sqrt(clamp(c * .7, 0., 1.)) : SHINE(c), 0.); }`;

const DYED = new Set(['bread', 'flower', 'pharm', 'coffee', 'book', 'rice', 'clinic', 'noodle', 'fruit', 'gimbap', 'clothes', 'chicken', 'tent']);          // 집마다 천의 빛깔이 다른 것
/** 판 묶음(json)으로 모형을 짓는다. 한 채가 스무 장 남짓한 네모다. groups에 적은 것들은 한 모형으로 묶어 한 번에 그린다 */
export function kit(gl, head, atlas, base, light, groups = {}, glowing = []) {
  const prog = program(gl, head, VS, FS, '길가'), models = {}, where = {}, MAX = 176, sets = {};
  for (const name in atlas.modules) { const g = Object.keys(groups).find((k) => groups[k].includes(name)) ?? name; (sets[g] ??= []).push(name); where[name] = [g, sets[g].length - 1]; }
  for (const [name, list] of Object.entries(sets)) {
    const cards = list.flatMap((k, i) => atlas.modules[k].map((q) => ({ ...q, pick: i * 2 }))), n = cards.length, P = new Float32Array(n * 12), U = new Float32Array(n * 8), N = new Float32Array(n * 16), I = new Uint16Array(n * 6);
    cards.forEach((q, i) => {
      const [u0, v0, u1, v1] = q.uv, nx = q.r[1] * q.u[2] - q.r[2] * q.u[1], ny = q.r[2] * q.u[0] - q.r[0] * q.u[2], nz = q.r[0] * q.u[1] - q.r[1] * q.u[0];
      [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, b], k) => {
        const x = (a * q.w) / 2, y = (b * q.h) / 2;
        if (q.turn) { P.set(q.c, (i * 4 + k) * 3); N.set([x + (q.off?.[0] ?? 0), y + (q.off?.[1] ?? 0), 0, 1 + q.pick], (i * 4 + k) * 4); } else { P.set([0, 1, 2].map((d) => q.c[d] + q.r[d] * x + q.u[d] * y), (i * 4 + k) * 3); const in_ = q.pick + (/^(aw|sign|blade)/.test(q.key) ? 0 : 0.25); N.set(q.flip ? [-nx, -ny, -nz, in_] : [nx, ny, nz, in_], (i * 4 + k) * 4); }
        U.set([a < 0 ? u0 : u1, b < 0 ? v0 : v1], (i * 4 + k) * 2);
      });
      I.set([0, 1, 2, 0, 2, 3].map((k) => i * 4 + k), i * 6);
    });
    models[name] = { m: mesh(gl, { attrs: { p: { at: 0, size: 3, data: P }, u: { at: 1, size: 2, data: U }, n: { at: 2, size: 4, data: N }, a: { at: 3, size: 4, data: new Float32Array(MAX * 4), each: 1 }, b: { at: 4, size: 4, data: new Float32Array(MAX * 4), each: 1 } }, index: I }), tris: n * 2, A: new Float32Array(MAX * 4), B: new Float32Array(MAX * 4), n: 0, list: [], at: 0 };
  }
  const lamps = [...new Set(glowing.map((k) => where[k]?.[0]))].filter(Boolean);
  return {
    models, holds: (type) => type in where, tex: { base, light },
    /** 이번 장에 그릴 묶음의 수 */
    get count() { let n = 0; for (const k in models) if (models[k].n) n++; return n; },
    /** 이번 장에 그릴 세모의 수와, 묶음 하나를 길바닥에 비출 때 더 드는 수 */
    get tris() { let n = 0; for (const k in models) n += models[k].n * models[k].tris; return n; }, shine: (k) => Math.min(models[k].n, 10) * models[k].tris,
    /** 젖은 길에 비칠 만한 것: 불이 든 묶음 가운데 가까운 것들과 그 거리 */
    get shiny() { return lamps.filter((k) => models[k].n && models[k].near < 78).map((k) => [models[k].near, this, k]); },
    /** items: [{ type, s, x, y, z, yaw, scale, seed, tone }] */
    place(items) { for (const k in models) { models[k].list = items.filter((i) => where[i.type]?.[0] === k).sort((a, b) => a.s - b.s); models[k].at = 0; for (const i of models[k].list) i.pick = where[i.type][1] * 16; } },
    gather(s, back = 16, far = 230) {
      for (const k in models) {
        const q = models[k]; q.near = 0; while (q.at < q.list.length && q.list[q.at].s < s - back) q.at++; while (q.at > 0 && q.list[q.at - 1].s >= s - back) q.at--; q.n = 0;
        for (let i = q.at; i < q.list.length && q.list[i].s < s + far && q.n < MAX; i++, q.n++) { const o = q.list[i]; q.A[q.n * 4] = o.x; q.A[q.n * 4 + 1] = o.y; q.A[q.n * 4 + 2] = o.z; q.A[q.n * 4 + 3] = o.yaw; q.B[q.n * 4] = o.always ? -1 : o.lit ?? o.s; q.B[q.n * 4 + 1] = o.seed ?? 0; q.B[q.n * 4 + 2] = (o.scale ?? 1) + o.pick; q.B[q.n * 4 + 3] = o.tone ?? 1; }
        if (q.n) { q.near = q.list[q.at].s - s; q.m.put('a', q.A, q.n * 4); q.m.put('b', q.B, q.n * 4); }
      }
    },
    draw(values) { prog.use({ tBase: base, tLight: light, uFlip: 0, uGlow: 0, uSoft: 0, uDye: 0, ...values }); let was = 0; for (const k in models) if (models[k].n) { const d = DYED.has(k) ? 1 : 0; if (d !== was) prog.set('uDye', (was = d)); models[k].m.draw(models[k].n); } },
    /** 고른 묶음(shiny에서)을 길바닥을 거울 삼아 뒤집어 그린다 */
    glow(values, list) { if (!list.length) return; prog.use({ tBase: base, tLight: light, uFlip: 1, uGlow: 1, uSoft: 0, uDye: 0, ...values }); let was = 0; for (const k of list) { const f = k === 'bridge' || k === 'wire' ? 4.2 : 0; if (f !== was) prog.set('uSoft', (was = f)); prog.set('uDye', DYED.has(k) ? 1 : 0); models[k].m.draw(Math.min(models[k].n, 10)); } },
  };
}

/** 이번 장의 거리: 길바닥에 비출 묶음과, 거리에 드는 세모의 수. 거리가 붐비면 먼 가게의 비침부터 뺀다. most는 이번 장에 부를 수 있는 수에서 새로 나타날 것(강둑, 굴)의 몫을 뺀 것이고, cars는 보이는 차의 수, load는 지난 장의 값이다 */
export function yard(kits, load, most, cars) {
  const seen = kits.reduce((n, k) => n + k.count, cars * 2), room = clamp(most - load.rest - Math.max(0, seen - load.seen), 2, 12), near = kits.flatMap((k) => k.shiny).sort((a, b) => a[0] - b[0]).slice(0, room);
  return { seen, near, tris: kits.reduce((n, k) => n + k.tris, 0) + near.reduce((n, [, k, name]) => n + k.shine(name), 0) };
}
/** 등불 둘레에 번지는 밤안개의 빛. 비침 그림에서는 같은 것을 거꾸로 길게 늘여 그린다. */
export function halos(gl, head, max = 160) {
  const prog = program(gl, head, HALO_VS, HALO_FS, '빛무리'), A = new Float32Array(max * 4), B = new Float32Array(max * 4), G = new Float32Array(max * 2), m = mesh(gl, { attrs: { p: { at: 0, size: 2, data: new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]) }, a: { at: 1, size: 4, data: A, each: 1 }, b: { at: 2, size: 4, data: B, each: 1 }, g: { at: 3, size: 2, data: G, each: 1 } }, index: new Uint16Array([0, 1, 2, 0, 2, 3]) });
  let list = [], at = 0, n = 0;
  return {
    place(items) { list = items.sort((a, b) => a.s - b.s); at = 0; },
    gather(s, extra = [], back = 10, far = 230) { while (at < list.length && list[at].s < s - back) at++; while (at > 0 && list[at - 1].s >= s - back) at--; n = 0; for (let i = at; i < list.length && list[i].s < s + far && n < max; i++, n++) { const o = list[i]; A.set([o.x, o.y, o.z, o.r], n * 4); B.set([...o.c, o.s], n * 4); G[n * 2] = o.ground ?? 0; G[n * 2 + 1] = o.low ?? 0; } for (const o of extra) { if (n >= max) break; A.set([o.x, o.y, o.z, o.r], n * 4); B.set([...o.c, o.s], n * 4); G[n * 2] = o.ground ?? 0; G[n * 2 + 1] = 0; n++; } m.put('a', A, n * 4); m.put('b', B, n * 4); m.put('g', G, n * 2); },
    get list() { return list.slice(at, at + n); }, draw(values = {}) { prog.use(values); m.draw(n); },
  };
}
