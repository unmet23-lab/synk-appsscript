// 젤리의 무대. 투명한 한 장 위에 젤리, 그림자, 젖은 잉크판을 그린다. 글과 종이는 DOM이 맡고 여기서는 손에 잡히는 것만 그린다.
// 움직이는 것이 없으면 그리지 않는다.
import { createLoop } from './loop.mjs'; import { dots, view } from './view.mjs';
import { PAD_FRAG, PAD_VERT, QUAD_VERT, SHADE_FRAG, SOFT_FRAG, UNPACK_FRAG, inkFrag } from './shader.mjs';

export const ART = { w: 660, h: 504, unit: 240, cap: 326 };
/** 눌림마다 다른 윤곽(단위): 그림의 왼쪽 끝에서 몸까지, 몸의 위 끝, 아래 끝. 그림을 섞기 전에 지금의 윤곽으로 맞춰 겹쳐 보이지 않게 한다 */
const EDGE = [[0.3184, 0.8931, -0.5989], [0.2346, 0.8848, -0.6421], [0.1496, 0.8998, -0.7242]];
const RINGS = 6, STEP = 1 / 120, TOP = { rest: .19, flat: .07 };           // 글자의 가운데 y(단위): 쉴 때는 몸 가운데 깊이, 눌리면 바닥
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

/** 한 걸음(dt)의 풀이. 다음 자리 = a·자리 + b·빠르기, 다음 빠르기 = c·자리 + d·빠르기. 같은 용수철끼리 나눠 쓴다 */
const SOLVED = new Map();
function solve(hz, zeta, dt) {
  const key = `${hz}/${zeta}/${dt}`, had = SOLVED.get(key); if (had) return had; const w = 6.28319 * hz, e = Math.exp(-zeta * w * dt); let out;
  if (zeta < .999) { const q = w * Math.sqrt(1 - zeta * zeta), cos = Math.cos(q * dt), sin = Math.sin(q * dt), k = zeta * w / q; out = [e * (cos + k * sin), e * sin / q, -e * w * w / q * sin, e * (cos - k * sin)]; } else out = [e * (1 + w * dt), e * dt, -e * w * w * dt, e * (1 - w * dt)];
  if (SOLVED.size > 400) SOLVED.clear(); SOLVED.set(key, out); return out;
}
/** 감쇠 용수철. hz 1초에 출렁이는 횟수, zeta 멎는 세기(1이면 넘치지 않는다). 어림으로 더하면 빠른 용수철이 발산해 젤리와 글자가 깨지므로 정확한 풀이로 옮긴다 */
export function spring(value = 0, hz = 6, zeta = 1) {
  const s = { x: value, v: 0, to: value, hz, zeta };
  s.step = (dt) => { const [a, b, c, d] = solve(s.hz, s.zeta, dt), y = s.x - s.to, { v } = s; s.x = s.to + a * y + b * v; s.v = c * y + d * v; };
  s.jump = (v) => { s.x = s.to = v; s.v = 0; };
  s.still = (e) => Math.abs(s.x - s.to) < e && Math.abs(s.v) < e * 12;
  return s;
}

/** 셰이더를 한꺼번에 맡기고, 다 된 뒤에 읽는다. 하나씩 기다리면 화면이 멎는다 */
function programs(gl, pairs) {
  const ext = gl.getExtension('KHR_parallel_shader_compile');
  const all = pairs.map(([vert, frag]) => { const p = gl.createProgram(); for (const [type, text] of [[gl.VERTEX_SHADER, vert], [gl.FRAGMENT_SHADER, frag]]) { const s = gl.createShader(type); gl.shaderSource(s, text); gl.compileShader(s); gl.attachShader(p, s); } gl.bindAttribLocation(p, 0, 'aAt'); gl.linkProgram(p); return p; });
  const read = (p) => {
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`${gl.getProgramInfoLog(p)} ${gl.getAttachedShaders(p).map((s) => gl.getShaderInfoLog(s)).join(' ')}`);
    const at = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i += 1) { const { name } = gl.getActiveUniform(p, i); at[name.replace(/\[0\]$/, '')] = gl.getUniformLocation(p, name); }
    return { p, at };
  };
  return new Promise((done, fail) => { const look = () => { if (ext && !all.every((p) => gl.getProgramParameter(p, ext.COMPLETION_STATUS_KHR))) { setTimeout(look, 12); return; } try { done(all.map(read)); } catch (e) { fail(e); } }; look(); });
}

function unpack(gl, image, open, soften, quad) {
  const { w, h } = ART, src = gl.createTexture(), fbo = gl.createFramebuffer(), sw = w >> 2, sh = h >> 2;
  const array = (W, H, depth, levels) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.texStorage3D(gl.TEXTURE_2D_ARRAY, levels, gl.RGBA8, W, H, depth); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, levels > 1 ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, k, v); return t; };
  const into = (tex, layer, W, H, pr, ...cell) => { gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, tex, 0, layer); gl.viewport(0, 0, W, H); gl.uniform4f(pr.at.uCell, ...cell); gl.drawArrays(gl.TRIANGLES, 0, 6); };
  const begin = (pr) => { gl.useProgram(pr.p); gl.uniform4f(pr.at.uView, 2, 2, 0, 0); gl.uniform4f(pr.at.uRect, 0, 0, 2, 2); };
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.disable(gl.BLEND); gl.bindVertexArray(quad); gl.activeTexture(gl.TEXTURE0);
  const art = array(w, h, 6, 8), soft = array(sw, sh, 3, 1); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, null); gl.bindTexture(gl.TEXTURE_2D, src); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, image); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
  begin(open); gl.uniform1i(open.at.uAll, 0); for (let col = 0; col < 3; col += 1) for (const kind of [0, 1]) into(art, col * 2 + kind, w, h, open, w, h, col, kind * 4);
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, art); gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, null, 0, 0); gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
  begin(soften); gl.uniform1i(soften.at.uArt, 0); for (let col = 0; col < 3; col += 1) into(soft, col, sw, sh, soften, sw, sh, col, 0);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(fbo); gl.deleteTexture(src);
  return { art, soft };
}

export const FACE = "800 1px 'Level Inter','Level SUIT','Apple SD Gothic Neo','Malgun Gothic',sans-serif";
const pen = document.createElement('canvas').getContext('2d');
/** 글의 너비(글자 크기 1에 대한 값). 자간 -0.03em을 함께 셈한다 */
export function widthOf(text, font = FACE) { pen.font = font.replace('1px', '100px'); return pen.measureText(text).width / 100 - .03 * Math.max(0, [...text].length - 1); }
/** 자간을 좁혀 한 줄을 쓴다. 아이폰 사파리는 캔버스의 letterSpacing을 늦게 받아들여 글자마다 자리를 셈한다 */
export function write(x, text, cx, cy, px, font = FACE) {
  x.font = font.replace('1px', `${px}px`); x.textBaseline = 'alphabetic'; x.textAlign = 'left';
  const from = cx - widthOf(text, font) * px / 2, base = cy + px * BASE; for (const [ch, at] of spread(text, px, font)) x.fillText(ch, from + at, base);
}
/** 줄의 가운데에서 글자 바닥까지(글자 크기의 배) */
export const BASE = .345;
/** 글자마다 [글자, 줄 처음에서의 자리, 차지하는 너비](px) */
export function spread(text, px, font = FACE) {
  pen.font = font.replace('1px', `${px}px`); const chars = [...text], wide = (s) => pen.measureText(s).width; let at = 0;
  return chars.map((ch, i) => { const next = chars[i + 1] ?? '', w = wide(ch + next) - wide(next) - .03 * px, from = at; at += w; return [ch, from, w]; });
}

/** 잉크에 잠겼거나 막 솟는 젤리인가. 이런 젤리는 종이 위로 비치지 않는다. 손이 빨라 다 솟기 전에 집힌 젤리(out)는 이미 잉크 밖이다 */
const submerged = (st) => (p) => st.slab && !p.dry && p.film.x < .985 && p.z.x < 4 && !p.path && !p.grabbed;

/** 구워 둔 젤리 그림을 손의 힘에 맞춰 휘고 빛을 입힌다. WebGL2가 없으면 null */
async function glPainter(canvas, image, st) {
  const under = submerged(st);
  const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' });
  if (!gl) return null;
  const NX = 26, NY = 14, grid = [], quad = [-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1];
  for (let j = 0; j < NY; j += 1) for (let i = 0; i < NX; i += 1) { const u = (k) => k / NX * 2 - 1, v = (k) => k / NY * 2 - 1; grid.push(u(i), v(j), u(i + 1), v(j), u(i), v(j + 1), u(i), v(j + 1), u(i + 1), v(j), u(i + 1), v(j + 1)); }
  const vao = (data) => { const a = gl.createVertexArray(), b = gl.createBuffer(); gl.bindVertexArray(a); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); return a; };
  const mesh = vao(grid), flat = vao(quad), [pad, shade, ink, open, soften] = await programs(gl, [[PAD_VERT, PAD_FRAG], [QUAD_VERT, SHADE_FRAG], [QUAD_VERT, inkFrag(RINGS)], [QUAD_VERT, UNPACK_FRAG], [QUAD_VERT, SOFT_FRAG]]), { art, soft } = unpack(gl, image, open, soften, flat);
  gl.bindBuffer(gl.ARRAY_BUFFER, null); gl.enable(gl.BLEND);

  /** 젤리 속의 글자 한 판. 빨강은 또렷한 글자, 초록은 조금 흐린 글자, 파랑은 넓게 번진 그늘 */
  function letter(p) {
    const w = Math.max(8, (widthOf(p.word) + 1.3) * p.px), h = Math.max(1.5 * p.u, 1.7 * p.px), fine = st.ratio * p.fine, W = Math.round(w * fine), H = Math.round(h * fine), c = document.createElement('canvas'); c.width = W; c.height = H;
    const x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, W, H); x.globalCompositeOperation = 'lighter';
    const px = p.px * fine, far = W * 4;
    x.fillStyle = '#f00'; if (p.word) write(x, p.word, W / 2, H / 2, px);
    for (const [color, blur] of [['#0f0', p.px * .034], ['#00f', p.px * .20]]) { x.shadowColor = color; x.shadowBlur = blur * fine * 2; x.shadowOffsetX = far; x.fillStyle = color; if (p.word) write(x, p.word, W / 2 - far, H / 2, px); }
    p.tex ??= gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, p.tex); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, c);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    p.page = [w, h];
  }

  function set(prog, name, ...v) { const at = prog.at[name]; if (at) gl[`uniform${v.length}f`](at, ...v); }
  function draw(order, rings, ground) {
    gl.viewport(0, 0, canvas.width, canvas.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    const px = 1 / st.ratio;
    if (st.slab && st.edge < st.h) {
      gl.disable(gl.BLEND); gl.useProgram(ink.p); gl.bindVertexArray(flat);
      set(ink, 'uView', st.w, st.h, px, 0); set(ink, 'uRect', 0, st.edge, st.w, st.h); set(ink, 'uInk', st.edge, st.light, st.seed % 61, 3.1); set(ink, 'uSheet', st.left, st.right);
      const all = new Float32Array(RINGS * 4); rings.forEach((r, i) => all.set([r.x, r.y, r.t, r.power], i * 4)); gl.uniform4fv(ink.at.uRing, all);
      gl.drawArrays(gl.TRIANGLES, 0, 6); gl.enable(gl.BLEND);
    }
    gl.useProgram(shade.p); gl.bindVertexArray(flat); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); set(shade, 'uView', st.w, st.h, px, 0);
    if (st.slab) { // 젤리를 지난 빛이 검은 잉크에 고인다. 뜰수록 옅고 넓게, 쥐면 꿀빛으로
      set(shade, 'uGlow', 1);
      for (const p of order) {
        const on = ground(p), lift = Math.max(0, p.z.x), bright = .19 * clamp(p.film.x) * p.show.x * (1 - on) / (1 + lift * .022); if (bright < .004) continue;
        const u = p.u * p.slim.x * p.size.x, hx = p.wide.x * .5 * p.size.x * .90, hy = .20 * u, soft = .74 * u + lift * .5, x = p.x.x + .06 * u, y = p.y.x + .56 * u, m = soft + 4;
        set(shade, 'uTint', clamp(p.held.x)); set(shade, 'uRect', x - hx - m, y - hy - m, x + hx + m, y + hy + m); set(shade, 'uAt', x, y, hx, hy); set(shade, 'uSoft', hy, soft, bright * (1 + .5 * clamp(p.held.x)), st.edge); gl.drawArrays(gl.TRIANGLES, 0, 6);
      }
      set(shade, 'uGlow', 0);
    }
    for (const p of order) {
      const on = ground(p); if ((on < .02 && st.slab) || under(p)) continue;
      const lift = Math.max(0, p.z.x), u = p.u * p.slim.x, grow = 1 + .05 * p.press.x, hx = p.wide.x * .5 * p.size.x * grow, hy = .60 * u * p.size.x * grow, soft = 5 + lift * .62, x = p.x.x + lift * .22, y = p.y.x + 2 + lift * .30, m = soft * 2.4 + 6;
      const lit = clamp(p.held.x);
      for (const [s, a, tint] of [[soft, .30 / (1 + lift * .035), lit], [2.4 + lift * .22, .34 / (1 + lift * .13), 0]]) {
        set(shade, 'uTint', tint); set(shade, 'uRect', x - hx - m, y - hy - m, x + hx + m, y + hy + m); set(shade, 'uAt', x, y, hx - 1, hy - 1); set(shade, 'uSoft', .46 * u * p.size.x, s, a * p.show.x * on, st.slab ? st.edge : 1e6); gl.drawArrays(gl.TRIANGLES, 0, 6);
      }
    }
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.useProgram(pad.p); gl.bindVertexArray(mesh); gl.uniform1i(pad.at.uArt, 0); gl.uniform1i(pad.at.uWord, 1); gl.uniform1i(pad.at.uSoft, 2);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, art); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D_ARRAY, soft); gl.activeTexture(gl.TEXTURE1); set(pad, 'uArtSize', ART.w, ART.h, ART.unit, ART.cap);
    for (const p of order) {
      const on = ground(p), s = p.size.x, u = p.u * p.slim.x, sq = p.sq.x, step = clamp(p.press.x) < .5 ? 0 : 1; gl.bindTexture(gl.TEXTURE_2D, p.tex); gl.uniform3fv(pad.at.uEdge, [...EDGE[step], ...EDGE[step + 1]]);
      set(pad, 'uView', st.w, st.h, px, 0); set(pad, 'uBox', p.x.x, p.y.x, u, p.wide.x); set(pad, 'uForm', s * (1 + sq * .8 - p.stick.x * .05), s * (1 - sq), p.leanX.x, p.leanY.x);
      set(pad, 'uMove', p.z.x, p.side.x, p.mid.x, p.stick.x); set(pad, 'uLook', p.press.x, clamp(p.held.x), on, p.show.x);
      set(pad, 'uTouch', p.touch.x, p.touch.y, .62 * p.u, p.touch.d.x); set(pad, 'uWordBox', p.page[0], p.page[1], mix(TOP.rest, TOP.flat, clamp(p.press.x)) * u, clamp(p.ink.x) * mix(.985, .995, clamp(p.press.x))); set(pad, 'uFilm', clamp(p.film.x), p.seed, under(p) ? st.edge : -1e6);
      gl.drawArrays(gl.TRIANGLES, 0, NX * NY * 6);
    }
  }
  return { letter, draw, drop(p) { if (p.tex) gl.deleteTexture(p.tex); } };
}

/** 입체를 그리지 못하는 브라우저에서 같은 젤리를 평면으로 그린다. 자리와 움직임은 그대로다 */
function flatPainter(canvas, st) {
  const under = submerged(st);
  const x = canvas.getContext('2d'), tone = (a, b, t) => `rgb(${a.map((v, i) => Math.round(mix(v, b[i], t))).join(' ')})`;
  const body = (l, t, w, h, r) => { x.beginPath(); x.moveTo(l + r, t); x.arcTo(l + w, t, l + w, t + h, r); x.arcTo(l + w, t + h, l, t + h, r); x.arcTo(l, t + h, l, t, r); x.arcTo(l, t, l + w, t, r); x.closePath(); };
  return {
    letter() {}, drop() {},
    draw(order) {
      x.setTransform(st.ratio, 0, 0, st.ratio, 0, 0); x.clearRect(0, 0, st.w, st.h);
      if (st.slab && st.edge < st.h) { const g = x.createLinearGradient(0, st.edge, 0, st.h); g.addColorStop(0, '#1d1d1e'); g.addColorStop(.35, '#101011'); g.addColorStop(1, '#0a0a0a'); x.fillStyle = g; x.fillRect(0, st.edge, st.w, st.h - st.edge); }
      for (const p of order) {
        const s = p.size.x, u = p.u * p.slim.x, press = clamp(p.press.x), lift = Math.max(0, p.z.x), lit = clamp(p.held.x), film = clamp(p.film.x), w = p.wide.x * s * (1 + p.sq.x * .5), top = p.y.x - lift - mix(.89, .74, press) * u * s, tall = mix(1.49, 1.38, press) * u * s * (1 - p.sq.x * .6), g = x.createLinearGradient(p.x.x - w * .3, top, p.x.x + w * .3, top + tall);
        g.addColorStop(0, tone([22, 22, 23], [mix(238, 255, lit), mix(240, 214, lit), mix(243, 72, lit)], film)); g.addColorStop(1, tone([14, 14, 15], [mix(255, 255, lit), mix(250, 206, lit), mix(214, 44, lit)], film));
        x.save(); if (under(p)) { x.beginPath(); x.rect(0, st.edge, st.w, st.h); x.clip(); }
        x.globalAlpha = clamp(p.show.x); if (lift > 1) { x.shadowColor = 'rgba(10,10,10,.28)'; x.shadowBlur = 8 + lift; x.shadowOffsetY = 4 + lift * .8; } x.fillStyle = g; body(p.x.x - w / 2, top, w, tall, Math.min(.46 * u * s, w / 2)); x.fill(); x.shadowColor = 'transparent'; x.shadowBlur = x.shadowOffsetY = 0;
        x.globalAlpha *= clamp(p.ink.x) * film; x.fillStyle = '#0a0a0a'; if (p.word) write(x, p.word, p.x.x, top + tall * .48, p.px * s); x.restore();
      }
    },
  };
}

export async function createStage(canvas, image, { flat = false } = {}) {
  const pads = new Set(), rings = [], rim = spring(0, 4.6, 1), st = { ratio: dots(), cut: 1, w: 0, h: 0, edge: 0, goal: 0, left: -1e4, right: 1e4, slab: true, light: 1, seed: 0, dirty: true, slow: false };
  const paint = (!flat && await glPainter(canvas, image, st)) || flatPainter(canvas, st), letter = (p) => paint.letter(p);

  function size() {
    if (st.off) return; st.ratio = dots() * st.cut; const big = view.k > 1, w = big ? view.w : canvas.clientWidth, h = big ? view.h : canvas.clientHeight, W = Math.round(w * st.ratio), H = Math.round(h * st.ratio);
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    st.w = w; st.h = h; wake();
  }

  /** 젤리 하나. u는 1단위의 css 길이(눈에 보이는 높이는 약 1.6u), w는 몸의 너비, px는 글자 크기. fine은 찍힐 때 부풀 만큼 글자를 미리 곱게 그려 두는 정도 */
  function add({ x, y, u, w, word = '', px = 30, fine = 1, hidden = false }) {
    const p = {
      u, w, word, px, home: { x, y }, x: spring(x, 7, .86), y: spring(y, 7, .86), z: spring(0, 7.5, .8), press: spring(0, 15, .85), held: spring(0, 9, 1), size: spring(1, 6, .6), slim: spring(1, 6, .7),
      wide: spring(w, 6.4, .52), leanX: spring(0, 7, .42), leanY: spring(0, 7, .42), sq: spring(0, 5.4, .17), side: spring(0, 4.6, .15), mid: spring(0, 6.6, .16), stick: spring(0, 11, 1), film: spring(hidden ? 0 : 1, 1.9, 1), show: spring(hidden ? 0 : 1, 9, 1), ink: spring(1, 12, 1),
      touch: { x: 0, y: 0, d: spring(0, 13, .7) }, seed: (st.seed += 1.7), fine: Math.max(1, Math.min(2.4, fine)), force: 0, grabbed: false, gone: false, dry: false, path: null, fill: null, tex: null, page: [1, 1],
    };
    letter(p); pads.add(p); wake(); return p;
  }
  function say(p, word, px = p.px) { if (p.word === word && p.px === px) return; p.word = word; p.px = px; letter(p); wake(); }
  /** 크게 부풀 젤리의 글자를 미리 그만큼 곱게 다시 그린다 */
  function crisp(p, k) { const fine = Math.max(1, Math.min(2.4, k)); if (Math.abs(fine - p.fine) > .05) { p.fine = fine; letter(p); wake(); } }
  function drop(p) { paint.drop(p); pads.delete(p); wake(); }
  function clear() { for (const p of [...pads]) drop(p); }

  const jolt = (p, sq = 0, side = 0, mid = 0) => { p.sq.v += sq; p.side.v += side; p.mid.v += mid; wake(); };
  /** 되직한 물결 하나 */
  function ripple(x, y, power = 1) { if (st.slow) return; if (rings.length >= RINGS) rings.shift(); rings.push({ x, y, t: 0, power }); wake(); }
  const SPRINGS = ['wide', 'x', 'y', 'z', 'press', 'held', 'size', 'slim', 'leanX', 'leanY', 'sq', 'side', 'mid', 'stick', 'film', 'show', 'ink'];

  function advance(p, dt) {
    if (p.path) { // 정해진 길을 난다. 길은 때(0..1)를 받아 자리와 높이를 준다
      p.path.t = Math.min(1, p.path.t + dt / p.path.time);
      const at = p.path.at(p.path.t), vx = (at.x - p.x.x) / dt, vy = (at.y - p.y.x) / dt;
      p.x.jump(at.x); p.y.jump(at.y); p.x.v = vx; p.y.v = vy; p.z.jump(at.z);
      if (p.path.t >= 1) { const { done } = p.path; p.path = null; p.x.v = p.y.v = 0; done?.(); }
    }
    if (p.fill) { const f = p.fill; f.t += dt; if (f.t > f.late) p.held.jump(Math.min(1, (f.t - f.late) / f.time)); if (f.t >= f.late + f.time) { p.fill = null; f.done(); } } // 밑동부터 고르게 차오른다
    p.leanX.to = clamp(-p.x.v * .017, -1, 1) * .24 * p.u; p.leanY.to = clamp(p.y.v * .012, -1, 1) * .13 * p.u;
    for (const k of SPRINGS) p[k].step(dt);
    p.touch.d.step(dt);
  }
  const RESTS = { wide: .05, x: .05, y: .05, z: .05, press: .002, held: .004, size: .002, slim: .002, leanX: .05, leanY: .05, sq: .0012, side: .04, mid: .04, stick: .003, film: .004, show: .004, ink: .004 };
  const resting = (p) => !p.path && !p.fill && SPRINGS.every((k) => p[k].still(RESTS[k])) && p.touch.d.still(.004);

  /** 종이 위에 올라간 정도 */
  const ground = (p) => (st.slab ? 1 - smooth(st.edge - .5 * p.u, st.edge + .55 * p.u, p.y.x - p.z.x * .4) : 1);

  const draw = () => paint.draw([...pads].filter((p) => p.show.x > .003).sort((a, b) => a.z.x - b.z.x || a.y.x - b.y.x), rings, ground);
  /** 그리기가 밀리는 기기에서는 곱기를 한 단계씩 낮추고, 그래도 밀리면 물결을 끈다. 낮춰도 빨라지지 않으면 그림이 무거운 탓이 아니라 기기가 다른 일로 바쁜 것이니 되돌리고 더 건드리지 않는다 */
  const pace = { sum: 0, n: 0, was: null, off: false };
  const finer = (cut) => { st.cut = cut; size(); for (const p of pads) letter(p); };
  function keepUp(ms) {
    if (pace.off) return; if (ms > 120) { pace.sum = pace.n = 0; return; }
    pace.sum += ms; pace.n += 1; if (pace.n < 40) return;
    const mean = pace.sum / pace.n, { was } = pace; pace.sum = pace.n = 0; pace.was = null;
    if (was && mean > was.mean * .84) { pace.off = true; st.slow = was.slow; if (was.cut !== st.cut) finer(was.cut); return; }
    if (mean < 21) return;
    pace.was = { mean, cut: st.cut, slow: st.slow }; if (st.ratio > 1.3) finer(st.cut * Math.max(1.25 / st.ratio, .72)); else if (!st.slow) st.slow = true; else pace.off = true;
  }

  let left = 0;
  const loop = createLoop((dt, now, gap) => {
    if (gap) keepUp(gap);
    left += dt;
    while (left >= STEP) { rim.step(STEP); for (const p of pads) advance(p, STEP); for (const r of rings) r.t += STEP; left -= STEP; }
    for (let i = rings.length - 1; i >= 0; i -= 1) if (rings[i].t > 2) rings.splice(i, 1);
    for (const p of [...pads]) if (p.gone && p.show.x < .01) drop(p);
    st.edge = rim.x; st.onframe?.();
    draw(); st.ondraw?.(now);
  }, () => { if (rings.length || !rim.still(.2) || [...pads].some((p) => !resting(p))) return true; left = 0; return false; });
  function wake() { loop.wake(); }

  size(); globalThis.addEventListener('resize', size);
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); st.onlost?.(); });
  return {
    st, pads, add, say, crisp, drop, clear, jolt, ripple, wake, size, draw,
    /** 게임이 도는 동안 그림판을 비워 둔다. 휴대폰의 그림 기억을 게임에 내준다 */
    rest(on) { st.off = on; if (on) { canvas.width = canvas.height = 1; } else size(); },
    /** 종이가 끝나는 자리를 옮긴다 */
    rim(y, now = false) { st.goal = y; if (now) { rim.jump(y); st.edge = y; } else rim.to = y; wake(); },
    /** 손끝이 닿은 자리(화면 css px)를 젤리의 자리로 */
    poke(p, x, y, depth = 1) { p.touch.x = clamp(x - p.x.x, -p.wide.x * .5, p.wide.x * .5); p.touch.y = clamp(p.y.x - p.z.x - y, -.6 * p.u, .95 * p.u); p.touch.d.to = depth; wake(); },
    lift(p) { p.touch.d.to = 0; wake(); },
    /** 젤리가 ms 동안 밑동부터 노랗게 차오른다. late만큼 뒤에 시작한다. 다 차면 풀린다 */
    fill: (p, ms, late = 260) => new Promise((done) => { p.fill = { t: 0, late: late / 1000, time: Math.max(.2, (ms - late) / 1000), done }; wake(); }),
    /** 화면의 자리에서 젤리의 글자가 놓이는 가운데. 눌린 젤리의 글자를 종이의 자리에 맞출 때 쓴다 */
    wordAt: (p, press = 1, slim = p.slim.x) => mix(TOP.rest, TOP.flat, press) * p.u * slim,
  };
}
