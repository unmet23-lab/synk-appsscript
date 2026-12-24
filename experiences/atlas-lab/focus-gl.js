/* 흑백 사진 한 장을 사람 층과 배경 층으로 나눠, 진짜 렌즈의 초점을 그린다.
 * 초점 자리 u는 사진마다 같은 자다: 카메라에 가까운 눈이 0, 앞쪽은 +, 귀는 -0.8 근처.
 * 흐림의 반지름 = |그 자리의 u - 초점 u| * k (사진 높이에 대한 몫). k가 조리개다.
 * 파일은 한 장에 넷이다: 사진, -a 사람이 덮는 몫, -d 사람 깊이(윤곽 밖까지 이어 채움), -b 사람을 지운 배경. */

const VS = `#version 300 es
in vec2 p; out vec2 v; void main(){ v = vec2(p.x*.5+.5, .5-p.y*.5); gl_Position = vec4(p,0,1); }`;
const LIGHT = `
float lin(float x){ return x*x*(.6+.4*x); }
float enc(float y){ float x = sqrt(max(y,0.)); for(int i=0;i<3;i++) x -= (x*x*(.6+.4*x)-y)/max(1.2*x+1.2*x*x,1e-3); return x; }`;

/* 불러올 때 한 번: 사진에서 배경이 비친 몫을 덜어 「사람의 빛, 덮는 몫, 깊이」를 한 장에 담는다 */
const PACK = `#version 300 es
precision highp float; in vec2 v; out vec4 o; uniform sampler2D uImg, uMat, uDep, uBack;${LIGHT}
void main(){ vec2 t = vec2(v.x, 1.-v.y); float a = smoothstep(.02, .98, texture(uMat,t).r), b = lin(texture(uBack,t).r);
  float f = clamp(lin(texture(uImg,t).r)-(1.-a)*b, 0., 1.)*smoothstep(0.,.05,a); o = vec4(sqrt(f), a, texture(uDep,t).r, 1); }`;

const COMMON = `#version 300 es
precision highp float; in vec2 v;
uniform sampler2D uMan, uBack; uniform vec4 uCrop; uniform vec3 uRange;       // 보이는 구역 · 벽 u, 사람 뒤끝 u, 사람 앞끝 u
uniform float uFocus, uK, uMax, uWall, uSlack;                                  // 초점, 조리개, 사람의 가장 큰 흐림, 배경의 흐림, 초점 앞뒤로 또렷한 두께
const vec2 ASP = vec2(4./3., 1.);
float coc(float e){ return min(max(abs(mix(uRange.y, uRange.z, e)-uFocus)-uSlack, 0.)*uK, uMax); }
float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }${LIGHT}
`;

/* 1단계: 작은 화면에 흐림을 모은다. 나와 같은 깊이거나 뒤에 있는 사람 빛, 내 앞에서 번져 와 나를 덮는 사람 빛, 배경을 따로 센다 */
const BLUR = COMMON + `
layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; uniform int uN; uniform float uLod, uLodB;
void main(){
  vec2 uv = uCrop.xy + v*uCrop.zw; vec4 c = texture(uMan, uv);
  float cc = coc(c.b), n = float(uN), R = uMax, turn = ign(gl_FragCoord.xy)*6.2831853;
  vec3 back = vec3(c.r*c.r, c.g, 1.)*.35; vec2 near = vec2(0);
  for(int i=0;i<uN;i++){
    float r = R*sqrt((float(i)+.5)/n), a = float(i)*2.39996323 + turn;
    vec4 q = textureLod(uMan, uv+vec2(cos(a),sin(a))*r*ASP, uLod); float cs = coc(q.b), front = smoothstep(.04,.14,q.b-c.b), f = q.r*q.r;
    f += pow(f,7.)*.45*smoothstep(.2,.7,cs/R);
    float w = smoothstep(r-R*.09, r+R*.03, cs)*front*R*R/(n*max(cs*cs, R*R*.004)), m = smoothstep(r-R*.09, r+R*.03, min(cs, cc*1.35))*(1.-front);
    near += vec2(f, q.g)*w; back += vec3(f, q.g, 1.)*m;
  }
  float cover = clamp(near.y*.95, 0., 1.);
  o0 = vec4(back.xy/back.z, near.x/max(near.y,1e-4)*cover, cover);
  float b = 0.; for(int i=0;i<28;i++){ float r = uWall*sqrt((float(i)+.5)/28.), a = float(i)*2.39996323 + turn; float s = lin(textureLod(uBack, uv+vec2(cos(a),sin(a))*r*ASP, uLodB).r); b += s+pow(s,7.)*.35*smoothstep(.004,.02,uWall); }
  o1 = vec4(b/28.);
}`;

/* 2단계: 또렷한 사람은 원본 그대로, 조금 흐린 곳은 그 자리에서, 많이 흐린 곳은 1단계에서 가져와 배경 위에 얹는다 */
const MIX = COMMON + `
out vec4 o; uniform sampler2D uB0, uB1; uniform float uT; uniform vec2 uRes, uBlurTexel;
float hash(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
void main(){
  vec2 uv = uCrop.xy + v*uCrop.zw, bv = vec2(v.x, 1.-v.y); float px = uCrop.w/uRes.y;      // 화면 한 점이 사진 높이에서 차지하는 몫
  vec4 c = texture(uMan, uv), b = vec4(0); float cc = coc(c.b), wall = 0.;
  for(int i=0;i<4;i++){ vec2 t = bv + uBlurTexel*vec2(i<2?-.75:.75, (i&1)==0?-.75:.75); b += texture(uB0,t)*.25; wall += texture(uB1,t).r*.25; }
  vec3 f = vec3(c.r*c.r, c.g, 1.);
  /* 조건문 안에서는 아이폰이 그림의 줄인 단계를 잘못 골라 점선이 낀다. 화면 한 점의 크기로 단계를 정해 준다 */
  if(cc > px*.4 && cc < px*6.){ float turn = ign(gl_FragCoord.xy+7.)*6.2831853, lod = max(0., log2(px*float(textureSize(uMan,0).y)));
    for(int i=0;i<10;i++){ float r = cc*sqrt((float(i)+.5)/10.), a = float(i)*2.39996323+turn; vec4 q = textureLod(uMan, uv+vec2(cos(a),sin(a))*r*ASP, lod); f += vec3(q.r*q.r, q.g, 1.)*(1.-smoothstep(.06,.15,abs(c.b-q.b))); } }
  vec2 man = mix(f.xy/f.z, b.xy, smoothstep(px*2.6, px*6., cc));
  wall = mix(lin(texture(uBack,uv).r), wall, smoothstep(px*.5, px*3., uWall));
  float y = man.x+(1.-man.y)*wall; y = y*(1.-b.a)+b.b; float g = enc(y);
  o = vec4(vec3(g+(hash(floor(v*uRes)+uT)-.5)*.034), 1);
}`;

const load = src => new Promise((ok, no) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.decoding = 'async'; i.onload = () => ok(i); i.onerror = () => no(new Error(src)); i.src = src; });

export class FocusView {
  constructor(canvas, { base = 'art/', scale = 1, detail = 1 } = {}) {
    Object.assign(this, { canvas, base, scale, detail, photos: new Map(), want: new Map(), samples: 72, blurH: 620, era: 0 });
    this.gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
    if (!this.gl) throw new Error('webgl2'); this.#setup();
  }

  #setup() {
    const gl = this.gl; if (gl.isContextLost()) return;
    this.half = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
    this.pack = this.#program(PACK); this.blur = this.#program(BLUR); this.mix = this.#program(MIX);
    this.vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.vb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    this.fb = gl.createFramebuffer(); this.ft = [gl.createTexture(), gl.createTexture()];
  }

  #program(fs) {
    const gl = this.gl, p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i += 1) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); }
    return { p, u, a: gl.getAttribLocation(p, 'p') };
  }

  #bind(unit, t) { const gl = this.gl; gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); }
  #fill(prog) { const gl = this.gl; gl.bindBuffer(gl.ARRAY_BUFFER, this.vb); gl.enableVertexAttribArray(prog.a); gl.vertexAttribPointer(prog.a, 2, gl.FLOAT, false, 0, 0); gl.drawArrays(gl.TRIANGLES, 0, 3); }
  #look(mip, wrap) { const gl = this.gl; for (const [k, x] of [[gl.TEXTURE_WRAP_S, wrap], [gl.TEXTURE_WRAP_T, wrap], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, x); if (mip) gl.generateMipmap(gl.TEXTURE_2D); }
  #gray(image, mip) { const gl = this.gl, t = gl.createTexture(); this.#bind(0, t); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, image); this.#look(mip, gl.MIRRORED_REPEAT); return t; }

  /* 그림 판을 잃었다 되찾았을 때 처음부터 다시 준비한다. 다시 올려야 할 사진을 돌려준다 */
  revive() { this.era += 1; this.photos.clear(); this.bw = 0; this.#setup(); if (this.room) this.buffer(...this.room); return [...this.want.values()]; }
  /* 지금 그릴 수 있는 사진인지 */
  has(k) { return this.photos.has(k) && !this.gl.isContextLost(); }

  async add(photo) {
    this.want.set(photo.k, photo); if (this.photos.has(photo.k)) return;
    const [img, mat, dep, back] = await Promise.all(['', '-a', '-d', '-b'].map(x => load(`${this.base}${photo.k}${x}.webp`))); if (this.photos.has(photo.k) || !this.want.has(photo.k)) return;
    const bh = back.naturalHeight, gl = this.gl, w = Math.round(img.naturalWidth * this.detail), h = Math.round(img.naturalHeight * this.detail), raw = [this.#gray(img), this.#gray(mat), this.#gray(dep), this.#gray(back, true)], man = gl.createTexture(), fb = gl.createFramebuffer();
    this.#bind(0, man); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); this.#look(false, gl.MIRRORED_REPEAT);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, man, 0); gl.viewport(0, 0, w, h);
    const { p, u } = this.pack; gl.useProgram(p); raw.forEach((t, i) => this.#bind(i, t)); ['uImg', 'uMat', 'uDep', 'uBack'].forEach((n, i) => gl.uniform1i(u[n], i)); this.#fill(this.pack);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(fb); this.#bind(0, man); this.#look(true, gl.MIRRORED_REPEAT); raw.slice(0, 3).forEach(t => gl.deleteTexture(t));
    for (const i of [img, mat, dep, back]) { i.onload = i.onerror = null; i.removeAttribute('src'); }      // 다 옮긴 그림은 바로 놓아 준다
    this.photos.set(photo.k, { photo, man, back: raw[3], w, h, bh });
  }

  /* 화면 크기에 맞춰 점 수를 정한다. 느린 기기에서는 scale을 낮춰 부른다 */
  size(cssW, cssH, dpr = Math.min(2, devicePixelRatio || 1)) {
    const k = dpr * this.scale, w = Math.max(2, Math.round(cssW * k)), h = Math.max(2, Math.round(cssH * k));
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; } this.k = k;
  }

  /* 다른 놀이로 넘어가면 자리를 비워 준다 */
  drop(k) { this.want.delete(k); const it = this.photos.get(k); if (it) { this.gl.deleteTexture(it.man); this.gl.deleteTexture(it.back); this.photos.delete(k); } }

  /* 흐림을 모아 두는 작은 판. 그릴 칸의 크기에 맞춘다 */
  buffer(w, h) {
    const bh = Math.max(2, Math.min(this.blurH, Math.round(h * .5))), bw = Math.max(2, Math.round(bh * w / h));
    this.room = [w, h]; if (this.bw === bw && this.bh === bh) return; const gl = this.gl; this.bw = bw; this.bh = bh;
    this.ft.forEach((t, i) => {
      this.#bind(0, t); gl.texImage2D(gl.TEXTURE_2D, 0, this.half ? gl.RGBA16F : gl.RGBA8, bw, bh, 0, gl.RGBA, this.half ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null); this.#look(false, gl.CLAMP_TO_EDGE);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0);
    });
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  /* 사진에서 보일 구역. 얼굴 가운데(cx)를 지키고, 위아래가 잘리면 눈이 위에서 5분의 2쯤에 오게 한다 */
  crop(photo, { zoom = 1, dx = 0, dy = 0, ratio = this.canvas.width / this.canvas.height } = {}) {
    const pic = 3 / 4, clamp = (x, m) => Math.min(m, Math.max(0, x));
    let w = 1, h = 1; if (ratio > pic) h = pic / ratio; else w = ratio / pic;
    const x = clamp(photo.cx - w / 2, 1 - w), y = clamp(photo.near[1] - h * .42, 1 - h), zw = w / zoom, zh = h / zoom;
    return [x + (w - zw) / 2 + dx, y + (h - zh) * .4 + dy, zw, zh];
  }

  clear() { const gl = this.gl; gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, this.canvas.width, this.canvas.height); gl.clearColor(1, 1, 1, 1); gl.clear(gl.COLOR_BUFFER_BIT); }

  /* 시킨 그리기가 다 끝날 때까지 기다린다. 한 장에 걸리는 시간을 잴 때만 쓴다 */
  finish() { const gl = this.gl; gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); }

  /* rect: 화면에서 그릴 칸 [왼쪽, 위, 폭, 높이](화면 점). 안 주면 화면 전체 */
  draw({ k, focus, aperture, crop, time = 0, max = .036, slack = 0, rect }) {
    if (!this.has(k)) return false;
    const it = this.photos.get(k), gl = this.gl, ph = it.photo, [X, Y, W, H] = rect || [0, 0, this.canvas.width, this.canvas.height];
    // 흐림의 가장 큰 반지름은 지금 초점에서 가장 먼 것에 맞춘다. 표본을 헛되이 넓게 흩지 않는다
    const m = Math.max(.002, Math.min(max, Math.max(Math.abs(ph.u0 - focus), Math.abs(ph.u1 - focus)) * aperture)), wall = Math.min(max, Math.abs(ph.uz - focus) * aperture);
    for (const [prog, fb, w, h] of [[this.blur, this.fb, this.bw, this.bh], [this.mix, null, W, H]]) {
      const u = prog.u; gl.useProgram(prog.p); this.#bind(2, fb ? null : this.ft[0]); this.#bind(3, fb ? null : this.ft[1]); this.#bind(0, it.man); this.#bind(1, it.back);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb); if (fb) gl.viewport(0, 0, w, h); else gl.viewport(X, this.canvas.height - Y - h, w, h);
      gl.uniform1i(u.uMan, 0); gl.uniform1i(u.uBack, 1); gl.uniform4fv(u.uCrop, crop); gl.uniform3f(u.uRange, ph.uz, ph.u0, ph.u1);
      gl.uniform1f(u.uFocus, focus); gl.uniform1f(u.uK, aperture); gl.uniform1f(u.uSlack, slack); gl.uniform1f(u.uMax, m); gl.uniform1f(u.uWall, wall);
      if (fb) { gl.uniform1i(u.uN, this.samples); gl.uniform1f(u.uLod, Math.log2(Math.max(1, m * it.h / Math.sqrt(this.samples) * .9))); gl.uniform1f(u.uLodB, Math.log2(Math.max(1, wall * it.bh / Math.sqrt(28) * .9))); } else {
        gl.uniform1i(u.uB0, 2); gl.uniform1i(u.uB1, 3); gl.uniform2f(u.uRes, w, h); gl.uniform1f(u.uT, time % 97);
        gl.uniform2f(u.uBlurTexel, 1 / this.bw, 1 / this.bh);
      }
      this.#fill(prog);
    }
    return true;
  }
}
