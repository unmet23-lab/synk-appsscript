// 창가의 얇은 천. 천의 불룩한 정도를 그물로 셈해 바람과 손끝에 따라 움직이고, 그 모양대로 사진의 결과 나뭇잎 그림자가 휘고 흐려진다.
// 숨이 차면 한가운데가 배처럼 불러 오며 주름이 활짝 펴지고, 창에서 멀어진 만큼 그림자가 커지고 흐려진다. 숨이 빠지면 천이 창으로 물러나 주름이 다시 접힌다.
// 손끝은 부푸는 천을 누른다. 눌린 자리는 창에 가까워져 그림자가 또렷하고, 그 둘레로 천이 부풀어 오른다.
const VS = `#version 300 es
in vec2 a; out vec2 uv; void main(){ uv=a*.5+.5; gl_Position=vec4(a,0.,1.); }`;
const FS = `#version 300 es
precision highp float; in vec2 uv; out vec4 o;
uniform sampler2D clothT, leaf0, leaf1, leaf2, highT; uniform vec2 size, view, grid; uniform vec3 place; uniform float swell, wind, time, sharp, shade;
uniform vec3 sun, bright, ink, dim, lamp; uniform vec2 root, bars, room; uniform vec4 pane, poke, edge; uniform float haze, fold; uniform vec3 quiet; // poke: 손끝의 자리, 누른 힘, 닿은 폭 / edge: 자락(1 아랫단, 2 오른쪽 끝), 자리, 물결, 단의 폭
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
// 그물의 높이를 매끈하게 읽는다
float high(vec2 q){ vec2 p=q*grid-.5,i=floor(p),f=p-i; vec2 w0=(1.-f)*(1.-f)*(1.-f)/6.,w1=(4.-6.*f*f+3.*f*f*f)/6.,w3=f*f*f/6.,w2=1.-w0-w1-w3; vec2 g0=w0+w1,g1=w2+w3; vec2 a=(i-.5+w1/g0)/grid,b=(i+1.5+w3/g1)/grid; return g0.y*(g0.x*texture(highT,vec2(a.x,a.y)).r+g1.x*texture(highT,vec2(b.x,a.y)).r)+g1.y*(g0.x*texture(highT,vec2(a.x,b.y)).r+g1.x*texture(highT,vec2(b.x,b.y)).r); }
// 세로 주름. 폭이 고르지 않고 아래로 갈수록 느슨하다. x는 솟은 높이(0~1), y는 골의 깊이
vec2 pleat(vec2 c){ float x=c.x+fold*(.34*sin(c.x/fold*1.73+.6)+.10*sin(c.y/fold*.31+1.1)+.20*noise(vec2(c.x/fold*.55+3.,c.y/fold*.20)))+wind*5.*sin(time*.53+c.y/fold*.9); float q=.5+.5*cos(6.2832*x/fold); return vec2(q*q*(3.-2.*q),pow(1.-q,4.)); }
// 손끝이 천을 당긴다. 눌린 자리는 깔때기처럼 꺼져서 빛을 받는 쪽과 등진 쪽이 갈리고, 매달린 쪽인 위로 길게, 옆으로 짧게, 가늘고 고르지 않은 주름이 뻗는다. 기울기(xy)와 높이(z)
vec3 pull(vec2 c){ vec2 d=c-poke.xy; float r=length(d)+.5,R=poke.w; if(poke.z<.004||r>R*7.) return vec3(0.); float a=atan(d.x,-d.y),up=.14+.86*smoothstep(-.35,1.,cos(a)); float ph=a*9.+noise(vec2(a*2.3+9.,r/R*.35))*5.; float own=.25+.75*noise(vec2(a*2.9+4.,2.)); float w=poke.z*own*up*smoothstep(.5,1.7,r/R)*exp(-r/(R*mix(.9,2.2,up))); float k=.5+.5*cos(ph); return vec3(vec2(-d.y,d.x)/r*(-1.1*pow(k,1.2)*sin(ph))*w*.92,k*k*w*R*.07); }
// 창으로 든 햇살 네 칸. 가장자리는 천이 창에서 멀어질수록 번진다
float glass(vec2 l,float soft){ vec2 k=vec2(l.x-l.y*.085,l.y+l.x*.215); float a=smoothstep(pane.x-soft,pane.x+soft,k.x)*(1.-smoothstep(pane.y-soft,pane.y+soft,k.x))*smoothstep(pane.z-soft,pane.z+soft,k.y)*(1.-smoothstep(pane.w-soft,pane.w+soft,k.y)); float wide=room.x; vec2 d=abs(k-bars); vec2 m=smoothstep(vec2(wide-soft*.8),vec2(wide+soft*.8),d); float keep=clamp(wide/(soft*.8),0.,1.); return a*mix(1.,m.x*m.y,mix(.55,.92,keep)); }
vec2 leafAt(vec2 p){ return (p+320.)/(size+640.); }
void main(){
  vec2 c=vec2(uv.x,1.-uv.y)*view; vec2 s=c/view; float h=high(s); vec2 e=vec2(1.2)/grid; float hx=high(s+vec2(e.x,0.))-high(s-vec2(e.x,0.)),hy=high(s+vec2(0.,e.y))-high(s-vec2(0.,e.y)); vec2 g=vec2(hx/(2.*e.x*view.x),hy/(2.*e.y*view.y));
  // 바람이 찬 자리는 주름이 펴진다
  float full=smoothstep(-26.,74.,h),still=max(1.-smoothstep(quiet.x*.40,quiet.x*2.5,c.y),smoothstep(view.y-quiet.y*3.2,view.y-quiet.y*.55,c.y))*(1.-smoothstep(quiet.z*.75,quiet.z*1.1,c.x)); float deep=fold*.150*(1.-.92*full)*mix(.62,1.,s.y)*(1.-.78*still); vec2 pl=pleat(c); vec3 tug=pull(c); g+=tug.xy; { vec2 d=c-poke.xy; float r=length(d)+.5,k=r/poke.w; g+=d/r*poke.z*.78*smoothstep(0.,.42,k)*exp(-k*1.25); } float dent=poke.z*exp(-dot(c-poke.xy,c-poke.xy)/(poke.w*poke.w*.55)); g.x+=(pleat(c+vec2(2.,0.)).x-pleat(c-vec2(2.,0.)).x)*deep*.25; float fall=h+(pl.x-.5)*deep*.20; h+=(pl.x-.5)*deep+tug.z;
  // 다가온 천은 조금 크게 보이고, 기운 자리는 결이 옆으로 밀린다
  vec2 mid=view*vec2(.5,.42); vec2 cc=mid+(c-mid)/(1.+h*.0012)-g*18.; vec2 p=(cc-place.xy)/place.z;
  vec2 u=p/size; u=abs(mod(u+1.,2.)-1.); vec3 tex=texture(clothT,u).rgb; vec3 low=textureLod(clothT,u,5.5).rgb; float lm=dot(low,vec3(.3333)); vec3 weave=tex/max(low,vec3(.2)); float crease=lm/.871;
  crease=1.+(crease-1.)*mix(1.1,.35,full); crease*=1.-.17*pl.y*(1.-full); crease=1.+(crease-1.)*(1.-.70*still); vec3 N=normalize(vec3(-g*1.55,1.)); float lit=dot(N,sun)/sun.z; lit=1.+shade*(lit>1.?.17*tanh((lit-1.)*2.2):.50*tanh((lit-1.)*1.25)); lit+=max(0.,1.-lit)*still*.55; lit*=1.-.13*dent;
  // 나뭇잎 그림자: 빛이 오는 쪽으로 비껴 떨어지고, 가지는 바람에 흔들린다
  vec2 l=p+fall*sun.xy/sun.z*1.45/place.z; vec2 r=l-root; float d=length(r)/size.y; float sway=(sin(time*.71)*.55+sin(time*1.37+1.3)*.30+noise(vec2(time*.45,2.))*.6-.3)*wind; float an=sway*(.010+.060*d*d)+.012*wind*sin(time*2.3+d*9.); float ca=cos(an),sa=sin(an); r=vec2(r.x*ca-r.y*sa,r.x*sa+r.y*ca);
  r+=vec2(noise(r*.011+time*.55)-.5,noise(r*.011+7.-time*.5)-.5)*wind*17.*smoothstep(.05,.5,d); vec2 q=leafAt(root+r); float a0=texture(leaf0,q).r,a1=texture(leaf1,q).r,a2=texture(leaf2,q).r; float away=clamp(sharp+max(h,-20.)*.0085+haze*1.4,0.,2.); float sh=away<1.?mix(a0,a1,away):mix(a1,a2,away-1.); float inside=step(0.,q.x)*step(q.x,1.)*step(0.,q.y)*step(q.y,1.); sh*=inside*mix(.62,.40,clamp(away*.5,0.,1.))*(1.-.5*haze); float sun1=glass(l,room.y*(1.+1.9*away)),bloom=glass(l,150.); sh*=mix(.10,1.,sun1);
  vec3 col=bright*crease*lit*(1.+(weave-1.)*(.85+.35*(1.-swell))); col*=mix(vec3(1.),ink/max(ink.r,max(ink.g,ink.b)),clamp((1.-lit*crease)*2.,0.,.8)); col*=mix(dim*(1.+.05*swell+.13*still),lamp*(1.+.06*swell)*(1.035-.07*s.y),sun1)*(1.+(.06+.05*swell)*bloom*(1.-.6*sun1)); col=mix(col,col*ink,sh);
  col=mix(col,.86+.135*(1.-exp(-(col-.86)/.135)),step(.86,col));
  // 자락. 주름의 앞뒤를 따라 물결치고, 두 겹으로 접어 박은 단은 빛이 덜 비친다. 그 바깥은 비워 둔다
  if(edge.x>.5){ bool low=edge.x<1.5; vec2 at=low?vec2(c.x,edge.y):vec2(edge.y,c.y); float dz=high(at/view)+(low?(pleat(at).x-.5)*fold*.62:0.); float line=edge.y+dz*edge.z+(low?5.*sin(c.x/fold*.8+.7):7.*sin(c.y/view.y*4.4+time*.42)+4.*sin(c.y/view.y*11.-time*.31)); float dist=low?line-c.y:line-c.x; float hem=1.-smoothstep(edge.w-.7,edge.w+.7,dist),sew=exp(-(dist-edge.w)*(dist-edge.w)/1.1); col*=mix(1.,.80,hem)*(1.-.16*sew)*(1.-.42*exp(-max(dist,0.)/1.8)); col*=smoothstep(-.6,.6,dist); }
  o=vec4(col+(hash(gl_FragCoord.xy+fract(time)*61.)-.5)/255.,1.);
}`;
// 햇살이 든 자리(사진 속 좌표). box는 왼쪽, 오른쪽, 위, 아래
const PANE = { ph: { box: [96, 900, 500, 1560], bars: [500, 1016], wide: 13, soft: 15 }, pc: { box: [560, 1560, 210, 1010], bars: [1050, 600], wide: 13, soft: 15 } };
export const ROOT = { ph: [900, -40], pc: [1640, -60] };
export class Cloth {
  constructor(canvas) {
    this.canvas = canvas; const gl = this.gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' }); if (!gl) throw new Error('이 브라우저는 WebGL2를 지원하지 않습니다');
    const p = gl.createProgram(); for (const [t, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); gl.attachShader(p, s); } gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p)); gl.useProgram(p); this.u = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i += 1) { const a = gl.getActiveUniform(p, i).name; this.u[a] = gl.getUniformLocation(p, a); }
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); const loc = gl.getAttribLocation(p, 'a'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0); this.look = { swell: 0, wind: .3, sharp: .15, sun: [.42, -.34, .84], bright: [.97, .975, .985], ink: [.52, .55, .60], shade: 1, dim: [.8, .82, .85], lamp: [1, 1, 1], haze: 0, quiet: [180, 100, 9999], poke: [0, 0, 0, 60], edge: [0, 0, 0, 0] };
  }
  async load(base, name) {
    const gl = this.gl; const image = async (src) => createImageBitmap(await (await fetch(base + src)).blob(), { colorSpaceConversion: 'none' }); const put = (unit, bmp, mip) => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, mip ? gl.RGB8 : gl.R8, mip ? gl.RGB : gl.RED, gl.UNSIGNED_BYTE, bmp); if (mip) gl.generateMipmap(gl.TEXTURE_2D); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); };
    const [c, ...l] = await Promise.all([image(`${name}.webp`), ...[0, 1, 2].map((i) => image(`${name}-leaf${i}.webp`))]); put(0, c, true); l.forEach((b, i) => put(1 + i, b, false)); this.size = [c.width, c.height]; this.name = name; return this;
  }
  resize(w, h, dpr) {
    this.w = w; this.h = h; this.fold = w > h ? w / 9.5 : w / 3.9; this.canvas.width = Math.round(w * dpr); this.canvas.height = Math.round(h * dpr); const step = Math.max(w, h) / 64; this.gx = Math.max(20, Math.round(w / step)); this.gy = Math.max(20, Math.round(h / step)); this.cell = step; const n = this.gx * this.gy; this.z = new Float32Array(n); this.v = new Float32Array(n);
    const s = Math.max(w / this.size[0], h / this.size[1]); this.place = [(w - this.size[0] * s) * (w > h ? .5 : 1), 0, s]; const gl = this.gl; gl.activeTexture(gl.TEXTURE4); this.zt ||= gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.zt); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, this.gx, this.gy, 0, gl.RED, gl.FLOAT, this.z); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  }
  // 그물 한 걸음. swell은 숨의 찬 정도(0~1), gust는 바람의 세기, tips는 손끝 [x, y, 누른 힘, 끄는 x, 끄는 y]
  step(dt, t, { swell, gust, tips = [] }) {
    const { gx, gy, z, v, cell } = this, n = Math.max(1, Math.ceil(dt / .009)), h = dt / n; const Kx = 5200 / (cell * cell), Ky = 30000 / (cell * cell), damp = 2.7, back = 5.2, big = Math.min(1.5, Math.min(this.w, this.h) / 390); const rise = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); }; const rest = (X, Y, T) => { const cx = .53 + .07 * Math.sin(T * .19), wide = this.w > this.h ? .30 : .44; const belly = Math.exp(-(((X - cx) / wide) ** 2)) * rise(Y / .62) * (1 - .45 * rise((Y - .70) / .45)); return big * ((.42 + .58 * Math.min(1, Y * 1.5)) * (22 * swell - 34) + 150 * swell * belly); };
    for (let s = 0; s < n; s += 1) {
      const T = t + s * h;
      for (let j = 0; j < gy; j += 1) for (let i = 0; i < gx; i += 1) {
        const k = j * gx + i, c = z[k]; const l = z[i ? k - 1 : k], r = z[i < gx - 1 ? k + 1 : k], u = j ? z[k - gx] : c * .55, d = z[j < gy - 1 ? k + gx : k]; const X = i / gx, Y = j / gy; const hang = .42 + .58 * Math.min(1, Y * 1.5);
        // 매달린 천은 위아래로 팽팽해서 물결이 세로로 길게 선다. 바람은 비스듬히 지나가는 넓은 물결로 민다
        const w1 = Math.sin(X * 5.1 * gx / 36 - T * 1.05 + Y * 2.1) * Math.sin(Y * 3.3 + T * .62 + 1), w2 = Math.sin(X * 9.7 * gx / 36 + T * 1.63 + Y * 1.2 + 2) * .45; const want = rest(X, Y, T) + hang * gust * 24 * (w1 + w2);
        v[k] += ((l + r - 2 * c) * Kx + (u + d - 2 * c) * Ky + (want - c) * back - v[k] * damp) * h;
      }
      for (const [x, y, p, vx = 0, vy = 0] of tips) { if (p <= .001) continue; const R = 112 * Math.sqrt(big), low = rest(x / this.w, y / this.h, T) * .46 - 40 * big, ci = x / this.w * gx, cj = y / this.h * gy, rr = Math.ceil(R * 2.4 / cell); for (let j = Math.max(0, Math.floor(cj - rr)); j < Math.min(gy, cj + rr); j += 1) for (let i = Math.max(0, Math.floor(ci - rr)); i < Math.min(gx, ci + rr); i += 1) { const dx = (i + .5 - ci) * cell, dy = (j + .5 - cj) * cell, q = Math.exp(-(dx * dx + dy * dy) / (R * R)), k = j * gx + i; v[k] += ((low - z[k]) * 26 * q * p + (dx * vx + dy * vy) / R * q * p * 1.6) * h; v[k] *= 1 - q * p * h * 2.4; } }
      for (let k = 0; k < z.length; k += 1) z[k] += v[k] * h;
    }
  }
  render(t) {
    const gl = this.gl, u = this.u, L = this.look; gl.viewport(0, 0, this.canvas.width, this.canvas.height); gl.activeTexture(gl.TEXTURE4); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, this.gx, this.gy, gl.RED, gl.FLOAT, this.z); [['clothT', 0], ['leaf0', 1], ['leaf1', 2], ['leaf2', 3], ['highT', 4]].forEach(([k, i]) => gl.uniform1i(u[k], i));
    gl.uniform2f(u.size, ...this.size); gl.uniform2f(u.view, this.w, this.h); gl.uniform2f(u.grid, this.gx, this.gy); gl.uniform3f(u.place, ...this.place); gl.uniform1f(u.swell, L.swell); gl.uniform1f(u.wind, L.wind); gl.uniform1f(u.time, t % 600); gl.uniform1f(u.sharp, L.sharp); gl.uniform1f(u.shade, L.shade); gl.uniform3f(u.sun, ...L.sun); gl.uniform3f(u.bright, ...L.bright); gl.uniform3f(u.ink, ...L.ink); gl.uniform2f(u.root, ...ROOT[this.name]); const P = this.pane || PANE[this.name]; gl.uniform4f(u.pane, ...P.box); gl.uniform2f(u.bars, ...P.bars); gl.uniform2f(u.room, P.wide, P.soft); gl.uniform3f(u.dim, ...L.dim); gl.uniform3f(u.lamp, ...L.lamp); gl.uniform1f(u.haze, L.haze); gl.uniform1f(u.fold, this.fold); gl.uniform3f(u.quiet, ...L.quiet); gl.uniform4f(u.poke, ...L.poke); gl.uniform4f(u.edge, ...L.edge); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
