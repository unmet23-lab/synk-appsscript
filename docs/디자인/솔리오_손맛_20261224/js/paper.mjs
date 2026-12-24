/* 손에 들린 종이와 봉투. 종이는 늘어나지 않고 휘기만 한다: 원통으로 말리고, 가운데를 따라 접히고, 멀고 가까움이 생긴다.
   카드(DOM) 위의 투명한 판에 그린다. 자리의 단위는 화면의 점이다 */
import { openGL } from './gl.mjs';
import { clamp, mix, smooth } from './spring.mjs';

const NX = 20, NY = 40;

const VS = `layout(location=0) in vec2 q; layout(location=1) in vec4 at; layout(location=2) in vec3 nor; uniform vec2 res; out vec2 t; out vec3 n; out vec2 s;
void main(){ t = q; n = nor; s = at.xy; float w = at.w; gl_Position = vec4((at.x/res.x*2. - 1.)*w, (1. - at.y/res.y*2.)*w, -at.z*w, w); }`;
/* 빛은 왼쪽 위 창에서 온다. 뒷면에는 앞면의 글이 아주 옅게 비친다 */
const FS = `in vec2 t; in vec3 n; in vec2 s; out vec4 o;
uniform sampler2D full, bare, env; uniform vec4 look; uniform vec3 cut; uniform vec2 px; uniform vec3 tone; uniform float dpr;
// look: 단추가 남은 정도, 봉투가 된 정도, 밝기, 옆면
float hash(vec2 p){ p = fract(p*vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x*p.y); }
float soft(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3. - 2.*f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
void main(){
  bool front = gl_FrontFacing;
  vec4 a = mix(texture(bare, t), texture(full, t), look.x);
  vec3 paper = vec3(.992, .984, .965);
  if (!front) { float ink = 1. - dot(a.rgb/max(a.a, .001), vec3(.333)); a = vec4(paper*(.985 - .05*clamp(ink, 0., 1.)), 1.)*a.a; }
  // 접혀 겹친 겉장이 봉투의 뒷면이 된다. 아래 반쪽이 앞으로 넘어와 있으니 위아래를 뒤집어 읽는다
  if (look.y > .001) {
    vec2 e = front ? vec2(t.x, t.y*2.) : vec2(t.x, (1. - t.y)*2.);
    vec4 v = texture(env, clamp(e, 0., 1.));
    a = mix(a, v, look.y);
  }
  vec3 N = normalize(front ? n : -n), L = normalize(vec3(-.46, -.62, .82));
  float lam = max(dot(N, L), 0.)/L.z, off = clamp(1. - lam, -1., 1.);
  float lit = off > 0. ? 1. - .33*off*(1. - .42*off) : 1. - .05*off;   // 그늘진 쪽도 방의 빛을 되받아 아주 어두워지지 않는다
  if (!front) lit *= mix(mix(.90, 1.035, smoothstep(.5, .86, t.y)), 1., look.y)*(1. - .025*(t.x - .5));   // 뒷장: 금 쪽은 그늘지고 끝은 빛을 받는다
  vec3 warm = mix(vec3(1.), vec3(1.02, .985, .94), clamp(1. - lit, 0., 1.)*1.6);
  float grain = (soft(t*px*.55) - .5)*.018 + (hash(floor(t*px*1.4)) - .5)*.012;
  vec3 c = a.rgb*(lit + grain)*warm*look.z*tone*mix(1., .8, look.w);
  float keep = 1.;
  if (cut.x != 0. || cut.y != 0.) keep = 1. - smoothstep(-.6, .6, dot(s, cut.xy) + cut.z);
  o = vec4(c, a.a)*keep;
}`;

const VS_SHADE = `layout(location=0) in vec2 q; uniform vec4 box; uniform vec2 res; out vec2 p;
void main(){ p = mix(box.xy, box.zw, q); vec2 s = p/res*2. - 1.; gl_Position = vec4(s.x, -s.y, 0., 1.); }`;
/* 둥근 네모의 번진 그늘 */
const FS_SHADE = `in vec2 p; out vec4 o; uniform vec4 at; uniform vec4 turn; uniform vec3 ink;
vec2 erf2(vec2 x){ vec2 s = sign(x), a = abs(x); x = 1. + (.278393 + (.230389 + .078108*(a*a))*a)*a; x *= x; return s - s/(x*x); }
void main(){ vec2 d = p - at.xy; d = vec2(d.x*turn.x + d.y*turn.y, -d.x*turn.y + d.y*turn.x); vec2 h = at.zw; float s = turn.z*1.41421;
  vec2 a = erf2((d + h)/s), b = erf2((d - h)/s); float v = .25*(a.x - b.x)*(a.y - b.y); o = vec4(ink*v*turn.w, v*turn.w); }`;

export function createPaper(canvas, pics) {
  const G = openGL(canvas, { antialias: true, depth: true }), { gl } = G;
  gl.frontFace(gl.CW);   // 화면의 y가 아래로 가므로 앞면은 시계 방향이다
  const P = G.program(VS, FS), S = G.program(VS_SHADE, FS_SHADE), one = G.grid(1, 1);
  const env = G.texture(pics.letter, { sharp: true });
  const N = (NX + 1) * (NY + 1), pos = new Float32Array(N * 4), nor = new Float32Array(N * 3), xyz = new Float32Array(N * 3);
  const mesh = G.grid(NX, NY);
  gl.bindVertexArray(mesh.vao);
  const bufs = [pos, nor].map((arr, i) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, arr, gl.DYNAMIC_DRAW); gl.enableVertexAttribArray(i + 1); gl.vertexAttribPointer(i + 1, i ? 3 : 4, gl.FLOAT, false, 0, 0); return b; });
  gl.bindVertexArray(null);
  let W = 1, H = 1, DPR = 1;

  /* L: 종이 한 장
     x, y        쥔 점이 놓인 화면의 자리          gu, gv   쥔 점(0~1, 펼친 종이에서)
     w, h        펼친 크기                        s        크기
     fold        접힌 각(0~1, 1이면 반으로 접힘)     kx, ky   말린 정도와 방향(1/점)
     spin        종이 위에서 돈 각, rx ry 기운 각, roll 화면에서 돈 각     deep  멀고 가까움의 세기
     wave, wt    펄럭임 */
  function shape(L) {
    const { w, h, s } = L, phi = L.fold * Math.PI * 0.994, crease = Math.max(0.0001, h * 0.028);
    const cs = Math.cos(L.spin || 0), sn = Math.sin(L.spin || 0), cx = Math.cos(L.rx), sx = Math.sin(L.rx), cy = Math.cos(L.ry), sy = Math.sin(L.ry), cr = Math.cos(L.roll), sr = Math.sin(L.roll);
    const k = Math.hypot(L.kx, L.ky), ux = k > 1e-7 ? L.kx / k : 1, uy = k > 1e-7 ? L.ky / k : 0, D = L.deep || 1500;
    const ga = L.gu * w, gb = L.gv * h, mid = h / 2;
    const foldAt = b => {   // 아래 반쪽이 가운데 금을 따라 보는 쪽으로 넘어온다. 금은 살짝 둥글다
      const d = b - (mid - crease / 2);
      if (phi < 1e-4 || d <= 0) return [b, 0];
      const r = crease / phi, q = Math.min(d, crease) / r, rest = Math.max(0, d - crease);
      return [mid - crease / 2 + r * Math.sin(q) + rest * Math.cos(phi), r * (1 - Math.cos(q)) + rest * Math.sin(phi)];
    };
    const [g0, gz] = foldAt(gb);
    let o = 0, minx = 1e9, miny = 1e9, maxx = -1e9, maxy = -1e9;
    for (let j = 0; j <= NY; j++) {
      const [fb, fz] = foldAt((j / NY) * h);
      for (let i = 0; i <= NX; i++, o++) {
        let a = (i / NX) * w - ga, b = fb - g0, z = fz - gz;
        const along = a * ux + b * uy, side = -a * uy + b * ux;
        if (L.wave) z += L.wave * Math.sin(along * 0.0135 - L.wt) * smooth(0, 260, Math.abs(along));
        if (k > 1e-7) { const q = clamp(along * k, -2.4, 2.4), r = 1 / k, l = (r + z) * Math.sin(q); z = (r + z) * Math.cos(q) - r; a = l * ux - side * uy; b = l * uy + side * ux; }
        a *= s; b *= s; z *= s;
        let x = a * cs - b * sn, y = a * sn + b * cs;
        let x2 = x * cy + z * sy, z2 = -x * sy + z * cy;
        let y2 = y * cx - z2 * sx, z3 = y * sx + z2 * cx;
        x = x2 * cr - y2 * sr; y = x2 * sr + y2 * cr;
        const p = 1 - z3 / D;
        xyz[o * 3] = x; xyz[o * 3 + 1] = y; xyz[o * 3 + 2] = z3;
        const X = L.x + x / p, Y = L.y + y / p;
        pos[o * 4] = X; pos[o * 4 + 1] = Y; pos[o * 4 + 2] = clamp(z3 / 3000, -0.95, 0.95); pos[o * 4 + 3] = p;
        if (X < minx) minx = X; if (X > maxx) maxx = X; if (Y < miny) miny = Y; if (Y > maxy) maxy = Y;
      }
    }
    const row = NX + 1;
    for (let j = 0, q = 0; j <= NY; j++) for (let i = 0; i <= NX; i++, q++) {
      const l = (i ? q - 1 : q) * 3, r = (i < NX ? q + 1 : q) * 3, u = (j ? q - row : q) * 3, d = (j < NY ? q + row : q) * 3;
      const ax = xyz[r] - xyz[l], ay = xyz[r + 1] - xyz[l + 1], az = xyz[r + 2] - xyz[l + 2], bx = xyz[d] - xyz[u], by = xyz[d + 1] - xyz[u + 1], bz = xyz[d + 2] - xyz[u + 2];
      let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
      const m = Math.hypot(nx, ny, nz) || 1;
      nor[q * 3] = nx / m; nor[q * 3 + 1] = ny / m; nor[q * 3 + 2] = nz / m;
    }
    const at = (i, j) => { const q = (j * row + i) * 4; return [pos[q], pos[q + 1]]; };
    const lower = L.fold > 0.5 ? 0 : NY, midRow = NY / 2;   // 접힌 뒤에는 금이 아랫변이다
    return { box: [minx, miny, maxx, maxy], tl: at(0, 0), tr: at(NX, 0), bl: at(0, L.fold > 0.5 ? midRow : lower), br: at(NX, L.fold > 0.5 ? midRow : lower) };
  }

  function shade(q, L) {
    const { tl, tr, bl, br } = q, c = [(tl[0] + tr[0] + bl[0] + br[0]) / 4, (tl[1] + tr[1] + bl[1] + br[1]) / 4];
    const w = Math.hypot(tr[0] - tl[0], tr[1] - tl[1]) / 2, h = Math.hypot(bl[0] - tl[0], bl[1] - tl[1]) / 2, t = Math.atan2(tr[1] - tl[1] + br[1] - bl[1], tr[0] - tl[0] + br[0] - bl[0]);
    const up = L.up, blur = mix(24, 34, up) * mix(0.32, 1, clamp(L.s)), drop = mix(18, 44, up) * mix(0.3, 1, clamp(L.s)), dx = mix(0, 12, up) * L.s;
    const m = Math.max(w, h) + blur * 3.2, at = [c[0] + dx, c[1] + drop];
    S.use({ res: [W, H], box: [at[0] - m, at[1] - m, at[0] + m, at[1] + m], at: [at[0], at[1], Math.max(2, w - 2), Math.max(1, h - 2)], turn: [Math.cos(t), Math.sin(t), blur, L.shade * mix(0.27, 0.25, up)], ink: [0.196, 0.141, 0.086] });
    one.draw();
  }

  const tex = {};
  return {
    env,
    size(w, h, dpr) { W = w; H = h; DPR = dpr; G.size(w, h, dpr); },
    /* 카드 한 장의 그림(단추까지, 글만)을 담아 둔다 */
    keep(id, full, bare) { const t = tex[id] || {}; tex[id] = { full: G.texture(full, { sharp: true, into: t.full }), bare: G.texture(bare, { sharp: true, into: t.bare }) }; },
    clear() { gl.viewport(0, 0, canvas.width, canvas.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); },
    draw(L) {
      const q = shape(L);
      if (L.shade > 0.004) { gl.disable(gl.DEPTH_TEST); shade(q, L); }
      gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.bindBuffer(gl.ARRAY_BUFFER, bufs[0]); gl.bufferSubData(gl.ARRAY_BUFFER, 0, pos);
      gl.bindBuffer(gl.ARRAY_BUFFER, bufs[1]); gl.bufferSubData(gl.ARRAY_BUFFER, 0, nor);
      const t = tex[L.id], base = { res: [W, H], full: t.full, bare: t.bare, env, cut: L.cut || [0, 0, 0], px: [L.w, L.h], tone: L.tone || [1, 1, 1], dpr: DPR };
      /* 봉투의 두께: 같은 그물을 몇 점 아래에 어둡게 한 번 더 */
      if (L.env > 0.4 && L.thick > 0.05) {
        for (const d of [1, 0.5]) {
          const by = L.thick * d;
          for (let i = 0; i < N; i++) { pos[i * 4 + 1] += by; pos[i * 4 + 2] -= 0.002; }
          gl.bindBuffer(gl.ARRAY_BUFFER, bufs[0]); gl.bufferSubData(gl.ARRAY_BUFFER, 0, pos);
          P.use({ ...base, look: [L.ui, L.env, L.light ?? 1, 1] });
          mesh.draw();
          for (let i = 0; i < N; i++) { pos[i * 4 + 1] -= by; pos[i * 4 + 2] += 0.002; }
        }
        gl.bindBuffer(gl.ARRAY_BUFFER, bufs[0]); gl.bufferSubData(gl.ARRAY_BUFFER, 0, pos);
      }
      P.use({ ...base, look: [L.ui, L.env, L.light ?? 1, 0] });
      mesh.draw();
      gl.disable(gl.DEPTH_TEST);
      return q;
    },
  };
}
