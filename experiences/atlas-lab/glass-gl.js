/* 구운 유리잔 다섯을 수위대로 그린다. 잔마다 41단계를 한 채널짜리 겹친 그림으로 올리고, 단계 사이는 우유 윗면을 맞춰 잇는다.
 * 줄기와 목표선은 그 자리에서 그린다. 좌표는 모두 구운 판(900×1200)의 점이다. */
const VS = `#version 300 es
in vec2 a; out vec2 p; uniform vec4 uQuad; uniform vec3 uPut; uniform vec2 uScreen;   // 판에서 그릴 네모, 화면에 놓을 자리(x, y, 배율), 화면 크기
void main(){ p = mix(uQuad.xy, uQuad.zw, a); vec2 s = (uPut.xy + p*uPut.z)/uScreen; gl_Position = vec4(s.x*2.-1., 1.-s.y*2., 0, 1); }`;

const FS = `#version 300 es
precision highp float; precision highp sampler2DArray; in vec2 p; out vec4 o;
uniform sampler2DArray uTex; uniform vec4 uBox;            // 겹친 그림이 판에서 차지하는 자리(왼쪽, 위, 폭, 높이)
uniform vec3 uLay;                                         // 아래 단계, 위 단계, 섞는 몫
uniform vec4 uSurf;                                        // 지금 윗면의 y, 아래 단계의 y, 위 단계의 y, 윗면 타원의 반높이
uniform vec4 uPour;                                        // 줄기 반폭, 줄기 꼬리 y, 줄기 머리 y, 시간
uniform vec4 uLine; uniform float uTick;                   // 목표선 y, 반폭, 앞으로 휜 높이, 진하기, 양옆 눈금이 뻗는 길이
uniform vec4 uBody;                                        // 줄기 결을 빌려 올 우유 몸통의 y, 반폭, 그 층, 줄기 위 끝이 스며드는 길이
uniform float uPx, uDim, uSeed;                            // 화면 한 점이 판에서 차지하는 몫, 밝기, 잡티
uniform vec2 uMirror;                                      // 탁자에 비친 모습이 시작하는 y와 스러지는 길이
const float CX = 450.;
/* 줄인 단계는 화면 한 점의 크기로 정한다(조금 또렷한 쪽으로). 네모의 가장자리에서 아이폰이 단계를 잘못 고르지 않는다 */
float at(float layer, vec2 q){ vec2 t = (q-uBox.xy)/uBox.zw; if(any(lessThan(t,vec2(0)))||any(greaterThan(t,vec2(1)))) return 0.; return textureLod(uTex, vec3(t, layer), max(0., log2(uPx*float(textureSize(uTex,0).x)/uBox.z)-.55)).r; }
float hash(vec2 q){ q = fract(q*vec2(123.34,456.21)); q += dot(q,q+45.32); return fract(q.x*q.y); }
void main(){
  float w = 1.-smoothstep(uSurf.w+8., uSurf.w+80., abs(p.y-uSurf.x));
  float g = mix(at(uLay.x, vec2(p.x, p.y+(uSurf.y-uSurf.x)*w)), at(uLay.y, vec2(p.x, p.y+(uSurf.z-uSurf.x)*w)), uLay.z);
  float veil = 0.;
  if(uPour.x > 0.){
    float d = uSurf.x-p.y, t = uPour.w;                    // 윗면에서 위로 얼마나 떨어졌나
    float r = uPour.x*(1.+.05*sin(p.y*.021-t*7.)+.035*sin(p.y*.057-t*13.))*(1.+.16*smoothstep(0.,900.,d)) + uPour.x*1.5*exp(-max(d,0.)/uPour.x*.9);
    float cx = CX+uPour.x*.16*sin(p.y*.008-t*3.1), x = (p.x-cx)/r, foot = uSurf.x+r*.13*sqrt(max(0.,1.-x*x));
    float cap = r*sqrt(max(0.,1.-x*x))*.9;
    float a = smoothstep(1.+uPx/r, 1.-uPx/r, abs(x))*smoothstep(uPx,-uPx, p.y-foot)*smoothstep(-uPx,uPx, p.y-uPour.y+cap)*smoothstep(uPx,-uPx, p.y-uPour.z-cap)*(uBody.w > 0. ? smoothstep(0., uBody.w, p.y-uPour.y) : 1.);
    float s = at(uBody.z, vec2(CX+clamp(x,-1.,1.)*uBody.y*.96, uBody.x))*(1.+.05*sin(p.y*.03-t*9.));
    float near = length(vec2((p.x-cx)/(uPour.x*4.6), (p.y-uSurf.x)/(uPour.x*.62)));
    g *= 1.-.12*exp(-near*near*1.4)*step(uSurf.x-uSurf.w, p.y)*step(uPour.y, uSurf.x)*smoothstep(uSurf.x-60., uSurf.x, uPour.z);
    veil = a; g = max(mix(g, s, a), at(0., p)*step(p.y, uSurf.x));   // 앞 유리의 빛은 줄기 앞에 남는다
  }
  if(uLine.w > 0.){
    float e = (p.x-CX)/uLine.y, y = uLine.x + (abs(e) < 1. ? uLine.z*sqrt(1.-e*e) : 0.);
    float slope = abs(e) < .985 ? uLine.z*abs(e)/sqrt(1.-e*e)/uLine.y : 0., half_ = max(1.5, uPx*.85);
    float on = smoothstep(half_+uPx, half_, abs(p.y-y)/sqrt(1.+slope*slope))*smoothstep(uLine.y+uTick+uPx, uLine.y+uTick, abs(p.x-CX))*(1.-smoothstep(uLine.y+1., uLine.y+2., abs(p.x-CX))*(1.-smoothstep(uLine.y+7., uLine.y+8., abs(p.x-CX))));
    g = mix(g, g > .42 ? .02 : 1., on*uLine.w*(1.-veil));    // 떨어지는 줄기 앞에서는 끊지 않는다
  }
  g *= 1.-smoothstep(0., 1., (p.y-uMirror.x)/uMirror.y);
  g = g*uDim + (hash(floor(gl_FragCoord.xy)+uSeed)-.5)*.012;
  o = vec4(vec3(max(g, .039)), 1);                         // 바탕은 순흑 #0a0a0a
}`;

/* 다 옮긴 그림은 바로 놓아 준다. 풀어 놓은 그림 한 장이 10MB쯤이다 */
const release = image => { image.onload = image.onerror = null; image.removeAttribute('src'); };

export class GlassView {
  constructor(canvas, spec, { base = 'art/' } = {}) {
    Object.assign(this, { canvas, spec, base, cups: new Map(), want: new Set(), era: 0, u: {} });
    this.gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' }); if (!this.gl) throw new Error('webgl2'); this.#setup();
  }

  #setup() {
    const gl = this.gl; if (gl.isContextLost()) return; const p = this.p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); gl.attachShader(p, s); }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p)); gl.useProgram(p);
    this.u = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i += 1) { const n = gl.getActiveUniform(p, i).name; this.u[n] = gl.getUniformLocation(p, n); }
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW); const a = gl.getAttribLocation(p, 'a'); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    gl.enable(gl.BLEND); gl.blendEquation(gl.MAX); gl.blendFunc(gl.ONE, gl.ONE);
  }

  /* 그림 판을 잃었다 되찾았을 때 처음부터 다시 준비한다. 다시 올려야 할 잔을 돌려준다 */
  revive() { this.era += 1; this.cups.clear(); this.#setup(); return [...this.want]; }
  /* 지금 그릴 수 있는 잔인지 */
  has(n) { return this.cups.has(n) && !this.gl.isContextLost(); }

  /* 잔 하나(1~5)를 올린다. 일곱 장씩 묶인 판을 풀어 한 채널로 담는다 */
  async add(n) {
    this.want.add(n); if (this.cups.has(n)) return this.cups.get(n); const c = this.spec.cups[n - 1], { N, per } = this.spec, gl = this.gl;
    const sheets = await Promise.all(Array.from({ length: Math.ceil(N / per) }, (_, s) => new Promise((ok, no) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => ok(i); i.onerror = no; i.src = `${this.base}cup${n}-${s}.webp`; })));
    if (this.cups.has(n)) return this.cups.get(n);
    const era = this.era, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 5, gl.R8, c.w, c.h, N); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, k, v);
    const cv = document.createElement('canvas'); cv.width = c.w; cv.height = c.h; const g = cv.getContext('2d', { willReadFrequently: true });
    const layer = i => { g.drawImage(sheets[Math.floor(i / per)], 0, (i % per) * c.h, c.w, c.h, 0, 0, c.w, c.h); const d = g.getImageData(0, 0, c.w, c.h).data, one = new Uint8Array(c.w * c.h); for (let j = 0, k = 0; j < one.length; j += 1, k += 4) one[j] = d[k]; return one; };
    for (let i = 0; i < N; i += 1) {
      const one = layer(i);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, c.w, c.h, 1, gl.RED, gl.UNSIGNED_BYTE, one); if (i % per === per - 1 || i === N - 1) { release(sheets[Math.floor(i / per)]); await new Promise(r => setTimeout(r)); if (era !== this.era) return this.add(n); }        // 올리는 사이에 그림 판이 새로 왔으면 처음부터 다시 올린다
    }
    if (this.cups.has(n) || !this.want.has(n)) { gl.deleteTexture(t); return this.cups.get(n); }
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); const cup = { ...c, t }; this.cups.set(n, cup); return cup;
  }

  /* 다른 놀이로 넘어가면 자리를 비워 준다. 잔 하나가 그래픽 메모리 20MB 남짓이다 */
  drop(n) { this.want.delete(n); const c = this.cups.get(n); if (c) { this.gl.deleteTexture(c.t); this.cups.delete(n); } }

  size(w, h, dpr = Math.min(2, devicePixelRatio || 1)) { this.dpr = dpr; const W = Math.round(w * dpr), H = Math.round(h * dpr); if (this.canvas.width !== W || this.canvas.height !== H) { this.canvas.width = W; this.canvas.height = H; } }
  clear() { const gl = this.gl; gl.viewport(0, 0, this.canvas.width, this.canvas.height); gl.clearColor(.039, .039, .039, 1); gl.clear(gl.COLOR_BUFFER_BIT); }

  /* 채운 몫(0~1)에서의 자리: [앞 테두리 y, 뒤 테두리 y, 옆 끝 y, 우유 반폭, 유리 반폭, 안쪽 넓이] */
  row(n, f) { const r = this.spec.cups[n - 1].rows, x = Math.min(1, Math.max(0, f)) * (r.length - 1), i = Math.min(r.length - 2, Math.floor(x)), k = x - i; return r[i].map((v, j) => v + (r[i + 1][j] - v) * k); }
  level(n, f) { const r = this.row(n, f); return (r[0] + r[1]) / 2; }

  /* x, foot: 잔 바닥 가운데를 놓을 화면 점(css), s: 배율, fill: 채운 몫, bob: 윗면의 출렁임(판의 점)
   * pour: { r, tail, head, time } 줄기, line: { at, alpha, tick } 목표선 */
  draw(n, { x, foot, s, fill, bob = 0, pour, line, dim = 1, seed = 0, mirror = 170 }) {
    if (!this.has(n)) return; const c = this.cups.get(n), gl = this.gl, u = this.u, { N, foot: FOOT } = this.spec, k = this.dpr;
    const W = c.span ?? c.w, v = Math.min(1, Math.max(0, fill)) * (N - 1), i = Math.max(fill > 0 ? 1 : 0, Math.min(N - 2, Math.floor(v))), mix = fill > 0 ? Math.max(0, v - i) : 0, ya = this.level(n, i / (N - 1)), yb = this.level(n, (i + 1) / (N - 1)), r = this.row(n, fill), y = (r[0] + r[1]) / 2 - bob;
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, c.t); const top = pour ? FOOT - foot / s - 4 : c.y, wide = line ? 70 : 0;
    gl.uniform4f(u.uQuad, c.x - wide, Math.min(top, c.y), c.x + W + wide, c.y + c.h); gl.uniform3f(u.uPut, (x - 450 * s) * k, (foot - FOOT * s) * k, s * k); gl.uniform2f(u.uScreen, this.canvas.width, this.canvas.height);
    gl.uniform4f(u.uBox, c.x, c.y, W, c.h); gl.uniform3f(u.uLay, fill > 0 ? i : 0, fill > 0 ? i + 1 : 0, mix); gl.uniform4f(u.uSurf, y, ya, yb, (r[0] - r[1]) / 2);
    if (pour) gl.uniform4f(u.uPour, pour.r, pour.tail, pour.head, pour.time % 1000); else gl.uniform4f(u.uPour, 0, 0, 0, 0);
    if (line) { const q = this.row(n, line.at); gl.uniform4f(u.uLine, (q[0] + q[1]) / 2, q[4], (q[0] - q[1]) / 2, line.alpha); gl.uniform1f(u.uTick, line.tick ?? 44); } else gl.uniform4f(u.uLine, 0, 1, 0, 0);
    const b = this.row(n, .5); gl.uniform4f(u.uBody, (b[0] + this.row(n, 0)[0]) / 2, this.row(n, .25)[3], N - 1, pour?.fade || 0); gl.uniform1f(u.uPx, 1 / (s * k)); gl.uniform1f(u.uDim, dim); gl.uniform1f(u.uSeed, seed % 61); gl.uniform2f(u.uMirror, FOOT + 34, mirror);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
}
