// WebGL2 얇은 바탕: 셰이더, 그림판, 버퍼. 무거운 장면 도구를 싣지 않는다(첫 화면 3MB 안)
export const VERT_FULL = `#version 300 es
in vec2 p; out vec2 uv; uniform vec4 uRect; void main(){ uv = p; gl_Position = vec4(uRect.xy + p * uRect.zw, 0., 1.); }`;

export class GL {
  /** fixed: 이 판에서 바뀌지 않는 값. 셰이더에 굳혀 넣어, 쓰지 않는 쪽의 셈을 아예 짓지 않는다 */
  constructor(canvas, fixed = {}) {
    this.fixed = Object.entries(fixed);
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    if (!gl) throw new Error('webgl2');
    this.gl = gl; this.canvas = canvas; this.made = new Map(['Texture', 'Buffer', 'Framebuffer', 'Renderbuffer', 'VertexArray', 'Program'].map((k) => [k, new Set()]));
    // 나갈 때 치울 수 있게 만든 것을 적어 둔다
    for (const [k, S] of this.made) { const make = gl['create' + k], kill = gl['delete' + k]; gl['create' + k] = () => { const o = make.call(gl); if (o) S.add(o); return o; }; gl['delete' + k] = (o) => { S.delete(o); kill.call(gl, o); }; }
    // 빛을 더하려면 1보다 밝은 값을 담는 판이 필요하다. 반정밀도면 넉넉하다
    this.half = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
    gl.getExtension('OES_texture_float_linear');
    this.maxSize = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    const q = this.quad = gl.createVertexArray(); gl.bindVertexArray(q);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null);
    this.programs = []; this.par = gl.getExtension('KHR_parallel_shader_compile');
  }

  /** 셰이더를 짓기 시작한다. 다 지었는지 묻는 순간 화면이 멈추므로 여기서는 묻지 않는다 */
  program(vs, fs, attribs = ['p']) {
    const { gl } = this, pr = gl.createProgram(), set = (src) => this.fixed.reduce((s, [k, v]) => s.replace(`uniform float ${k};`, `const float ${k} = ${v.toFixed(1)};`), src), sh = [[gl.VERTEX_SHADER, set(vs)], [gl.FRAGMENT_SHADER, set(fs)]].map(([kind, src]) => { const s = gl.createShader(kind); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(pr, s); return [s, src]; });
    attribs.forEach((a, i) => gl.bindAttribLocation(pr, i, a)); gl.linkProgram(pr); const p = { pr, sh, u: null }; this.programs.push(p); return p;
  }

  /** 다 지은 셰이더를 연다: 흠이 있으면 그 줄을 알리고, 값의 자리를 적어 둔다 */
  open(p) {
    const { gl } = this, { pr } = p, u = p.u = {};
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS) && !gl.isContextLost()) {
      for (const [s, src] of p.sh) if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { const log = gl.getShaderInfoLog(s) ?? '', n = Number(/\d+:(\d+)/.exec(log)?.[1] ?? 0); throw new Error(log + '\n' + src.split('\n').slice(Math.max(0, n - 3), n + 2).join('\n')); }
      throw new Error(gl.getProgramInfoLog(pr));
    }
    const n = gl.getProgramParameter(pr, gl.ACTIVE_UNIFORMS); let unit = 0;
    for (let i = 0; i < n; i++) {
      const a = gl.getActiveUniform(pr, i), name = a.name.replace(/\[0\]$/, ''), loc = gl.getUniformLocation(pr, a.name);
      const tex = a.type === gl.SAMPLER_2D || a.type === gl.SAMPLER_3D || a.type === gl.SAMPLER_2D_ARRAY;
      u[name] = { loc, type: a.type, size: a.size, unit: tex ? unit++ : -1 };
    }
    for (const [s] of p.sh) gl.deleteShader(s); p.sh = null; return p;
  }

  /** 다 지어지기를 기다린다. 그동안 화면은 계속 움직인다 */
  async ready(list = this.programs) {
    const { gl, par } = this, rest = (ms) => new Promise((ok) => setTimeout(ok, ms));
    for (const p of [...list]) { while (par && !p.u && !gl.isContextLost() && !gl.getProgramParameter(p.pr, par.COMPLETION_STATUS_KHR)) await rest(10); if (!p.u) { this.open(p); await rest(0); } }
  }

  /** 값의 꼴을 보고 알아서 넣는다. 그림이면 자리를 잡아 묶는다. */
  use(p, vals) {
    const { gl } = this; if (!p.u) this.open(p); gl.useProgram(p.pr);
    for (const k in vals) this.set(p, k, vals[k]);
    return p;
  }

  set(p, k, v) {
    const { gl } = this, d = p.u[k]; if (!d || v == null) return;
    switch (d.type) {
      case gl.SAMPLER_2D: case gl.SAMPLER_3D: case gl.SAMPLER_2D_ARRAY: {
        const t = v.tex ?? v; gl.activeTexture(gl.TEXTURE0 + d.unit);
        gl.bindTexture(d.type === gl.SAMPLER_2D ? gl.TEXTURE_2D : d.type === gl.SAMPLER_3D ? gl.TEXTURE_3D : gl.TEXTURE_2D_ARRAY, t); gl.uniform1i(d.loc, d.unit); break;
      }
      case gl.FLOAT: if (typeof v === 'number') gl.uniform1f(d.loc, v); else gl.uniform1fv(d.loc, v); break;
      case gl.INT: case gl.BOOL: gl.uniform1i(d.loc, v); break;
      case gl.FLOAT_VEC2: gl.uniform2fv(d.loc, v); break;
      case gl.FLOAT_VEC3: gl.uniform3fv(d.loc, v); break;
      case gl.FLOAT_VEC4: gl.uniform4fv(d.loc, v); break;
      case gl.FLOAT_MAT3: gl.uniformMatrix3fv(d.loc, false, v); break;
      case gl.FLOAT_MAT4: gl.uniformMatrix4fv(d.loc, false, v); break;
    }
  }

  blit(p, vals = {}, rect = [-1, -1, 2, 2]) {
    const { gl } = this; this.use(p, { ...vals, uRect: rect }); gl.bindVertexArray(this.quad); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  /** 제 자리를 스스로 셈하는 네모 하나 */
  blitBox(p, vals) { const { gl } = this; this.use(p, vals); gl.bindVertexArray(this.quad); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }

  texture(w, h, { format = 'rgba8', filter = 'linear', wrap = 'clamp', data = null, mips = false } = {}) {
    const { gl } = this, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    const F = { rgba8: [gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE], rgba16f: [gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT], r8: [gl.R8, gl.RED, gl.UNSIGNED_BYTE] }[format];
    gl.texImage2D(gl.TEXTURE_2D, 0, F[0], w, h, 0, F[1], F[2], data);
    const f = filter === 'linear' ? gl.LINEAR : gl.NEAREST, wr = wrap === 'repeat' ? gl.REPEAT : gl.CLAMP_TO_EDGE;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : f); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wr); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wr);
    if (mips && data) gl.generateMipmap(gl.TEXTURE_2D);
    return { tex: t, w, h, format, mips };
  }

  /** 그림 파일에서. 색 바꿈 없이 적힌 값 그대로 올린다(빛의 층은 우리가 푼다). one이면 첫 색만 담아 자리를 넷에 하나로 줄인다(가림 그림) */
  image(img, { wrap = 'clamp', mips = false, premultiply = false, nearest = false, flip = true, one = false } = {}) {
    const { gl } = this, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, flip); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, premultiply); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.texImage2D(gl.TEXTURE_2D, 0, one ? gl.R8 : gl.RGBA8, one ? gl.RED : gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    const wr = wrap === 'repeat' ? gl.REPEAT : gl.CLAMP_TO_EDGE, f = nearest ? gl.NEAREST : gl.LINEAR;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wr); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wr);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : f);
    if (mips) gl.generateMipmap(gl.TEXTURE_2D);
    return { tex: t, w: img.width, h: img.height };
  }

  target(w, h, { format = 'rgba16f', depth = false, count = 1, formats = null, mips = false, filter = 'linear', samples = 0 } = {}) {
    const { gl } = this, fb = gl.createFramebuffer(), tex = [];
    for (let i = 0; i < count; i++) tex.push(this.texture(w, h, { format: this.half ? (formats?.[i] ?? format) : 'rgba8', mips: Array.isArray(mips) ? mips[i] : mips, filter }));
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    tex.forEach((t, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t.tex, 0));
    if (count > 1) gl.drawBuffers(tex.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
    // 가장자리를 다듬는 판: 화소마다 여러 번 찍어 두었다가 resolve에서 한 장으로 줄인다
    const F = this.half ? gl.RGBA16F : gl.RGBA8, n = samples > 1 ? Math.min(samples, Math.max(0, ...(gl.getInternalformatParameter(gl.RENDERBUFFER, F, gl.SAMPLES) ?? []))) : 0; let rb = null, ms = null, rc = null;
    if (n > 1) {
      ms = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, ms); rc = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, rc); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, F, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, rc);
      if (depth) { rb = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, rb); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, gl.DEPTH_COMPONENT24, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb); }
    } else if (depth) { rb = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, rb); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb); }
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { fb, ms, rc, tex: tex[0].tex, texs: tex, w, h, rb, mips };
  }

  freeTarget(t) { const { gl } = this; if (!t) return; for (const x of t.texs) gl.deleteTexture(x.tex); if (t.rb) gl.deleteRenderbuffer(t.rb); if (t.rc) gl.deleteRenderbuffer(t.rc); if (t.ms) gl.deleteFramebuffer(t.ms); gl.deleteFramebuffer(t.fb); }

  /** 번갈아 쓰는 두 장(물결, 번지는 양념) */
  pair(w, h, o) { const a = this.target(w, h, o), b = this.target(w, h, o); return { get src() { return this.f ? b : a; }, get dst() { return this.f ? a : b; }, f: 0, swap() { this.f ^= 1; } }; }

  to(t) { const { gl } = this; gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.ms ?? t.fb : null); gl.viewport(0, 0, t ? t.w : this.canvas.width, t ? t.h : this.canvas.height); }

  /** 여러 번 찍은 판을 한 장으로 줄여 읽을 수 있게 한다 */
  resolve(t) { const { gl } = this; if (!t.ms) return; gl.bindFramebuffer(gl.READ_FRAMEBUFFER, t.ms); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, t.fb); gl.blitFramebuffer(0, 0, t.w, t.h, 0, 0, t.w, t.h, gl.COLOR_BUFFER_BIT, gl.NEAREST); gl.invalidateFramebuffer?.(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]); gl.bindFramebuffer(gl.FRAMEBUFFER, null); }

  mipmap(t, i = 0) { const { gl } = this; gl.bindTexture(gl.TEXTURE_2D, t.texs[i].tex); gl.generateMipmap(gl.TEXTURE_2D); }

  /** 그림판을 놓는다. 통째로 놓는 확장이 없는 웹뷰도 있어 만든 것을 하나씩 치운다 */
  dispose() { const { gl } = this; for (const p of this.programs) for (const [s] of p.sh ?? []) gl.deleteShader(s); for (const [k, S] of this.made) for (const o of [...S]) gl['delete' + k](o); gl.getExtension('WEBGL_lose_context')?.loseContext(); }
}

// ───────── 벡터와 카메라
export const V = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], mul: (a, k) => [a[0] * k, a[1] * k, a[2] * k],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len: (a) => Math.hypot(...a), norm: (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, lerp: (a, b, t) => a.map((x, i) => x + (b[i] - x) * t),
};

/** 블렌더에서 구운 카메라와 똑같은 눈. 구운 판의 자리(-1~1)와 세상 자리를 오간다. */
export class Camera {
  constructor({ cam, aim, fov, res }) {
    this.pos = cam; this.aspect = res[0] / res[1]; this.f = V.norm(V.sub(aim, cam)); this.r = V.norm(V.cross(this.f, [0, 0, 1])); this.u = V.cross(this.r, this.f);
    this.k = 1 / Math.tan((fov * Math.PI) / 360); this.near = 0.5; this.far = 14;
    const { r, u, f, k, near: n, far: q, pos } = this, a = k / this.aspect, z = (q + n) / (q - n), w = (-2 * q * n) / (q - n), d = (v) => -V.dot(v, pos);
    // 세로 줄 먼저. clip = (r·p·a, u·p·k, z·f·p + w, f·p)
    this.vp = new Float32Array([r[0] * a, u[0] * k, f[0] * z, f[0], r[1] * a, u[1] * k, f[1] * z, f[1], r[2] * a, u[2] * k, f[2] * z, f[2], d(r) * a, d(u) * k, d(f) * z + w, d(f)]);
  }

  /** 세상 자리 → 구운 판의 자리(왼쪽 아래 0,0, 오른쪽 위 1,1)와 거리 */
  project(p) { const d = V.sub(p, this.pos), z = V.dot(d, this.f); return [((V.dot(d, this.r) * this.k) / this.aspect / z) * 0.5 + 0.5, ((V.dot(d, this.u) * this.k) / z) * 0.5 + 0.5, z]; }

  ray(u, v) { const x = ((u * 2 - 1) * this.aspect) / this.k, y = (v * 2 - 1) / this.k; return V.norm(V.add(V.add(this.f, V.mul(this.r, x)), V.mul(this.u, y))); }

  /** 구운 판의 자리에서 높이 z인 판 위의 자리 */
  onPlane(u, v, z) { const d = this.ray(u, v), t = (z - this.pos[2]) / d[2]; return V.add(this.pos, V.mul(d, t)); }

  /** 이 자리에서 길이 1이 구운 판 높이의 몇 배로 보이는가 */
  scaleAt(p) { return (this.k / this.project(p)[2]) * 0.5; }
}
