// WebGL2를 바로 쓰는 얇은 도구. 큰 라이브러리를 받지 않아 몽골의 느린 회선에서도 금방 뜬다.

export function open(canvas, { alpha = false } = {}) {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha, powerPreference: 'high-performance', stencil: false, preserveDrawingBuffer: false });
  if (!gl) throw new Error('WebGL2가 없다');
  gl.getExtension('EXT_color_buffer_float'); gl.getExtension('OES_texture_float_linear');
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  return Object.assign(gl, { aniso, calls: 0, tris: 0, made: new Map() });
}

const compile = (gl, type, src) => {
  const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s;
};

/** 셰이더 한 쌍. head는 모든 셰이더가 함께 쓰는 앞머리다. 한 그림판에서 같은 것은 한 번만 짓고, 짓는 일은 first나 rest나 처음 쓸 때 시킨다. */
export function program(gl, head, vs, fs, name = '') {
  const key = vs + fs; if (gl.made.has(key)) return gl.made.get(key);
  const top = '#version 300 es\nprecision highp float;\nprecision highp int;\nprecision highp sampler2D;\n', u = {}, set = {}; let p = null, a, b, tries = 0;
  const make = () => { if (p) return p; p = gl.createProgram(); a = compile(gl, gl.VERTEX_SHADER, `${top}#define VERT\n${head}\n${vs}`); b = compile(gl, gl.FRAGMENT_SHADER, `${top}#define FRAG\n${head}\n${fs}`); gl.attachShader(p, a); gl.attachShader(p, b); gl.linkProgram(p); return p; };
  const ready = () => {
    if (make().ok) return p.ok;
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      if (gl.isContextLost()) return false;                      // 그림판을 잃은 것이지 셰이더가 틀린 것이 아니다. game.mjs가 되살린다
      if (!gl.getProgramInfoLog(p) && !gl.getShaderInfoLog(a) && !gl.getShaderInfoLog(b) && tries++ < 3) { gl.deleteProgram(p); p = null; return ready(); }          // 까닭을 적지 않고 떨어졌다. 셰이더가 틀린 것이 아니라 그래픽 칩이 잠깐 못 지은 것이니 다시 짓게 한다
      const line = (s, src) => { const log = gl.getShaderInfoLog(s); if (!log) return ''; const n = Number(/ERROR: \d+:(\d+)/.exec(log)?.[1] ?? 0); return `${log}\n${src.split('\n').slice(Math.max(0, n - 3), n + 2).map((t, i) => `${n - 2 + i}: ${t}`).join('\n')}`; };
      throw new Error(`셰이더 ${name}: ${gl.getProgramInfoLog(p)}\n${line(a, gl.getShaderSource(a))}\n${line(b, gl.getShaderSource(b))}`);
    }
    gl.useProgram(p); let unit = 0; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) {
      const f = gl.getActiveUniform(p, i), key = f.name.replace(/\[0\]$/, ''), at = gl.getUniformLocation(p, f.name); if (!at) continue;
      if (f.type === gl.SAMPLER_2D) { const k = unit++; gl.uniform1i(at, k); u[key] = k; set[key] = (t) => { gl.activeTexture(gl.TEXTURE0 + k); gl.bindTexture(gl.TEXTURE_2D, t); }; }
      else set[key] = { [gl.FLOAT]: (v) => (typeof v === 'number' ? gl.uniform1f(at, v) : gl.uniform1fv(at, v)), [gl.FLOAT_VEC2]: (v) => gl.uniform2fv(at, v), [gl.FLOAT_VEC3]: (v) => gl.uniform3fv(at, v), [gl.FLOAT_VEC4]: (v) => gl.uniform4fv(at, v), [gl.FLOAT_MAT4]: (v) => gl.uniformMatrix4fv(at, false, v), [gl.FLOAT_MAT3]: (v) => gl.uniformMatrix3fv(at, false, v), [gl.INT]: (v) => gl.uniform1i(at, v) }[f.type];
    }
    const block = gl.getUniformBlockIndex(p, 'Frame'); if (block !== gl.INVALID_INDEX) gl.uniformBlockBinding(p, block, 0);
    return (p.ok = true);
  };
  const it = { name, make, get ok() { return !!p?.ok; }, use(values = {}) { ready(); gl.useProgram(p); for (const k in values) set[k]?.(values[k]); return this; }, set: (k, v) => set[k]?.(v), has: (k) => k in set }; gl.made.set(key, it); return it;
}
/** 첫 장면에 서는 셰이더(이름으로 고른다)를 한꺼번에 짓게 시킨다. 처음 온 기계에서는 하나에 0.1~0.6초가 드니, 안 보이는 것까지 기다리게 하지 않는다 */
export const first = (gl, names) => { for (const q of gl.made.values()) if (names.includes(q.name)) q.make(); };
/** 첫 그림이 나간 뒤에 나머지를 하나씩 짓는다. 한 점짜리 그림판에 세모를 그려 봐 드라이버가 할 일까지 끝내 두니, 달리다 처음 나올 때 멈칫하지 않는다. 화면에 바로 그리면 쉬고 있던 화면이 까맣게 지워진다 */
export function rest(gl) {
  const mine = gl.made, how = gl.getExtension('KHR_parallel_shader_compile')?.COMPLETION_STATUS_KHR, left = [...mine.values()].filter((q) => !q.ok), dot = gl.createFramebuffer(), ink = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, ink); gl.renderbufferStorage(gl.RENDERBUFFER, gl.RGBA8, 1, 1); gl.bindFramebuffer(gl.FRAMEBUFFER, dot); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, ink); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  const look = () => {
    if (gl.made !== mine) return;          // 그림판을 잃었다 되찾아 새 무대가 섰다. 옛 무대의 셰이더는 건드리지 않는다
    if (!left.length || gl.isContextLost()) { gl.deleteFramebuffer(dot); gl.deleteRenderbuffer(ink); return; }
    const p = left[0].make(); if (!how || gl.getProgramParameter(p, how)) { left.shift().use(); gl.bindFramebuffer(gl.FRAMEBUFFER, dot); gl.bindVertexArray(null); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindFramebuffer(gl.FRAMEBUFFER, null); } setTimeout(look, 16);
  }; look();
}

const TYPES = (gl) => new Map([[Float32Array, gl.FLOAT], [Int16Array, gl.SHORT], [Uint16Array, gl.UNSIGNED_SHORT], [Int8Array, gl.BYTE], [Uint8Array, gl.UNSIGNED_BYTE]]);

/**
 * 모형 하나. attrs: { 이름: { at, size, data, norm?, each? } }. each가 1이면 물건마다 하나씩 읽는 값이다.
 */
export function mesh(gl, { attrs, index, mode }) {
  const vao = gl.createVertexArray(), types = TYPES(gl), buf = {}; gl.bindVertexArray(vao); let count = 0, order = null;
  for (const [k, a] of Object.entries(attrs)) {
    const b = gl.createBuffer(); buf[k] = { b, each: a.each, size: a.size }; gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, a.data, a.each ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW);
    gl.enableVertexAttribArray(a.at); gl.vertexAttribPointer(a.at, a.size, types.get(a.data.constructor), !!a.norm, 0, 0); if (a.each) gl.vertexAttribDivisor(a.at, a.each); else count = a.data.length / a.size;
  }
  let kind = 0; if (index) { order = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, order); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW); kind = index.constructor === Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT; count = index.length; }
  gl.bindVertexArray(null); const m = mode ?? gl.TRIANGLES, bytes = kind === gl.UNSIGNED_INT ? 4 : 2;
  return {
    count, free() { for (const k in buf) gl.deleteBuffer(buf[k].b); if (order) gl.deleteBuffer(order); gl.deleteVertexArray(vao); },
    put(k, data, n) { gl.bindBuffer(gl.ARRAY_BUFFER, buf[k].b); gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, n ?? data.length); },
    draw(n = 0, from = 0, len = count) {
      if (!len) return; gl.bindVertexArray(vao); gl.calls++; gl.tris += (m === gl.TRIANGLES ? len / 3 : len) * (n || 1);
      if (kind) { if (n) gl.drawElementsInstanced(m, len, kind, from * bytes, n); else gl.drawElements(m, len, kind, from * bytes); } else if (n) gl.drawArraysInstanced(m, from, len, n); else gl.drawArrays(m, from, len);
    },
  };
}

/** 그림을 올린다. srgb면 읽을 때 저절로 선형 값이 된다. */
export function texture(gl, src, { srgb = false, wrap = 'repeat', mip = true, w, h, format, aniso = 4, near = false } = {}) {
  const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
  const [inner, fmt, type] = { r8: [gl.R8, gl.RED, gl.UNSIGNED_BYTE], rg8: [gl.RG8, gl.RG, gl.UNSIGNED_BYTE], la8: [gl.LUMINANCE_ALPHA, gl.LUMINANCE_ALPHA, gl.UNSIGNED_BYTE], rgba8: [srgb ? gl.SRGB8_ALPHA8 : gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE] }[format ?? 'rgba8'];
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, !(w && h)); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  if (w && h) gl.texImage2D(gl.TEXTURE_2D, 0, inner, w, h, 0, fmt, type, src ?? null); else gl.texImage2D(gl.TEXTURE_2D, 0, inner, fmt, type, src);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  const edge = wrap === 'repeat' ? gl.REPEAT : gl.CLAMP_TO_EDGE; gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, edge); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, edge);
  if (mip) gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, near ? gl.NEAREST : mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, near ? gl.NEAREST : gl.LINEAR);
  if (mip && gl.aniso && aniso > 1) gl.texParameterf(gl.TEXTURE_2D, gl.aniso.TEXTURE_MAX_ANISOTROPY_EXT, aniso);
  return t;
}

export function target(gl, w, h, { depth = false, mip = false } = {}) {
  const tex = texture(gl, null, { w, h, wrap: 'clamp', mip, aniso: 1 }), f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  let rb; if (depth) { rb = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, rb); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb); }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); return { tex, f, w, h, free() { gl.deleteTexture(tex); gl.deleteFramebuffer(f); if (rb) gl.deleteRenderbuffer(rb); } };
}

// ── 4x4 (세로로 쌓인 차례)
export const mul = (a, b, o = new Float32Array(16)) => { for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o; };
export const lens = (fovy, aspect, n, f) => { const t = 1 / Math.tan(fovy / 2); return new Float32Array([t / aspect, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, (2 * f * n) / (n - f), 0]); };
export function look(e, c, up = [0, 1, 0]) {
  let zx = e[0] - c[0], zy = e[1] - c[1], zz = e[2] - c[2], l = Math.hypot(zx, zy, zz); zx /= l; zy /= l; zz /= l;
  let xx = up[1] * zz - up[2] * zy, xy = up[2] * zx - up[0] * zz, xz = up[0] * zy - up[1] * zx; l = Math.hypot(xx, xy, xz); xx /= l; xy /= l; xz /= l;
  const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
  return new Float32Array([xx, yx, zx, 0, xy, yy, zy, 0, xz, yz, zz, 0, -(xx * e[0] + xy * e[1] + xz * e[2]), -(yx * e[0] + yy * e[1] + yz * e[2]), -(zx * e[0] + zy * e[1] + zz * e[2]), 1]);
}
export const hex = (h) => [1, 3, 5].map((i) => { const c = parseInt(h.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
