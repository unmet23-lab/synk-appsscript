// 궤도 04 3D 무대 — 외부 라이브러리 없이 WebGL로 그린다(안 되면 Canvas 2D로 물러선다)
// 관제실: 창밖 지구 곡선, 별빛, 회전하는 태양전지판, 구역별 격벽과 계기판
// 멀미 줄이기(experiences/synk-park/src/park.mjs의 vrComfort·snapTurn 패턴):
//   좌석 고정 시점, 30도 끊어 돌기 + 0.16초 검은 막 깜박임(BLINK), 진행자 중단 때 전체 검은 막(veil)

export const BLINK = 160;
export const SNAP_DEG = 30;
const D2R = Math.PI / 180;

// 구역마다 바라보는 방향(도)
export const ZONE_YAW = { orbit: 0, power: 90, oxygen: 180, comms: 270 };

// ───── 행렬(열 우선, WebGL 그대로)
const M = {
  ident: () => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]),
  mul(a, b) {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    }
    return o;
  },
  persp(fovy, aspect, near, far) {
    const f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far);
    return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0]);
  },
  rotY(a) { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]); },
  rotX(a) { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]); },
  rotZ(a) { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); },
  trans(x, y, z) { const m = M.ident(); m[12] = x; m[13] = y; m[14] = z; return m; },
};

const hex = (h) => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];

// ───── 모양 만들기: [x,y,z, nx,ny,nz, r,g,b] 9개씩
class Geo {
  constructor() { this.tri = []; this.lines = []; }
  quad(a, b, c, d, n, col) { for (const p of [a, b, c, a, c, d]) this.tri.push(...p, ...n, ...col); }
  line(a, b, col) { this.lines.push(...a, 0, 1, 0, ...col, ...b, 0, 1, 0, ...col); }
  box(cx, cy, cz, sx, sy, sz, col, edge) {
    const x0 = cx - sx / 2, x1 = cx + sx / 2, y0 = cy - sy / 2, y1 = cy + sy / 2, z0 = cz - sz / 2, z1 = cz + sz / 2;
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], col);
    this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], col);
    this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], col);
    this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], col);
    this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], col);
    this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], col);
    if (edge) {
      const v = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]];
      for (const [i, j] of [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]]) this.line(v[i], v[j], edge);
    }
  }
  cylinderX(cx, cy, cz, len, r, col, seg = 18) {
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
      const p = (a, x) => [x, cy + Math.cos(a) * r, cz + Math.sin(a) * r];
      const n = [0, Math.cos((a0 + a1) / 2), Math.sin((a0 + a1) / 2)];
      this.quad(p(a0, cx - len / 2), p(a1, cx - len / 2), p(a1, cx + len / 2), p(a0, cx + len / 2), n, col);
    }
  }
  sphere(r, segU, segV, colorAt) {
    const pt = (u, v) => {
      const th = (u / segU) * Math.PI * 2, ph = (v / segV) * Math.PI;
      const n = [Math.sin(ph) * Math.cos(th), Math.cos(ph), Math.sin(ph) * Math.sin(th)];
      return { p: n.map((x) => x * r), n };
    };
    for (let v = 0; v < segV; v++) for (let u = 0; u < segU; u++) {
      const a = pt(u, v), b = pt(u + 1, v), c = pt(u + 1, v + 1), d = pt(u, v + 1);
      const col = colorAt(a.n);
      for (const q of [a, b, c, a, c, d]) this.tri.push(...q.p, ...q.n, ...col);
    }
  }
}

// 작은 결정적 잡음(대륙과 구름 얼룩)
function noise3(x, y, z) {
  const s = Math.sin(x * 3.1 + y * 1.7) * Math.cos(z * 2.3 - x * 1.1) + Math.sin(y * 4.7 + z * 3.9) * 0.5 + Math.cos(x * 6.3 - z * 5.1 + y * 2.2) * 0.25;
  return s / 1.75;
}

const VS = `
attribute vec3 aPos; attribute vec3 aNor; attribute vec3 aCol;
uniform mat4 uProj, uView, uModel; uniform float uPoint;
varying vec3 vCol; varying vec3 vNor;
void main(){ vCol=aCol; vNor=mat3(uModel)*aNor; gl_Position=uProj*uView*uModel*vec4(aPos,1.0); gl_PointSize=uPoint; }`;
const FS = `
precision mediump float;
varying vec3 vCol; varying vec3 vNor;
uniform vec3 uSun; uniform float uLit; uniform float uAlpha;
void main(){ float d=max(dot(normalize(vNor),uSun),0.0); vec3 c=vCol*mix(1.0,0.22+0.95*d,uLit); gl_FragColor=vec4(c,uAlpha); }`;
const OVS = `attribute vec2 aPos; void main(){ gl_Position=vec4(aPos,0.0,1.0); }`;
const OFS = `precision mediump float; uniform vec4 uColor; void main(){ gl_FragColor=uColor; }`;

function compile(gl, vs, fs) {
  const mk = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
  const p = gl.createProgram();
  gl.attachShader(p, mk(gl.VERTEX_SHADER, vs)); gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  return p;
}

function upload(gl, arr) {
  const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(arr), gl.STATIC_DRAW);
  return { buf: b, count: arr.length / 9 };
}

// ───── 장면 내용
const INK = hex('#111111'), INK2 = hex('#1a1a1a'), LINE = hex('#5c5c5c'), WHITE = hex('#ffffff'), YEL = hex('#fed027'), RED = hex('#dc2626');

function buildEarth() {
  const g = new Geo();
  const ocean = hex('#1f4257'), land = hex('#4a5a3e'), cloud = hex('#e6e9ec');
  g.sphere(62.5, 96, 48, (n) => {
    const c = noise3(n[0] * 2, n[1] * 2, n[2] * 2), k = noise3(n[2] * 5 + 1, n[0] * 4, n[1] * 5);
    if (k > 0.55) return cloud;
    return c > 0.18 ? land : ocean;
  });
  return g;
}

function buildStars(count = 1400) {
  const arr = [];
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < count; i++) {
    const u = rnd() * 2 - 1, th = rnd() * Math.PI * 2, r = Math.sqrt(1 - u * u), b = 0.35 + rnd() * 0.65;
    arr.push(Math.cos(th) * r * 300, u * 300, Math.sin(th) * r * 300, 0, 1, 0, b, b, b);
  }
  return arr;
}

function buildStationExterior(scale = 1) {
  // 바깥 구조물: 트러스와 모듈(가운데), 태양전지판은 따로 돌린다
  const g = new Geo(), s = scale;
  g.box(0, 0, 0, 22 * s, 0.5 * s, 0.5 * s, hex('#3a3a3a'), LINE);
  g.cylinderX(0, 0, 0, 6 * s, 1.1 * s, hex('#d8d8d8'));
  g.cylinderX(-4.2 * s, 0, 0, 2.4 * s, 0.8 * s, hex('#bdbdbd'));
  g.cylinderX(4.2 * s, 0, 0, 2.4 * s, 0.8 * s, hex('#bdbdbd'));
  g.box(0, 1.5 * s, 0, 1.2 * s, 1.6 * s, 1.2 * s, hex('#cfcfcf'), LINE);
  return g;
}

function buildPanel(scale = 1) {
  const g = new Geo(), s = scale;
  for (const side of [-1, 1]) {
    g.box(0, side * 3.6 * s, 0, 2.6 * s, 6.2 * s, 0.06 * s, hex('#1c2530'), WHITE);
    for (let k = 1; k < 6; k++) { const y = side * (0.5 + k) * s; g.line([-1.3 * s, y, 0.04 * s], [1.3 * s, y, 0.04 * s], LINE); }
  }
  g.box(0, 0, 0, 0.3 * s, 1 * s, 0.3 * s, hex('#7a7a7a'));
  return g;
}

// 관제실 안: 팔각 격벽. 구역 방향 넷은 창, 사이 넷은 계기판 벽
function buildInterior() {
  const g = new Geo();
  const R = 3, H0 = -1.7, H1 = 1.8, WIN0 = -1.45, WIN1 = 1.25;
  for (let i = 0; i < 8; i++) {
    const a0 = ((i - 0.5) / 8) * Math.PI * 2, a1 = ((i + 0.5) / 8) * Math.PI * 2;
    const p = (a, y) => [Math.sin(a) * R, y, -Math.cos(a) * R];
    const n = [-Math.sin(i / 8 * Math.PI * 2), 0, Math.cos(i / 8 * Math.PI * 2)];
    const isWindow = i % 2 === 0;
    if (isWindow) {
      g.quad(p(a0, H0), p(a1, H0), p(a1, WIN0), p(a0, WIN0), n, INK);
      g.quad(p(a0, WIN1), p(a1, WIN1), p(a1, H1), p(a0, H1), n, INK);
      for (const y of [WIN0, WIN1]) g.line(p(a0, y), p(a1, y), WHITE);
      // 창 가운데 기준선(2단계에서 수평에 맞출 선)
      g.line(p(a0 + 0.08, 0.15), p(a1 - 0.08, 0.15), LINE);
    } else {
      g.quad(p(a0, H0), p(a1, H0), p(a1, H1), p(a0, H1), n, INK2);
      for (let k = 0; k < 4; k++) {
        const y = -0.6 + k * 0.42;
        g.line(p(a0 + 0.06, y), p(a1 - 0.06, y), LINE);
      }
    }
    g.line(p(a0, H0), p(a0, H1), LINE);
  }
  // 바닥과 천장 테두리, 앞 계기판 책상(구역마다)
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    const cx = s * 1.9, cz = -c * 1.9;
    const desk = new Geo();
    desk.box(0, -1.25, 0, 1.8, 0.12, 0.7, hex('#161616'), hex('#8a8a8a'));
    // 책상을 그 방향으로 돌려 붙인다
    const rot = (v) => [v[0] * c - v[2] * s + cx, v[1], v[0] * s + v[2] * c + cz];
    for (let k = 0; k < desk.tri.length; k += 9) { const q = rot(desk.tri.slice(k, k + 3)); g.tri.push(...q, desk.tri[k + 3], desk.tri[k + 4], desk.tri[k + 5], ...desk.tri.slice(k + 6, k + 9)); }
    for (let k = 0; k < desk.lines.length; k += 9) { const q = rot(desk.lines.slice(k, k + 3)); g.lines.push(...q, ...desk.lines.slice(k + 3, k + 9)); }
  }
  return g;
}

function buildAlarm() {
  // 비상 전력 표시줄(1단계 동안 깜박임)
  const g = new Geo();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    g.line([Math.sin(a - 0.3) * 2.95, 1.7, -Math.cos(a - 0.3) * 2.95], [Math.sin(a + 0.3) * 2.95, 1.7, -Math.cos(a + 0.3) * 2.95], RED);
  }
  return g;
}

function buildAccent() {
  // 지금 맡은 구역 계기판의 강조선(노랑은 강조에만)
  const g = new Geo();
  g.line([-0.9, -1.18, -1.55], [0.9, -1.18, -1.55], YEL);
  g.line([-0.9, -1.18, -2.25], [0.9, -1.18, -2.25], YEL);
  return g;
}

/**
 * @param {HTMLCanvasElement} canvas
 * @param {{ mode?: 'room'|'mini', transparent?: boolean, onXRChange?: (on:boolean)=>void, onSnap?: (deg:number)=>void }} opts
 */
export function createSpaceStage(canvas, opts = {}) {
  const mode = opts.mode || 'room';
  const transparent = Boolean(opts.transparent);
  const state = {
    yaw: 0, baseYaw: 0, stage: 1, veil: false, blinkUntil: 0, axes: null, lockout: false,
    xrSession: null, xrRef: null, running: true, t0: performance.now(), spin: 0,
    // 미니어처를 손가락·마우스로 끌어 돌린 각도(라디안). 동작 줄이기 설정이면 자동 회전은 멈추고 이 각도만 쓴다.
    spinOffset: 0, reduceMotion: prefersReducedMotion(),
    // 미니어처가 들어갈 빈 자리(캔버스 기준 비율 0~1). 안내 카드가 가리지 않는 곳만 화면이 알려 준다
    frame: null, frameNow: null,
  };
  let gl = null;
  try {
    gl = canvas.getContext('webgl', { antialias: true, alpha: transparent, premultipliedAlpha: false, xrCompatible: true });
  } catch { gl = null; }

  if (!gl) return createFallback2D(canvas, state, opts);

  const prog = compile(gl, VS, FS), oprog = compile(gl, OVS, OFS);
  const loc = {
    aPos: gl.getAttribLocation(prog, 'aPos'), aNor: gl.getAttribLocation(prog, 'aNor'), aCol: gl.getAttribLocation(prog, 'aCol'),
    uProj: gl.getUniformLocation(prog, 'uProj'), uView: gl.getUniformLocation(prog, 'uView'), uModel: gl.getUniformLocation(prog, 'uModel'),
    uPoint: gl.getUniformLocation(prog, 'uPoint'), uSun: gl.getUniformLocation(prog, 'uSun'), uLit: gl.getUniformLocation(prog, 'uLit'), uAlpha: gl.getUniformLocation(prog, 'uAlpha'),
    oPos: gl.getAttribLocation(oprog, 'aPos'), oColor: gl.getUniformLocation(oprog, 'uColor'),
  };
  const quadBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]), gl.STATIC_DRAW);

  const meshes = {};
  const put = (name, geo) => { meshes[name] = { tri: geo.tri.length ? upload(gl, geo.tri) : null, lines: geo.lines.length ? upload(gl, geo.lines) : null }; };
  meshes.stars = { points: upload(gl, buildStars()) };
  if (mode === 'room') {
    put('earth', buildEarth());
    put('station', buildStationExterior(1));
    put('panel', buildPanel(1));
    put('interior', buildInterior());
    put('alarm', buildAlarm());
    put('accent', buildAccent());
  } else {
    put('station', buildStationExterior(0.08));
    put('panel', buildPanel(0.08));
    const e = new Geo();
    e.sphere(0.55, 48, 24, (n) => (noise3(n[0] * 2, n[1] * 2, n[2] * 2) > 0.18 ? hex('#2b3527') : hex('#10202b')));
    put('earth', e);
  }

  function bindMesh(b) {
    gl.bindBuffer(gl.ARRAY_BUFFER, b.buf);
    gl.enableVertexAttribArray(loc.aPos); gl.vertexAttribPointer(loc.aPos, 3, gl.FLOAT, false, 36, 0);
    gl.enableVertexAttribArray(loc.aNor); gl.vertexAttribPointer(loc.aNor, 3, gl.FLOAT, false, 36, 12);
    gl.enableVertexAttribArray(loc.aCol); gl.vertexAttribPointer(loc.aCol, 3, gl.FLOAT, false, 36, 24);
  }
  function draw(name, model, { lit = 1, alpha = 1, point = 1.6 } = {}) {
    const m = meshes[name]; if (!m) return;
    gl.uniformMatrix4fv(loc.uModel, false, model);
    gl.uniform1f(loc.uAlpha, alpha);
    if (m.tri) { gl.uniform1f(loc.uLit, lit); bindMesh(m.tri); gl.drawArrays(gl.TRIANGLES, 0, m.tri.count); }
    if (m.lines) { gl.uniform1f(loc.uLit, 0); bindMesh(m.lines); gl.drawArrays(gl.LINES, 0, m.lines.count); }
    if (m.points) { gl.uniform1f(loc.uLit, 0); gl.uniform1f(loc.uPoint, point); bindMesh(m.points); gl.drawArrays(gl.POINTS, 0, m.points.count); }
  }
  function overlay(alpha) {
    if (alpha <= 0.004) return;
    gl.useProgram(oprog);
    gl.disable(gl.DEPTH_TEST);
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
    gl.enableVertexAttribArray(loc.oPos); gl.vertexAttribPointer(loc.oPos, 2, gl.FLOAT, false, 8, 0);
    gl.uniform4f(loc.oColor, 10 / 255, 10 / 255, 10 / 255, Math.min(1, alpha));
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.enable(gl.DEPTH_TEST);
  }

  // 한 눈(또는 화면) 몫을 그린다. view는 머리 자세를 뺀 보기 행렬
  function drawScene(proj, view, now) {
    const t = (now - state.t0) / 1000;
    gl.useProgram(prog);
    gl.uniformMatrix4fv(loc.uProj, false, proj);
    gl.uniform3f(loc.uSun, 0.62, 0.45, -0.64);
    if (mode === 'room') {
      // 세상을 머리 둘레로 돌린다(snap turn)
      const world = M.mul(view, M.rotY((state.yaw + state.baseYaw) * D2R));
      gl.uniformMatrix4fv(loc.uView, false, world);
      // 2단계: 기준선이 수평에 닿을 때까지 창밖이 기울어 보인다(궤도실만 수치를 본다)
      const ax = state.axes || { pitch: 0, yaw: 0, roll: 0 };
      const tilt = state.stage === 2 ? M.mul(M.rotZ(ax.roll * 0.4 * D2R), M.rotX(ax.pitch * 0.3 * D2R)) : M.ident();
      const outside = M.mul(tilt, M.rotY((state.stage === 2 ? ax.yaw * 0.3 : 0) * D2R));
      draw('stars', M.mul(outside, M.rotY(t * 0.004)), { point: 1.5 });
      draw('earth', M.mul(outside, M.mul(M.trans(0, -63.2, 0), M.mul(M.rotX(0.25), M.rotY(t * 0.012)))), { lit: 1 });
      const st = M.mul(outside, M.mul(M.trans(9, 3.2, -24), M.rotY(0.5)));
      draw('station', st, { lit: 1 });
      const spin = state.stage === 1 ? t * 0.05 : t * 0.35;
      for (const x of [-8.5, 8.5]) draw('panel', M.mul(st, M.mul(M.trans(x, 0, 0), M.rotX(spin))), { lit: 1 });
      gl.clear(gl.DEPTH_BUFFER_BIT); // 실내는 늘 바깥 위에
      draw('interior', M.ident(), { lit: 0.35 });
      draw('accent', M.rotY(-state.baseYaw * D2R), { lit: 0 });
      if (state.stage === 1 && (state.lockout || Math.floor(t * 2) % 2 === 0)) draw('alarm', M.ident(), { lit: 0 });
    } else {
      gl.uniformMatrix4fv(loc.uView, false, view);
      draw('stars', M.rotY(t * 0.01), { point: 1.3 });
      const auto = state.reduceMotion ? 0 : t * 0.45;
      const base = M.mul(M.trans(0, 0, 0), M.mul(M.rotX(0.35), M.rotY(auto + state.spinOffset)));
      draw('station', base, { lit: 1 });
      const still = state.reduceMotion ? 0 : 1;
      for (const x of [-0.68, 0.68]) draw('panel', M.mul(base, M.mul(M.trans(x, 0, 0), M.rotX(t * 0.6 * still))), { lit: 1 });
      draw('earth', M.mul(M.trans(0, -1.6, -1.2), M.rotY(t * 0.05 * still)), { lit: 1 });
    }
    // 멀미 막: 0.16초 깜박임, 진행자 중단은 완전히 덮는다
    const blink = now < state.blinkUntil ? ((state.blinkUntil - now) / BLINK) * 0.85 : 0;
    overlay(state.veil ? 1 : blink);
  }

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.round(canvas.clientWidth * dpr)), h = Math.max(1, Math.round(canvas.clientHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  }

  // AR 미니어처: 세로로 좁은 휴대폰(390×844 등)에서는 양쪽 태양전지판까지 다 들어오게 뒤로 물리고,
  // 아래 브리핑 카드에 가리지 않게 정거장을 화면 위쪽 가운데로 올린다
  function miniView(aspect) {
    if (state.frame) {
      // 알려 준 빈 자리 한가운데에, 태양전지판 끝까지 다 들어오는 거리로 놓는다. 카드 높이가 바뀌면 부드럽게 따라간다
      const to = state.frame, cur = state.frameNow || { ...to }, k = state.reduceMotion ? 1 : 0.14;
      for (const key of ['x', 'y', 'w', 'h']) cur[key] += (to[key] - cur[key]) * k;
      state.frameNow = cur;
      const tan = Math.tan(21 * D2R);
      const dist = Math.max(3, 1.02 / (tan * aspect * cur.w), 0.8 / (tan * cur.h));
      return M.trans((2 * (cur.x + cur.w / 2) - 1) * dist * tan * aspect, (1 - 2 * (cur.y + cur.h / 2)) * dist * tan, -dist);
    }
    if (aspect >= 1) return M.trans(0, -0.1, -3.4);
    const dist = 3.4 / Math.max(aspect, 0.45);
    const halfH = dist * Math.tan(21 * D2R); // 세로 시야 42°의 절반
    return M.trans(0, halfH * 0.22, -dist);
  }

  function frame2D(now) {
    if (!state.running) return;
    if (!state.xrSession) {
      resize();
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.enable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.clearColor(10 / 255, 10 / 255, 10 / 255, transparent ? 0 : 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      const aspect = canvas.width / canvas.height;
      const proj = M.persp((mode === 'room' ? 64 : 42) * D2R, aspect, 0.05, 600);
      drawScene(proj, mode === 'room' ? M.rotX(0.2) : miniView(aspect), now);
      requestAnimationFrame(frame2D);
    }
  }
  requestAnimationFrame(frame2D);

  // ───── WebXR immersive-vr
  const turnLatch = new WeakMap();
  function xrFrame(now, frame) {
    const session = frame.session;
    session.requestAnimationFrame(xrFrame);
    for (const src of session.inputSources) {
      const gp = src.gamepad; if (!gp || !gp.axes || !gp.axes.length) continue;
      const x = gp.axes.length >= 4 ? gp.axes[2] : gp.axes[0], held = turnLatch.get(src) === true;
      if (!held && Math.abs(x) > 0.7) { turnLatch.set(src, true); api.snapTurn(x > 0 ? SNAP_DEG : -SNAP_DEG); }
      else if (held && Math.abs(x) < 0.3) turnLatch.set(src, false);
    }
    const pose = frame.getViewerPose(state.xrRef);
    const layer = session.renderState.baseLayer;
    gl.bindFramebuffer(gl.FRAMEBUFFER, layer.framebuffer);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.clearColor(10 / 255, 10 / 255, 10 / 255, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    if (!pose) return;
    for (const v of pose.views) {
      const vp = layer.getViewport(v);
      gl.viewport(vp.x, vp.y, vp.width, vp.height);
      drawScene(v.projectionMatrix, v.transform.inverse.matrix, performance.now());
    }
  }

  const api = {
    gl,
    kind: 'webgl',
    setZone(zone) { state.baseYaw = ZONE_YAW[zone] ?? 0; state.yaw = 0; },
    setStage(n) { state.stage = n; },
    setAxes(a) { state.axes = a ? { ...a } : null; },
    setLockout(on) { state.lockout = Boolean(on); },
    setVeil(on) { state.veil = Boolean(on); },
    snapTurn(deg) {
      state.blinkUntil = performance.now() + BLINK;
      state.yaw = (state.yaw + deg + 360) % 360;
      opts.onSnap?.(deg);
      return state.yaw;
    },
    get yaw() { return state.yaw; },
    setFrame(f) { state.frame = f && f.w > 0.05 && f.h > 0.05 ? { ...f } : null; },
    ...spinControls(state),
    async xrSupported() {
      try { return Boolean(navigator.xr && await navigator.xr.isSessionSupported('immersive-vr')); } catch { return false; }
    },
    async enterVR() {
      if (state.xrSession) { await state.xrSession.end(); return false; }
      if (!navigator.xr) throw new Error('no-webxr');
      const session = await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor'] });
      await gl.makeXRCompatible?.();
      session.updateRenderState({ baseLayer: new XRWebGLLayer(session, gl) });
      state.xrRef = await session.requestReferenceSpace('local');
      state.xrSession = session;
      opts.onXRChange?.(true);
      session.addEventListener('end', () => {
        state.xrSession = null; state.blinkUntil = 0;
        opts.onXRChange?.(false);
        requestAnimationFrame(frame2D);
      });
      session.requestAnimationFrame(xrFrame);
      return true;
    },
    dispose() { state.running = false; state.xrSession?.end().catch(() => {}); },
  };
  return api;
}

function prefersReducedMotion() {
  try { return Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches); } catch { return false; }
}

// 미니어처 손 돌리기: 끈 만큼 각도를 더하거나(addYaw, 도) 정해 둔다(setSpinOffset, 라디안)
function spinControls(state) {
  return {
    setSpinOffset(rad) { if (Number.isFinite(rad)) state.spinOffset = rad % (Math.PI * 2); return state.spinOffset; },
    addYaw(deg) { if (Number.isFinite(deg)) state.spinOffset = (state.spinOffset + deg * D2R) % (Math.PI * 2); return state.spinOffset; },
  };
}

// WebGL이 없는 기기: 같은 장면을 평면으로 줄여 그린다
function createFallback2D(canvas, state, opts) {
  const ctx = canvas.getContext('2d');
  const stars = Array.from({ length: 260 }, (_, i) => [((i * 97) % 1000) / 1000, ((i * 61) % 1000) / 1000, 0.3 + ((i * 13) % 70) / 100]);
  function frame(now) {
    if (!state.running) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = canvas.width = Math.max(1, canvas.clientWidth * dpr), h = canvas.height = Math.max(1, canvas.clientHeight * dpr);
    if (!opts.transparent) { ctx.fillStyle = '#0a0a0a'; ctx.fillRect(0, 0, w, h); } else ctx.clearRect(0, 0, w, h);
    const shift = ((state.yaw + state.baseYaw) / 360 + state.spinOffset / (Math.PI * 2)) * w;
    for (const [x, y, b] of stars) { ctx.fillStyle = `rgba(255,255,255,${b})`; ctx.fillRect(((x * w - shift) % w + w) % w, y * h * 0.7, 1.5 * dpr, 1.5 * dpr); }
    ctx.fillStyle = '#10202b'; ctx.beginPath(); ctx.ellipse(w / 2, h * 1.9, w * 1.1, h * 1.15, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.5)'; ctx.lineWidth = dpr; ctx.stroke();
    const t = (now - state.t0) / 1000;
    ctx.save(); ctx.translate(w * 0.68, h * 0.3); ctx.strokeStyle = '#fff';
    ctx.strokeRect(-60 * dpr, -3 * dpr, 120 * dpr, 6 * dpr);
    for (const s of [-1, 1]) { ctx.save(); ctx.translate(s * 70 * dpr, 0); ctx.scale(1, Math.cos((state.reduceMotion ? 0 : t * 0.4) + state.spinOffset)); ctx.fillStyle = '#1c2530'; ctx.fillRect(-12 * dpr, -40 * dpr, 24 * dpr, 80 * dpr); ctx.strokeRect(-12 * dpr, -40 * dpr, 24 * dpr, 80 * dpr); ctx.restore(); }
    ctx.restore();
    const blink = now < state.blinkUntil ? ((state.blinkUntil - now) / BLINK) * 0.85 : 0;
    const o = state.veil ? 1 : blink;
    if (o > 0) { ctx.fillStyle = `rgba(10,10,10,${o})`; ctx.fillRect(0, 0, w, h); }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  return {
    kind: '2d',
    setZone(zone) { state.baseYaw = ZONE_YAW[zone] ?? 0; state.yaw = 0; },
    setStage(n) { state.stage = n; }, setAxes() {}, setLockout() {},
    setVeil(on) { state.veil = Boolean(on); },
    snapTurn(deg) { state.blinkUntil = performance.now() + BLINK; state.yaw = (state.yaw + deg + 360) % 360; opts.onSnap?.(deg); return state.yaw; },
    get yaw() { return state.yaw; },
    ...spinControls(state),
    async xrSupported() { return false; },
    async enterVR() { throw new Error('no-webgl'); },
    dispose() { state.running = false; },
  };
}
