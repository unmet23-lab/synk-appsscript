// 그리기: 빛마다 따로 구운 그림을 선형 빛으로 더하고, 마지막에 필름 곡선과 번짐으로 마감한다.
// 그림 한 벌은 셋이다. c 색(빛을 뺀 양모의 색) / s 정면, 왼쪽, 위에서 온 빛 / t 오른쪽, 덮임(알파), 아래에서 온 빛(무대의 물건은 스스로 내는 빛).
// 그래서 불이 어디서 타든, 글자를 어떻게 돌리든 그늘이 제자리에 진다.

const QUAD = `#version 300 es
in vec2 aAt; out vec2 vUv; void main(){ vUv = aAt*.5+.5; gl_Position = vec4(aAt,0.,1.); }`;

const PLATE = `#version 300 es
precision highp float; precision highp sampler2D;
in vec2 vUv; out vec4 o;
uniform sampler2D uC, uA, uB, uD, uShade; uniform vec4 uCrop; uniform vec3 uL[9]; uniform vec3 uS[3]; uniform vec4 uSign[5]; uniform vec2 uSignW[5]; uniform float uSignK[5]; uniform vec4 uPane; uniform vec2 uPaneW; uniform vec3 uPaneC;
vec3 irr(vec3 e){ return pow(e, vec3(2.4)); }
void main(){
  vec2 q = uCrop.xy + vUv*uCrop.zw; q.y = 1.-q.y;
  vec3 c = texture(uC,q).rgb; c *= c;
  vec3 a = irr(texture(uA,q).rgb)*uS[0], b = irr(texture(uB,q).rgb)*uS[1], d = irr(texture(uD,q).rgb)*uS[2];
  vec4 h = texture(uShade, vUv);                       // 그늘: 달, 등, 불, 문
  vec3 l = uL[0]*a.r*h.r + uL[1]*a.g*mix(1.,h.r,.35) + uL[2]*a.b*h.g + (uL[3]*b.r + uL[4]*b.g)*h.b + uL[5]*b.b*h.a + uL[6]*d.r + uL[7]*d.g + uL[8]*d.b;
  vec2 n = smoothstep(uPane.xz, uPane.xz+uPaneW, vUv)*(1.-smoothstep(uPane.yw-uPaneW, uPane.yw, vUv)); l += uPaneC*d.r*n.x*n.y;      // 창문 하나만 켠다
  float g = 0.; for (int i = 0; i < 5; i++) { vec2 e = smoothstep(uSign[i].xz, uSign[i].xz+vec2(uSignW[i].x,.012), vUv)*(1.-smoothstep(uSign[i].yw-vec2(uSignW[i].y,.012), uSign[i].yw, vUv)); g += e.x*e.y*uSignK[i]; }
  o = vec4(c*l + c*g*vec3(2.30,1.46,.72)*pow(clamp(a.g/max(.02,uS[0].g)*1.5,0.,1.),.8), 1.);      // 간판 위의 작은 등이 천과 글자를 비춘다
}`;

const SPRITE_V = `#version 300 es
in vec2 aAt; out vec2 vUv, vP, vQ; out float vSlope;
uniform vec4 uView; uniform vec4 uBox; uniform vec4 uAtlas; uniform mat2 uM; uniform vec2 uAt, uPivot, uWaveAt; uniform vec4 uBend; uniform vec4 uWave; uniform vec3 uFat;
void main(){
  vec2 q = aAt*.5+.5; vP = q; vUv = uAtlas.xy + vec2(q.x, 1.-q.y)*uAtlas.zw;
  vQ = uBox.xy + q*uBox.zw; vec2 p = vQ - uPivot;
  float h = p.y;                                       // 밑동은 땅에 붙고 위로 갈수록 휜다
  p.x += uBend.x*h*h + uBend.y*sin(h*6.+uBend.z)*h;
  p.x *= 1.+uBend.w*(1.-clamp(h*1.6,0.,1.))*.5;
  if (uFat.z>0.) { float n = (vQ.y-uFat.y)/uFat.z; p.x *= 1.+uFat.x*exp(-n*n); }      // 배만 불러 온다. 머리는 그대로다
  vec2 w = p-uWaveAt; float r = length(w), e = exp(-r*uWave.w)*uWave.x; p += normalize(w+1e-5)*e*sin(r*uWave.y-uWave.z)*.35; vSlope = e*uWave.y*cos(r*uWave.y-uWave.z)*(w.y/(r+.02));
  p = uM*p + uAt; gl_Position = vec4(p*uView.xy+uView.zw, 0., 1.);
}`;
const SPRITE_F = `#version 300 es
precision highp float; precision highp sampler2D;
in vec2 vUv, vP, vQ; in float vSlope; out vec4 o; uniform vec3 uBite[3]; uniform vec4 uFlesh; uniform vec2 uHalf;
uniform sampler2D uC, uS, uT; uniform vec3 uFront, uLeft, uTop, uRight, uBot, uTint, uFlash; uniform float uK, uA, uCut, uBias, uDip; uniform vec4 uWash;
void main(){
  float dip = 1.; if (uDip>-8.) { float x = vP.x*2.-1.; dip = smoothstep(-.012, .012, uDip>50. ? vP.y - uDip + 100. : vP.y - uDip + .05*(1.-x*x)); }      // 물낯 아래는 보이지 않는다. 100을 더해 주면 창턱처럼 곧게 자른다
  if (uBias>0.) { float d = texture(uT,vUv,uBias).g*dip; o = vec4(uTint*d,d)*uA; return; }      // 번진 그림자
  float rim = 0.; if (uFlesh.a>0.) for (int i = 0; i < 3; i++) { vec2 d = vQ-uBite[i].xy; float r = uBite[i].z; if (r<=0.) continue; float k = length(d) - r*(.90+.14*abs(sin(atan(d.y,d.x)*4.5))); dip *= smoothstep(-.004,.009,k); rim = max(rim, 1.-smoothstep(.022,.046,k)); }      // 베어 먹은 자국: 잇자국이 나고 속살이 보인다
  if (uHalf.y!=0.) { float k = (vQ.x-uHalf.x)*uHalf.y + .007*sin(vQ.y*61.) + .004*sin(vQ.y*137.); dip *= smoothstep(-.004,.006,k); rim = 1.-smoothstep(.026,.048,k); }      // 반으로 갈라진 자리: 솜이 보인다
  vec3 c = texture(uC,vUv).rgb; c *= c; c = mix(c, uFlesh.rgb, rim); c = mix(c, uWash.rgb, uWash.a)*uTint;
  vec3 s = pow(texture(uS,vUv).rgb, vec3(2.4))*uK, t = texture(uT,vUv).rgb; float a = t.g; t = pow(t, vec3(2.4))*uK;
  a = smoothstep(uCut, 1., a+uCut*(1.-uCut))*dip;
  vec3 l = uFront*s.r + uLeft*s.g + uTop*s.b + uRight*t.r + uBot*t.b + uFlash*(s.r+s.b*.5);
  l *= max(.2, 1.+vSlope);
  o = vec4(c*l*a, a)*uA;
}`;

const SHADE_F = `#version 300 es
precision highp float; in vec2 vUv, vP; out vec4 o; uniform sampler2D uS; uniform vec4 uMask; uniform float uA;
void main(){ vec4 k = vec4(texture(uS, vUv).rgb, texture(uS, vUv+vec2(.5,0.)).r); vec2 e = smoothstep(vec2(0.),vec2(.12),vP)*smoothstep(vec2(0.),vec2(.12),1.-vP); k = mix(vec4(1.), k, uA*uMask*e.x*e.y); o = k; }`;

// 바탕 없이 셈으로 그리는 부드러운 빛과 그늘(불티, 김, 후광)
const DOT_F = `#version 300 es
precision highp float; in vec2 vUv, vP; out vec4 o; uniform vec4 uCol; uniform float uSoft, uAdd;
void main(){ vec2 p = vP*2.-1.; float r = length(p), k = uSoft>0. ? pow(max(0.,1.-r), uSoft) : 1.-smoothstep(.72,1.,r); o = vec4(uCol.rgb*k*uCol.a, k*uCol.a*(1.-uAdd)); }`;

// 줄: 꼬임이 보이는 노끈
const ROPE_V = `#version 300 es
in vec2 aAt; in vec2 aUv; out vec2 vUv; out vec2 vN; in vec2 aN; uniform vec4 uView;
void main(){ vUv = aUv; vN = aN; gl_Position = vec4(aAt*uView.xy+uView.zw,0.,1.); }`;
const ROPE_F = `#version 300 es
precision highp float; in vec2 vUv, vN; out vec4 o; uniform vec3 uCol, uFront, uLeft, uTop, uRight, uBot; uniform float uTwist, uA;
void main(){
  float y = vUv.y, t = vUv.x*uTwist + y*.9, f = fract(t), strand = .5+.5*cos((f-.5)*6.2832);
  float round_ = sqrt(max(0., 1.-y*y)), fib = .86+.14*sin(vUv.x*uTwist*41.+y*17.)*sin(vUv.x*uTwist*23.-y*9.);
  vec3 l = uFront*.55*round_ + uTop*max(0., vN.y*y*.8+.35) + uLeft*max(0.,-vN.x*y*.8+.2) + uRight*max(0.,vN.x*y*.8+.2) + uBot*max(0., -vN.y*y*.7);
  float a = (uTwist>0. ? 1.-smoothstep(.82,1.,abs(y)) : 1.-smoothstep(.1,1.,abs(y)))*uA; o = vec4(uCol*l*(.45+.65*strand)*fib*a, a);
}`;

const DOWN = `#version 300 es
precision highp float; in vec2 vUv; out vec4 o; uniform sampler2D uT; uniform vec2 uPx; uniform float uCut;
void main(){ vec3 c = vec3(0.); c += texture(uT,vUv).rgb*4.; c += texture(uT,vUv+uPx).rgb + texture(uT,vUv-uPx).rgb + texture(uT,vUv+vec2(uPx.x,-uPx.y)).rgb + texture(uT,vUv+vec2(-uPx.x,uPx.y)).rgb; c /= 8.;
  if(uCut>0.){ float m = max(c.r,max(c.g,c.b)); c *= smoothstep(uCut*.4, uCut*2.2, m); c = min(c, vec3(24.)); } o = vec4(c,1.); }`;
const UPP = `#version 300 es
precision highp float; in vec2 vUv; out vec4 o; uniform sampler2D uT; uniform vec2 uPx; uniform float uK;
void main(){ vec3 c = vec3(0.); vec2 h = uPx; c += texture(uT,vUv+vec2(-h.x*2.,0.)).rgb + texture(uT,vUv+vec2(h.x*2.,0.)).rgb + texture(uT,vUv+vec2(0.,h.y*2.)).rgb + texture(uT,vUv+vec2(0.,-h.y*2.)).rgb;
  c += (texture(uT,vUv+vec2(-h.x,h.y)).rgb + texture(uT,vUv+h).rgb + texture(uT,vUv+vec2(h.x,-h.y)).rgb + texture(uT,vUv-h).rgb)*2.; o = vec4(c/12.*uK, 1.); }`;

const LAST = `#version 300 es
precision highp float; in vec2 vUv; out vec4 o; uniform sampler2D uT, uG; uniform float uGlow, uSeed, uDim, uExp, uEdge; uniform vec2 uRes; uniform vec4 uVig;
vec3 agx(vec3 x){
  const mat3 a = mat3(.856627153315983,.137318972929847,.11189821299995,.0951212405381588,.761241990602591,.0767994186031903,.0482516061458583,.101439036467562,.811302368396859);
  const mat3 b = mat3(1.1271005818144368,-.1413297634984383,-.14132976349843826,-.11060664309660323,1.157823702216272,-.11060664309660294,-.016493938717834573,-.016493938717834257,1.2519364065950405);
  x = a*max(x,vec3(0.)); x = clamp((log2(max(x,vec3(1e-10)))+12.47393)/16.500009, 0., 1.);
  vec3 x2 = x*x, x4 = x2*x2; x = 15.5*x4*x2 - 40.14*x4*x + 31.96*x4 - 6.868*x2*x + .4298*x2 + .1191*x - .00232;
  float l = dot(x, vec3(.2126,.7152,.0722)); x = pow(max(x,vec3(0.)), vec3(1.16)); float m = pow(max(l,0.),1.16); x = m + (x-m)*mix(1.24, 1.75, smoothstep(.10,.50,x.r-x.b)*smoothstep(.02,.16,x.g-x.b));   // 대비와 물색을 올리되, 불빛은 바래지 않게 더 올린다
  return clamp(b*x, 0., 1.);
}
float h(vec2 p){ vec3 q = fract(vec3(p.xyx)*.1031); q += dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
void main(){
  vec3 c = texture(uT,vUv).rgb + texture(uG,vUv).rgb*uGlow; c *= uExp;
  vec2 p = (vUv-uVig.xy)*vec2(1., uRes.y/uRes.x); float v = smoothstep(uVig.z, uVig.w, length(p)); c *= 1.-v*uDim;
  c = agx(c); if (uEdge > 0.) c = mix(vec3(.0157,.0235,.0588), c, smoothstep(0., uEdge, min(vUv.x, 1.-vUv.x)));      // 골목보다 넓은 화면(눕힌 휴대폰)에서는 양 끝이 바깥 어둠으로 스며든다
  vec2 px = vUv*uRes; float n = h(px+uSeed) - h(px*1.37+uSeed*1.7+7.); o = vec4(c + n*.011, 1.);
}`;

export function createGl(canvas) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
  if (!gl) return null;
  const half = gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float');
  gl.getExtension('OES_texture_float_linear');
  const par = gl.getExtension('KHR_parallel_shader_compile');
  const make = (v, f) => { const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); gl.attachShader(p, x); } gl.bindAttribLocation(p, 0, 'aAt'); gl.bindAttribLocation(p, 1, 'aUv'); gl.bindAttribLocation(p, 2, 'aN'); gl.linkProgram(p); return p; };
  const all = { plate: make(QUAD, PLATE), sprite: make(SPRITE_V, SPRITE_F), shade: make(SPRITE_V, SHADE_F), dot: make(SPRITE_V, DOT_F), rope: make(ROPE_V, ROPE_F), down: make(QUAD, DOWN), up: make(QUAD, UPP), last: make(QUAD, LAST) };
  const pr = {};
  const read = () => { for (const [k, p] of Object.entries(all)) { if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`${k}: ${gl.getProgramInfoLog(p)} ${gl.getAttachedShaders(p).map((s) => gl.getShaderInfoLog(s)).join(' ')}`); const at = {}; for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i += 1) { const { name } = gl.getActiveUniform(p, i); at[name.replace(/\[0\]$/, '')] = gl.getUniformLocation(p, name); } pr[k] = { p, at }; } };
  const ready = new Promise((done, fail) => { const look = () => { if (par && !Object.values(all).every((p) => gl.getProgramParameter(p, par.COMPLETION_STATUS_KHR))) { setTimeout(look, 10); return; } try { read(); done(); } catch (e) { fail(e); } }; look(); });

  // 그물: 한 장짜리와 휘는 22×22
  const vao = (data) => { const a = gl.createVertexArray(), b = gl.createBuffer(); gl.bindVertexArray(a); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); return { a, n: data.length / 2 }; };
  const quad = vao([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]);
  const G = 22, g = []; for (let j = 0; j < G; j += 1) for (let i = 0; i < G; i += 1) { const u = (k) => k / G * 2 - 1; g.push(u(i), u(j), u(i + 1), u(j), u(i), u(j + 1), u(i), u(j + 1), u(i + 1), u(j), u(i + 1), u(j + 1)); }
  const grid = vao(g);
  const ropeVao = gl.createVertexArray(), ropeBuf = gl.createBuffer(); gl.bindVertexArray(ropeVao); gl.bindBuffer(gl.ARRAY_BUFFER, ropeBuf); for (const [i, o] of [[0, 0], [1, 8], [2, 16]]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 2, gl.FLOAT, false, 24, o); }
  gl.bindVertexArray(null);

  const blank = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, blank); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255]));
  const par2 = (t, k, v) => gl.texParameteri(gl.TEXTURE_2D, t, v ?? k);

  /** 그림 한 장을 판에 올린다. 색을 손대지 않은 값 그대로 */
  function upload(image, mip = true) {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB8, gl.RGB, gl.UNSIGNED_BYTE, image);
    if (mip) gl.generateMipmap(gl.TEXTURE_2D);
    par2(gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR); par2(gl.TEXTURE_MAG_FILTER, gl.LINEAR); par2(gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); par2(gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return { t, w: image.width, h: image.height };
  }
  const target = (w, h, fmt = half ? gl.RGBA16F : gl.RGBA8, type = half ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE) => {
    const t = gl.createTexture(), f = gl.createFramebuffer(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, fmt, w, h, 0, gl.RGBA, type, null);
    par2(gl.TEXTURE_MIN_FILTER, gl.LINEAR); par2(gl.TEXTURE_MAG_FILTER, gl.LINEAR); par2(gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); par2(gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return { t, f, w, h };
  };
  let hdr = null, shade = null, glow = [], W = 0, H = 0; const shed = () => { for (const x of [hdr, shade, ...glow]) if (x) { gl.deleteTexture(x.t); gl.deleteFramebuffer(x.f); } hdr = shade = null; glow = []; };
  function size(w, h) {
    if (w === W && h === H) return; W = w; H = h; canvas.width = w; canvas.height = h; shed();
    hdr = target(w, h); shade = target(Math.max(2, w >> 2), Math.max(2, h >> 2), gl.RGBA8, gl.UNSIGNED_BYTE); glow = [];
    for (let k = 1; k <= 5; k += 1) glow.push(target(Math.max(2, w >> k), Math.max(2, h >> k)));
  }
  const use = (x, view) => { gl.useProgram(x.p); if (view && x.at.uView) gl.uniform4f(x.at.uView, ...view); return x.at; };
  const tex = (unit, loc, t) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(loc, unit); };
  const to = (x) => { gl.bindFramebuffer(gl.FRAMEBUFFER, x ? x.f : null); gl.viewport(0, 0, x ? x.w : W, x ? x.h : H); };
  const draw = (v) => { gl.bindVertexArray(v.a); gl.drawArrays(gl.TRIANGLES, 0, v.n); };
  const v3 = (l, v) => { if (l) gl.uniform3f(l, v[0], v[1], v[2]); };

  /** 그림의 자리와 꼴. q: { x, y, sx, sy, turn, skew, pivot, bend, wave, fat[불룩한 만큼, 배의 높이, 퍼진 폭] } */
  function place(at, q, box, cell) {
    const c = Math.cos(q.turn ?? 0), s = Math.sin(q.turn ?? 0), sx = q.sx ?? 1, sy = q.sy ?? 1, k = q.skew ?? 0;
    gl.uniform4f(at.uBox, box[0], box[2], box[1] - box[0], box[3] - box[2]);
    if (at.uAtlas) gl.uniform4f(at.uAtlas, ...cell);
    gl.uniformMatrix2fv(at.uM, false, [c * sx, s * sx, c * sy * k - s * sy, s * sy * k + c * sy]);
    gl.uniform2f(at.uAt, q.x ?? 0, q.y ?? 0); const p = q.pivot ?? [0, 0]; gl.uniform2f(at.uPivot, p[0], p[1]);
    const b = q.bend ?? ZERO, w = q.wave ?? ZERO, a = q.fat ?? ZERO; gl.uniform3f(at.uFat, a[0], a[1], a[2]); gl.uniform4f(at.uBend, b[0], b[1], b[2], b[3]); gl.uniform4f(at.uWave, w[0], w[1], w[2], w[3]); gl.uniform2f(at.uWaveAt, w[4] ?? 0, w[5] ?? 0);
  }
  let now = 0;
  const ZERO = [0, 0, 0, 0], DIM = [0, 0, 0, 0, 0], BLACK = [0, 0, 0], ONE = [1, 1, 1], nip = new Float32Array(9);

  return {
    gl, ready, upload, size, deep: Boolean(half),
    get w() { return W; }, get h() { return H; },
    free: (x) => { if (x?.t) gl.deleteTexture(x.t); },
    /** 지금이 몇 초인지. 그림마다 마지막으로 그린 때를 적어, 오래 안 쓴 것부터 내려놓는다 */
    tick: (t) => { now = t; }, get now() { return now; },
    lost: () => gl.isContextLost(),
    /** 쉬는 동안에는 그리던 판까지 놓는다. 다음 size()가 다시 짓는다 */
    rest() { shed(); W = H = 0; canvas.width = canvas.height = 1; gl.flush(); },
    /** 그늘 판을 비운다(1이면 그늘 없음) */
    shadeBegin() { to(shade); gl.clearColor(1, 1, 1, 1); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendFunc(gl.DST_COLOR, gl.ZERO); },
    shade(view, t, q, mask, a = 1) { const at = use(pr.shade, view), { box } = t, cell = [0, 0, 0.5, 1]; tex(0, at.uS, t.t); gl.uniform4f(at.uMask, ...mask); gl.uniform1f(at.uA, a); place(at, q, box, cell); draw(quad); },
    /** 바탕 판: 빛마다의 그림을 더한다. lights: [r,g,b] 아홉 */
    plate(p, crop, lights, signs = null, pane = null) {
      to(hdr); gl.disable(gl.BLEND); const at = use(pr.plate);
      tex(0, at.uC, p.c.t); tex(1, at.uA, p.a.t); tex(2, at.uB, p.b.t); tex(3, at.uD, p.d.t); tex(4, at.uShade, shade.t);
      gl.uniform4f(at.uCrop, ...crop); gl.uniform3fv(at.uL, lights.flat()); gl.uniform3fv(at.uS, p.scale.flat()); if (signs) { gl.uniform4fv(at.uSign, signs.box); gl.uniform2fv(at.uSignW, signs.soft); gl.uniform1fv(at.uSignK, signs.k); } else gl.uniform1fv(at.uSignK, DIM);
      if (pane) { gl.uniform4f(at.uPane, ...pane.box); gl.uniform2f(at.uPaneW, ...pane.soft); } gl.uniform3f(at.uPaneC, ...(pane?.col ?? BLACK)); draw(quad);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    },
    begin() { to(hdr); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); },
    /** 양모 그림 하나. f: [x,y,w,h, 자리 넷], lit: { front, left, top, right, bot } 각 [r,g,b] */
    sprite(view, s, f, q, lit, { alpha = 1, cut = 0, flash = BLACK, wash = null, tint = ONE, blur = 0, dip = -9, bites = null, flesh = ONE, half = null } = {}) {
      if (s.pack) s.pack.seen = now; const at = use(pr.sprite, view); tex(0, at.uC, s.c.t); tex(1, at.uS, s.s.t); tex(2, at.uT, s.t.t); gl.uniform1f(at.uBias, blur);
      v3(at.uFront, lit.front); v3(at.uLeft, lit.left); v3(at.uTop, lit.top); v3(at.uRight, lit.right); v3(at.uBot, lit.bot); v3(at.uTint, tint); v3(at.uFlash, flash);
      gl.uniform1f(at.uK, s.k); gl.uniform1f(at.uA, alpha); gl.uniform1f(at.uCut, cut); gl.uniform1f(at.uDip, dip); gl.uniform4f(at.uWash, ...(wash ?? ZERO)); if (bites) { nip.fill(0); nip.set(bites.slice(0, 9)); gl.uniform3fv(at.uBite, nip); } gl.uniform4f(at.uFlesh, flesh[0], flesh[1], flesh[2], bites ? 1 : 0); gl.uniform2f(at.uHalf, half ? half[0] : 0, half ? half[1] : 0);
      place(at, q, [f[4], f[5], f[6], f[7]], [f[0] / s.w, f[1] / s.h, f[2] / s.w, f[3] / s.h]); draw(grid);
    },
    /** 부드러운 점. add 1이면 빛으로 더하고 0이면 덮는다 */
    dot(view, x, y, rx, ry, col, a, soft = 2, add = 1, turn = 0) { const at = use(pr.dot, view); gl.uniform4f(at.uCol, col[0], col[1], col[2], a); gl.uniform1f(at.uSoft, soft); gl.uniform1f(at.uAdd, add); place(at, { x, y, turn }, [-rx, rx, -ry, ry], ZERO); draw(quad); },
    /** 노끈 */
    rope(view, pts, r, col, lit, twist = 26, alpha = 1) {
      const d = []; let run = 0;
      for (let i = 0; i < pts.length; i += 1) {
        const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], p = pts[i], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l;
        if (i) run += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]);
        d.push(p[0] + nx * r, p[1] + ny * r, run, 1, nx, ny, p[0] - nx * r, p[1] - ny * r, run, -1, nx, ny);
      }
      const at = use(pr.rope, view); v3(at.uCol, col); v3(at.uFront, lit.front); v3(at.uLeft, lit.left); v3(at.uTop, lit.top); v3(at.uRight, lit.right); v3(at.uBot, lit.bot); gl.uniform1f(at.uTwist, twist); gl.uniform1f(at.uA, alpha);
      gl.bindVertexArray(ropeVao); gl.bindBuffer(gl.ARRAY_BUFFER, ropeBuf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(d), gl.STREAM_DRAW); gl.drawArrays(gl.TRIANGLE_STRIP, 0, pts.length * 2);
    },
    /** 마감: 번짐, 필름 곡선, 알갱이 */
    finish({ glowing = 0.10, cut = 1.1, seed = 0, dim = 0.5, exposure = 1, vig = [0.5, 0.6, 0.35, 1.25], edge = 0 }) {
      gl.disable(gl.BLEND); let from = hdr; const d = use(pr.down);
      glow.forEach((g_, i) => { to(g_); tex(0, d.uT, from.t); gl.uniform2f(d.uPx, 1 / from.w, 1 / from.h); gl.uniform1f(d.uCut, i ? 0 : cut); draw(quad); from = g_; });
      const u = use(pr.up); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
      for (let i = glow.length - 1; i > 0; i -= 1) { to(glow[i - 1]); tex(0, u.uT, glow[i].t); gl.uniform2f(u.uPx, 0.5 / glow[i].w, 0.5 / glow[i].h); gl.uniform1f(u.uK, 1); draw(quad); }
      gl.disable(gl.BLEND); to(null); const l = use(pr.last); tex(0, l.uT, hdr.t); tex(1, l.uG, glow[0].t);
      gl.uniform1f(l.uGlow, glowing); gl.uniform1f(l.uSeed, seed); gl.uniform1f(l.uDim, dim); gl.uniform1f(l.uExp, exposure); gl.uniform2f(l.uRes, W, H); gl.uniform4f(l.uVig, ...vig); gl.uniform1f(l.uEdge, edge); draw(quad);
    },
  };
}
