// 방들의 그림 엔진이 함께 쓰는 것. 그림판 열고 닫기, 셰이더 짓기, 사진 읽기.
export const VS_FULL = `#version 300 es
in vec2 a; out vec2 uv; void main(){ uv=a*.5+.5; gl_Position=vec4(a,0.,1.); }`;

export function openGL(canvas) {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
  if (!gl) throw new Error('WebGL2를 열지 못했습니다');
  return gl;
}

/** 방을 나설 때 그림 장치가 쥔 자리를 바로 돌려준다. 브라우저가 치우기를 기다리면 휴대폰은 다음 방을 열 자리가 모자란다 */
export function closeGL(gl) {
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  gl.canvas.width = 1;
  gl.canvas.height = 1;
}

/** 하던 일을 잠깐 놓는다. 무거운 일 사이에 두면 화면과 손끝이 그 틈에 지나간다 */
export const pause = (ms = 0) => new Promise((done) => { setTimeout(done, ms); });

/**
 * 셰이더를 짓는다. list는 [점의 글, 칠의 글, 이름]의 묶음이고 { p, u }의 묶음을 돌려준다.
 * 하나 짓는 데 길게는 몇백 ms가 걸리는데, 곧바로 결과를 물으면 그동안 화면이 굳는다. 그림 장치가 다 지었다고 할 때까지 틈틈이 살핀다
 */
export async function programs(gl, list) {
  const quiet = gl.getExtension('KHR_parallel_shader_compile');
  const made = list.map(([vs, fs, name]) => {
    const p = gl.createProgram();
    const parts = [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].map(([type, source]) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, source);
      gl.compileShader(s);
      gl.attachShader(p, s);
      return s;
    });
    gl.linkProgram(p);
    return { p, u: {}, parts, name };
  });
  for (const { p, u, parts, name } of made) {
    const until = performance.now() + 8000;
    while (quiet && performance.now() < until && !gl.isContextLost() && !gl.getProgramParameter(p, quiet.COMPLETION_STATUS_KHR)) await pause(8);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`${name}: ${[...parts.map((s) => gl.getShaderInfoLog(s)), gl.getProgramInfoLog(p)].filter(Boolean).join(' ')}`);
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i += 1) {
      const { name: key } = gl.getActiveUniform(p, i);
      u[key.replace(/\[0\]$/, '')] = gl.getUniformLocation(p, key);
    }
  }
  return made;
}

/** 셰이더를 한 번씩 지어 보고 버린다. 브라우저가 지은 것을 기억해 두어서, 방에서 같은 것을 지을 때는 기다리지 않는다 */
export async function rehearse(list) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1;
  let gl = null;
  try {
    gl = openGL(canvas);
    for (const one of list) {
      const [{ p }] = await programs(gl, [one]);
      gl.useProgram(p);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      await pause(40);
    }
  } catch (_) { /* 못 짓는 기기는 방에서 다시 해 보고 멈춘 그림으로 이끈다 */ } finally { if (gl) closeGL(gl); }
}

/** 그림판의 결을 맞춘다. 같은 값을 다시 적어도 그림 장치는 자리를 새로 잡느라 멈칫하므로 달라졌을 때만 적는다 */
export function fine(canvas, w, h, dpr) {
  const [x, y] = [Math.round(w * dpr), Math.round(h * dpr)];
  if (canvas.width !== x) canvas.width = x;
  if (canvas.height !== y) canvas.height = y;
}

/** 화면을 통째로 덮는 세모 하나 */
export function cover(gl, p) {
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const a = gl.getAttribLocation(p, 'a');
  gl.enableVertexAttribArray(a);
  gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
}

export function texture(gl, unit, { target = gl.TEXTURE_2D, min = gl.LINEAR, wrap = gl.CLAMP_TO_EDGE } = {}) {
  const t = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(target, t);
  gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, min);
  gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(target, gl.TEXTURE_WRAP_S, wrap);
  gl.texParameteri(target, gl.TEXTURE_WRAP_T, wrap);
  return t;
}

export async function picture(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`그림을 받지 못했습니다(${res.status})`);
  return createImageBitmap(await res.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
}

export function pixels(bitmap) {
  const c = document.createElement('canvas');
  c.width = bitmap.width;
  c.height = bitmap.height;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(bitmap, 0, 0);
  const image = x.getImageData(0, 0, c.width, c.height);
  c.width = c.height = 1;
  return image;
}

// 어두운 그림은 여덟 비트에 담기 전에 밝게 눌러 두었다. 읽을 때 빛의 세기로 되돌린다
const LIFT = 0.6;
export function linear(v) {
  const s = (v / 255) ** (1 / LIFT);
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}
function half(v) {
  if (v < 6.1e-5) return Math.round(v / 5.960464e-8);
  const e = Math.floor(Math.log2(v));
  return ((e + 15) << 10) | Math.min(1023, Math.round((v / 2 ** e - 1) * 1024));
}
const HALF = Uint16Array.from({ length: 256 }, (_, i) => half(linear(i)));
const ONE = 15360;

/** 눌러 담은 그림을 반정밀 빛으로 풀어 지금 묶인 자리에 올린다 */
export function putLight(gl, { data, width, height }) {
  const f = new Uint16Array(data.length);
  for (let i = 0; i < data.length; i += 4) {
    f[i] = HALF[data[i]];
    f[i + 1] = HALF[data[i + 1]];
    f[i + 2] = HALF[data[i + 2]];
    f[i + 3] = ONE;
  }
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, width, height, 0, gl.RGBA, gl.HALF_FLOAT, f);
}
