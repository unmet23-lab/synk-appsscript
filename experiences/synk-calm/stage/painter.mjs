// 젤리를 그리는 붓. 구운 그림을 세로줄 띠에 입혀 휜 몸을 그리고, 흰 구슬을 얹는다.
// 무대(stage.mjs)와 소리, 기록의 작은 젤리(small.mjs)가 같은 붓을 쓴다. 그래서 어디서나 재질이 같다.
import { BALL_FRAG, BALL_VERT, BODY_VERT, bodyFrag } from './shader.mjs';
import { FLOOR_ROWS, SHEET_ROWS } from './shape.mjs';
import { picture } from './art.mjs';
import { createFlatPainter } from './flat.mjs';

export const ROWS = 640; // 한 장에 쓸 수 있는 세로줄
const CELL = 18; // 세로줄 사이 한 칸을 메우는 꼭짓점

function compile(gl, type, source) {
  const s = gl.createShader(type);
  gl.shaderSource(s, source);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s) || '셰이더를 짓지 못했다');
  return s;
}

function link(gl, vert, frag) {
  const program = gl.createProgram();
  gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, vert));
  gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, frag));
  gl.bindAttribLocation(program, 0, 'aAt');
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(program) || '셰이더를 잇지 못했다');
  const at = {};
  for (let i = 0; i < (gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) || 0); i += 1) {
    const { name } = gl.getActiveUniform(program, i);
    at[name.replace(/\[0\]$/, '')] = gl.getUniformLocation(program, name);
  }
  return { program, at };
}

/** WebGL2는 있는데 셰이더를 짓지 못하는 기기. 같은 자리에 납작한 그림판을 덮고, 손길은 밑의 캔버스가 그대로 받는다 */
function coverWithFlat(canvas, options) {
  const cover = canvas.cloneNode(false);
  cover.style.pointerEvents = 'none';
  canvas.after(cover);
  const painter = createFlatPainter(cover, options);
  const { size } = painter;
  painter.size = (w, h, q) => { canvas.width = w; canvas.height = h; return size(w, h, q); };
  return painter;
}

/** art = 이름을 주소로 바꾸는 함수, dents와 balls = 한 번에 그릴 자국과 구슬의 수, onPicture = 그림이 새로 놓일 때마다 부르는 일 */
export function createPainter(canvas, options) {
  const { art, dents, balls, background = [10, 10, 10], onRestore = null, onPicture = null } = options;
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' });
  if (!gl) return createFlatPainter(canvas, options);
  let body = null;
  let ball = null;
  let quad = null;
  let strip = null;
  let tex = {};
  let names = []; // 지금 쓰는 그림 한 벌. 차례가 곧 장 번호다
  let wide = 0;
  let has = new Map(); // 이름 → 지금 올라가 있는 그림
  let lost = false;
  let pearl = null;
  let part = 1; // 화면 크기에 대한 그리는 크기의 비
  let wideOf = 1; // 그리는 크기(점)
  let highOf = 1;
  let rough = null; // 작게 그릴 때 쓰는 판
  const rows = new Float32Array(ROWS * 16);

  function texture(unit, target, filter) {
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(target, t);
    gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(target, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(target, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }

  function setup() {
    body = link(gl, BODY_VERT, bodyFrag({ dents, balls }));
    ball = link(gl, BALL_VERT, BALL_FRAG);
    strip = gl.createVertexArray();
    gl.bindVertexArray(strip);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, Uint16Array.from({ length: ROWS * 8 }, (_, i) => (i % 2 ? ((i >> 1) % 4) : i >> 3)), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.UNSIGNED_SHORT, false, 0, 0);
    const index = new Uint16Array((ROWS - 1) * CELL);
    for (let i = 0, o = 0; i < ROWS - 1; i += 1) for (let j = 0; j < 3; j += 1) { const a = i * 4 + j; const b = a + 4; index.set([a, b, a + 1, a + 1, b, b + 1], o); o += 6; }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW);
    quad = gl.createVertexArray();
    gl.bindVertexArray(quad);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Uint8Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.UNSIGNED_BYTE, false, 0, 0);

    tex = { row: texture(0, gl.TEXTURE_2D, gl.NEAREST) };
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, ROWS, 4);
    tex.pearl = texture(2, gl.TEXTURE_2D, gl.LINEAR);
    gl.useProgram(body.program);
    gl.uniform1i(body.at.uRow, 0); gl.uniform1i(body.at.uArt, 1);
    gl.useProgram(ball.program);
    gl.uniform1i(ball.at.uPearl, 2);
    gl.enable(gl.BLEND);
    if (names.length) room();
    if (pearl) putPearl();
    rough = null; // 끊겼다 돌아온 뒤에는 앞의 판을 못 쓴다
    sketch();
  }

  /** 느린 기기에서는 작은 판에 그려 화면 크기로 늘린다. 캔버스의 크기를 바꾸면 한순간 비므로 캔버스는 그대로 둔다 */
  function sketch() {
    wideOf = Math.max(1, Math.round(canvas.width * part));
    highOf = Math.max(1, Math.round(canvas.height * part));
    if (rough) { gl.deleteFramebuffer(rough.frame); gl.deleteRenderbuffer(rough.sheet); rough = null; }
    if (part >= 1 || lost) return;
    rough = { frame: gl.createFramebuffer(), sheet: gl.createRenderbuffer() };
    gl.bindRenderbuffer(gl.RENDERBUFFER, rough.sheet);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.RGBA8, wideOf, highOf);
    gl.bindFramebuffer(gl.FRAMEBUFFER, rough.frame);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, rough.sheet);
  }

  function putPearl() {
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, tex.pearl);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, pearl);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  }

  /** 그림 한 벌이 들어갈 자리를 비워 둔다. 받는 대로 채운다 */
  function room() {
    if (tex.art) gl.deleteTexture(tex.art);
    tex.art = texture(1, gl.TEXTURE_2D_ARRAY, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.REPEAT); // 되풀이되는 숨은 가로로 이어진다
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RGBA8, wide, SHEET_ROWS, names.length);
    has = new Map();
  }

  const why = (e) => String(e?.message || e).slice(0, 200);
  try { setup(); } catch (e) { console.info('[SYNK Calm] 납작한 붓으로 그린다', why(e)); return coverWithFlat(canvas, options); }
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true; });
  canvas.addEventListener('webglcontextrestored', () => {
    lost = false;
    try { setup(); } catch (e) { lost = true; console.info('[SYNK Calm] 그래픽 장치가 돌아왔지만 붓을 다시 짓지 못했다', why(e)); return; }
    onRestore?.();
  });

  return {
    rows,
    get lost() { return lost; },
    has: (name) => !lost && has.has(name),
    sheet: (name) => Math.max(0, names.indexOf(name)),
    /** 구슬 그림. 어느 벌에서나 함께 쓴다 */
    pearls: () => picture(art, 'ball', 0, (im) => { pearl = im; if (!lost) putPearl(); onPicture?.(); }),
    /** 쓸 그림의 이름들과 가로 크기를 정한다 */
    open(list, width) { names = list; wide = width; has = new Map(); if (!lost) room(); },
    /** 이름 하나를 받아 올린다 */
    load: (name, patient) => picture(art, name, wide, (im) => {
      if (lost || has.get(name) === im || !names.includes(name)) return;
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex.art);
      gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, names.indexOf(name), im.naturalWidth || im.width, im.naturalHeight || im.height, 1, gl.RGBA, gl.UNSIGNED_BYTE, im);
      has.set(name, im);
      onPicture?.();
    }, patient),
    /** 캔버스의 크기와, 그 가운데 실제로 그릴 크기의 비. 그리는 가로 크기(점)를 돌려준다 */
    size(w, h, q = 1) {
      const same = canvas.width === w && canvas.height === h;
      if (!same) { canvas.width = w; canvas.height = h; }
      if (!same || q !== part) { part = q; sketch(); }
      return wideOf;
    },
    /** 한 장을 그린다. bodies = [{ from, to(끝 세로줄까지), bare(바닥 빛만 있는 양 끝의 줄 수), light, floor(이 몸만의 바닥 띠), well(이 몸만의 고인 빛) }] */
    draw({ dpr, count, bodies, floor, light = 1, glowOn = 1, dusk = [0, 1, 0], well = [0, 1, 9, 0], dent, glow, beads, cell, seed = 0, background: bg = background }) {
      const w = wideOf / dpr;
      const h = highOf / dpr;
      gl.bindFramebuffer(gl.FRAMEBUFFER, rough?.frame ?? null);
      gl.viewport(0, 0, wideOf, highOf);
      gl.clearColor(bg[0] / 255, bg[1] / 255, bg[2] / 255, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      if (count > 1) {
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, tex.row);
        for (let k = 0; k < 4; k += 1) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, k, count, 1, gl.RGBA, gl.FLOAT, rows, k * ROWS * 4);
        const { at } = body;
        gl.useProgram(body.program);
        gl.bindVertexArray(strip);
        gl.uniform4fv(at.uDent, dent);
        gl.uniform1fv(at.uGlow, glow);
        gl.uniform3f(at.uDusk, ...dusk);
        gl.uniform4fv(at.uBall, beads.flatMap((b) => [b.x, b.y, b.r, b.touch ?? 0]));
        const paint = (b, onFloor) => {
          const from = b.from + (onFloor ? 0 : b.bareL ?? b.bare ?? 0); // 양 끝에는 바닥 빛만 있는 세로줄이 있다
          const to = b.to - (onFloor ? 0 : b.bareR ?? b.bare ?? 0);
          if (to - from < 2) return;
          const [y0, y1] = b.floor || floor;
          gl.uniform4f(at.uFloor, y0, y1, FLOOR_ROWS[0], FLOOR_ROWS[1]);
          gl.uniform4f(at.uView, w, h, 1 / dpr, onFloor ? 1 : 0);
          gl.uniform2f(at.uEnds, from, to - 1);
          gl.uniform4f(at.uWell, ...(b.well || well));
          gl.uniform4f(at.uTone, light * (b.light ?? 1), b.alpha ?? 1, glowOn, seed);
          gl.drawElements(gl.TRIANGLES, (to - from - 1) * CELL, gl.UNSIGNED_SHORT, from * CELL * 2);
        };
        gl.blendFunc(gl.ONE, gl.ONE);
        for (const b of bodies) paint(b, true);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        for (const b of bodies) paint(b, false);
      }
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(ball.program);
      gl.bindVertexArray(quad);
      gl.uniform4f(ball.at.uView, w, h, 1 / dpr, 0);
      gl.uniform3f(ball.at.uCell, cell[0], cell[1], cell[2]);
      gl.uniform1f(ball.at.uSeed, seed);
      for (const b of beads) {
        if ((b.seen ?? 1) < 0.004 || b.r < 0.5) continue;
        gl.uniform4f(ball.at.uBallAt, b.x, b.y, b.r, b.seen ?? 1);
        gl.uniform2f(ball.at.uForm, b.sx ?? 1, b.sy ?? 1);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
      if (rough) {
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
        gl.blitFramebuffer(0, 0, wideOf, highOf, 0, 0, canvas.width, canvas.height, gl.COLOR_BUFFER_BIT, gl.LINEAR);
      }
    },
    destroy() { gl.getExtension('WEBGL_lose_context')?.loseContext(); },
  };
}

/** 세로줄 하나를 적는다. a, b = 그림의 [가로, 윗줄, 아랫줄, 장] */
export function putRow(rows, i, x, top, bottom, lean, a, b, mix, glow) {
  let o = i * 4;
  rows[o] = x; rows[o + 1] = top; rows[o + 2] = bottom; rows[o + 3] = lean;
  o += ROWS * 4;
  rows[o] = a.u; rows[o + 1] = a.top; rows[o + 2] = a.bottom; rows[o + 3] = a.sheet;
  o += ROWS * 4;
  rows[o] = b.u; rows[o + 1] = b.top; rows[o + 2] = b.bottom; rows[o + 3] = b.sheet;
  o += ROWS * 4;
  rows[o] = mix; rows[o + 1] = glow; rows[o + 2] = 0; rows[o + 3] = 0;
}
