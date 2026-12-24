/* 눕힌 렌즈와 링 셋. 빛과 재질은 블렌더로 구운 그림이고, 숫자는 화면 글꼴로 원통에 감아 얹는다.
 * 그래서 링이 몇 칸 사이 어디에 있어도 끊김 없이 돈다. 값은 0, 1, 2 …이고 사이 값도 된다. */

export const RINGS = {
  width: { from: 'aperture', gap: 25, marks: [.38, .29, .21, .14, .08] },
  time: { from: 'sweep', gap: 22.5, marks: ['2.6', '2.1', '1.7', '1.4', '1.1', '.9'] },
  mark: { from: 'peak', gap: 33.75, marks: ['full', 'half', 'none'] },
};
const NAMES = Object.keys(RINGS);
const TOP = 142, BOTTOM = -20;                       // 숫자를 펴 놓은 띠가 담는 각도(도)

const VS = `#version 300 es
in vec2 p; out vec2 v; void main(){ v = vec2(p.x*.5+.5, .5-p.y*.5); gl_Position = vec4(p,0,1); }`;
const FS = `#version 300 es
precision highp float;
in vec2 v; out vec4 o;
uniform sampler2D uLens, uWhite, uKnurl, uMask;
uniform vec4 uBox, uCam, uLook;                       // 보이는 구역(px) · yaw, dist, F, 기울기 없음 · cx, cy, zc, r
uniform vec2 uSize, uCell, uGrid;                     // 그림 크기 · 홈 판 칸 크기 · 칸 수
uniform vec3 uValue, uGap;                            // 링 셋의 값과 한 칸의 각도
uniform vec2 uNum[3], uKn[3]; uniform vec4 uPart[3]; uniform float uPartX[3], uCnt[3], uRk[3];
uniform float uPhases;
uniform vec2 uRes;
float lod(){ return max(0., log2(uBox.z/uRes.x)); }    // 조건문 안에서 읽는 그림은 줄인 단계를 정해 준다. 아이폰은 거기서 단계를 잘못 골라 점선을 낸다
const float PI = 3.14159265;
float hash(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
bool hit(vec2 px, float r, out float z, out float a){
  float sx = (px.x-uSize.x*.5)/uCam.z, sy = (uSize.y*.5-px.y)/uCam.z, c = cos(uCam.x), s = sin(uCam.x), D = uCam.y;
  vec3 d = vec3(sy, c*D-s*sx, -s*D-c*sx), q = vec3(uLook.y, -c*D, uLook.z-uLook.x+s*D);
  float A = dot(d.xy,d.xy), B = 2.*dot(q.xy,d.xy), C = dot(q.xy,q.xy)-r*r, k = B*B-4.*A*C;
  float t = (-B-sqrt(max(k,0.)))/(2.*A); vec3 p = q+t*d; z = p.z; a = atan(p.x,-p.y); return k >= 0.;
}
float knurl(vec2 px, int i, float f){
  vec2 cell = vec2(mod(f,uGrid.x), floor(f/uGrid.x));
  vec2 at = cell*uCell + vec2(uPartX[i],0.) + (px-uPart[i].xy);
  return textureLod(uKnurl, at/(uCell*uGrid), lod()).r;
}
void main(){
  vec2 px = uBox.xy + v*uBox.zw, uv = px/uSize;
  vec4 c = texture(uLens, uv); float z, a;
  for(int i=0;i<3;i++){
    if(hit(px, uRk[i]-.02, z, a) && z > uKn[i].x+.015 && z < uKn[i].y-.015){
      float turn = uGap[i]*uValue[i]/360.*uCnt[i], f = fract(turn)*uPhases, f0 = floor(f+1e-3), m = clamp(f-f0,0.,1.);
      c.rgb = vec3(mix(knurl(px,i,mod(f0,uPhases)), knurl(px,i,mod(f0+1.,uPhases)), m))*c.a;
    }
  }
  vec4 k = vec4(0); float on = 0., A = 0.; vec2 at = vec2(0); bool body = hit(px, uLook.w, z, a);
  for(int i=0;i<3;i++){
    float x = (uNum[i].y-z)/(uNum[i].y-uNum[i].x);
    float deg = degrees(a)+uGap[i]*uValue[i], y = (float(${TOP})-deg)/float(${TOP - BOTTOM});
    vec4 q = texture(uMask, vec2((float(i)+clamp(x,.004,.996))/3., clamp(y,0.,1.)));
    if(body && x > 0. && x < 1. && y > 0. && y < 1.){ k = q; on = 1.; A = a; at = vec2((float(i)+clamp(x,.004,.996))/3., y); }
  }
  float cut = texture(uMask, at+vec2(0.,.0011)).r - texture(uMask, at-vec2(0.,.0011)).r;        // 새긴 숫자: 윗변은 그늘, 아랫변은 빛
  if(on > 0.){
    float shade = textureLod(uWhite, uv, lod()).r, lit = mix(.42, 1., 1.-smoothstep(.10,.34,abs(A)));
    c.rgb = mix(c.rgb, vec3(shade)*lit*c.a, k.r);
    c.rgb += cut*.16*lit*c.a;
    c.rgb = mix(c.rgb, vec3(.996,.816,.153)*min(1.,shade*1.06)*lit*c.a, k.g);
  }
  // 옆에 놓인 사진과 같은 필름 알갱이
  float g = hash(floor(v*uRes)); c.rgb += (g-.5)*(.030+.030*smoothstep(0.,.35,c.r))*c.a*(1.-smoothstep(.75,.98,c.r));
  o = c;
}`;

const load = src => new Promise((ok, no) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => ok(i); i.onerror = () => no(new Error(src)); i.src = src; });

export class LensView {
  constructor(canvas, base = 'art/') { this.canvas = canvas; this.base = base; this.value = { width: 2, time: 2, mark: 1 }; }

  async ready() {
    const [spec, lens, white, knurl] = await Promise.all([fetch(`${this.base}lens.json`).then(r => r.json()), load(`${this.base}lens.webp`), load(`${this.base}white.webp`), load(`${this.base}knurl.webp`), document.fonts.load('600 80px "Inter Tight"', '2.8')]);
    this.spec = spec;
    const gl = this.gl = this.canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, preserveDrawingBuffer: true });
    if (!gl) throw new Error('webgl2');
    const p = this.p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(h)); gl.attachShader(p, h); }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    gl.useProgram(p);
    const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
    const tex = (unit, image, fmt, ifmt, premul) => {
      gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, !!premul);
      gl.texImage2D(gl.TEXTURE_2D, 0, ifmt, fmt, gl.UNSIGNED_BYTE, image); gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, w, gl.CLAMP_TO_EDGE);
      if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 4);
    };
    tex(0, lens, gl.RGBA, gl.RGBA8, true); tex(1, white, gl.RED, gl.R8); tex(2, knurl, gl.RED, gl.R8); tex(3, this.#marks(), gl.RGBA, gl.RGBA8);
    const at = {}; this.u = n => at[n] ??= gl.getUniformLocation(p, n);
    const R = NAMES.map(n => spec.rings[RINGS[n].from]), K = NAMES.map(n => spec.knurl.parts[RINGS[n].from]), F = spec.h / spec.view;
    ['uLens', 'uWhite', 'uKnurl', 'uMask'].forEach((n, i) => gl.uniform1i(this.u(n), i));
    gl.uniform4f(this.u('uCam'), spec.yaw, spec.dist, F, 0); gl.uniform4f(this.u('uLook'), spec.cx, spec.cy, spec.zc, R[0].r);
    gl.uniform2f(this.u('uSize'), spec.w, spec.h); gl.uniform2f(this.u('uCell'), spec.knurl.cw, spec.knurl.ch); gl.uniform2f(this.u('uGrid'), spec.knurl.cols, spec.knurl.rows);
    gl.uniform3f(this.u('uGap'), ...NAMES.map(n => RINGS[n].gap)); gl.uniform1f(this.u('uPhases'), spec.phases);
    gl.uniform2fv(this.u('uNum'), R.flatMap(r => r.num)); gl.uniform2fv(this.u('uKn'), R.flatMap(r => r.kn));
    gl.uniform4fv(this.u('uPart'), K.flatMap(k => [k.x, k.y, k.w, k.h])); gl.uniform1fv(this.u('uPartX'), K.map(k => k.ox));
    gl.uniform1fv(this.u('uCnt'), R.map(r => r.cnt)); gl.uniform1fv(this.u('uRk'), R.map(r => r.rk));
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const l = gl.getAttribLocation(p, 'p'); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 2, gl.FLOAT, false, 0, 0);
    return this;
  }

  /* 링 셋의 숫자를 펴서 한 장에 그린다. 빨강 칸은 흰 글씨, 초록 칸은 노란 표시 */
  #marks() {
    const S = 230, r = this.spec.rings.aperture.r, H = Math.round((TOP - BOTTOM) * Math.PI / 180 * r * S), W = 240;
    const c = document.createElement('canvas'); c.width = W * 3; c.height = H; const g = c.getContext('2d');
    g.fillStyle = '#000'; g.fillRect(0, 0, c.width, H); g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    NAMES.forEach((n, i) => {
      const { gap, marks } = RINGS[n], num = this.spec.rings[RINGS[n].from].num, cm = num[1] - num[0], sx = W / (cm * S);
      marks.forEach((m, j) => {
        g.save(); g.translate(W * (i + .5), (TOP - gap * j) / (TOP - BOTTOM) * H); g.scale(sx, 1);
        if (n === 'mark') {
          const q = .15 * S, white = m === 'none'; g.fillStyle = g.strokeStyle = white ? '#f00' : '#0f0'; g.lineWidth = .036 * S;
          g.beginPath(); g.arc(0, 0, q, 0, Math.PI * 2); g.stroke();
          if (m === 'full') g.fill();
          if (m === 'half') { g.beginPath(); g.arc(0, 0, q, Math.PI / 2, Math.PI * 1.5); g.fill(); }
        } else if (n === 'width') {                              // 폭은 숫자 대신 폭 그대로 새긴다: 두 금 사이가 또렷한 자리다
          const q = m * S, t = .115 * S; g.strokeStyle = '#f00'; g.lineWidth = .044 * S; g.beginPath(); for (const k of [-q, q]) { g.moveTo(k, -t); g.lineTo(k, t); } g.moveTo(-q, 0); g.lineTo(q, 0); g.stroke();
        } else {
          const px = (m.length > 2 ? .50 : .56) * S; g.font = `600 ${px}px "Inter Tight"`; g.letterSpacing = `${-.03 * px}px`; g.fillStyle = '#f00';
          g.fillText(m, -.015 * px, .364 * px);
        }
        g.restore();
      });
    });
    return c;
  }

  /* 링의 숫자 띠 가운데가 그림의 어디인지(0~1). 이름표를 맞춰 놓을 때 쓴다 */
  anchor(name, at = 'num', deg = 0) {
    const s = this.spec, R = s.rings[RINGS[name].from], z = (R[at][0] + R[at][1]) / 2, r = at === 'kn' ? R.rk : R.r, a = deg * Math.PI / 180;
    const x = r * Math.sin(a) - s.cy, y = -r * Math.cos(a), w = z - (s.zc - s.cx), c = Math.cos(s.yaw), n = Math.sin(s.yaw), k = s.dist / (s.dist + y * c - w * n), F = s.h / s.view;
    return { x: .5 + (-n * y - c * w) * k * F / s.w, y: .5 - x * k * F / s.h };
  }

  size(cssW, cssH, dpr = Math.min(2, devicePixelRatio || 1)) { this.canvas.width = Math.round(cssW * dpr); this.canvas.height = Math.round(cssH * dpr); this.due = 2; this.draw(); }

  set(value) { Object.assign(this.value, value); this.due = 2; this.draw(); }

  /* 바뀐 뒤 두 번 더 그린다. 한 번만 그린 그림을 다음 그림이 올 때까지 내보이지 않는 브라우저가 있다 */
  settle() { if (this.due > 0) { this.due -= 1; this.draw(); } }

  /* box: 그림에서 보일 구역(px). 안 주면 전부 */
  draw(box = this.box || [0, 0, this.spec.w, this.spec.h]) {
    const gl = this.gl; if (!gl) return; gl.useProgram(this.p); gl.viewport(0, 0, this.canvas.width, this.canvas.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform4f(this.u('uBox'), ...box); gl.uniform2f(this.u('uRes'), this.canvas.width, this.canvas.height); gl.uniform3f(this.u('uValue'), this.value.width, this.value.time, this.value.mark); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /* 링 하나를 새 값으로 돌린다. 마디에 걸리듯 빠르게 돌고 살짝 넘쳤다 멈춘다. click은 마디를 지날 때마다, 마지막은 true로 부른다 */
  turn(name, to, { ms = 560, click, calm = false } = {}) {
    const from = this.value[name], start = performance.now(); let notch = 0;
    this.turning = { ...this.turning, [name]: to };
    if (calm || from === to) { this.set({ [name]: to }); if (from !== to) click?.(true); return Promise.resolve(); }
    return new Promise(done => {
      const step = now => {
        if (this.turning[name] !== to) return done();                       // 도는 사이에 새 값이 오면 그쪽이 맡는다
        const t = Math.min(1, (now - start) / ms), s = 1.4, q = t - 1, e = 1 + (s + 1) * q * q * q + s * q * q;
        this.set({ [name]: from + (to - from) * e });
        const n = Math.floor(Math.min(e, 1) * 4 * Math.min(3, Math.abs(to - from)) + 1e-6), last = 4 * Math.min(3, Math.abs(to - from));
        if (n > notch) { notch = n; click?.(n >= last); }
        if (t < 1) requestAnimationFrame(step); else { this.set({ [name]: to }); done(); }
      };
      requestAnimationFrame(step);
    });
  }
}
